import * as THREE from 'three';
import type { Game } from '../game';
import { makeBody, type Solid } from '../core/physics';
import { clamp, damp } from '../core/math';
import { mesh } from '../art/geo';
import { C, fabric } from '../art/materials';
import { LEVEL } from '../level/current';
import { Entity } from './entity';
import { GoldButton } from './items';

const { x0, x1, z0, z1, gold } = LEVEL.ribbon ?? { x0: 0, x1: 1, z0: 0, z1: 1, gold: 0 };
const WIDE = z1 - z0;
const MID = (z0 + z1) / 2;
/** Radius of the full roll, and of the empty reel. */
const R0 = 0.72;
const R1 = 0.24;
const THICK = 0.07;
const TOP = 0.09;
/** Seconds of leaning on it before it gives way and rolls. */
const LEAN = 0.18;

/** Bands across the ribbon, as fractions of its width: [from, to, colour]. */
const BANDS: [number, number, string, 'weave' | 'rib'][] = [
  [0, 0.09, C.butter, 'rib'], [0.09, 0.34, '#e8584f', 'weave'], [0.34, 0.42, C.cream, 'weave'], [0.42, 0.58, '#e8584f', 'weave'], [0.58, 0.66, C.cream, 'weave'], [0.66, 0.91, '#e8584f', 'weave'], [0.91, 1, C.butter, 'rib'],
];
const SEGS = 90;

/** Height of the ribbon: up over the padded lips of a rip, and dipping a little between them. */
const lie = (x: number) => {
  let y = TOP;
  for (const p of LEVEL.pits) {
    if (x > p.x0 && x < p.x1) y -= Math.sin(((x - p.x0) / (p.x1 - p.x0)) * Math.PI) * 0.12;
    for (const lip of [p.x0, p.x1]) y += 0.1 * Math.exp(-(((x - lip) / 0.3) ** 2));
  }
  return y;
};
const along = (t: number) => x0 + (x1 - x0) * t;

/** Top and near side of one band, built end to end so that it can be drawn part way. */
function strip(a: number, b: number) {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const quad = (p: number[][], n: number[], w: number[][]) => {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      pos.push(...p[i]);
      nor.push(...n);
      uv.push(...w[i]);
    }
  };
  for (let i = 0; i < SEGS; i++) {
    const [p, q] = [along(i / SEGS), along((i + 1) / SEGS)];
    const [yp, yq] = [lie(p), lie(q)];
    quad([[p, yp, b], [q, yq, b], [q, yq, a], [p, yp, a]], [0, 1, 0], [[p, -b], [q, -b], [q, -a], [p, -a]]);
    if (b === z1) quad([[p, yp - THICK, b], [q, yq - THICK, b], [q, yq, b], [p, yp, b]], [0, 0, 1], [[p, 0], [q, 0], [q, THICK], [p, THICK]]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** Coiled end of the roll: a spiral of ribbon edge. */
function coil() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#f4c95c';
  c.fillRect(0, 0, 256, 256);
  c.strokeStyle = '#c98a2c';
  c.lineWidth = 6;
  c.beginPath();
  for (let a = 0; a < Math.PI * 2 * 6.5; a += 0.1) {
    const r = 24 + (a / (Math.PI * 2)) * 16;
    c.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
  }
  c.stroke();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 });
}

/**
 * A fat roll of ribbon standing at the edge of a rip. Punch it, or simply walk into
 * it, and it rolls away and lays itself across, with a surprise at the end.
 */
export class RibbonRoll extends Entity {
  body = makeBody(x0, 0, MID, R0, R0 * 2);
  /** 0 = rolled up, 1 = all the way out. */
  out = 0;
  rolling = false;
  private speed = 0;
  private push = 0;
  private solid: Solid;
  private floor: Solid;
  private roll = new THREE.Group();
  private strips: THREE.Mesh[] = [];
  private wob = 0;
  private wobV = 0;
  private spin = 0;

  constructor(game: Game) {
    super();
    this.reach = R0;
    this.solid = game.world.box(x0 - R0, x0 + R0, 0, R0 * 1.8, z0, z1, 'prop', this);
    // Indexed over its full length, then shortened to what has been laid so far.
    this.floor = game.world.box(x0, x1, -0.12, TOP, z0, z1, 'prop', this);
    this.floor.x1 = x0 + 0.01;
    for (const [a, b, color, kind] of BANDS) {
      const m = fabric(kind, color, { tile: 1.3 });
      this.strips.push(mesh(strip(z0 + WIDE * a, z0 + WIDE * b), m));
      const g = new THREE.CylinderGeometry(1, 1, WIDE * (b - a), 40, 1, true).rotateX(Math.PI / 2);
      this.roll.add(mesh(g, fabric(kind, color, { repeat: [4, (WIDE * (b - a)) / 1.3] }), 0, 0, -WIDE / 2 + WIDE * ((a + b) / 2)));
    }
    const face = coil();
    this.roll.add(mesh(new THREE.CircleGeometry(1, 40), face, 0, 0, WIDE / 2));
    this.roll.add(mesh(new THREE.CircleGeometry(1, 40).rotateY(Math.PI), face, 0, 0, -WIDE / 2));
    const hub = fabric('cardboard', C.kraft, { tile: 0.8 });
    this.roll.add(mesh(new THREE.TorusGeometry(0.22, 0.07, 10, 26), hub, 0, 0, WIDE / 2 + 0.005), mesh(new THREE.CircleGeometry(0.2, 24), new THREE.MeshBasicMaterial({ color: '#4a3326' }), 0, 0, WIDE / 2 + 0.01));
    this.root.add(this.roll, ...this.strips);
    this.animate(0);
  }

  get done() {
    return this.out >= 1;
  }
  private get at() {
    return along(this.out);
  }

  aim(p: THREE.Vector3) {
    return new THREE.Vector3(x0, 0, clamp(p.z, z0, z1));
  }
  punch(game: Game, dx: number) {
    if (this.rolling || this.done) return;
    // Only ever rolls forwards. From the other side it just wobbles.
    if (dx < 0 && game.player.body.pos.x > x0) {
      this.wobV += 6;
      return game.audio.fx('boing');
    }
    this.go(game, 6);
  }
  private go(game: Game, speed: number) {
    this.rolling = true;
    this.speed = speed;
    this.reach = 0;
    game.world.remove(this.solid);
    game.audio.fx('roll');
    game.fx.burst('puff', this.body.pos, 8, 3);
  }

  update(dt: number, game: Game) {
    if (this.done) return;
    if (!this.rolling) {
      const b = game.player.body;
      const lean = b.wallX > 0 && Math.abs(b.pos.x + b.half - (x0 - R0)) < 0.06 && b.pos.z > z0 - b.half && b.pos.z < z1 + b.half && b.pos.y < R0 * 1.8;
      this.push = lean ? this.push + dt : Math.max(0, this.push - dt * 2);
      if (this.push > LEAN) this.go(game, 4);
      return;
    }
    // Gathers speed, then runs out of puff just before the end.
    this.speed = Math.min(this.speed + 9 * dt, 9, 2.2 + (1 - this.out) * (x1 - x0) * 3.4);
    this.out = Math.min(1, this.out + (this.speed * dt) / (x1 - x0));
    this.spin -= (this.speed * dt) / this.radius;
    this.floor.x1 = Math.max(x0 + 0.01, this.at);
    this.body.pos.x = this.at;
    if (this.done) {
      const [x, y, z] = LEVEL.golds[gold];
      const p = new THREE.Vector3(x, y, z);
      game.fx.confetti(p);
      game.audio.fx('check');
      game.spawn(new GoldButton(gold, x, y, z, game.golds[gold]));
    }
  }

  private get radius() {
    return Math.sqrt(R0 * R0 + (R1 * R1 - R0 * R0) * this.out);
  }

  animate(dt: number) {
    const k = clamp(this.out, 0, 1);
    for (const s of this.strips) {
      s.visible = k > 0;
      const per = s.geometry.attributes.position.count / SEGS;
      s.geometry.setDrawRange(0, Math.ceil(k * SEGS) * per);
    }
    const r = this.radius;
    this.wobV += (-this.wob * 180 - this.wobV * 8) * dt;
    this.wob += this.wobV * dt;
    // Trembles while it is leant on; once empty the reel lies down flat out of the way.
    const lean = Math.min(1, this.push / LEAN) * 0.12;
    this.roll.position.set(this.at + lean, r + lie(this.at) * Math.min(1, k * 20), MID);
    this.roll.rotation.z = this.spin - lean + this.wob * 0.12;
    const s = this.done ? damp(this.roll.scale.x, 0, 14, dt) : r;
    this.roll.scale.set(Math.max(0.001, s), Math.max(0.001, s), 1);
    this.roll.visible = s > 0.02;
  }

  dispose(game: Game) {
    if (!this.rolling && !this.done) game.world.remove(this.solid);
    this.floor.x1 = x1;
    game.world.remove(this.floor);
  }
}
