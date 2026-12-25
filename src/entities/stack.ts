import * as THREE from 'three';
import type { Game } from '../game';
import { makeBody, type Solid } from '../core/physics';
import { clamp, smooth } from '../core/math';
import { cutout, mesh, softBox, starShape, Stitcher } from '../art/geo';
import { fabric } from '../art/materials';
import { COOKIE, HALF, type StackDef } from '../level/current';
import { CRUMBS } from './biscuit';
import { LooseButton } from './items';
import { Toppler } from './toppler';

const { w: W, h: H } = COOKIE;
/** Seconds the tower takes to lean over before it comes apart. */
const TIP = 0.36;

interface Cookie {
  figure: THREE.Group;
  /** Which step it ends up in, and how far up that step. */
  col: number;
  row: number;
  /** When it lands, and whether it has. */
  at: number;
  done: boolean;
  squash: number;
}

/** A fat sandwich cookie lying flat, the same on both sides. Origin at its middle. */
function model(d: number, i: number) {
  const g = new THREE.Group();
  const dough = fabric('felt', ['#d99a55', '#a9683c', '#e2aa62'][i % 3], { tile: 1.6, ink: 1.2 });
  const cream = fabric('plush', ['#fff0cf', '#fff0cf', '#f6b3bd'][i % 3], { tile: 1 });
  const st = new Stitcher();
  const star = cutout(starShape(0.4, 0.55), 0.05, 0.03);
  g.add(mesh(softBox(W - 0.14, H * 0.4, d - 0.14, 0.12, 3), cream));
  for (const s of [-1, 1]) {
    g.add(mesh(softBox(W - 0.02, H * 0.36, d, 0.14, 4), dough, 0, s * H * 0.32));
    const y = s * (H / 2 + 0.006);
    const [a, b] = [W / 2 - 0.2, d / 2 - 0.2];
    const rim = [[-a, -b], [a, -b], [a, b], [-a, b]].map(([x, z]) => new THREE.Vector3(x, y, z));
    rim.forEach((p, k) => st.line('#fff0cf', p, rim[(k + 1) % 4], new THREE.Vector3(0, s, 0), 0.17, 0.11, 0.032));
    const q = mesh(star, fabric('felt', '#fff0cf', { tile: 1 }), 0, y);
    q.rotation.x = Math.PI / 2;
    g.add(q);
  }
  st.build(g);
  return g;
}

/**
 * A tower of fat cookies. Push it, from either side, and it tumbles into a staircase
 * going up along the path. It always lands the same way, so it always does its job.
 */
export class Stack extends Toppler {
  body;
  readonly x: number;
  readonly y: number;
  private z0: number;
  private z1: number;
  private n: number;
  private t = 0;
  private cookies: Cookie[] = [];
  private tower: Solid | null;
  private steps: (Solid | undefined)[] = [];

  constructor(def: StackDef, game: Game) {
    super();
    this.x = def.x;
    this.y = def.y ?? 0;
    this.n = def.n;
    this.z1 = def.z ?? HALF - 0.02;
    this.z0 = this.z1 - (def.d ?? 2.8);
    const z = (this.z0 + this.z1) / 2;
    // The bottom cookie stays put. The ones above it fill the second step, then the third...
    for (let col = 0; col < def.n; col++)
      for (let row = 0; row <= col; row++) {
        const figure = model(this.z1 - this.z0, this.cookies.length);
        this.root.add(figure);
        this.cookies.push({ figure, col, row, at: TIP + 0.34 + row * 0.17 + col * 0.06, done: false, squash: 0 });
      }
    const high = this.cookies.length * H;
    this.body = makeBody(this.x + W / 2, this.y, z, 0.3, high);
    this.reach = 0.05;
    this.tower = game.world.box(this.x, this.x + W, this.y, this.y + high, this.z0, this.z1, 'prop', this);
    this.root.position.set(this.x + W / 2, this.y, z);
  }

  aim(p: THREE.Vector3) {
    return new THREE.Vector3(clamp(p.x, this.x, this.x + W), 0, clamp(p.z, this.z0, this.z1));
  }
  protected shove(game: Game) {
    if (this.tipped) return;
    this.tipped = true;
    this.reach = 0;
    game.world.remove(this.tower!);
    this.tower = null;
    game.toppling(this.x + W * this.n, this.cookies.length);
    game.audio.fx('boing');
    this.settle(game, this.cookies[0]);
  }

  update(dt: number, game: Game) {
    if (this.down) return;
    if (!this.tipped) return this.push(dt, game, this.tower!, true);
    this.t += dt;
    for (const c of this.cookies) if (!c.done && this.t >= c.at) this.settle(game, c);
    this.down = this.t > Math.max(...this.cookies.map((c) => c.at)) + 0.3;
  }

  /** One of them lands, and can be stood on. */
  private settle(game: Game, c: Cookie) {
    c.done = true;
    const x0 = this.x + c.col * W;
    const top = this.y + (c.row + 1) * H;
    const step = (this.steps[c.col] ??= game.world.box(x0, x0 + W, this.y, top, this.z0, this.z1, 'prop', this));
    step.y1 = top;
    const b = game.player.body;
    if (b.pos.x > x0 - b.half && b.pos.x < x0 + W + b.half && b.pos.z > this.z0 - b.half && b.pos.z < this.z1 + b.half && b.pos.y < top && b.pos.y + b.height > this.y) this.lift(game, top);
    if (!this.t) return; // the bottom one, which never moved
    c.squash = 1;
    const k = this.cookies.filter((o) => o.done).length - 2;
    const at = new THREE.Vector3(x0 + W / 2, top, this.body.pos.z);
    game.audio.fx('clack', k);
    game.fx.burst('scrap', at, 5, 3, CRUMBS);
    game.fx.burst('puff', at, 3, 2.2);
    game.stage.shake(0.14);
    if (this.cookies.some((o) => !o.done)) return;
    // A button for each one that fell, off the tops of the stairs.
    this.cookies.slice(1).forEach((o, i) => {
      const from = new THREE.Vector3(this.x + (o.col + 0.5) * W, this.y + (o.col + 1) * H + 0.1, this.body.pos.z);
      game.spawn(new LooseButton(from, Math.PI * (0.7 + i * 0.17), 0, true));
    });
    game.audio.fx('thud', 0.5);
    game.audio.fx('check');
    game.stage.shake(0.35);
    game.fx.confetti(new THREE.Vector3(this.x + W * (this.n - 0.5), this.y + H * this.n + 0.8, this.body.pos.z));
  }

  animate(dt: number, game: Game) {
    this.sway(dt);
    const lean = this.tipped ? 0 : this.rock(game);
    this.cookies.forEach((c, i) => {
      const { position: p, rotation: r, scale } = c.figure;
      // A bendy tower: the higher up, the further over.
      const over = this.tipped ? smooth(clamp(this.t / TIP, 0, 1)) * 0.075 : lean * 0.45;
      const [x0, y0] = [over * i * (i + 1) * 0.42, (i + 0.5) * H];
      const k = this.tipped && i ? clamp((this.t - TIP * 0.8) / (c.at - TIP * 0.8), 0, 1) : 0;
      const [x1, y1] = [c.col * W, (c.row + 0.5) * H];
      p.x = x0 + (x1 - x0) * smooth(k);
      p.y = y0 + (y1 - y0) * k * k + Math.sin(k * Math.PI) * 0.55;
      // Over and over, always ending flat.
      r.z = -over * i * (1 - k) - smooth(k) * Math.PI * (i > 2 ? 2 : 1);
      // Never quite straight, like anything piled up by hand.
      r.y = Math.sin(i * 2.4 + this.x) * 0.05;
      c.squash = Math.max(0, c.squash - dt * 4);
      const s = Math.sin(c.squash * Math.PI) * 0.16;
      scale.set(1 + s, 1 - s, 1 + s * 0.5);
    });
  }

  dispose(game: Game) {
    if (this.tower) game.world.remove(this.tower);
    for (const s of this.steps) if (s) game.world.remove(s);
  }
}
