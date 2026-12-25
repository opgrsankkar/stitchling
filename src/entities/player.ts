import type { Game } from '../game';
import * as THREE from 'three';
import { makeBody } from '../core/physics';
import { PlayerModel, type Pose } from './playerModel';
import { Entity } from './entity';
import { NEEDLE } from './yarn';

/** Tuned so a held jump clears 4 tiles and a running jump crosses ~6.5. */
export const TUNE = {
  walk: 5.4,
  run: 8.7,
  accel: 40,
  decel: 48,
  turn: 78,
  airAccel: 27,
  jump: 20.4,
  jumpRunBonus: 1.1,
  /** Stuffing makes the hero bouncier. */
  jumpStuffed: 0.8,
  gravUp: 50,
  gravCut: 135,
  gravDown: 63,
  maxFall: 23,
  /** Falling speed under the flower parachute. */
  float: 2.5,
  /** Launch speed off a cushion: left alone, and with jump held. */
  spring: 15,
  springHigh: 22,
  coyote: 0.1,
  buffer: 0.13,
};

/** Seconds a tumble lasts. */
const TUMBLE = 0.62;
/** Seconds a punch lasts, and when in it the fist arrives. */
const PUNCH = 0.27;
const HIT = 0.07;

export class Player {
  body = makeBody(0, 0, 0, 0.33, 1.1, 0.32);
  model = new PlayerModel();
  /** 0 = small, 1 = stuffed, 2 = stuffed with a flower parachute. */
  form = 0;
  facing = Math.PI / 2;
  invuln = 0;
  star = 0;
  /** 'zip', 'pocket' and 'scene' are driven from outside; `act` says what a scene looks like. */
  mode: 'play' | 'rescue' | 'pocket' | 'zip' | 'climb' | 'scene' = 'play';
  act: 'idle' | 'cheer' | 'hug' | 'wind' | 'hold' = 'idle';
  /** Pushing something heavy: set afresh in every step by whatever is being pushed. `load` is how much speed is left. */
  pushing = false;
  load = 1;
  /** How far up a thread, all told. */
  climbed = 0;
  /** Last solid spot well clear of an edge. Falls are undone to here. */
  safe = new THREE.Vector3();
  private stun = 0;
  private coyote = 0;
  private buffer = 0;
  private jumping = false;
  /** Seconds into a punch; -1 when not punching. */
  private punchT = -1;
  /** Another press during a punch: the next one follows straight on. */
  private again = false;
  private fist: 0 | 1 = 1;
  private skid = 0;
  /** Shooting up off a cushion: keeps its height without holding jump. */
  private springing = false;
  private floating = false;
  /** Which side the hero is sliding along, and for how much longer that counts. */
  private edge = 0;
  private edgeT = 0;
  private lastFloor = 0;
  private idle = 0;

  canCollect() {
    return this.mode === 'play';
  }
  get big() {
    return this.form > 0;
  }
  get airborne() {
    return !this.body.grounded;
  }

  place(x: number, y: number, z: number) {
    this.body.pos.set(x, y, z);
    this.body.vel.set(0, 0, 0);
    this.lastFloor = y;
    this.punchT = -1;
    this.stun = this.edgeT = 0;
    this.again = this.springing = this.floating = false;
  }

  setForm(f: number) {
    this.form = f;
    this.body.height = f > 0 ? 1.5 : 1.1;
    this.model.bounce(f > 0 ? 6 : -6);
  }

  /** Head-over-heels roll. Controls come back as soon as it is over. */
  tumble(vx: number, vz: number) {
    this.body.vel.set(vx, 8.5, vz);
    this.stun = TUMBLE;
    this.springing = this.floating = false;
    this.invuln = 2.2;
    this.punchT = -1;
    if (vx || vz) this.facing = Math.atan2(-vx, -vz);
    this.model.bounce(-5);
  }

  /** Launched off something soft. Holding jump goes higher. */
  spring(input: { down(a: 'jump'): boolean }, low = 0) {
    const b = this.body;
    b.vel.y = low || (input.down('jump') ? TUNE.springHigh : TUNE.spring);
    b.grounded = false;
    this.springing = true;
    this.jumping = this.floating = false;
    this.coyote = 0;
    this.model.bounce(6);
  }

  update(dt: number, game: Game) {
    const b = this.body;
    this.invuln = Math.max(0, this.invuln - dt);
    const load = this.load;
    this.load = 1;
    this.pushing = false;
    if (this.star > 0) {
      this.star = Math.max(0, this.star - dt);
      if (this.star === 0) game.updateMusic();
    }
    if (this.mode !== 'play') {
      this.floating = false;
      return;
    }

    const { input } = game;
    if (this.stun > 0) {
      this.stun = Math.max(0, this.stun - dt);
      for (const a of ['jump', 'use'] as const) input.take(a);
      if (b.grounded) b.vel.multiplyScalar(Math.exp(-9 * dt));
      b.vel.y -= 45 * dt;
      game.world.move(b, dt);
      return;
    }
    let { wx, wz } = game.moveAxis();
    const mag = Math.hypot(wx, wz);
    // Right on screen is diagonal to the path, so holding it soon meets the near edge.
    // Turn the push along the edge: full speed onwards, never stuck or slowed.
    this.edgeT -= dt;
    if (b.wallZ) {
      this.edge = b.wallZ;
      this.edgeT = 0.1;
    }
    if (this.edgeT > 0 && wz * this.edge > 0 && Math.abs(wx) > 0.25 * mag) {
      wx = Math.sign(wx) * Math.min(mag, Math.abs(wx) * 1.5);
      wz = this.edge * 0.06; // just enough to stay in touch with it
    }

    // --- the hand button: into the pocket if on its cushion, or uses a kit if beside one. Otherwise it punches.
    if (input.take('use')) {
      if (b.grounded && (game.pocket.enter() || game.mending.useNear())) return;
      if (this.punchT < 0) this.swing(game);
      else this.again = true;
    }
    this.punching(dt, game);

    // --- horizontal movement, accelerating the velocity vector itself so the
    // stick feels the same in every direction
    const top = input.down('run') ? TUNE.run : TUNE.walk;
    const slow = (this.punchT >= 0 && b.grounded ? 0.35 : 1) * load;
    const tx = wx * top * slow;
    const tz = wz * top * slow;
    const cur = Math.hypot(b.vel.x, b.vel.z);
    let rate = mag > 0.05 ? (b.grounded ? TUNE.accel : TUNE.airAccel) : b.grounded ? TUNE.decel : 13;
    const opposing = mag > 0.05 && cur > 1 && b.vel.x * wx + b.vel.z * wz < -0.2 * cur * mag;
    if (opposing) rate = b.grounded ? TUNE.turn : TUNE.airAccel * 1.6;
    if (opposing && b.grounded && cur > 5) this.skid = 0.12;
    this.skid = Math.max(0, this.skid - dt);
    const dx = tx - b.vel.x;
    const dz = tz - b.vel.z;
    const dl = Math.hypot(dx, dz);
    if (dl > 0) {
      const st = Math.min(dl, rate * dt);
      b.vel.x += (dx / dl) * st;
      b.vel.z += (dz / dl) * st;
    }
    if (mag > 0.05 && this.punchT < 0) this.facing = Math.atan2(wx, wz);

    // --- jumping
    this.buffer = input.take('jump') ? TUNE.buffer : Math.max(0, this.buffer - dt);
    this.coyote = b.grounded ? TUNE.coyote : Math.max(0, this.coyote - dt);
    if (this.buffer > 0 && this.coyote > 0) {
      b.vel.y = TUNE.jump + TUNE.jumpRunBonus * Math.min(1, cur / TUNE.run) + (this.big ? TUNE.jumpStuffed : 0);
      this.buffer = this.coyote = 0;
      this.jumping = true;
      this.model.bounce(5);
      game.audio.fx('jump');
      game.fx.burst('puff', b.pos, 3, 1.3);
    }
    this.floating = this.form === 2 && !b.grounded && b.vel.y < 0.5 && input.down('jump');
    if (b.vel.y <= 0) this.jumping = this.springing = false;
    const g = b.vel.y > 0 ? (this.springing || (input.down('jump') && this.jumping) ? TUNE.gravUp : b.vel.y > 6 ? TUNE.gravCut : TUNE.gravDown) : TUNE.gravDown;
    b.vel.y = Math.max(-TUNE.maxFall, b.vel.y - g * dt);
    if (this.floating && b.vel.y < -TUNE.float) b.vel.y = Math.min(-TUNE.float, b.vel.y + 130 * dt);

    const wasAir = !b.grounded;
    const fallV = b.vel.y;
    game.world.move(b, dt);

    if (b.ceil) game.audio.fx('bump');
    if (!b.grounded) return;
    this.noteSafe(game);
    const on = b.ground?.ref;
    if (wasAir && fallV < -4 && on instanceof Entity && !on.spent && on.land(game)) {
      this.spring(input, 11);
    } else if (wasAir && fallV < -5) {
      this.model.bounce(fallV * 0.32);
      game.audio.fx('land', Math.min(1, -fallV / 22));
      game.fx.ring(b.pos, fallV < -14 ? 8 : 4);
    }
  }

  /** Starts a punch, turning towards whatever is within arm's reach. */
  private swing(game: Game) {
    this.punchT = 0;
    this.again = false;
    this.fist = this.fist ? 0 : 1;
    const it = game.inReach();
    if (it) {
      const at = it.aim(this.body.pos);
      this.facing = Math.atan2(at.x - this.body.pos.x, at.z - this.body.pos.z);
    }
    game.audio.fx('whoosh');
  }
  private punching(dt: number, game: Game) {
    if (this.punchT < 0) return;
    const was = this.punchT;
    this.punchT += dt;
    if (was < HIT && this.punchT >= HIT) game.punch();
    if (this.punchT < PUNCH) return;
    this.punchT = -1;
    if (this.again) this.swing(game);
  }

  private noteSafe(game: Game) {
    const { pos, ground } = this.body;
    // Nobody is put back on a knitting needle over a rip.
    if (ground?.ref === NEEDLE) return;
    const firm = (x: number) => game.world.floorBelow(x, pos.z, 0.1, pos.y + 0.2) > pos.y - 1.3;
    if (firm(pos.x - 0.95) && firm(pos.x + 0.95)) this.safe.copy(pos);
  }

  animate(dt: number, game: Game) {
    const b = this.body;
    const f = game.world.floorBelow(b.pos.x, b.pos.z, 0.12, b.pos.y + 0.1);
    this.lastFloor = Number.isFinite(f) ? f : this.lastFloor;
    const cam = -game.stage.yaw;
    const still = this.mode === 'play' && b.grounded && this.punchT < 0 && Math.hypot(b.vel.x, b.vel.z) < 0.4;
    this.idle = still ? this.idle + dt : 0;
    const pose: Pose = {
      speed: Math.hypot(b.vel.x, b.vel.z) / TUNE.walk,
      grounded: b.grounded,
      vy: b.vel.y,
      punch: this.punchT < 0 ? 0 : Math.max(0.01, this.punchT / PUNCH),
      fist: this.fist,
      skid: this.skid > 0,
      pull: this.mode === 'zip',
      push: this.pushing && b.grounded,
      climb: this.mode === 'climb' ? this.climbed : null,
      float: this.floating,
      tumble: this.stun > 0 ? 1 - this.stun / TUMBLE : 0,
      dangle: this.mode === 'rescue',
      act: this.mode === 'scene' ? this.act : null,
      facing: this.idle > 0.55 ? cam + 0.25 : this.facing,
      camYaw: cam,
      form: this.form,
      star: this.star,
      blink: this.invuln > 0 && this.stun <= 0 && this.mode === 'play',
    };
    this.model.update(dt, pose, b.pos, Number.isFinite(f) ? f : -50);
    if (this.star > 0 && Math.random() < 0.35) {
      const q = b.pos.clone();
      q.y += 0.6;
      game.fx.burst('spark', q, 1, 2);
    }
    return f;
  }
}
