import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Game } from '../game';
import type { Holds, PurseDef } from '../level/current';
import { makeBody, type Solid } from '../core/physics';
import { damp, smooth } from '../core/math';
import { cutout, mesh, softBox } from '../art/geo';
import { C, fabric, plastic, type FabricOpts } from '../art/materials';
import { Entity } from './entity';
import { LooseButton, PowerUp } from './items';

/** Half sizes of the pouch. */
const W = 0.8;
const H = 0.57;
const D = 0.58;
/** The zip runs across the front at this height angle, out to this far round each side. */
const SEAM = 0.46;
const SPAN = 1.2;
const HALF_PI = Math.PI / 2;

/** Buttons in each kind of purse, one helping per punch. */
const HELPINGS: Record<Holds, number[]> = { button: [3], multi: [3, 3, 4], star: [0], treat: [0] };

const round = (t: number, k: number) => Math.sign(t) * Math.abs(t) ** k;
/**
 * A point on the pouch: `a` round from the front, `e` up from the middle. `gape` 0..1 is
 * how open the zip is and `side` which lip the point hangs from (1 upper, -1 lower).
 */
function pouch(a: number, e: number, gape: number, side: number, out = 0) {
  const c = Math.abs(Math.cos(e)) ** 0.72;
  const p = new THREE.Vector3((W + out) * c * round(Math.sin(a), 0.86), H + (H + out) * round(Math.sin(e), 0.86), (D + out) * c * round(Math.cos(a), 0.86));
  if (Math.abs(a) < SPAN) {
    const k = gape * Math.exp(-(((e - SEAM) / 0.55) ** 2)) * Math.cos((a / SPAN) * HALF_PI) ** 0.75;
    p.y += side > 0 ? 0.24 * k : -0.2 * k;
    p.z += side > 0 ? -0.2 * k : 0.15 * k;
  }
  p.y = Math.max(0.03, p.y);
  return p;
}

/** Builds a shape shut and open, and blends between the two as a morph target. */
function morphed(make: (gape: number) => THREE.BufferGeometry) {
  const g = make(0);
  g.morphAttributes.position = [make(1).attributes.position as THREE.BufferAttribute];
  return g;
}
function lipSheet(side: number, gape: number) {
  const n = 44;
  const m = 12;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= m; j++)
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2 - Math.PI;
      const e = SEAM + (side > 0 ? 1 : -1) * (j / m) ** 1.3 * (side > 0 ? HALF_PI - SEAM : HALF_PI + SEAM);
      pos.push(...pouch(a, e, gape, side).toArray());
      uv.push(i / n, e / Math.PI + 0.5);
      if (i === n || j === m) continue;
      const q = j * (n + 1) + i;
      if (side > 0) idx.push(q, q + 1, q + n + 1, q + 1, q + n + 2, q + n + 1);
      else idx.push(q, q + n + 1, q + 1, q + 1, q + n + 1, q + n + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const TEETH = 13;
const tooth = softBox(0.08, 0.1, 0.08, 0.025, 1);
function teeth(gape: number) {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [1, -1])
    for (let i = 0; i < TEETH; i++) {
      const a = -SPAN * 0.9 + ((i + (side > 0 ? 0 : 0.5)) / (TEETH - 0.5)) * SPAN * 1.8;
      const at = pouch(a, SEAM + side * 0.045, gape, side, 0.035);
      const ahead = pouch(a + 0.05, SEAM + side * 0.045, gape, side, 0.035).sub(at).normalize();
      const outward = pouch(a, SEAM, gape, side, 0.2).sub(pouch(a, SEAM, gape, side)).normalize();
      const up = outward.clone().cross(ahead).normalize();
      parts.push(tooth.clone().applyMatrix4(new THREE.Matrix4().makeBasis(ahead, up, ahead.clone().cross(up)).setPosition(at)));
    }
  return mergeGeometries(parts)!;
}
const tape = (side: number) => (gape: number) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 23 }, (_, i) => pouch(-SPAN + (i / 22) * SPAN * 2, SEAM + side * 0.13, gape, side, -0.01))), 44, 0.07, 8);

let shared: ReturnType<typeof build> | null = null;
const build = () => ({
  upper: morphed((k) => lipSheet(1, k)),
  lower: morphed((k) => lipSheet(-1, k)),
  tapes: [1, -1].map((s) => morphed(tape(s))),
  teeth: morphed(teeth),
  // Piping over the top and down the sides, where the front and back are sewn together.
  piping: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 25 }, (_, i) => {
    const e = -0.95 + (i / 24) * (Math.PI + 1.9);
    return e <= HALF_PI ? pouch(1.62, e, 0, 1, 0.012) : pouch(-1.62, Math.PI - e, 0, 1, 0.012);
  })), 60, 0.05, 8),
  inside: new THREE.SphereGeometry(1, 24, 16).scale(W * 0.93, H * 0.93, D * 0.92).translate(0, H, 0),
  tab: cutout((() => {
    const s = new THREE.Shape();
    s.moveTo(-0.07, 0); s.lineTo(0.07, 0); s.lineTo(0.12, -0.3); s.quadraticCurveTo(0, -0.42, -0.12, -0.3); s.closePath();
    return s;
  })(), 0.05, 0.025),
});
const LOOKS: [string, 'felt' | 'weave' | 'knit', FabricOpts][] = [
  ['#a87fd0', 'knit', { repeat: [5, 2] }],
  ['#f2a0b4', 'felt', { repeat: [3.2, 1.3], pattern: 'gingham', ink: 1.2 }],
  ['#5f93cc', 'weave', { repeat: [4, 1.6], pattern: 'stripes' }],
  ['#ef7f5f', 'weave', { repeat: [4, 1.6] }],
  ['#43a9a6', 'felt', { repeat: [3.2, 1.3], pattern: 'dots', ink: 1.3 }],
];

/** A fat little purse, zipped shut. Punch it, or land on it, and the zip flies open. */
export class Purse extends Entity {
  body;
  /** Helpings still inside. */
  left: number;
  private solid: Solid;
  private holds: Holds;
  private size: number;
  private model = new THREE.Group();
  private lips: THREE.Mesh[] = [];
  private slider = new THREE.Group();
  private tab: THREE.Mesh;
  private gape = 0;
  /** Seconds since the last punch. */
  private t = 9;
  private due = false;
  private sq = 0;
  private sqV = 0;
  private lean = 0;
  private leanV = 0;

  constructor(def: PurseDef, i: number, game: Game) {
    super();
    this.holds = def.holds;
    this.left = HELPINGS[def.holds].length;
    this.size = def.holds === 'multi' ? 1.4 : 1;
    const s = this.size;
    this.body = makeBody(def.x, 0, def.z, 0.6 * s, 0.95 * s);
    this.reach = 0.62 * s;
    this.solid = game.world.box(def.x - 0.56 * s, def.x + 0.56 * s, 0, 0.9 * s, def.z - 0.56 * s, def.z + 0.56 * s, 'prop', this);
    const g = (shared ??= build());
    const [color, kind, o] = LOOKS[i % LOOKS.length];
    const cloth = fabric(kind, color, o);
    const trim = fabric('rib', C.cream, { repeat: [6, 0.3] });
    const part = (geo: THREE.BufferGeometry, m: THREE.Material) => {
      const q = mesh(geo, m);
      this.model.add(q);
      if (geo.morphAttributes.position) this.lips.push(q);
    };
    part(g.upper, cloth);
    part(g.lower, cloth);
    g.tapes.forEach((q) => part(q, trim));
    part(g.teeth, plastic(C.mustard, 0.35));
    part(g.piping, fabric('felt', C.cream, { repeat: [5, 0.3] }));
    // Seen from within, so an open purse shows a bright lining and not a black hole.
    const lining = mesh(g.inside, fabric('felt', '#8fd6cc', { repeat: [3, 1.5], pattern: 'dots', ink: 1.3, side: THREE.BackSide }));
    lining.castShadow = false;
    this.model.add(lining);
    this.slider.add(mesh(softBox(0.24, 0.24, 0.16, 0.06, 2), plastic(C.teal, 0.3)));
    this.tab = mesh(g.tab, fabric('felt', C.coral, { tile: 1 }), 0, -0.04, 0.1);
    this.slider.add(this.tab);
    this.model.add(this.slider);
    this.model.rotation.y = -Math.PI / 4;
    this.model.scale.setScalar(s);
    this.root.add(this.model);
    this.root.position.set(def.x, 0, def.z);
    this.animate(0);
  }

  get open() {
    return this.left === 0;
  }
  get spent() {
    return this.open;
  }

  punch(game: Game, dx: number, dz: number) {
    this.sqV -= 9;
    // Rocks back, whichever way the hero stands: x across the screen.
    this.leanV += (dx + dz) * -5;
    this.pop(game);
  }
  /** The hero came down on top of it. */
  land(game: Game) {
    this.sqV -= 13;
    this.pop(game);
    return true;
  }

  private pop(game: Game) {
    if (this.due) return;
    if (this.open) return game.audio.fx('boing');
    this.t = 0;
    this.due = true;
    game.audio.fx('unzip');
  }

  update(dt: number, game: Game) {
    this.t += dt;
    if (!this.due || this.t < 0.17) return;
    this.due = false;
    const n = HELPINGS[this.holds][HELPINGS[this.holds].length - this.left];
    this.left--;
    const at = this.body.pos.clone();
    at.y += 0.8 * this.size;
    game.fx.burst('spark', at, 8, 4.5);
    game.fx.burst('puff', at, 5, 2.4);
    this.sqV += 8;
    if (!n) return game.spawn(new PowerUp(this.holds === 'star' ? 'star' : 'heart', at.x, at.y, at.z));
    // Out over the front lip, towards the camera, where they can be seen.
    for (let i = 0; i < n; i++) game.spawn(new LooseButton(at, Math.PI * 0.75 + (i - (n - 1) / 2) * 0.85, 0, true));
  }

  animate(dt: number) {
    // Once empty it stays open. With more inside, it zips itself up again for the next punch.
    const want = this.open && !this.due ? 0.82 : this.t < 0.75 ? 1 : 0;
    this.gape = this.t < 0.75 ? Math.max(this.gape, smooth((this.t - 0.05) / 0.14)) * (this.left || this.due ? 1 - smooth((this.t - 0.5) / 0.25) : 1) : damp(this.gape, want, 9, dt);
    for (const m of this.lips) if (m.morphTargetInfluences?.length) m.morphTargetInfluences[0] = this.gape;
    const a = SPAN * 0.86 * (1 - 2 * this.gape);
    this.slider.position.copy(pouch(a, SEAM, this.gape, 0, 0.07));
    this.slider.rotation.y = a * 0.9;

    this.sqV += (-this.sq * 330 - this.sqV * 14) * dt;
    this.sq = Math.max(-0.4, Math.min(0.4, this.sq + this.sqV * dt));
    this.leanV += (-this.lean * 260 - this.leanV * 11) * dt;
    this.lean += this.leanV * dt;
    // A full one fidgets now and then, as if something wants to get out.
    const beat = (performance.now() / 1000 + this.body.pos.x * 0.37) % 2.6;
    const itch = !this.open && beat < 0.5 ? Math.sin(beat * 44) * (0.5 - beat) : 0;
    const flat = this.open ? 0.86 : 1;
    const y = (1 + this.sq) * flat;
    const w = 1 / Math.sqrt(1 + this.sq);
    this.model.scale.set(w * this.size, y * this.size, w * this.size);
    this.model.rotation.z = this.lean * 0.35 + itch * 0.1;
    this.tab.rotation.set(0.1, 0, this.leanV * 0.06 + itch * 1.2 + a * 0.1);
  }

  dispose(game: Game) {
    game.world.remove(this.solid);
  }
}
