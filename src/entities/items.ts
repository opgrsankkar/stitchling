import * as THREE from 'three';
import type { Game } from '../game';
import { makeBody, overlap, type Solid } from '../core/physics';
import { approach } from '../core/math';
import type { PlantDef } from '../level/current';
import { button, coinGeo, coinHolesGeo, cottonGeo, cutout, heartShape, mesh, starShape } from '../art/geo';
import { C, fabric, metal, plastic, thread } from '../art/materials';
import { Entity } from './entity';

export type PowerKind = 'fluff' | 'bloom' | 'star' | 'heart';

function powerModel(kind: 'star' | 'heart'): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'star') {
    const s = mesh(cutout(starShape(0.42, 0.52), 0.14, 0.06), fabric('felt', C.butter, { tile: 0.9 }), 0, 0.45);
    g.add(s);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
      const q = mesh(new THREE.SphereGeometry(0.05, 10, 8), metal, Math.cos(a) * 0.25, 0.45 + Math.sin(a) * 0.25, 0.13);
      g.add(q);
    }
    g.add(mesh(new THREE.SphereGeometry(0.045, 8, 8), plastic(C.ink), -0.08, 0.47, 0.14), mesh(new THREE.SphereGeometry(0.045, 8, 8), plastic(C.ink), 0.08, 0.47, 0.14));
  } else {
    g.add(mesh(cutout(heartShape(0.42), 0.16, 0.06), fabric('knit', C.teal, { tile: 0.8 }), 0, 0.45));
    const b = button(C.white, 0.12, C.coral);
    b.position.set(0, 0.48, 0.15);
    b.rotation.x = Math.PI / 2;
    g.add(b);
  }
  return g;
}

/** A star or a heart: leaps out of a purse, hangs there to be seen, then flies to the hero. */
export class PowerUp extends Entity {
  body;
  private spin = new THREE.Group();
  private t = 0;
  private y0: number;

  constructor(public kind: 'star' | 'heart', x: number, y: number, z: number) {
    super();
    this.body = makeBody(x, y, z, 0.34, 0.75);
    this.y0 = y;
    this.spin.add(powerModel(kind));
    this.root.add(this.spin);
    this.root.position.copy(this.body.pos);
  }

  update(dt: number, game: Game) {
    const b = this.body;
    this.t += dt;
    if (this.t < UP) {
      const k = 1 - this.t / UP;
      b.pos.y = this.y0 + 1.5 * (1 - k * k);
      return;
    }
    // Ignores everything in between, and gets faster until it arrives.
    const to = game.player.body.pos.clone().sub(b.pos);
    to.y += 0.2;
    const step = (3 + (this.t - UP) * 9) * dt;
    b.pos.addScaledVector(to.normalize(), step);
    if (overlap(b, game.player.body, 0.05) && game.player.canCollect()) {
      this.alive = false;
      game.collectPower(this.kind, b.pos);
    }
  }

  animate(dt: number) {
    this.root.position.copy(this.body.pos);
    const wob = Math.sin(this.t * 9) * 0.06;
    this.spin.scale.set(1 - wob, 1 + wob, 1 - wob);
    if (this.kind === 'star') this.spin.rotation.y += dt * 5;
    else this.spin.rotation.y = -Math.PI / 4 + Math.sin(this.t * 4) * 0.25;
  }
}
/** Seconds a star or heart hangs over its purse. */
const UP = 0.7;

const fluffGeo = cottonGeo(4, 4);
/** Things that grow by the path and can simply be picked: cotton for stuffing, a flower to float with. */
export class Plant extends Entity {
  body;
  kind: PlantDef['kind'];
  private head = new THREE.Group();
  private leaves = new THREE.Group();
  private t = Math.random() * 6;
  private picked = false;
  private wob = 0;
  private wobV = 0;

  constructor(def: PlantDef) {
    super();
    this.kind = def.kind;
    const y = def.y ?? 0;
    this.body = makeBody(def.x, y, def.z, 0.42, 1.5);
    const stalk = fabric('felt', def.kind === 'fluff' ? '#8a9a4a' : C.leaf, { tile: 0.8 });
    const leaf = new THREE.SphereGeometry(0.34, 18, 12).scale(1, 0.16, 0.42).translate(0.3, 0, 0);
    for (let i = 0; i < 5; i++) {
      const l = mesh(leaf, fabric('felt', i % 2 ? C.leaf : C.moss, { tile: 0.8 }), 0, 0.1);
      l.rotation.set(0, i * 1.2566 + 0.4, 0.32, 'YXZ');
      this.leaves.add(l);
    }
    if (def.kind === 'fluff') {
      // Three bolls of cotton, each in its split brown cup.
      const wool = fabric('plush', C.white, { repeat: [2, 1], sheen: 1 });
      const husk = fabric('felt', C.bark, { tile: 0.8 });
      for (const [x, h, z, r] of [[0, 1.02, 0, 0.4], [-0.44, 0.62, 0.16, 0.27], [0.42, 0.7, 0.2, 0.29]]) {
        const from = new THREE.Vector3(0, 0.1, 0);
        const to = new THREE.Vector3(x, h - r * 0.7, z);
        this.leaves.add(mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(from, new THREE.Vector3(x * 0.3, h * 0.6, z * 0.3), to), 10, 0.045, 7), stalk));
        const boll = new THREE.Group();
        const w = mesh(fluffGeo, wool);
        w.scale.setScalar(r);
        w.rotation.y = x * 7;
        boll.add(w);
        for (let i = 0; i < 4; i++) {
          const a = i * HALF_PI + 0.4;
          const c = mesh(new THREE.SphereGeometry(r * 0.52, 12, 8).scale(1, 0.22, 0.5), husk, Math.cos(a) * r * 0.55, -r * 0.68, -Math.sin(a) * r * 0.55);
          c.rotation.set(0, a, 0.65, 'YXZ');
          boll.add(c);
        }
        boll.position.set(x, h, z);
        this.head.add(boll);
      }
    } else {
      this.leaves.add(mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.95, 8), stalk, 0, 0.5));
      const bloom = new THREE.Group();
      const petal = new THREE.SphereGeometry(0.3, 18, 12).scale(1.1, 0.3, 0.72);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const p = mesh(petal, fabric('felt', i % 2 ? C.coral : C.pink, { tile: 0.8 }), Math.cos(a) * 0.4, 0, -Math.sin(a) * 0.4);
        p.rotation.set(0, a, -0.14, 'YXZ');
        bloom.add(p);
      }
      const c = button(C.butter, 0.25, C.brick);
      c.position.y = 0.1;
      bloom.add(c);
      // Tipped towards the camera like a little satellite dish.
      bloom.rotation.set(0.42, -Math.PI / 4, 0, 'YXZ');
      bloom.position.y = 1.02;
      this.head.add(bloom);
    }
    this.root.add(this.leaves, this.head);
    this.root.position.set(def.x, y, def.z);
  }

  update(dt: number, game: Game) {
    this.t += dt;
    if (!overlap(this.body, game.player.body)) return;
    // Brushing past what is left of it makes the leaves shake.
    if (Math.hypot(game.player.body.vel.x, game.player.body.vel.z) > 1) this.wobV += dt * 40;
    if (this.picked || !game.player.canCollect()) return;
    this.picked = true;
    this.wobV = 8;
    const at = this.root.position.clone();
    at.y += 1;
    game.audio.fx('pluck');
    game.fx.burst('scrap', at, 5, 3, [C.leaf, C.moss]);
    game.collectPower(this.kind, at);
  }

  animate(dt: number) {
    this.wobV += (-this.wob * 210 - this.wobV * 7) * dt;
    this.wob += this.wobV * dt;
    this.head.visible = !this.picked;
    const sway = Math.sin(this.t * 1.9) * 0.05;
    this.root.rotation.z = sway + this.wob * 0.12;
    this.root.rotation.x = Math.sin(this.t * 1.4) * 0.03;
    // A soft swell every couple of seconds: "pick me".
    const k = 1 + Math.max(0, Math.sin(this.t * 2.6)) ** 6 * 0.12;
    this.head.scale.set(k, k, k);
  }
}
const HALF_PI = Math.PI / 2;

/** One of three hidden collectibles. */
export class GoldButton extends Entity {
  body;
  private t = 0;
  constructor(public index: number, x: number, y: number, z: number, taken: boolean) {
    super();
    this.body = makeBody(x, y - 0.6, z, 0.55, 1.2);
    const b = button(taken ? C.lilac : C.mustard, 0.62, C.white);
    b.rotation.x = Math.PI / 2;
    const s = mesh(cutout(starShape(0.3, 0.5), 0.05, 0.02), fabric('felt', taken ? C.white : C.berry, { tile: 0.8 }), 0, 0, 0.12);
    this.root.add(b, s);
    this.root.position.set(x, y, z);
  }
  update(dt: number, game: Game) {
    this.t += dt;
    if (overlap(this.body, game.player.body)) {
      this.alive = false;
      game.collectGold(this.index, this.root.position);
    }
  }
  animate(_dt: number, game: Game) {
    this.root.rotation.y = this.t * 1.8;
    this.root.position.y = this.body.pos.y + 0.6 + Math.sin(this.t * 2.2) * 0.12;
    if (Math.random() < 0.06) game.fx.burst('spark', this.root.position, 1, 1.4);
  }
}

const coinMat = plastic(C.mustard, 0.3);
const holeMat = new THREE.MeshStandardMaterial({ color: '#6a3c12', roughness: 1, side: THREE.DoubleSide });

/**
 * A button on the loose. Spilled by a bump, it hops about, waits to be picked up, then
 * fades. One from a purse (`keep`) never fades, and rolls to the hero by itself.
 */
export class LooseButton extends Entity {
  body;
  private t = 0;
  private coin = new THREE.Group();
  /** `drift` carries it the way the hero rolls, so it lands within reach. */
  constructor(at: THREE.Vector3, angle: number, drift: number, private keep = false) {
    super();
    this.body = makeBody(at.x, at.y, at.z, 0.18, 0.5);
    const out = keep ? 2.6 : 1.9;
    this.body.vel.set(Math.cos(angle) * out + drift, keep ? 11 : 9.5, Math.sin(angle) * out);
    this.coin.add(mesh(coinGeo, coinMat), mesh(coinHolesGeo, holeMat));
    this.coin.scale.setScalar(0.31);
    this.coin.position.y = 0.36;
    this.root.add(this.coin);
    this.root.position.copy(this.body.pos);
  }
  update(dt: number, game: Game) {
    const b = this.body;
    this.t += dt;
    const p = game.player;
    if (this.keep && this.t > 1.1 && p.canCollect()) {
      const to = p.body.pos.clone().sub(b.pos);
      if (to.length() < 7) {
        b.pos.addScaledVector(to.normalize(), (2 + (this.t - 1.1) * 8) * dt);
        b.vel.set(0, 0, 0);
      }
    } else {
      const falling = b.vel.y;
      b.vel.y -= 34 * dt;
      game.world.move(b, dt);
      if (b.grounded) {
        b.vel.y = falling < -3 ? -falling * 0.5 : 0;
        b.vel.x *= Math.exp(-5 * dt);
        b.vel.z *= Math.exp(-5 * dt);
      }
    }
    if (b.pos.y < -6 || (!this.keep && this.t > LOOSE_FOR)) this.alive = false;
    else if (this.t > (this.keep ? 0.35 : 0.7) && overlap(b, p.body, 0.3) && p.canCollect()) {
      this.alive = false;
      game.fx.burst('spark', b.pos, 4, 2.4);
      game.addButton();
    }
  }
  animate(dt: number) {
    this.root.position.copy(this.body.pos);
    this.coin.rotation.set(Math.PI / 2, this.coin.rotation.y + dt * 4, 0, 'YXZ');
    this.root.visible = this.keep || this.t < LOOSE_FOR - 2.5 || Math.sin(this.t * 22) > -0.3;
  }
}
/** Seconds spilled buttons stay around. */
const LOOSE_FOR = 12;

/** Halfway flag: a cheer for getting this far. Flips from grey to bright. */
export class HalfwayFlag extends Entity {
  body;
  private flag: THREE.Mesh;
  private on = 0;
  private lit = false;
  private solids: Solid[];
  constructor(x: number, z: number, game: Game) {
    super();
    // Tall and spanning the whole lane, so it cannot be missed.
    this.body = makeBody(x, 0, z, 0.5, 14);
    this.root.position.set(x, 0, z);
    // The spool it stands on, and the pole.
    this.solids = [game.world.box(x - 0.46, x + 0.46, 0, 0.78, z - 0.46, z + 0.46, 'prop'), game.world.box(x - 0.08, x + 0.08, 0.78, 3.3, z - 0.08, z + 0.08, 'prop')];
    const wood = fabric('wood', '#e6c290', { tile: 1 });
    this.root.add(mesh(new THREE.CylinderGeometry(0.5, 0.55, 0.16, 24), wood, 0, 0.08));
    this.root.add(mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.5, 24), fabric('rib', C.teal, { repeat: [3, 0.6] }), 0, 0.41));
    this.root.add(mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.12, 24), wood, 0, 0.72));
    this.root.add(mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.5, 8), metal, 0, 1.9));
    this.root.add(mesh(new THREE.SphereGeometry(0.13, 14, 12), plastic(C.coral), 0, 3.2));
    const s = new THREE.Shape();
    s.moveTo(0, 0); s.lineTo(1.25, -0.42); s.lineTo(0, -0.84); s.closePath();
    this.flag = mesh(cutout(s, 0.05, 0.02), fabric('felt', '#a79c92', { tile: 1, unique: true }), 0.04, 3.02);
    this.root.add(this.flag);
    this.root.add(mesh(new THREE.TorusGeometry(0.06, 0.02, 6, 12), thread(C.white), 0, 2.9));
  }
  update(_dt: number, game: Game) {
    const p = game.player.body.pos;
    if (!this.lit && p.x > this.body.pos.x - 0.9 && p.x < this.body.pos.x + 60 && Math.abs(p.z) < 12) {
      this.lit = true;
      game.reachHalfway(this.flag.getWorldPosition(new THREE.Vector3()));
      (this.flag.material as THREE.MeshPhysicalMaterial).color.copy(fabric('felt', C.coral, { tile: 1 }).color);
    }
  }
  animate(dt: number, game: Game) {
    this.on = approach(this.on, this.lit ? 1 : 0, dt * 2);
    this.flag.position.y = 1.9 + this.on * 1.12;
    this.flag.rotation.y = Math.PI / 4 + Math.sin(game.time * 3) * 0.16;
  }
  dispose(game: Game) {
    for (const s of this.solids) game.world.remove(s);
  }
}
