import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Game } from '../game';
import { makeBody, type Body } from '../core/physics';
import { clamp, damp, lerp, smooth } from '../core/math';
import { yarnBallGeo, mesh } from '../art/geo';
import { C, fabric } from '../art/materials';
import { HALF, LEVEL, type ShellDef } from '../level/current';
import { Slope, slopeAt, SLOPES } from '../level/slopes';
import { Entity } from './entity';
import type { Trail } from './trail';

/** How it handles. Speeds in tiles a second. */
const ROLL = {
  /** How much of the hero's own speed is left while pushing: on the flat, and up a slope. */
  flat: 0.8,
  uphill: 0.56,
  gravity: 24,
  /** How soon it stops by itself: after a push, and while it is running on after a long way down. */
  drag: 2.4,
  coast: 0.7,
  top: 11,
  /** On a slope, how far to one side the hero may get, as a part of the reach, before it slips past: on a wide one, and on a strip. */
  slip: [0.56, 0.47],
  /** How much of the hero's steering it follows there. The rest takes the hero out from behind it. */
  follow: [0.6, 0.48],
  /** Steering within this angle of straight up counts as straight, and keeps the hero behind it. */
  steady: [0.36, 0.3],
  /** At rest it leaves this much room beside it, for the hero to get behind. */
  room: 0.95,
};
/** Rolling this far takes off about two thirds of the yarn that a stretch can take off. */
const LENGTH = 22;
const LAST_LENGTH = 45;
/** Height of the soft rolls that stop it. */
const EDGE = 0.38;

/** The stray yarn, from the outside in. The last colour is the colour of the hoop: now it fits. */
const layers = (hoop: number): [down: number, color: string, stray: string][] => [[1.3, C.teal, C.butter], [1.12, C.lilac, C.leaf], [hoop - 0.005, '#ee7f63', C.sky], [0, C.mustard, C.cream]];

/** Solids that belong to the hoop, for the ball to bounce off when it is too big. */
export const HOOP = { hoop: true };
/** The knitting needles across a rip. */
export const NEEDLE = { needle: true };

/**
 * The snail's shell, wound up in stray yarn. The hero pushes it by walking into it. It lays
 * its yarn wherever it goes and gets smaller, whichever way it rolls, and never bigger.
 */
export class Yarn extends Entity {
  /** `pos` is the point it rests on. */
  body: Body;
  r: number;
  vel = new THREE.Vector3();
  /**
   * 'away': not there yet. 'free': rolling. 'rail': running down the needles. 'pad': sitting on
   * the pad. 'fly': thrown up. 'caught': on its way back from somewhere it should not be. 'home': in a scene.
   */
  mode: 'away' | 'free' | 'rail' | 'pad' | 'fly' | 'caught' | 'home' = 'away';
  /** Running on by itself after a long way down. */
  coast = false;
  /** Slipping past the hero on a slope, for this much longer. */
  slip = 0;
  /** On its way up a slope. */
  private rising = false;
  /** Out of the hero's hands for this much longer. */
  private free = 0;
  /** Where on the slope it stops rolling back, for whoever has lost it here before. */
  private stop = -Infinity;
  /** How often it has slipped, and how often it had to be fetched back. For the playtest. */
  slips = 0;
  fetched = 0;
  thrown = false;
  /** Shell only: all the yarn is off. */
  figure = new THREE.Group();
  private def: ShellDef;
  private layers: ReturnType<typeof layers>;
  private far = 0;
  private skin: THREE.MeshPhysicalMaterial;
  private stray: THREE.Mesh;
  private squish = new THREE.Group();
  private sq = 0;
  private sqV = 0;
  private t = 0;
  private from = new THREE.Vector3();
  private to = new THREE.Vector3();
  private quiet = 0;
  private tick = 0;
  private grounded = true;

  constructor(private game: Game, private trail: Trail) {
    super();
    this.def = LEVEL.shell!;
    this.layers = layers(this.def.hoop.r);
    this.r = this.def.size;
    this.body = makeBody(this.def.start.x, 0, this.def.start.z, this.r, this.r * 2);
    this.skin = fabric('felt', this.color, { repeat: [3, 0.4], unique: true });
    this.stray = mesh(strayGeo, fabric('felt', this.layer[2], { repeat: [3, 0.4] }));
    this.figure.add(mesh(ballGeo, this.skin), this.stray);
    this.squish.add(this.figure);
    this.root.add(this.squish);
    this.root.visible = false;
    this.root.position.copy(this.body.pos);
    this.dress();
  }

  get layer() {
    return this.layers.find(([r]) => this.r > r)!;
  }
  get color() {
    return this.layer[1];
  }
  get fits() {
    return this.r < this.def.hoop.r;
  }

  /** Comes to rest where the level starts with it. */
  begin() {
    if (this.mode !== 'away') return;
    this.mode = 'free';
    this.body.pos.set(this.def.start.x, 0, this.def.start.z);
    this.wind(this.def.size, 0);
    this.trail.cut();
  }
  /** In the first scene it winds itself up instead: this big by now, and turning. */
  wind(r: number, turn: number) {
    const was = this.layer;
    this.r = r;
    if (this.layer !== was) this.dress();
    this.root.visible = true;
    this.figure.rotateOnWorldAxis(axis.set(0, 0, 1), turn);
  }

  /** A shove: it rolls a little way. */
  punch(game: Game, dx: number, dz: number) {
    this.sqV -= 6;
    game.audio.fx('boing');
    if (this.mode !== 'free') return;
    this.coast = false;
    this.vel.x += dx * 5;
    this.vel.z += dz * 5;
  }

  update(dt: number, game: Game) {
    this.t += dt;
    this.quiet = Math.max(0, this.quiet - dt);
    this.reach = this.mode === 'free' || this.mode === 'pad' ? this.r : 0;
    const { pos } = this.body;
    if (this.mode === 'free') this.roll(dt);
    else if (this.mode === 'rail') this.slide(dt);
    else if (this.mode === 'pad') {
      const [x, z] = this.def.launch.pad;
      const [px, pz] = [pos.x, pos.z];
      pos.x = damp(pos.x, x, 5, dt);
      pos.z = damp(pos.z, z, 5, dt);
      pos.y = damp(pos.y, 0.16, 5, dt);
      this.turn(pos.x - px, pos.z - pz);
      this.block(game);
    } else if (this.mode === 'fly' || this.mode === 'caught') this.soar(dt);
    this.body.half = this.r;
    this.body.height = this.r * 2;
  }

  // ------------------------------------------------------------------ rolling

  private roll(dt: number) {
    const { game, vel } = this;
    const { pos } = this.body;
    // Nowhere at all: fetched before it can touch the hero.
    if (!Number.isFinite(pos.x + pos.y + pos.z)) return this.fetch();
    this.slip = Math.max(0, this.slip - dt);
    const s = slopeAt(pos.x, pos.z);
    const on = s && pos.y < s.y(pos.x) + 0.4 ? s : undefined;
    this.free = Math.max(0, this.free - dt);
    const held = this.free ? '' : this.touch(dt, on);
    if (!held && this.grounded) {
      if (on) {
        const [ux, uz] = on.up(pos.x);
        // Somebody who only hopped, or let go for a moment, is still behind it: it leans back towards them.
        const caught = !this.slip && this.behind(on, ux, uz);
        if (this.rising && !caught) this.lose(on);
        if (caught) this.keepBehind(ux, uz, dt);
        const g = ROLL.gravity * Math.abs(on.grade) * (caught ? 0.12 : pos.x < this.stop ? 0 : 1 - on.ease * 0.6) * dt;
        vel.x -= ux * g;
        vel.z -= uz * g;
        const drag = Math.exp(-(this.coast ? 0.45 : caught ? 3 : pos.x < this.stop ? 6 : 1.05) * dt);
        vel.x *= drag;
        vel.z *= drag;
        // Slopes sag in the middle, so it runs down the middle.
        if (!this.slip) vel.z += ((on.mid(pos.x) - pos.z) * 9 - vel.z * 2.5) * dt;
        if (on.def.y1 < on.def.y0 && vel.x > 2) this.coast = true;
      } else {
        const drag = Math.exp(-(this.coast ? ROLL.coast : ROLL.drag) * dt);
        vel.x *= drag;
        vel.z *= drag;
        if (this.coast && Math.hypot(vel.x, vel.z) < 0.8) this.coast = false;
        if (!this.coast) this.giveRoom(dt);
      }
    }
    const speed = Math.hypot(vel.x, vel.z);
    if (speed > ROLL.top) vel.multiplyScalar(ROLL.top / speed);
    if (!held && !on && speed < 0.03) vel.x = vel.z = 0;

    const [x, z] = [pos.x, pos.z];
    pos.x += vel.x * dt;
    pos.z += vel.z * dt;
    this.walls();
    this.settle(dt);
    this.block(game);
    this.turn(pos.x - x, pos.z - z);
    this.bowl();

    // On to the needles, or the pad.
    for (const q of this.def.rails)
      if (pos.x > q.x0 - 0.02 && pos.x < q.x0 + 1 && Math.abs(pos.z - q.z) < 1.2 && Math.abs(pos.y - q.y0) < 0.6) {
        this.mode = 'rail';
        vel.x = Math.max(vel.x, 2);
        game.audio.fx('roll');
      }
    const [px, pz] = this.def.launch.pad;
    if (!this.thrown && pos.y < 0.5 && Math.hypot(pos.x - px, pos.z - pz) < 1.45) {
      this.mode = 'pad';
      vel.set(0, 0, 0);
      this.sqV -= 5;
      game.audio.fx('clack', 5);
    }
    // Nowhere it should be: it is fetched.
    if (pos.y < -2.2 || Math.abs(pos.z) > HALF + 0.4 || pos.x > LEVEL.end) this.fetch();
  }

  /**
   * The hero against the ball. On the flat it goes the way the stick points, more or less. On a
   * slope it only stays put while the hero is right behind it. 'push' and 'hold' keep it from rolling back.
   */
  private touch(dt: number, on: Slope | undefined): 'push' | 'hold' | '' {
    const { game, vel, r } = this;
    const { pos } = this.body;
    const p = game.player;
    const h = p.body;
    const need = this.reachOf(h);
    if (p.mode !== 'play' || !need) return '';
    let dx = pos.x - h.pos.x;
    let dz = pos.z - h.pos.z;
    let d = Math.hypot(dx, dz);
    if (d > need + 0.05) return '';
    if (d < 1e-3) [dx, dz, d] = [1e-3, 0, 1e-3];
    const [nx, nz] = [dx / d, dz / d];
    const over = Math.max(0, need - d);
    // Nobody can stand on it: they slide off.
    if (h.pos.y > pos.y + r * 1.2) {
      this.shift(-nx * Math.min(over, 6 * dt), -nz * Math.min(over, 6 * dt));
      return '';
    }
    this.coast = false;
    const { wx, wz } = game.moveAxis();
    const mag = Math.min(1, Math.hypot(wx, wz));
    const [sx, sz] = mag > 0.2 ? [wx / Math.hypot(wx, wz), wz / Math.hypot(wx, wz)] : [0, 0];

    if (on) {
      const [ux, uz] = on.up(pos.x);
      const [lx, lz] = [-uz, ux];
      const e = dx * lx + dz * lz;
      if (dx * ux + dz * uz > 0 && !this.slip) {
        const kind = on.strip ? 1 : 0;
        const { ease } = on;
        if (Math.abs(e) > (ROLL.slip[kind] + ease * 0.2) * need) {
          // Too far to one side: it slips past, and down it goes.
          this.slip = 1;
          this.slips++;
          if (this.rising) this.lose(on);
          vel.set(-ux * 1.5 + lx * Math.sign(e) * 2.4, 0, -uz * 1.5 + lz * Math.sign(e) * 2.4);
          game.audio.fx('whoosh');
          return '';
        }
        p.load = ROLL.uphill;
        p.pushing = true;
        const climb = sx * ux + sz * uz;
        if (climb > 0.3) {
          const along = h.vel.x * ux + h.vel.z * uz;
          const across = h.vel.x * lx + h.vel.z * lz;
          const side = across * ROLL.follow[kind] + e * 0.4;
          vel.x = ux * Math.max(0, along) + lx * side;
          vel.z = uz * Math.max(0, along) + lz * side;
          // Nearly straight is good enough: the hero stays right behind it.
          const off = Math.atan2(Math.abs(sx * lx + sz * lz), climb);
          const steady = 1 - smooth((off - ROLL.steady[kind] - ease * 0.4) / 0.2);
          const slide = (e * 1.8 - across * 0.8) * steady * dt;
          this.shift(lx * slide, lz * slide);
          this.nudge(nx, nz, Math.min(over, 5 * dt));
          this.rising ||= Math.abs(pos.x - on.def.x0) > 1.5;
          return 'push';
        }
        if (climb > -0.3) {
          vel.x = vel.z = 0;
          this.nudge(nx, nz, Math.min(over, 2 * dt));
          return 'hold';
        }
      }
    } else {
      const along = sx * nx + sz * nz;
      if (along > 0.12) {
        p.load = ROLL.flat;
        p.pushing = along > 0.4;
        const a = smooth((along - 0.12) / 0.5) * 0.82;
        const [ux, uz] = [sx * a + nx * (1 - a), sz * a + nz * (1 - a)];
        const v = (Math.hypot(h.vel.x, h.vel.z) * (0.3 + 0.7 * along)) / (Math.hypot(ux, uz) || 1);
        vel.x = ux * v;
        vel.z = uz * v;
        const e = (dz * sx - dx * sz) * 1.5 * along * dt;
        this.shift(-sz * e, sx * e);
        this.nudge(nx, nz, Math.min(over, 6 * dt));
        return 'push';
      }
    }
    // Rolling up against somebody who is not pushing: it stops there.
    const into = vel.x * nx + vel.z * nz;
    if (into < 0 && !this.slip) {
      vel.x -= nx * into * 1.15;
      vel.z -= nz * into * 1.15;
    }
    this.nudge(nx, nz, Math.min(over, 3 * dt));
    return '';
  }
  /** A hop while pushing: the hero does not sail over it, but comes down behind it again. */
  private keepBehind(ux: number, uz: number, dt: number) {
    const h = this.game.player.body;
    if (h.grounded || h.pos.y > this.body.pos.y + this.r * 4) return;
    const [dx, dz] = [this.body.pos.x - h.pos.x, this.body.pos.z - h.pos.z];
    const over = clamp(this.r * 0.97 + h.half - (dx * ux + dz * uz), 0, 0.1);
    const e = (dz * ux - dx * uz) * 2 * dt;
    this.shift(-ux * over - uz * e, -uz * over + ux * e);
  }
  /** It gets away from the hero and rolls back down: the first times all the way, later on not so far. */
  private lose(on: Slope) {
    this.rising = false;
    on.lost++;
    this.stop = on.ease && on.grade > 0 ? this.body.pos.x - 2.5 - (1 - on.ease) * 9 : -Infinity;
    if (on.lost % 2 === 0) this.game.tell('uphill', 4);
  }
  /** Whether the hero is close behind it on a slope, touching or not. */
  private behind(on: Slope, ux: number, uz: number) {
    const p = this.game.player;
    if (p.mode !== 'play') return false;
    const [dx, dz] = [this.body.pos.x - p.body.pos.x, this.body.pos.z - p.body.pos.z];
    const along = dx * ux + dz * uz;
    // In the middle of a hop nobody can steer all that well.
    const wide = ROLL.slip[on.strip ? 1 : 0] * (p.body.grounded ? 1 : 1.6);
    return along > 0 && along < this.r + 1.6 && Math.abs(dz * ux - dx * uz) < wide * (this.r + 0.33);
  }
  /** How near the hero can get to its middle, at the height they are. 0 = they are above or below it. */
  private reachOf(h: Body) {
    const c = this.body.pos.y + this.r;
    const dy = c - clamp(c, h.pos.y, h.pos.y + h.height);
    return Math.abs(dy) >= this.r * 0.98 ? 0 : Math.sqrt(this.r * this.r - dy * dy) * 0.97 + h.half * 0.95;
  }
  private nudge(nx: number, nz: number, by: number) {
    this.body.pos.x += nx * by;
    this.body.pos.z += nz * by;
  }
  /** Moves the hero over a little, unless something is in the way. */
  private shift(dx: number, dz: number) {
    const h = this.game.player.body;
    const free = () => {
      let ok = true;
      // Not even a hair into a wall: the physics would throw them out on the far side of it.
      const w = h.half - 1e-6;
      // Whatever is low enough to step on is no obstacle, unless they are in the air.
      this.game.world.query(h.pos.x - w, h.pos.x + w, h.pos.y + (h.grounded ? h.step : 1e-3), h.pos.y + h.height, h.pos.z - w, h.pos.z + w, () => {
        ok = false;
        return true;
      });
      return ok;
    };
    h.pos.x += dx;
    if (!free()) h.pos.x -= dx;
    h.pos.z += dz;
    if (!free()) h.pos.z -= dz;
  }
  /** Whatever the ball could not get out of the way of, the hero does. */
  private block(game: Game) {
    const p = game.player;
    const need = this.reachOf(p.body);
    if (p.mode !== 'play' || !need) return;
    const dx = this.body.pos.x - p.body.pos.x;
    const dz = this.body.pos.z - p.body.pos.z;
    const d = Math.hypot(dx, dz) || 1e-3;
    const over = Math.min(need - d, 0.1);
    if (over > 0.005) this.shift((-dx / d) * over, (-dz / d) * over);
  }

  /** At rest it rolls away from whatever is beside it, until the hero fits in between. */
  private giveRoom(dt: number) {
    const { pos } = this.body;
    const { vel, r } = this;
    const wide = r + ROLL.room;
    const away = (cx: number, cz: number) => {
      const [dx, dz] = [pos.x - cx, pos.z - cz];
      const d = Math.hypot(dx, dz);
      const short = wide - d;
      if (short <= 0.02 || d < 1e-3) return;
      vel.x += (dx / d) * short * 16 * dt;
      vel.z += (dz / d) * short * 16 * dt;
    };
    this.game.world.query(pos.x - wide, pos.x + wide, pos.y + 0.4, pos.y + 1.2, pos.z - wide, pos.z + wide, (s) => {
      if (!s.soft && !(s.ref instanceof Slope)) away(clamp(pos.x, s.x0, s.x1), clamp(pos.z, s.z0, s.z1));
    });
    for (const q of this.rolls()) away(q.x, q.z);
  }
  /** The nearest point of each soft roll at its height. */
  private *rolls() {
    const { pos } = this.body;
    for (const { a, b, y } of this.def.rolls) {
      const [vx, vz] = [b[0] - a[0], b[1] - a[1]];
      const t = clamp(((pos.x - a[0]) * vx + (pos.z - a[1]) * vz) / (vx * vx + vz * vz), 0, 1);
      if (Math.abs((typeof y === 'number' ? y : lerp(y[0], y[1], t)) - pos.y) < 1.1) yield { x: a[0] + vx * t, z: a[1] + vz * t };
    }
  }

  private walls() {
    const { pos } = this.body;
    const { vel, r, game } = this;
    const c = pos.y + r;
    const out = (dx: number, dz: number, d: number, need: number, hoop: boolean) => {
      const [nx, nz] = [dx / d, dz / d];
      pos.x += nx * (need - d);
      pos.z += nz * (need - d);
      const into = vel.x * nx + vel.z * nz;
      if (into >= 0) return;
      // Stuck in the hoop: it squashes, and springs back out.
      if (hoop && !this.fits && nx < -0.25 && into < -0.6) {
        vel.x = -2.6;
        vel.z *= 0.3;
        if (this.quiet) return;
        // Whoever is pushing gets a bump as well, which leaves room to get round it.
        this.quiet = 0.45;
        this.free = 0.4;
        this.coast = false;
        this.sqV -= 9;
        game.basket?.tight();
        return;
      }
      if (into < -2.2 && !this.quiet) {
        this.quiet = 0.3;
        game.audio.fx('bump');
        this.sqV -= 4;
      }
      vel.x -= nx * into * (into < -2.2 ? 1.35 : 1);
      vel.z -= nz * into * (into < -2.2 ? 1.35 : 1);
    };
    // Too big for the hoop: this far in, and no further, however hard it is pushed.
    const { hoop } = this.def;
    const snug = hoop.x - Math.max(0.25, Math.sqrt(Math.max(0, r * r - hoop.r * hoop.r)));
    if (!this.fits && pos.x > snug && pos.x < hoop.x + 0.25 && Math.abs(pos.z - hoop.z) < hoop.r) out(-1, 0, 1, 1 + pos.x - snug, true);
    game.world.query(pos.x - r, pos.x + r, pos.y + 0.12, pos.y + r * 2, pos.z - r, pos.z + r, (s) => {
      if (s.soft || s.ref instanceof Slope || s.y1 < pos.y + 0.36) return;
      const dy = c - clamp(c, s.y0, s.y1);
      if (Math.abs(dy) >= r) return;
      // The hoop is strict: a hair too big is too big, and what fits is not held up.
      const need = Math.sqrt(r * r - dy * dy) + (s.ref === HOOP ? (this.fits ? -0.04 : 0.03) : 0);
      let dx = pos.x - clamp(pos.x, s.x0, s.x1);
      let dz = pos.z - clamp(pos.z, s.z0, s.z1);
      let d = Math.hypot(dx, dz);
      if (d > need - 0.005) return;
      if (d < 1e-4) {
        // Its middle is inside: out by the nearest side.
        const side = Math.min(pos.x - s.x0, s.x1 - pos.x, pos.z - s.z0, s.z1 - pos.z);
        dx = side === pos.x - s.x0 ? -1 : side === s.x1 - pos.x ? 1 : 0;
        dz = dx ? 0 : side === pos.z - s.z0 ? -1 : 1;
        d = 1;
        pos.x += dx * side;
        pos.z += dz * side;
        return out(dx, dz, 1, 1 + need, s.ref === HOOP);
      }
      out(dx, dz, d, need, s.ref === HOOP);
    });
    const low = Math.sqrt(r * r - (r - EDGE) ** 2) + 0.05;
    for (const q of this.rolls()) {
      const [dx, dz] = [pos.x - q.x, pos.z - q.z];
      const d = Math.hypot(dx, dz);
      if (d < low && d > 1e-4) out(dx, dz, d, low, false);
    }
    // Over the hem at the top of a slope: it stays up.
    for (const q of SLOPES) {
      const hem = q.def.x1 + r * 0.7;
      if (q.grade < 0 || pos.x < q.def.x0 || pos.x > hem + 3) continue;
      if (!q.topped && pos.x > hem && Math.abs(pos.y - q.def.y1) < 0.1) {
        // And a bit further, so that there is room to get behind it.
        q.topped = this.coast = true;
        this.rising = false;
        vel.x = Math.max(vel.x, 3);
        this.free = 0.5;
        game.audio.fx('check');
        game.fx.burst('spark', pos.clone().setY(pos.y + r * 2), 10, 4);
      }
      if (q.topped && pos.x < hem) {
        pos.x = hem;
        vel.x = Math.max(0, vel.x);
      }
    }
    // The rolled edges of a strip.
    const s = slopeAt(pos.x, pos.z);
    if (s?.strip) {
      const most = Math.max(0, s.half - r * 0.86);
      const off = pos.z - s.mid(pos.x);
      if (Math.abs(off) > most) {
        pos.z = s.mid(pos.x) + Math.sign(off) * most;
        if (vel.z * off > 0) vel.z = 0;
      }
    }
    // Small enough at last: the hoop draws it in.
    if (this.fits && Math.abs(pos.x - hoop.x) < 1.7 && Math.abs(pos.z - hoop.z) < 1.3) pos.z += (hoop.z - pos.z) * 0.04;
  }

  /** Up and down: stays on slopes, falls off edges. */
  private settle(dt: number) {
    const { pos } = this.body;
    const s = slopeAt(pos.x, pos.z);
    let floor = this.game.world.floorBelow(pos.x, pos.z, 0.02, pos.y + 0.4, true);
    if (s && pos.y > s.y(pos.x) - 0.7) floor = s.y(pos.x);
    if (pos.y - floor < (this.grounded ? 0.35 : 0.01)) {
      if (this.vel.y < -5) {
        this.sqV += this.vel.y * 0.6;
        this.game.audio.fx('land', 0.8);
      }
      pos.y = floor;
      this.vel.y = 0;
      this.grounded = true;
      return;
    }
    this.grounded = false;
    this.vel.y -= 45 * dt;
    pos.y = Math.max(pos.y + this.vel.y * dt, floor);
  }

  /** Has rolled this far: turns, lays yarn, and gets smaller. */
  private turn(dx: number, dz: number) {
    const d = Math.hypot(dx, dz);
    if (d < 1e-6 || d > 1) return;
    const { pos } = this.body;
    this.figure.quaternion.premultiply(spin.setFromAxisAngle(axis.set(dz / d, 0, -dx / d), d / this.r));
    if (this.grounded || this.mode === 'rail') this.trail.lay(pos.x, pos.y + 0.075, pos.z, this.color);
    this.far = Math.max(this.far, pos.x);
    const { least } = this.def;
    const [, small] = [...least].reverse().find(([x]) => this.far >= x) ?? least[0];
    if (this.r > small) {
      const was = this.layer;
      this.r = small + (this.r - small) * Math.exp(-d / (small === least[least.length - 1][1] ? LAST_LENGTH : LENGTH));
      if (this.layer !== was) this.shed(was[1]);
    }
    this.tick += d;
    if (this.tick > this.r * 2) {
      this.tick = 0;
      this.game.audio.fx('step');
    }
  }
  /** One colour is used up, and the next one shows. */
  private shed(was: string) {
    this.dress();
    this.sqV += 5;
    const at = this.body.pos.clone().setY(this.body.pos.y + this.r);
    this.game.audio.fx(this.fits ? 'check' : 'pluck');
    this.game.fx.burst('scrap', at, 10, 5, [was, this.color]);
    if (this.fits) this.game.fx.burst('spark', at, 14, 5);
  }
  private dress() {
    this.skin.color.copy(fabric('felt', this.color, { repeat: [3, 0.4] }).color);
    this.skin.sheenColor.copy(fabric('felt', this.color, { repeat: [3, 0.4] }).sheenColor);
    this.stray.material = fabric('felt', this.layer[2], { repeat: [3, 0.4] });
  }

  /** Rolls Mopes over, which mends them, and moves cushions out of its way. */
  private bowl() {
    const { pos } = this.body;
    for (const e of this.game.enemies()) {
      const q = e.body.pos;
      const [dx, dz] = [q.x - pos.x, q.z - pos.z];
      const d = Math.hypot(dx, dz) || 1e-3;
      const over = this.r * 0.9 + e.body.half - d;
      if (over < 0 || Math.abs(q.y - pos.y) > this.r) continue;
      if (!e.done && Math.hypot(this.vel.x, this.vel.z) > 1.2) {
        e.stomp(this.game, pos.x, pos.z);
        this.game.audio.fx('clack', 7);
      } else if (!e.done) e.recoil(Math.sign(dx) || 1);
      const [x, z] = [q.x + (dx / d) * over, clamp(q.z + (dz / d) * over, -HALF + 0.5, HALF - 0.5)];
      if (this.game.world.floorBelow(x, z, 0.3, q.y + 0.3) > q.y - 0.5) q.set(x, q.y, z);
    }
  }

  // --------------------------------------------------------- by itself for a bit

  /** Down the knitting needles. */
  private slide(dt: number) {
    const { pos } = this.body;
    const { vel } = this;
    const q = this.def.rails.find((o) => pos.x >= o.x0 - 0.1 && pos.x < o.x1)!;
    vel.x = Math.min(9.5, vel.x + 16 * ((q.y0 - q.y1) / (q.x1 - q.x0)) * dt);
    const z = pos.z;
    const dx = vel.x * dt;
    pos.x += dx;
    pos.z = damp(pos.z, q.z, 4, dt);
    pos.y = q.y0 + (q.y1 - q.y0) * clamp((pos.x - q.x0) / (q.x1 - q.x0), 0, 1);
    this.turn(dx, pos.z - z);
    // Somebody balancing on the needles is swept along.
    this.block(this.game);
    if (pos.x < q.x1) return;
    this.mode = 'free';
    this.coast = true;
    this.grounded = true;
    vel.y = vel.z = 0;
  }

  /** Thrown up by the pad. */
  launch() {
    const [x, z] = this.def.launch.land;
    this.thrown = true;
    this.fling('fly', x, this.def.launch.top, z);
  }
  /** Back from a rip, or from anywhere else it should not be. */
  private fetch() {
    const x = Number.isFinite(this.body.pos.x) ? this.body.pos.x : 0;
    const [rx, rz, ry] = [...this.def.rests].reverse().find(([q]) => q <= x) ?? this.def.rests[0];
    if (!Number.isFinite(this.body.pos.x + this.body.pos.y + this.body.pos.z)) this.body.pos.set(rx, ry, rz);
    this.fetched++;
    this.game.audio.fx('rescue');
    this.fling('caught', rx, ry, rz);
  }
  private fling(mode: 'fly' | 'caught', x: number, y: number, z: number) {
    this.mode = mode;
    this.t = 0;
    this.from.copy(this.body.pos);
    this.to.set(x, y, z);
    this.vel.set(0, 0, 0);
    this.trail.cut();
    this.sqV += 8;
  }
  private soar(dt: number) {
    const { pos } = this.body;
    const { from, to } = this;
    const k = Math.min(1, this.t / (this.mode === 'fly' ? FLIGHT : 1));
    const peak = Math.max(from.y, to.y) + 3;
    // Up fast, over the edge, and down on to it.
    const up = 0.56;
    pos.y = k < up ? from.y + (peak - from.y) * (1 - (1 - k / up) ** 2) : peak - (peak - to.y) * ((k - up) / (1 - up)) ** 2;
    const s = smooth((k - 0.22) / 0.78);
    pos.x = lerp(from.x, to.x, s);
    pos.z = lerp(from.z, to.z, s);
    this.figure.rotateZ(-dt * 5);
    if (k < 1) return;
    const game = this.game;
    pos.copy(to);
    this.grounded = true;
    this.trail.cut();
    this.sqV -= 9;
    game.audio.fx('thud', 0.3);
    game.fx.ring(pos, 9);
    this.vel.set(this.mode === 'fly' ? 1.6 : 0, 0, 0);
    this.mode = 'free';
  }

  /** What is left when the yarn is all off is somebody else's to show. */
  bounce(v: number) {
    this.sqV += v;
  }

  animate(dt: number) {
    this.sqV += (-this.sq * 260 - this.sqV * 13) * dt;
    this.sq = clamp(this.sq + this.sqV * dt, -0.3, 0.3);
    const wide = 1 / Math.sqrt(1 + this.sq);
    // Sitting on the pad, it breathes: "go on".
    const eager = this.mode === 'pad' ? Math.sin(this.game.time * 5) * 0.025 : 0;
    this.root.position.copy(this.body.pos);
    this.squish.scale.set(this.r * wide, this.r * (1 + this.sq + eager), this.r * wide);
    this.squish.position.y = this.r * (1 + this.sq + eager);
  }
}
/** Seconds from the pad to the top. */
export const FLIGHT = 1.25;
const spin = new THREE.Quaternion();
const axis = new THREE.Vector3();
const ballGeo = yarnBallGeo(34, 21);
/** Two bands of loose strands in another colour, wound round the outside. */
const strayGeo = mergeGeometries(
  [[0.5, 0.3, 4], [-0.9, 1.5, 3]].flatMap(([a, b, n]) =>
    Array.from({ length: n }, (_, i) => {
      const h = (i - (n - 1) / 2) * 0.125;
      return new THREE.TorusGeometry(Math.sqrt(1 - h * h) * 0.985, 0.068, 6, 44).translate(0, 0, h).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(a, b, 0)));
    }),
  ),
)!;
