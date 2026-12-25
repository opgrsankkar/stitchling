import * as THREE from 'three';
import type { Game } from '../game';
import { makeBody, type Solid } from '../core/physics';
import { clamp } from '../core/math';
import { cutout, mesh, softBox, starShape, Stitcher } from '../art/geo';
import { fabric } from '../art/materials';
import { HALF, type BiscuitDef, type RowDef } from '../level/current';
import { LooseButton } from './items';
import { Toppler } from './toppler';

const RIGHT = Math.PI / 2;
/** How hard they fall. Tall ones take longer. */
const PULL = 62;
/** Radians short of lying still at which one can be stood on. */
const DOWN = 0.22;
/** Width of the thin steps that a fallen biscuit is made of, and how high the hero can walk up. */
const SLICE = 0.25;
export const CRUMBS = ['#d99a55', '#e2aa62', '#c4813f', '#fff0cf'];

/** Big ones are a little thicker, but never too thick to walk on to. */
const thick = (h: number) => Math.min(0.6, 0.3 + 0.055 * h);

/** A custard cream standing on end. Origin at the foot of its right face. */
function model(h: number, d: number, t: number, i: number) {
  const g = new THREE.Group();
  const dough = fabric('felt', i % 2 ? '#d99a55' : '#e2aa62', { tile: 1.6, ink: 1.2 });
  const a = t * 0.36;
  for (const s of [-1, 1]) g.add(mesh(softBox(a, h, d, 0.08, 3), dough, -t / 2 + (s * (t - a)) / 2, h / 2));
  g.add(mesh(softBox(t * 0.4, h - 0.16, d - 0.16, 0.05, 2), fabric('plush', '#fff0cf', { tile: 1 }), -t / 2, h / 2));
  const st = new Stitcher();
  const star = cutout(starShape(Math.min(h, d) * 0.24, 0.55), 0.05, 0.03);
  for (const s of [-1, 1]) {
    const x = -t / 2 + s * (t / 2 + 0.008);
    const e = 0.2;
    const rim = [[e, -d / 2 + e], [h - e, -d / 2 + e], [h - e, d / 2 - e], [e, d / 2 - e]].map(([y, z]) => new THREE.Vector3(x, y, z));
    rim.forEach((p, k) => st.line('#a8682f', p, rim[(k + 1) % 4], new THREE.Vector3(s, 0, 0), 0.17, 0.11, 0.034));
    const q = mesh(star, fabric('felt', '#c4813f', { tile: 1 }), x, h / 2);
    q.rotation.y = s * RIGHT;
    g.add(q);
  }
  st.build(g);
  return g;
}

/**
 * A giant biscuit standing on end. Punch it, lean on it or land on it, and over it goes,
 * taking the rest of its row with it. Fallen ones stay down for good, and can be walked on.
 * A row only ever falls one way, so it always does its job, and so does one that makes a
 * ramp. Any other biscuit on its own falls whichever way it is pushed.
 */
export class Biscuit extends Toppler {
  body;
  readonly h: number;
  readonly t: number;
  /** What it stands on. */
  readonly y: number;
  /** Foot of its right face, and the edges of its width. */
  readonly x: number;
  readonly z0: number;
  readonly z1: number;
  /** Angle it has fallen through, and its angle once the whole row is down. */
  angle = 0;
  rest = RIGHT;
  private dir = 1;
  private speed = 0;
  private struck = false;
  private solid: Solid | null;
  private slices: Solid[] = [];
  /** As far as it can fall: flat, or against the edge it is meant for. */
  private most = RIGHT;
  private figure: THREE.Group;

  constructor(def: BiscuitDef, private row: Biscuit[], private i: number, private onto: [number, number] | undefined, seed: number, game: Game) {
    super();
    this.h = def.h;
    this.t = thick(def.h);
    this.x = def.x;
    this.y = def.y ?? 0;
    if (onto) this.most = Math.atan2(onto[0] - this.x, onto[1] - this.y);
    this.z1 = def.z ?? HALF - 0.02;
    this.z0 = this.z1 - def.d;
    this.body = makeBody(this.x - this.t / 2, this.y, (this.z0 + this.z1) / 2, 0.3, def.h);
    this.reach = 0.05;
    this.solid = game.world.box(this.x - this.t, this.x, this.y, this.y + this.h, this.z0, this.z1, 'prop', this);
    this.figure = model(this.h, def.d, this.t, seed);
    this.root.add(this.figure);
    this.root.position.set(this.x, this.y, this.body.pos.z);
  }

  private get next(): Biscuit | undefined {
    return this.row[this.i + 1];
  }
  /** Foot of the face it falls on. */
  private get hinge() {
    return this.dir > 0 ? this.x : this.x - this.t;
  }

  aim(p: THREE.Vector3) {
    return new THREE.Vector3(clamp(p.x, this.x - this.t, this.x), 0, clamp(p.z, this.z0, this.z1));
  }
  punch(game: Game, dx: number) {
    this.shove(game, dx < -0.6 ? -1 : 1, 1.5);
  }
  land(game: Game) {
    this.shove(game, 1, 1.2);
    return true;
  }
  protected shove(game: Game, dir: number, speed: number) {
    if (this.tipped) return;
    // A ramp goes the right way however it is pushed. A row pushed from the wrong end only rocks.
    if (this.onto) dir = 1;
    if (dir < 0 && this.row.length > 1) {
      this.wobV -= 5;
      return game.audio.fx('boing');
    }
    this.dir = dir;
    this.tip(game, speed);
  }

  /** Off it goes. */
  private tip(game: Game, speed: number) {
    this.tipped = true;
    this.reach = 0;
    this.speed = speed;
    this.wob = this.wobV = 0;
    if (this.dir < 0) {
      this.root.position.x = this.hinge;
      this.figure.position.x = this.t;
    }
    game.toppling(this.hinge + this.dir * this.h * 0.6, Math.max(...this.row.map((o) => o.h)));
  }

  /** How far it can fall before it meets another one in its row, wherever that has got to. */
  private limit(settled = false) {
    let most = this.most;
    for (const o of this.row.slice(this.i + 1)) {
      const a = settled ? o.rest : o.angle;
      const [s, c] = [Math.sin(a), Math.cos(a)];
      const dx = o.x - this.x;
      // The two corners of the other one's upper face.
      const corners = [[dx - o.t * c, o.t * s], [dx - o.t * c + o.h * s, o.t * s + o.h * c]];
      for (const [x, y] of corners) if (x > 0 && Math.hypot(x, y) < this.h) most = Math.min(most, Math.atan2(x, y));
      // Its own top edge against that face.
      const q = (dx * c - o.t) / this.h;
      if (Math.abs(q) >= 1) continue;
      const at = a + Math.asin(q);
      const along = (this.h * Math.sin(at) - corners[0][0]) * s + (this.h * Math.cos(at) - corners[0][1]) * c;
      if (at > 0 && along > 0 && along < o.h) most = Math.min(most, at);
    }
    return most;
  }
  /** Works out where it will come to rest. Those after it have to go first. */
  settle() {
    this.rest = this.limit(true);
  }

  update(dt: number, game: Game) {
    if (this.down) return;
    if (!this.tipped) return this.wait(dt, game);
    this.speed += (PULL * (Math.sin(this.angle) + 0.03) * dt) / Math.sqrt(this.h) ** 1.4;
    this.angle += this.speed * dt;
    const most = this.limit();
    if (this.angle >= most) {
      this.angle = most;
      const n = this.next;
      if (n && !n.tipped) {
        n.tip(game, 0.9);
        this.knock(game);
      }
      if (this.rest - most < 0.01) {
        if (!this.struck) this.thud(game);
        // One small bounce, then still.
        this.speed = this.speed > 1.6 ? -this.speed * 0.16 : 0;
        this.down = !this.speed && this.row.slice(this.i + 1).every((o) => !o.tipped || o.down);
      } else this.speed = Math.min(this.speed, 1);
    }
    if (this.solid && this.angle > this.rest - DOWN) this.lie(game);
    if (this.slices.length) this.carry(game);
  }

  private wait(dt: number, game: Game) {
    this.push(dt, game, this.solid!, this.row.length === 1);
  }

  /** Swaps the standing biscuit for one that can be walked over: a flight of thin steps under its upper face. */
  private lie(game: Game) {
    game.world.remove(this.solid!);
    this.solid = null;
    const [s, c] = [Math.sin(this.rest), Math.cos(this.rest)];
    // The upper face starts behind the foot, and the tip is out in front of it.
    const a = -this.t * c;
    const b = this.h * s;
    const n = Math.ceil((b - a) / SLICE);
    const w = (b - a) / n;
    // A half-height step at each end makes it easy to walk on to.
    for (let k = -1; k <= n; k++) {
      const [p, q] = [a + k * w, a + (k + 1) * w].map((o) => this.hinge + this.dir * o);
      this.slices.push(game.world.box(Math.min(p, q), Math.max(p, q), this.y, this.y + 0.01, this.z0, this.z1, 'prop', this));
    }
    this.carry(game);
  }
  /** Keeps the floor under the picture, and lifts anybody who was in the way up on top of it. */
  private carry(game: Game) {
    const [s, c] = [Math.sin(this.angle), Math.cos(this.angle)];
    const last = this.slices.length - 1;
    this.slices.forEach((o, k) => {
      // Height of the upper face over the middle of the step, and how much biscuit is under it.
      const x = clamp(this.dir * ((o.x0 + o.x1) / 2 - this.hinge), -this.t * c, this.h * s - this.t * c);
      o.y1 = this.y + (x * c) / s + this.t / s;
      if (k === last) o.y1 = this.y + this.h * c + (this.t * s) / 2;
      o.y0 = Math.max(this.y - 0.1, o.y1 - this.t / s - 0.1);
    });
    this.slices[0].y1 = (this.y + this.slices[1].y1) / 2;
    // Up on to one step can mean into the next, higher one, so look again until clear.
    const b = game.player.body;
    const under = this.slices.filter((o) => Math.abs(b.pos.x - (o.x0 + o.x1) / 2) < b.half + (o.x1 - o.x0) / 2 && b.pos.z > o.z0 - b.half && b.pos.z < o.z1 + b.half);
    let y = b.pos.y;
    for (let hit = true; hit; ) {
      hit = false;
      for (const o of under) if (y < o.y1 && y + b.height > o.y0) { y = o.y1; hit = true; }
    }
    if (y > b.pos.y) this.lift(game, y);
  }

  /** Meets the next one along. */
  private knock(game: Game) {
    const at = new THREE.Vector3(this.x + Math.sin(this.angle) * this.h, this.y + Math.cos(this.angle) * this.h, this.body.pos.z);
    game.audio.fx('clack', this.i);
    game.fx.burst('scrap', at, 4, 2.6, CRUMBS);
    this.pay(game);
  }
  /** Comes down flat. */
  private thud(game: Game) {
    this.struck = true;
    const big = clamp((this.h - 0.8) / 4, 0, 1);
    const last = !this.next || this.next.down;
    const tip = this.hinge + this.dir * this.h * Math.sin(this.rest);
    const high = this.h * Math.cos(this.rest);
    game.audio.fx(last ? 'thud' : 'land', last ? big : 0.6);
    if (!last) return;
    const w = this.z1 - this.z0;
    for (let k = 0; k < 2 + this.h; k++) {
      const f = k % 2 ? 1 : Math.random();
      const at = new THREE.Vector3(this.hinge + (tip - this.hinge) * f, this.y + 0.1 + high * f, this.z0 + Math.random() * w);
      game.fx.burst('puff', at, 3, 2 + big * 2.5);
      game.fx.burst('scrap', at, 3, 3 + big * 4, CRUMBS);
    }
    game.stage.shake(0.1 + big * 0.5);
    if (!this.next) this.pay(game);
    if (this.row.length < 2 && !this.onto) return;
    // Something to climb or cross is worth a cheer.
    game.audio.fx('check');
    game.fx.confetti(new THREE.Vector3(tip, this.y + high + 1, this.body.pos.z));
  }
  /** A button hops out, once. */
  private pay(game: Game) {
    const at = new THREE.Vector3(this.x - this.t, this.y + 0.8, clamp(game.player.body.pos.z, this.z0 + 0.3, this.z1 - 0.3));
    const n = this.row.length > 1 ? 1 : 2;
    for (let k = 0; k < n; k++) game.spawn(new LooseButton(at, Math.PI * (0.8 + k * 0.5), 0, true));
  }

  animate(dt: number, game: Game) {
    if (this.down) {
      this.root.rotation.z = -this.dir * this.angle;
      return;
    }
    this.sway(dt);
    let a = this.angle * this.dir;
    if (!this.tipped) {
      // The first one standing rocks now and then when somebody is near: "go on, push me".
      const first = this.i === 0 || this.row[this.i - 1].tipped;
      a = this.rock(game, first) / Math.sqrt(this.h);
    }
    // Rocks on whichever foot is taking the weight.
    if (!this.tipped) {
      const foot = a < 0 ? -this.t : 0;
      this.root.position.x = this.x + foot;
      this.figure.position.x = -foot;
    }
    this.root.rotation.z = -a;
  }

  dispose(game: Game) {
    if (this.solid) game.world.remove(this.solid);
    for (const o of this.slices) game.world.remove(o);
  }
}

/** One row of biscuits, set up so that each topples the next. */
export function biscuitRow({ row, onto }: RowDef, game: Game) {
  const all: Biscuit[] = [];
  row.forEach((d, i) => all.push(new Biscuit(d, all, i, onto, i, game)));
  for (const b of [...all].reverse()) b.settle();
  return all;
}

