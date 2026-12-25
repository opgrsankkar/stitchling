import * as THREE from 'three';
import type { Game } from '../game';
import { makeBody, overlap } from '../core/physics';
import { approach, damp, dampAngle, smooth } from '../core/math';
import { button, mesh, softBox, yarnBallGeo } from '../art/geo';
import { C, fabric, metal, plastic, thread } from '../art/materials';
import { Enemy } from './entity';

const mopeBody = (() => {
  const pts = [[0, 0.02], [0.3, 0.03], [0.41, 0.1], [0.43, 0.24], [0.37, 0.46], [0.27, 0.64], [0.13, 0.74], [0, 0.76]].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(20).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), 30);
})();
/** What it plumps into: a round scatter cushion, dimpled in the middle. */
const cushionBody = (() => {
  const pts = [[0, 0.02], [0.38, 0.03], [0.58, 0.13], [0.66, 0.28], [0.58, 0.44], [0.4, 0.54], [0.18, 0.55], [0, 0.5]].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(24).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), 34);
})();
const footGeo = new THREE.SphereGeometry(0.17, 14, 10).scale(1, 0.6, 1.35);
const browGeo = new THREE.CapsuleGeometry(0.035, 0.17, 4, 8).rotateZ(Math.PI / 2);
const mouthGeo = new THREE.TorusGeometry(0.1, 0.02, 6, 14, Math.PI);
const happyEyeGeo = new THREE.TorusGeometry(0.085, 0.024, 6, 14, Math.PI);
const seamGeo = new THREE.SphereGeometry(0.02, 6, 5).scale(0.8, 2.1, 0.8);
const PIN = 0.62;
const SKINS = [[C.plum, '#cfa2ec'], ['#8a4a63', '#ff9fbd'], ['#5a4a86', '#9fc3ff']] as const;

/** Safety pin, big enough to read as the problem. The arm swings about its coil. */
class SafetyPin {
  root = new THREE.Group();
  arm = new THREE.Group();
  private ow = new THREE.Group();
  constructor() {
    const bar = (len: number, r = 0.026) => mesh(new THREE.CapsuleGeometry(r, len, 4, 10).rotateZ(Math.PI / 2), metal, len / 2);
    const base = bar(PIN);
    base.position.y = 0.01;
    const coil = mesh(new THREE.TorusGeometry(0.06, 0.026, 8, 16), metal, -0.02, 0.05);
    const cap = mesh(softBox(0.15, 0.2, 0.13, 0.05, 3), plastic(C.butter, 0.3), PIN + 0.02, 0.07);
    this.arm.position.set(0, 0.09, 0);
    const tip = mesh(new THREE.ConeGeometry(0.03, 0.12, 8).rotateZ(-Math.PI / 2), plastic(C.coral, 0.3), PIN - 0.02);
    const shaft = bar(PIN - 0.08);
    this.arm.add(shaft, tip);
    // "Ow!" marks that flash with every poke.
    for (const [i, a] of [-0.55, 0, 0.55].entries()) {
      const m = mesh(new THREE.CapsuleGeometry(0.024, i === 1 ? 0.13 : 0.09, 3, 6), thread(C.coral), Math.sin(a) * 0.27, Math.cos(a) * 0.27);
      m.rotation.z = -a;
      m.castShadow = false;
      this.ow.add(m);
    }
    this.ow.position.set(PIN * 0.72, 0.42, 0);
    this.root.add(base, coil, cap, this.arm, this.ow);
    this.root.position.set(-PIN / 2, 0.75, 0);
  }
  /** `open` 0 = clasped, 1 = sprung. `poke` 0..1 jabs downwards. */
  set(open: number, poke: number) {
    this.arm.rotation.z = open * (0.95 - poke * 0.62);
    this.ow.visible = open > 0.5 && poke > 0.15;
    this.ow.scale.setScalar(0.6 + poke * 0.7);
  }
}

/**
 * A grumpy lump of felt. Its safety pin has popped open and keeps poking it. A bop
 * snaps the pin shut, and it plumps up into a happy cushion that stays put. A punch
 * only sends it rolling back, dizzy for a moment: a good time to bop it.
 */
export class Mope extends Enemy {
  body;
  name = 'mope';
  /** Seconds since the pin was shut; -1 while still grumpy. */
  age = -1;
  reach = 0.42;
  /** Seconds of dizziness left after a punch. Harmless meanwhile. */
  dizzy = 0;
  private model = new THREE.Group();
  private lump = new THREE.Group();
  private cushion = new THREE.Group();
  private face = new THREE.Group();
  private cross = new THREE.Group();
  private glad = new THREE.Group();
  private mouth: THREE.Mesh;
  private brows: THREE.Mesh[] = [];
  private feet: THREE.Mesh[] = [];
  private pin = new SafetyPin();
  private dir = -1;
  private t = Math.random() * 6;
  private turn = -Math.PI / 2;
  private sq = 0;
  private sqV = 0;

  constructor(x: number, y: number, z: number, tint = 0) {
    super();
    this.body = makeBody(x, y, z, 0.36, 0.72);
    const [dull, bright] = SKINS[tint % 3];
    this.lump.add(mesh(mopeBody, fabric('felt', dull, { repeat: [1.4, 0.5] })));
    this.cushion.add(mesh(cushionBody, fabric('felt', bright, { repeat: [2, 0.8], pattern: 'dots', ink: 1.22 })));
    this.cushion.add(mesh(new THREE.TorusGeometry(0.655, 0.045, 8, 36).rotateX(Math.PI / 2), fabric('felt', C.white, { repeat: [5, 0.3] }), 0, 0.285));
    this.cushion.visible = false;

    const ink = thread(C.ink);
    for (const [sx, r, col] of [[-0.13, 0.1, C.white], [0.13, 0.125, C.butter]] as const) {
      const b = button(col, r);
      b.position.set(sx, 0.48, 0.315);
      b.rotation.x = Math.PI / 2 - 0.42;
      this.cross.add(b, mesh(new THREE.SphereGeometry(0.036, 8, 8), plastic(C.ink), sx, 0.482, 0.355));
      const brow = mesh(browGeo, fabric('felt', C.ink, { tile: 0.7 }), sx, 0.62, 0.285);
      this.brows.push(brow);
      this.cross.add(brow);
      const happy = mesh(happyEyeGeo, ink, sx * 1.35, 0.44, 0.36);
      const cheek = mesh(new THREE.SphereGeometry(0.075, 12, 8).scale(1, 0.7, 0.4), fabric('felt', C.pink, { tile: 0.6 }), sx * 2.35, 0.34, 0.3);
      cheek.rotation.y = Math.sign(sx) * 0.6;
      this.glad.add(happy, cheek);
    }
    this.mouth = mesh(mouthGeo, ink, 0, 0.23, 0.425);
    this.glad.visible = false;
    this.face.add(this.cross, this.glad, this.mouth);
    for (let i = 0; i < 5; i++) {
      const s = mesh(seamGeo, thread(C.lilac), 0, 0.75 - i * 0.028 * i, -0.06 - i * 0.075);
      s.rotation.x = 1.2 - i * 0.2;
      this.lump.add(s);
    }
    for (const s of [-1, 1]) {
      const f = mesh(footGeo, fabric('felt', C.mustard, { repeat: [0.6, 0.3] }), s * 0.18, 0.09, 0.07);
      this.feet.push(f);
      this.lump.add(f);
    }
    this.model.add(this.lump, this.cushion, this.face, this.pin.root);
    this.root.add(this.model);
    this.root.position.copy(this.body.pos);
  }

  update(dt: number, game: Game) {
    const b = this.body;
    b.vel.y = Math.max(-20, b.vel.y - 45 * dt);
    if (this.done) {
      this.age += dt;
      b.vel.x = b.vel.z = 0;
      game.world.move(b, dt);
      if (b.pos.y < -12) this.alive = false;
      return;
    }
    if (this.dizzy > 0) {
      this.dizzy -= dt;
      b.vel.x *= Math.exp(-4.2 * dt);
      b.vel.z *= Math.exp(-4.2 * dt);
      // Never rolls into a rip.
      if (b.grounded && !Number.isFinite(game.world.floorBelow(b.pos.x + Math.sign(b.vel.x) * 0.6, b.pos.z, 0.1, b.pos.y + 0.1))) b.vel.x = 0;
      game.world.move(b, dt);
      if (this.dizzy > 0.2 && Math.random() < dt * 9) game.fx.burst('spark', this.root.position.clone().setY(b.pos.y + 1.05), 1, 0.8);
      return;
    }
    const p = game.player.body.pos;
    b.vel.x = this.dir * 1.75;
    const dz = p.z - b.pos.z;
    const near = Math.abs(p.x - b.pos.x) < 9;
    b.vel.z = approach(b.vel.z, near ? THREE.MathUtils.clamp(dz * 0.9, -0.75, 0.75) : 0, dt * 3);
    game.world.move(b, dt);
    if (b.wallX) this.dir = -b.wallX;
    // Turns back at a rip: nobody is lost down there.
    if (b.grounded && !Number.isFinite(game.world.floorBelow(b.pos.x + this.dir * 0.6, b.pos.z, 0.1, b.pos.y + 0.1))) this.dir = -this.dir;
    for (const o of game.enemies()) {
      if (o === this || !o.active || !(o instanceof Mope) || !overlap(b, o.body, o.done ? 0.2 : 0)) continue;
      this.dir = Math.sign(b.pos.x - o.body.pos.x) || 1;
    }
    if (b.pos.y < -12) this.alive = false;
  }

  recoil(dir: number) {
    this.dir = dir < 0 ? -1 : 1;
  }

  /** Snaps the pin shut. However it happens, the Mope is helped, never hurt. */
  mend(game: Game) {
    if (this.done) return;
    this.done = true;
    this.active = true;
    this.age = 0;
    this.sqV = -9;
    this.body.height = 0.55;
    const at = this.body.pos.clone();
    at.y += 0.8;
    game.audio.fx('click');
    game.fx.burst('spark', at, 9, 4.5);
    game.fx.hearts(at, 4);
  }
  stomp(game: Game) {
    this.mend(game);
  }
  knock(game: Game) {
    this.mend(game);
    this.body.vel.y = 8;
  }
  harmful() {
    return !this.done && this.dizzy <= 0;
  }
  punch(game: Game, dx: number, dz: number) {
    if (this.done) return this.boing(game);
    this.active = true;
    this.dizzy = 1.9;
    this.sqV = -8;
    this.body.vel.set(dx * 8, 4.5, dz * 5);
    this.dir = dx < 0 ? -1 : 1;
    game.audio.fx('kick');
  }
  /** Something landed on the cushion. */
  boing(game: Game) {
    this.sqV = -13;
    game.audio.fx('boing');
    game.fx.ring(this.body.pos, 5);
  }

  animate(dt: number, game: Game) {
    this.t += dt * (this.active ? 1 : 0.35);
    this.root.position.copy(this.body.pos);
    this.sqV += (-this.sq * 380 - this.sqV * 13) * dt;
    this.sq = Math.max(-0.45, Math.min(0.5, this.sq + this.sqV * dt));
    const wide = 1 / Math.sqrt(1 + this.sq);

    if (this.done) {
      // Click first (0.12 s), then the frown turns over, then it plumps.
      const shut = smooth(this.age / 0.1);
      const flip = smooth((this.age - 0.1) / 0.22);
      const plump = smooth((this.age - 0.16) / 0.26);
      this.pin.set(1 - shut, 0);
      this.pin.root.position.y = 0.75 - plump * 0.24;
      this.lump.visible = plump < 0.5;
      this.cushion.visible = !this.lump.visible;
      const grow = 1 + plump * 0.35;
      this.lump.scale.set(grow, 1 - plump * 0.4, grow);
      this.cushion.scale.setScalar(0.72 + plump * 0.28);
      this.cross.visible = flip < 0.5;
      this.glad.visible = !this.cross.visible;
      this.brows.forEach((w, i) => { w.rotation.z = (i ? 1 : -1) * 0.5 * (1 - 2 * flip); w.position.y = 0.62 + flip * 0.1; });
      this.mouth.rotation.z = flip * Math.PI;
      this.mouth.scale.setScalar(1 + flip * 0.35);
      this.mouth.position.set(0, 0.23 + flip * 0.09, 0.425 - flip * 0.03);
      // The face slides forward on to the plump front and tips up towards the camera.
      this.face.position.set(0, -0.06 * plump, 0.2 * plump);
      this.face.rotation.x = -0.2 * plump;
      const breathe = Math.sin(this.t * 2.4) * 0.02;
      this.model.scale.set(wide, 1 + this.sq + breathe, wide);
      this.model.rotation.z = damp(this.model.rotation.z, 0, 14, dt);
      this.turn = dampAngle(this.turn, -game.stage.yaw, 11, dt);
      this.model.rotation.y = this.turn;
      return;
    }

    if (this.dizzy > 0) {
      // Head going round and round, like a spinning top running out of puff.
      const a = this.t * 13;
      const k = Math.min(1, this.dizzy) * 0.2;
      this.pin.set(1, 0);
      this.model.rotation.z = Math.sin(a) * k;
      this.model.rotation.x = Math.cos(a) * k;
      this.model.scale.set(wide, 1 + this.sq, wide);
      this.brows.forEach((w, i) => (w.rotation.z = (i ? 1 : -1) * -0.35));
      this.feet.forEach((f) => (f.position.y = 0.09));
      this.turn = dampAngle(this.turn, -game.stage.yaw, 9, dt);
      this.model.rotation.y = this.turn;
      return;
    }
    this.model.rotation.x = 0;

    // Every so often the pin jabs and it winces.
    const beat = (this.t * 0.75) % 1;
    const poke = beat < 0.2 ? Math.sin((beat / 0.2) * Math.PI) : 0;
    this.pin.set(1, poke);
    const s = Math.sin(this.t * 9);
    this.model.rotation.z = s * 0.11;
    this.model.scale.set(1 + poke * 0.06, (1 + Math.abs(s) * 0.07) * (1 - poke * 0.13), 1 + poke * 0.06);
    this.brows.forEach((w, i) => (w.rotation.z = (i ? 1 : -1) * (0.5 + poke * 0.25)));
    this.feet.forEach((f, i) => {
      const k = Math.sin(this.t * 9 + (i ? Math.PI : 0));
      f.position.y = 0.09 + Math.max(0, k) * 0.12;
      f.position.z = 0.07 + Math.cos(this.t * 9 + (i ? Math.PI : 0)) * 0.09;
    });
    // Lean the face a little towards the camera so the expression reads.
    this.turn = dampAngle(this.turn, this.dir < 0 ? -Math.PI / 2 + 0.5 : Math.PI / 2 - 0.9, 9, dt);
    this.model.rotation.y = this.turn;
  }
}

const shellGeo = yarnBallGeo();
/**
 * A snail with a ball of yarn for a shell. Not in level 1: it comes back in level 3
 * with the yarn-ball mechanic, so this is still its old bowling behaviour.
 */
export class Yarnail extends Enemy {
  body;
  name = 'yarnail';
  reach = 0.5;
  mode: 'walk' | 'ball' | 'roll' = 'walk';
  private snail = new THREE.Group();
  private ball: THREE.Mesh;
  private dir = -1;
  private t = 0;
  private grace = 0;
  private wake = 0;
  private turn = -Math.PI / 2;

  constructor(x: number, y: number, z: number) {
    super();
    this.body = makeBody(x, y, z, 0.42, 0.95);
    const skin = fabric('felt', C.mint, { repeat: [1, 0.6] });
    const foot = mesh(new THREE.CapsuleGeometry(0.2, 0.75, 6, 16).rotateX(Math.PI / 2).scale(1.15, 0.75, 1), skin, 0, 0.16, 0.1);
    const neck = mesh(new THREE.CapsuleGeometry(0.17, 0.32, 6, 14), skin, 0, 0.42, 0.55);
    neck.rotation.x = 0.3;
    this.snail.add(foot, neck);
    for (const s of [-1, 1]) {
      const stalk = mesh(new THREE.CapsuleGeometry(0.035, 0.24, 4, 8), skin, s * 0.1, 0.76, 0.62);
      stalk.rotation.z = -s * 0.25;
      const eye = button(C.white, 0.1);
      eye.position.set(s * 0.14, 0.93, 0.66);
      eye.rotation.x = Math.PI / 2;
      const pup = mesh(new THREE.SphereGeometry(0.035, 8, 8), plastic(C.ink), s * 0.14, 0.93, 0.7);
      this.snail.add(stalk, eye, pup);
    }
    this.snail.add(mesh(new THREE.TorusGeometry(0.07, 0.014, 6, 10, Math.PI).rotateX(Math.PI), thread(C.ink), 0, 0.5, 0.735));
    this.ball = mesh(shellGeo, fabric('felt', C.pink, { repeat: [3, 0.4] }), 0, 0.5, -0.12);
    this.ball.scale.setScalar(0.45);
    this.root.add(this.snail, this.ball);
    this.root.position.copy(this.body.pos);
  }

  harmful() {
    return !this.done && this.mode !== 'ball' && this.grace <= 0;
  }

  update(dt: number, game: Game) {
    const b = this.body;
    this.grace = Math.max(0, this.grace - dt);
    b.vel.y = Math.max(-20, b.vel.y - 45 * dt);
    if (this.done) {
      b.pos.addScaledVector(b.vel, dt);
      if (b.pos.y < -12) this.alive = false;
      return;
    }
    const p = game.player.body.pos;
    if (this.mode === 'walk') {
      b.vel.x = this.dir * 1.6;
      b.vel.z = approach(b.vel.z, THREE.MathUtils.clamp((p.z - b.pos.z) * 0.7, -0.6, 0.6), dt * 3);
    } else if (this.mode === 'ball') {
      b.vel.x = b.vel.z = 0;
      this.wake -= dt;
      if (this.wake <= 0) {
        this.mode = 'walk';
        this.grace = 0.4;
      }
    } else {
      b.vel.x = this.dir * 11;
      b.vel.z *= Math.exp(-1.5 * dt);
    }
    game.world.move(b, dt);
    if (b.wallX) {
      this.dir = -b.wallX;
      if (this.mode === 'roll') {
        game.audio.fx('bump');
        this.grace = 0;
      }
    }
    if (this.mode === 'roll') {
      for (const o of game.enemies()) {
        if (o !== this && !o.done && overlap(b, o.body, 0.1)) {
          o.knock(game, this.dir);
        }
      }
      if (Math.abs(b.pos.x - p.x) > 45) this.alive = false;
    }
    if (b.pos.y < -12) this.alive = false;
  }

  recoil(dir: number) {
    this.dir = dir < 0 ? -1 : 1;
  }

  /** Player walked into the resting ball. */
  kick(game: Game, fromX: number, fromZ: number) {
    this.mode = 'roll';
    this.dir = this.body.pos.x >= fromX ? 1 : -1;
    this.body.vel.z = (this.body.pos.z - fromZ) * 2.4;
    this.grace = 0.28;
    game.audio.fx('kick');
  }
  stomp(game: Game, fromX: number, fromZ: number) {
    if (this.mode === 'ball') return this.kick(game, fromX, fromZ);
    this.mode = 'ball';
    this.wake = 7;
    this.grace = 0.15;
    game.audio.fx('stomp');
    game.fx.burst('puff', this.body.pos, 5, 2);
  }
  punch(game: Game, dx: number, dz: number) {
    this.stomp(game, this.body.pos.x - dx, this.body.pos.z - dz);
  }
  knock(game: Game, dir: number) {
    if (this.done) return;
    this.done = true;
    this.body.vel.set(dir * 4, 13, 1.5);
    game.audio.fx('kick');
  }

  animate(dt: number) {
    this.t += dt;
    this.root.position.copy(this.body.pos);
    if (this.done) {
      this.root.rotation.z += dt * 9;
      return;
    }
    const out = this.mode === 'walk';
    const s = this.snail.scale.x + ((out ? 1 : 0.001) - this.snail.scale.x) * Math.min(1, dt * 14);
    this.snail.scale.setScalar(s);
    this.snail.visible = s > 0.02;
    this.turn = dampAngle(this.turn, this.dir < 0 ? -Math.PI / 2 + 0.4 : Math.PI / 2 - 0.3, 8, dt);
    this.root.rotation.y = this.mode === 'roll' ? 0 : this.turn;
    if (out) {
      this.snail.scale.z = s * (1 + Math.sin(this.t * 6) * 0.09);
      this.ball.position.set(0, 0.52 + Math.sin(this.t * 6) * 0.03, -0.12);
      this.ball.rotation.set(0, 0, 0);
    } else {
      this.ball.position.set(0, 0.45, 0);
      if (this.mode === 'roll') this.ball.rotation.z -= this.dir * dt * 22;
      else if (this.wake < 1.6) this.ball.position.x = Math.sin(this.t * 40) * 0.04;
    }
  }
}
