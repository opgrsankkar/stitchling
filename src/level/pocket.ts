import * as THREE from 'three';
import type { Game } from '../game';
import { damp, smooth } from '../core/math';
import { button, coinGeo, coinHolesGeo, cutout, heartShape, mesh, softBox, Stitcher } from '../art/geo';
import { C, fabric, plastic } from '../art/materials';
import { LEVEL, POCKET_Z } from './current';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const { x0, x1, z0, z1, h: TOP } = LEVEL.pocket ?? { x0: 0, x1: 2, z0: 0, z1: 2, h: 2 };
const CX = (x0 + x1) / 2;
/** Half width of the pocket, its length, and how far its mouth hangs open in front of the cushion. */
const W = 1.36;
const H = 1.95;
const GAPE = 0.9;
const FOOT = 0.2;

/**
 * The front of the pocket, in cushion coordinates: x across, y up, z out of the cushion's
 * front face. u is -1..1 across, w is 0..1 from the mouth down.
 */
const cloth = (u: number, w: number, lift = 0) => {
  const half = W * (w > 0.62 ? Math.sqrt(Math.max(0, 1 - ((w - 0.62) / 0.38) ** 2 * 0.62)) : 1);
  const round = Math.max(0, 1 - Math.abs(u) ** 3);
  const out = (0.2 + (GAPE - 0.2) * (1 - w) ** 0.7) * round * (1 - w ** 5);
  const sag = 0.24 * Math.max(0, 1 - u * u) * (1 - w) ** 1.5;
  return v(u * half, FOOT + H * (1 - w) - sag, 0.03 + out + lift);
};

function sheet(n: number, m: number, at: (i: number, j: number) => THREE.Vector3, w: number, h: number) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= m; j++)
    for (let i = 0; i <= n; i++) {
      pos.push(...at(i / n, j / m).toArray());
      uv.push((i / n) * w, (1 - j / m) * h);
      if (i === n || j === m) continue;
      const a = j * (n + 1) + i;
      idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A fat cushion with a denim pocket sewn on its front, stuffed with buttons. */
function pocketCushion() {
  const g = new THREE.Group();
  g.position.set(CX, 0, z1);
  const denim = (color: string) => fabric('denim', color, { tile: 1.5, side: THREE.DoubleSide });
  const wide = x1 - x0;
  const deep = z1 - z0;

  g.add(mesh(softBox(wide, TOP + 0.05, deep, 0.42, 6), fabric('felt', '#f3cf7a', { pattern: 'gingham', ink: 1.2 }), 0, TOP / 2 - 0.02, -deep / 2));
  // Piping all the way round, where the top and bottom are sewn to the sides.
  const r = 0.4;
  const loop = [[1, 1], [-1, 1], [-1, -1], [1, -1]].flatMap(([sx, sz], c) =>
    Array.from({ length: 7 }, (_, i) => {
      const a = ((c + i / 6) * Math.PI) / 2;
      return v(sx * (wide / 2 - r) + Math.cos(a) * r, 0, sz * (deep / 2 - r) + Math.sin(a) * r - deep / 2);
    }));
  const piping = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(loop, true, 'centripetal'), 160, 0.05, 8, true);
  for (const y of [0.42, TOP - 0.4]) g.add(mesh(piping, fabric('felt', C.cream, { tile: 1 }), 0, y));
  const tuft = button(C.white, 0.2, C.coral);
  tuft.position.set(0, TOP + 0.02, -deep / 2);
  g.add(tuft);

  g.add(mesh(sheet(44, 30, (i, j) => cloth(i * 2 - 1, j), W * 2, H), denim('#5a88bd')));
  // Turned-over hem along the mouth, thicker than the rest.
  g.add(mesh(sheet(44, 6, (i, j) => cloth((i * 2 - 1) * 1.01, j * 0.2, 0.04), W * 2, 0.42), denim('#3f6a9f')));
  const rim = Array.from({ length: 41 }, (_, i) => cloth((i / 20 - 1) * 1.01, 0, 0.02));
  g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim), 60, 0.075, 10), denim('#3f6a9f')));

  // Inside: a paler lining against the cushion, and darkness further down.
  const dark = new THREE.Shape(rim.map((q) => new THREE.Vector2(q.x, -q.z)));
  const inside = mesh(new THREE.ShapeGeometry(dark).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#141b33' }), 0, FOOT + H - 0.36);
  inside.castShadow = false;
  g.add(inside);
  const back = (u: number) => FOOT + H + 0.16 * (1 - u * u);
  g.add(mesh(sheet(30, 3, (i, j) => v((i * 2 - 1) * W, back(i * 2 - 1) - j * 0.55, 0.035), W * 2, 0.55), denim('#46608c')));
  g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 31 }, (_, i) => v((i / 15 - 1) * W, back(i / 15 - 1), 0.05))), 50, 0.06, 8), denim('#3f6a9f')));

  // Buttons peeping out of the top.
  for (const [x, y, z, s, roll, c] of [[-0.68, 0.06, 0.3, 0.32, 0.35, C.mustard], [0.05, 0.02, 0.42, 0.36, -0.12, C.coral], [0.7, 0.04, 0.32, 0.3, -0.45, C.mustard]] as const) {
    const b = new THREE.Group();
    b.add(mesh(coinGeo, plastic(c, 0.3)), mesh(coinHolesGeo, new THREE.MeshStandardMaterial({ color: '#6a3c12', roughness: 1, side: THREE.DoubleSide })));
    b.position.set(x, FOOT + H + y, z);
    b.rotation.set(Math.PI / 2 - 0.2, 0, roll);
    b.scale.setScalar(s);
    g.add(b);
  }

  // Gold topstitching: two rows round the edge and two on the hem.
  const st = new Stitcher();
  const run = (n: number, at: (t: number) => THREE.Vector3, len = 0.17, gap = 0.11) => {
    const curve = new THREE.CatmullRomCurve3(Array.from({ length: n + 1 }, (_, i) => at(i / n)));
    // One dash per whole stitch, measured along the curve.
    const count = Math.round(curve.getLength() / (len + gap));
    for (let i = 0; i < count; i++) {
      const a = curve.getPointAt((i + 0.12) / count);
      const b = curve.getPointAt((i + 0.12 + len / (len + gap)) / count);
      st.line('#ffbf45', a, b, v(a.x * 0.35, 0.2, 1).normalize(), 1, 0.01, 0.034);
    }
  };
  for (const e of [0.93, 0.83]) {
    const low = 0.92 + (e - 0.83) * 0.4;
    for (const s of [-1, 1]) run(20, (t) => cloth(s * e, 0.23 + t * (low - 0.23), 0.02));
    run(30, (t) => cloth(-e + 2 * e * t, low, 0.02));
  }
  for (const w of [0.055, 0.155]) run(30, (t) => cloth(-0.95 + 1.9 * t, w, 0.06));
  // Copper rivets hold the corners.
  const copper = new THREE.MeshStandardMaterial({ color: '#d98a4a', metalness: 0.75, roughness: 0.35 });
  for (const s of [-1, 1]) {
    const k = mesh(new THREE.SphereGeometry(0.1, 18, 12), copper);
    k.position.copy(cloth(s * 0.95, 0.09, 0.07));
    g.add(k);
  }
  const heart = mesh(cutout(heartShape(0.4), 0.05, 0.035), fabric('felt', C.coral, { tile: 1 }));
  const [hi, lo] = [cloth(0, 0.44), cloth(0, 0.74)];
  heart.position.copy(cloth(0, 0.58, 0.06));
  heart.rotation.x = -Math.atan2(lo.z - hi.z, hi.y - lo.y);
  g.add(heart);
  for (const s of [-1, 1]) {
    const x = mesh(new THREE.CapsuleGeometry(0.026, 0.2, 4, 8), fabric('felt', C.cream, { tile: 0.6 }), 0, 0.03, 0.075);
    x.rotation.z = s * 0.785;
    heart.add(x);
  }
  st.build(g);
  return g;
}

/** The middle of the mouth, in the world. */
const MOUTH = v(CX, FOOT + H, z1 + GAPE * 0.5);
/** Where the hero lands on the way out: on the path in front of the pocket. */
const OUT = v(CX + 1, 0, 1);
/** The springy button inside that sends the hero back out. */
const PAD = v(15.6, 0, POCKET_Z + 1.5);

/** Felt arrow that hops up and down over something to use. */
function arrow(down: boolean, color: string) {
  const a = new THREE.Shape();
  a.moveTo(-0.12, 0.3); a.lineTo(0.12, 0.3); a.lineTo(0.12, 0); a.lineTo(0.3, 0); a.lineTo(0, -0.34); a.lineTo(-0.3, 0); a.lineTo(-0.12, 0); a.closePath();
  const m = mesh(cutout(a, 0.12, 0.05), fabric('felt', color, { tile: 1 }));
  m.scale.setScalar(1.7);
  m.rotation.z = down ? 0 : Math.PI;
  return m;
}

/**
 * The secret room. Hop on the cushion and press the hand button to go in by its pocket.
 * The way out is the same pocket, so a child who finds it never misses any of the level.
 */
export class Pocket {
  /** The hero is on top of the cushion, or in the mouth of the pocket. */
  near = false;
  private cushion = pocketCushion();
  private pad = new THREE.Group();
  /** Squash of the cushion outside and of the springy button inside, and how fast each changes. */
  private sq = [0, 0];
  private sqV = [0, 0];
  private arrows = [arrow(true, C.coral), arrow(false, C.butter)];
  private t = 0;

  constructor(private game: Game) {
    const { outdoors, pocket } = game.level;
    if (LEVEL.pocket) {
      game.world.box(x0, x1, 0, TOP, z0, z1, 'prop', this);
      game.world.box(CX - W, CX + W, 0, FOOT + H - 0.3, z1, z1 + GAPE * 0.85, 'prop', this);
      outdoors.add(this.cushion, this.arrows[0]);
    }
    this.arrows[0].position.set(CX, 0, (z0 + z1) / 2);
    this.arrows[1].position.copy(PAD);

    // A big round cushion with a button to bounce on.
    const cushion = new THREE.LatheGeometry(new THREE.SplineCurve([[0, 0.02], [0.9, 0.03], [1.2, 0.12], [1.28, 0.24], [1.18, 0.36], [0.9, 0.42], [0, 0.42]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(26).map((q) => new THREE.Vector2(Math.max(0, q.x), q.y)), 44);
    const b = button(C.butter, 0.85, C.brick);
    b.position.y = 0.44;
    this.pad.add(mesh(cushion, fabric('felt', C.coral, { repeat: [4, 1.2], pattern: 'dots', ink: 1.25 })), mesh(new THREE.TorusGeometry(1.27, 0.05, 8, 44).rotateX(Math.PI / 2), fabric('felt', C.cream, { repeat: [8, 0.3] }), 0, 0.24), b);
    this.pad.position.copy(PAD);
    pocket.add(this.pad, this.arrows[1]);
  }

  update() {
    const { player: p, inPocket } = this.game;
    const at = p.body.pos;
    const free = p.mode === 'play' && p.body.grounded;
    const was = this.near;
    this.near = !!LEVEL.pocket && free && !inPocket && at.y > 1.5 && Math.abs(at.x - CX) < (x1 - x0) / 2 + 0.4 && at.z < z1 + GAPE + 0.4;
    if (this.near && !was) this.poke(2.2);
    if (inPocket && p.mode === 'play' && at.y < 0.7 && Math.hypot(at.x - PAD.x, at.z - PAD.z) < 0.95) this.leave();
  }

  /** The cushion gives a wobble. */
  poke(hard = 3.5) {
    this.sqV[0] -= hard;
  }

  /** Hops off the cushion into its pocket, if the hero is up there. */
  enter() {
    if (!this.near) return false;
    this.near = false;
    const { game } = this;
    const p = game.player;
    const b = p.body;
    const from = b.pos.clone();
    const over = MOUTH.clone().add(v(0, 0.7, 0));
    const inside = v(MOUTH.x, 0.1, z1 - 0.3);
    const pocket = this;
    p.mode = 'pocket';
    p.facing = Math.atan2(over.x - from.x, over.z - from.z);
    p.model.seeThrough(false);
    game.audio.fx('jump');
    game.run((function* () {
      for (let k = 0; k < 1; k += (yield) / 0.5) {
        b.pos.lerpVectors(from, over, smooth(k)).setY(from.y + (over.y - from.y) * k + Math.sin(k * Math.PI) * 1.3);
        b.vel.set(0, k < 0.5 ? 6 : -6, 0);
        b.grounded = false;
      }
      game.audio.fx('pocket');
      p.facing = 0;
      pocket.poke(5);
      game.fx.burst('puff', MOUTH, 9, 2.6);
      for (let k = 0; k < 1; k += (yield) / 0.3) b.pos.lerpVectors(over, inside, k * k);
      game.closeIris();
      yield* game.wait(0.7);
      p.model.seeThrough(true);
      game.enterZone(true);
      p.place(2, 7, POCKET_Z);
      game.arrive();
      p.mode = 'play';
    })());
    return true;
  }

  /** Bounced off the springy button, and out of the top of the pocket. */
  private leave() {
    const { game } = this;
    const p = game.player;
    const b = p.body;
    const from = b.pos.clone();
    const inside = v(MOUTH.x, 0.6, z1 + 0.05);
    const pocket = this;
    p.mode = 'pocket';
    this.sqV[1] = -16;
    game.audio.fx('boing');
    game.run((function* () {
      for (let k = 0; k < 1; k += (yield) / 0.6) {
        b.pos.set(from.x + (PAD.x - from.x) * smooth(k * 2), 0.4 + 9 * k, from.z + (PAD.z - from.z) * smooth(k * 2));
        b.vel.set(0, 14, 0);
        b.grounded = false;
        if (k > 0.35) game.closeIris();
      }
      yield* game.wait(0.45);
      p.model.seeThrough(false);
      game.enterZone(false);
      p.place(inside.x, inside.y, inside.z);
      p.facing = -Math.PI / 4;
      game.arrive();
      yield* game.wait(0.45);
      game.audio.fx('pop');
      pocket.poke(-4);
      game.fx.burst('puff', MOUTH, 10, 3);
      game.fx.burst('button', MOUTH, 6, 7, [C.mustard, C.coral, C.butter]);
      for (let k = 0; k < 1; k += (yield) / 0.75) {
        b.pos.lerpVectors(inside, OUT, k).setY(inside.y * (1 - k) + Math.sin(k * Math.PI) * 2.6);
        b.vel.set(0, 12 * (0.5 - k), 0);
        b.grounded = false;
        if (k > 0.3) p.model.seeThrough(true);
      }
      p.place(OUT.x, 0.01, OUT.z);
      p.safe.copy(OUT);
      p.invuln = 1;
      p.model.bounce(-6);
      game.audio.fx('land', 0.4);
      game.fx.ring(b.pos, 8);
      p.mode = 'play';
    })());
  }

  animate(dt: number, yaw: number) {
    this.t += dt;
    if (this.near) this.game.tell('pocket', 0.05);
    const { player } = this.game;
    this.arrows[0].visible = !this.near && player.mode !== 'pocket';
    this.arrows.forEach((a, i) => {
      a.position.y = (i ? 2.1 : TOP + 1.05) + Math.abs(Math.sin(this.t * 3.2)) * 0.34;
      a.rotation.y = -yaw;
    });
    [this.cushion, this.pad].forEach((g, i) => {
      this.sqV[i] += (-this.sq[i] * 240 - this.sqV[i] * 9) * dt;
      this.sq[i] = Math.max(-0.7, this.sq[i] + this.sqV[i] * dt);
      g.scale.y = damp(g.scale.y, 1 + this.sq[i], 40, dt);
    });
  }
}
