import * as THREE from 'three';
import type { Game } from '../game';
import { makeBody, type Solid } from '../core/physics';
import { clamp } from '../core/math';
import { cutout, mesh, softBox, starShape, Stitcher } from '../art/geo';
import { fabric } from '../art/materials';
import { HALF, LEVEL, type BiscuitDef, type RowDef } from '../level/current';
import { Entity } from './entity';
import { GoldButton, LooseButton } from './items';

const RIGHT = Math.PI / 2;
/** How hard they fall. Tall ones take longer. */
const PULL = 62;
/** Seconds of leaning on one before it goes. */
const LEAN = 0.18;
/** Radians short of lying still at which one can be stood on. */
const DOWN = 0.22;
/** Width of the thin steps that a fallen biscuit is made of, and how high the hero can walk up. */
const SLICE = 0.25;
const STEP = 0.3;
const CRUMBS = ['#d99a55', '#e2aa62', '#c4813f', '#fff0cf'];

/** Big ones are a little thicker, but never too thick to walk on to. */
const thick = (h: number) => 0.3 + 0.055 * h;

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
 * A row only ever falls one way, so it always does its job. A biscuit on its own falls
 * whichever way it is pushed.
 */
export class Biscuit extends Entity {
  body;
  tipped = false;
  /** Lying still. */
  down = false;
  readonly h: number;
  readonly t: number;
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
  private lean = 0;
  private wob = 0;
  private wobV = 0;
  private solid: Solid | null;
  private slices: { s: Solid; u: number }[] = [];
  private figure: THREE.Group;

  constructor(private def: BiscuitDef, private row: Biscuit[], private i: number, private gold: number | undefined, seed: number, game: Game) {
    super();
    this.h = def.h;
    this.t = thick(def.h);
    this.x = def.x;
    this.z1 = def.z ?? HALF - 0.02;
    this.z0 = this.z1 - def.d;
    this.body = makeBody(this.x - this.t / 2, 0, (this.z0 + this.z1) / 2, 0.3, def.h);
    this.reach = 0.05;
    this.solid = game.world.box(this.x - this.t, this.x, 0, this.h, this.z0, this.z1, 'prop', this);
    this.figure = model(this.h, def.d, this.t, seed);
    this.root.add(this.figure);
    this.root.position.set(this.x, 0, this.body.pos.z);
  }

  get spent() {
    return this.tipped;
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
  private shove(game: Game, dir: number, speed: number) {
    if (this.tipped) return;
    // Pushed against the way its row falls, it only rocks.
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
    let most = RIGHT;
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

  /** Still upright: gives way to a push, or to somebody standing on top. */
  private wait(dt: number, game: Game) {
    const b = game.player.body;
    if (game.player.mode !== 'play') return;
    if (b.ground === this.solid) return this.shove(game, 1, 1.2);
    const level = b.pos.y < this.h && b.pos.z > this.z0 - b.half && b.pos.z < this.z1 + b.half;
    const face = b.wallX > 0 ? this.x - this.t - b.half : this.x + b.half;
    const pushed = level && b.wallX && Math.abs(b.pos.x - face) < 0.06 && (b.wallX > 0 || this.row.length === 1);
    this.lean = pushed ? this.lean + dt : Math.max(0, this.lean - dt * 2);
    if (this.lean > LEAN) this.shove(game, b.wallX, 0.9);
  }

  /** Swaps the standing biscuit for one that can be walked over. */
  private lie(game: Game) {
    game.world.remove(this.solid!);
    this.solid = null;
    const from = this.dir > 0 ? this.x : this.x - this.t - this.h;
    const n = Math.ceil(this.h / SLICE);
    // A half-height step at each end makes it easy to walk on to.
    for (let k = -1; k <= n; k++) {
      const x = from + (k * this.h) / n;
      this.slices.push({ s: game.world.box(x, x + this.h / n, 0, 0.01, this.z0, this.z1, 'prop', this), u: (k + 0.5) / n });
    }
    this.carry(game);
  }
  /** Keeps the floor under the picture, and lifts anybody who was in the way up on top of it. */
  private carry(game: Game) {
    const [s, c] = [Math.sin(this.angle), Math.cos(this.angle)];
    const p = game.player;
    const b = p.body;
    let top = -Infinity;
    for (const { s: o, u } of this.slices) {
      const along = this.dir > 0 ? u : 1 - u;
      const y = this.t * s + clamp(along, 0, 1) * this.h * c;
      const end = along < 0 || along > 1;
      o.y1 = end ? Math.min(y, this.t * s) / 2 : y;
      o.y0 = Math.max(-0.1, o.y1 - this.t - 0.1);
      if (Math.abs(b.pos.x - (o.x0 + o.x1) / 2) < b.half + (o.x1 - o.x0) / 2 && b.pos.z > o.z0 - b.half && b.pos.z < o.z1 + b.half && b.pos.y < o.y1 - 0.002 && b.pos.y + b.height > o.y0) top = Math.max(top, o.y1);
    }
    if (top < 0 || p.mode !== 'play') return;
    const up = top - b.pos.y;
    b.pos.y = top + 0.001;
    if (up > STEP) b.vel.y = Math.max(b.vel.y, 6.5);
  }

  /** Meets the next one along. */
  private knock(game: Game) {
    const at = new THREE.Vector3(this.x + Math.sin(this.angle) * this.h, Math.cos(this.angle) * this.h, this.body.pos.z);
    game.audio.fx('clack', this.i);
    game.fx.burst('scrap', at, 4, 2.6, CRUMBS);
    this.pay(game);
  }
  /** Comes down flat. */
  private thud(game: Game) {
    this.struck = true;
    const big = clamp((this.h - 0.8) / 4, 0, 1);
    const last = !this.next || this.next.down;
    const tip = this.hinge + this.dir * this.h;
    game.audio.fx(last ? 'thud' : 'land', last ? big : 0.6);
    if (!last) return;
    const w = this.z1 - this.z0;
    for (let k = 0; k < 2 + this.h; k++) {
      const at = new THREE.Vector3(k % 2 ? tip : this.hinge + this.dir * Math.random() * this.h, 0.1, this.z0 + Math.random() * w);
      game.fx.burst('puff', at, 3, 2 + big * 2.5);
      game.fx.burst('scrap', at, 3, 3 + big * 4, CRUMBS);
    }
    game.stage.shake(0.1 + big * 0.5);
    if (!this.next) this.pay(game);
    if (this.row.length < 2) return;
    // The end of a row is worth a cheer.
    game.audio.fx('check');
    game.fx.confetti(new THREE.Vector3(tip, 1, this.body.pos.z));
    if (this.gold === undefined || game.golds[this.gold]) return;
    const [x, y, z] = LEVEL.golds[this.gold];
    game.spawn(new GoldButton(this.gold, x, y, z, false));
  }
  /** A button hops out, once. */
  private pay(game: Game) {
    const at = new THREE.Vector3(this.x - this.t, 0.8, clamp(game.player.body.pos.z, this.z0 + 0.3, this.z1 - 0.3));
    const n = this.row.length > 1 ? 1 : 2;
    for (let k = 0; k < n; k++) game.spawn(new LooseButton(at, Math.PI * (0.8 + k * 0.5), 0, true));
  }

  animate(dt: number, game: Game) {
    if (this.down) {
      this.root.rotation.z = -this.dir * this.angle;
      return;
    }
    this.wobV += (-this.wob * 150 - this.wobV * 6) * dt;
    this.wob += this.wobV * dt;
    let a = this.angle * this.dir;
    if (!this.tipped) {
      // The first one standing rocks now and then when somebody is near: "go on, push me".
      const p = game.player.body.pos;
      const first = this.i === 0 || this.row[this.i - 1].tipped;
      const beat = (game.time + this.def.x * 0.3) % 2.2;
      const tease = first && Math.abs(p.x - this.x) < 6 && beat < 0.7 ? Math.sin((beat / 0.7) * Math.PI * 2) * 0.045 * (1 - beat / 0.7) : 0;
      a = tease / Math.sqrt(this.h) + (this.lean / LEAN) * 0.05 + this.wob * 0.05;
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
    for (const { s } of this.slices) game.world.remove(s);
  }
}

/** One row of biscuits, set up so that each topples the next. */
export function biscuitRow({ row, gold }: RowDef, game: Game) {
  const all: Biscuit[] = [];
  row.forEach((d, i) => all.push(new Biscuit(d, all, i, i === row.length - 1 ? gold : undefined, i, game)));
  for (const b of [...all].reverse()) b.settle();
  return all;
}

