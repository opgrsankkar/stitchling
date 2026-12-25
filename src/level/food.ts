import * as THREE from 'three';
import type { World } from '../core/physics';
import { Rng } from '../core/math';
import { button, cutout, heartShape, mesh, softBox, starShape, Stitcher } from '../art/geo';
import { C, fabric, plastic, thread } from '../art/materials';
import { HALF, LEVEL, type FoodDef } from './current';
import { basket, cone, jumpers } from './knits';

/**
 * The picnic: giant toy food to climb on. (What there is in the knitting basket is in
 * `knits.ts`, and is put out here in the same way.) Every piece stands on the blanket or on another
 * piece, and its top is flat and as big as it looks, so there is nothing to misjudge.
 */

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const lathe = (pts: [number, number][], seg = 48) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
/** How much of a round thing its square footprint covers. */
const ROUND = 0.86;

/** Many of the same small thing, drawn at once. Each has a place, a size and a turn. */
type Bit = { at: [number, number, number]; size?: [number, number, number]; turn?: [number, number, number] };
function scatter(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, bits: Bit[]) {
  if (!bits.length) return;
  const im = new THREE.InstancedMesh(geo, mat, bits.length);
  const o = new THREE.Object3D();
  bits.forEach(({ at, size = [1, 1, 1], turn = [0, 0, 0] }, i) => {
    o.position.set(...at);
    o.scale.set(...size);
    o.rotation.set(...turn);
    o.updateMatrix();
    im.setMatrixAt(i, o.matrix);
  });
  im.castShadow = im.receiveShadow = true;
  im.computeBoundingSphere();
  parent.add(im);
}
const ball = new THREE.SphereGeometry(1, 16, 12);
const sprinkle = new THREE.CapsuleGeometry(0.05, 0.2, 4, 6).rotateX(Math.PI / 2);

/** Evenly spaced spots along the two sides the camera sees: the front, then the left. */
function rim(w: number, d: number, gap: number, out = 0) {
  const spots: { x: number; z: number; front: boolean }[] = [];
  const nx = Math.round(w / gap);
  const nz = Math.round(d / gap);
  for (let i = 0; i < nx; i++) spots.push({ x: -w / 2 + ((i + 0.5) * w) / nx, z: d / 2 + out, front: true });
  for (let i = 0; i < nz; i++) spots.push({ x: -w / 2 - out, z: -d / 2 + ((i + 0.5) * d) / nz, front: false });
  return spots;
}
/** Sewn on the front and the left side: a heart, a star... */
function badge(g: THREE.Object3D, shape: THREE.Shape, mat: THREE.Material, w: number, d: number, y: number) {
  const geo = cutout(shape, 0.08, 0.04);
  g.add(mesh(geo, mat, 0, y, d / 2 + 0.05));
  const side = mesh(geo, mat, -w / 2 - 0.05, y, 0);
  side.rotation.y = -Math.PI / 2;
  g.add(side);
}

/** A sponge cake with jam in the middle and icing running down the sides. */
function cake(w: number, h: number, d: number, rng: Rng, color: string) {
  const g = new THREE.Group();
  const sponge = fabric('knit', '#f0c987', { tile: 1.5 });
  const mid = (h - 0.4) / 2;
  g.add(mesh(softBox(w - 0.08, mid, d - 0.08, 0.16, 3), sponge, 0, mid / 2), mesh(softBox(w - 0.08, mid, d - 0.08, 0.16, 3), sponge, 0, mid * 1.5 + 0.02));
  g.add(mesh(softBox(w + 0.02, 0.34, d + 0.02, 0.15, 3), fabric('felt', C.berry, { tile: 1.6 }), 0, mid));
  const icing = fabric('felt', color, { tile: 2.6 });
  g.add(mesh(softBox(w + 0.1, 0.5, d + 0.1, 0.2, 4), icing, 0, h - 0.25));
  // Drips of all lengths, in a scalloped row.
  const drips = rim(w, d, 0.62, -0.02).map(({ x, z }) => {
    const l = rng.range(0.35, Math.min(1.35, h * 0.3));
    return { at: [x, h - 0.32 - l / 2, z], size: [0.33, l / 2 + 0.2, 0.33] } as Bit;
  });
  scatter(g, ball, icing, drips);
  // Cream round the foot, a cherry every so often.
  const foot = rim(w, d, 0.52, 0.02);
  scatter(g, ball, fabric('plush', '#fff4e0', { tile: 0.8 }), foot.map(({ x, z }) => ({ at: [x, 0.2, z], size: [0.27, 0.27, 0.22] })));
  scatter(g, ball, plastic('#d8334a', 0.25), foot.filter((_, i) => i % 6 === 3).map(({ x, z }) => ({ at: [x, 0.52, z], size: [0.17, 0.17, 0.17] })));
  for (const [i, tint] of [C.teal, C.butter, C.lilac, C.coral].entries()) {
    const n = Math.round(w * d * 0.1);
    scatter(g, sprinkle, thread(tint), Array.from({ length: n }, () => ({ at: [rng.range(-w / 2 + 0.4, w / 2 - 0.4), h + 0.02, rng.range(-d / 2 + 0.4, d / 2 - 0.4)], turn: [0, rng.range(0, 6) + i, 0] })));
  }
  return g;
}

/** Bread, lettuce, tomato, cheese, bread. */
function sandwich(w: number, h: number, d: number, rng: Rng) {
  const g = new THREE.Group();
  const crust = fabric('knit', '#cf9450', { tile: 1.4 });
  const bread = h * 0.31;
  const fill = h - bread * 2;
  for (const y of [bread / 2, h - bread / 2]) g.add(mesh(softBox(w - 0.02, bread, d, Math.min(0.24, bread * 0.45), 4), crust, 0, y));
  g.add(mesh(softBox(w - 0.42, 0.1, d - 0.42, 0.04, 2), fabric('weave', '#f8e6bf', { tile: 1.4 }), 0, h - 0.035));
  g.add(mesh(softBox(w - 0.1, fill * 0.5, d - 0.1, 0.05, 2), fabric('felt', '#f6c445', { tile: 1.6 }), 0, bread + fill * 0.75));
  g.add(mesh(softBox(w - 0.3, fill * 0.6, d - 0.3, 0.05, 2), fabric('felt', '#e2604f', { tile: 1.6 }), 0, bread + fill * 0.3));
  // Slices of tomato, and lettuce frilling out underneath.
  scatter(g, ball, fabric('felt', '#e2604f', { tile: 1 }), rim(w, d, 0.95, -0.12).map(({ x, z, front }) => ({ at: [x, bread + fill * 0.42, z], size: front ? [0.42, fill * 0.2, 0.26] : [0.26, fill * 0.2, 0.42] })));
  const leaf = [fabric('felt', '#8cb84b', { tile: 1 }), fabric('felt', '#6fa23f', { tile: 1 })];
  leaf.forEach((m, k) => scatter(g, ball, m, rim(w, d, 0.44, -0.04).filter((_, i) => i % 2 === k).map(({ x, z, front }) => ({
    at: [x, bread + fill * 0.08 + rng.range(-0.04, 0.05), z], size: front ? [0.34, 0.1, 0.26] : [0.26, 0.1, 0.34], turn: front ? [0.45, 0, rng.range(-0.3, 0.3)] : [rng.range(-0.3, 0.3), 0, 0.45],
  }))));
  return g;
}

/** Teacups standing upside down, with a tray on top. */
function tray(w: number, h: number, d: number) {
  const g = new THREE.Group();
  const board = 0.34;
  const tall = h - board;
  const nx = Math.max(1, Math.round(w / 2.4));
  const nz = Math.max(1, Math.round(d / 2.4));
  const r = Math.min(w / nx, d / nz) * 0.47;
  const cup = lathe([[r, 0], [r + 0.05, 0.05], [r, 0.12], [r * 0.93, tall * 0.35], [r * 0.72, tall * 0.8], [r * 0.52, tall - 0.12], [r * 0.52, tall], [0, tall]]);
  const colors = ['#6fa8cf', '#ee8f80', '#f6cf6a', '#8fc0a4'];
  for (let i = 0; i < nx; i++)
    for (let k = 0; k < nz; k++) {
      const [x, z] = [-w / 2 + ((i + 0.5) * w) / nx, -d / 2 + ((k + 0.5) * d) / nz];
      const tint = colors[(i + k * 3) % colors.length];
      g.add(mesh(cup, plastic(tint, 0.35), x, 0, z));
      g.add(mesh(new THREE.TorusGeometry(r * 0.96, 0.06, 8, 40).rotateX(Math.PI / 2), plastic(C.white, 0.35), x, tall * 0.2, z));
      scatter(g, ball, plastic(C.white, 0.35), Array.from({ length: 9 }, (_, q) => ({ at: [x + Math.cos(q * 0.698) * r * 0.82, tall * 0.55, z + Math.sin(q * 0.698) * r * 0.82], size: [0.13, 0.13, 0.13] })));
      const ear = mesh(new THREE.TorusGeometry(tall * 0.24, 0.1, 10, 26), plastic(tint, 0.35), x - r * 0.62, tall * 0.5, z + r * 0.62);
      ear.rotation.y = Math.PI / 4;
      g.add(ear);
    }
  g.add(mesh(softBox(w, board, d, 0.14, 4), fabric('wood', '#e0b57c', { tile: 1.6 }), 0, h - board / 2));
  const st = new Stitcher();
  st.rectTop(C.coral, -w / 2 + 0.28, w / 2 - 0.28, -d / 2 + 0.28, d / 2 - 0.28, h + 0.01, 0.22, 0.14, 0.04);
  st.build(g);
  return g;
}

/** A biscuit tin with a rounded lid. */
function tin(w: number, h: number, d: number) {
  const g = new THREE.Group();
  g.add(mesh(softBox(w - 0.16, h - 0.5, d - 0.16, 0.3, 4), fabric('felt', '#5b93bf', { tile: 3, pattern: 'dots', ink: 1.35 }), 0, (h - 0.5) / 2));
  g.add(mesh(softBox(w + 0.06, 0.95, d + 0.06, 0.24, 4), fabric('felt', '#f3e3c3', { tile: 3, pattern: 'gingham', ink: 1.2 }), 0, h - 0.475));
  g.add(mesh(softBox(w + 0.1, 0.16, d + 0.1, 0.07, 3), plastic(C.coral, 0.35), 0, h - 0.95));
  g.add(mesh(softBox(w - 0.02, 0.2, d - 0.02, 0.08, 3), plastic(C.coral, 0.35), 0, 0.12));
  // Biscuits printed along the side.
  const n = Math.max(1, Math.round(w / 3));
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + ((i + 0.5) * w) / n;
    const y = (h - 0.95) / 2 + 0.1;
    const dough = mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.12, 40).rotateX(Math.PI / 2), fabric('felt', '#e2aa62', { tile: 1.6 }), x, y, d / 2 - 0.02);
    g.add(dough, mesh(cutout(starShape(0.62, 0.55), 0.08, 0.04), fabric('felt', '#c4813f', { tile: 1 }), x, y, d / 2 + 0.07));
  }
  return g;
}

/** A squarish jam jar with a cloth over its lid. */
function jar(w: number, h: number, d: number) {
  const g = new THREE.Group();
  const jam = new THREE.MeshPhysicalMaterial({ color: '#c8203f', roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.1, emissive: '#a3102c', emissiveIntensity: 0.3 });
  const glass = plastic('#cfe6ea', 0.12);
  g.add(mesh(softBox(w - 0.1, h - 1, d - 0.1, 0.75, 6), jam, 0, (h - 1) / 2 + 0.12), mesh(softBox(w - 0.02, 0.34, d - 0.02, 0.16, 3), glass, 0, 0.17));
  g.add(mesh(softBox(w - 0.5, 0.5, d - 0.5, 0.2, 4), glass, 0, h - 1));
  // Whole berries pressed against the glass.
  const fruit = plastic('#e8486a', 0.2);
  scatter(g, ball, fruit, rim(w - 1.4, d - 1.4, 0.8, 0.56).map(({ x, z, front }, i) => ({ at: [x, 0.9 + ((i * 7) % 10) * 0.1 * (h - 2.6), z], size: front ? [0.34, 0.38, 0.16] : [0.16, 0.38, 0.34] })));
  // Paper label with a heart, on both sides that show.
  const paper = fabric('cardboard', C.cream, { tile: 1.6 });
  const [lh, y] = [h * 0.42, (h - 1) * 0.48];
  g.add(mesh(softBox(w * 0.56, lh, 0.1, 0.045, 3), paper, 0, y, d / 2 - 0.03), mesh(softBox(0.1, lh, d * 0.56, 0.045, 3), paper, -w / 2 + 0.03, y));
  badge(g, heartShape(lh * 0.3), fabric('felt', C.coral, { tile: 1 }), w - 0.06, d - 0.06, y);
  // The cloth, gathered by a ribbon, with a frill under it.
  const cloth = fabric('felt', '#e8776a', { tile: 2.4, pattern: 'gingham', ink: 1.35 });
  g.add(mesh(softBox(w + 0.08, 0.55, d + 0.08, 0.22, 4), cloth, 0, h - 0.275));
  g.add(mesh(softBox(w - 0.14, 0.2, d - 0.14, 0.09, 3), fabric('felt', C.butter, { tile: 1 }), 0, h - 0.68));
  scatter(g, ball, cloth, rim(w, d, 0.6, 0.04).map(({ x, z, front }) => ({ at: [x, h - 0.86, z], size: front ? [0.34, 0.24, 0.12] : [0.12, 0.24, 0.34], turn: front ? [-0.35, 0, 0] : [0, 0, -0.35] })));
  return g;
}

/** An enamel mug upside down: a flat round top. `r` is its radius up there. */
function mug(r: number, h: number, color: string) {
  const g = new THREE.Group();
  g.add(mesh(lathe([[r + 0.02, 0], [r + 0.12, 0.08], [r + 0.02, 0.18], [r, 0.4], [r, h - 0.3], [r - 0.08, h - 0.08], [r - 0.25, h], [0, h]], 64), plastic(color, 0.35)));
  for (const y of [0.55, h - 0.55]) g.add(mesh(new THREE.TorusGeometry(r, 0.07, 10, 64).rotateX(Math.PI / 2), plastic(C.white, 0.35), 0, y));
  scatter(g, ball, plastic(C.white, 0.35), Array.from({ length: 30 }, (_, i) => ({ at: [Math.cos(i * 0.628 + (i % 3) * 0.2) * r, 1.3 + (i % 3) * ((h - 2.6) / 2), Math.sin(i * 0.628 + (i % 3) * 0.2) * r], size: [0.16, 0.16, 0.16] })));
  const ear = mesh(new THREE.TorusGeometry(h * 0.24, 0.2, 14, 40), plastic(color, 0.35), r * 0.72, h * 0.5, r * 0.72);
  ear.rotation.y = -Math.PI / 4;
  g.add(ear);
  g.add(mesh(new THREE.TorusGeometry(r - 0.45, 0.05, 8, 56).rotateX(Math.PI / 2), plastic(C.white, 0.35), 0, h));
  return g;
}

/** A tall honey pot. */
function honey(r: number, h: number) {
  const g = new THREE.Group();
  const amber = new THREE.MeshPhysicalMaterial({ color: '#eb9a1c', roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.1, emissive: '#c36c06', emissiveIntensity: 0.3 });
  const body = h - 1.3;
  g.add(mesh(lathe([[r - 0.2, 0], [r, 0.25], [r, body - 0.5], [r - 0.25, body], [r - 0.35, body + 0.3], [0, body + 0.3]], 64), amber));
  g.add(mesh(lathe([[r - 0.15, 0], [r + 0.02, 0.18], [r + 0.02, 0.36]], 64), plastic('#cfe6ea', 0.12)));
  // Lid like a beehive's top, honey running out from under it.
  const lid = fabric('rib', '#f6cf6a', { repeat: [5, 0.7] });
  g.add(mesh(lathe([[r + 0.06, body + 0.3], [r + 0.1, body + 0.45], [r + 0.1, h - 0.2], [r - 0.08, h], [0, h]], 64), lid));
  scatter(g, ball, amber, Array.from({ length: 13 }, (_, i) => { const a = i * 0.483; const l = 0.4 + ((i * 7) % 5) * 0.22; return { at: [Math.cos(a) * r, body + 0.2 - l / 2, Math.sin(a) * r], size: [0.3, l / 2 + 0.24, 0.3] }; }));
  // A bee on the label.
  const at = v(-1, 0, 1).normalize().multiplyScalar(r + 0.02);
  const label = new THREE.Group();
  label.add(mesh(new THREE.CylinderGeometry(1, 1, 0.14, 40).rotateX(Math.PI / 2), fabric('cardboard', C.cream, { tile: 1.6 })));
  label.add(mesh(new THREE.SphereGeometry(0.42, 20, 14).scale(1.25, 0.9, 0.35), fabric('felt', C.butter, { tile: 1 }), 0, -0.08, 0.12));
  for (const x of [-0.18, 0.12]) label.add(mesh(softBox(0.13, 0.68, 0.16, 0.05, 2), fabric('felt', C.ink, { tile: 1 }), x, -0.08, 0.22));
  for (const s of [-1, 1]) { const w = mesh(new THREE.SphereGeometry(0.24, 14, 10).scale(0.7, 1.2, 0.25), fabric('felt', C.white, { tile: 1 }), s * 0.2, 0.42, 0.12); w.rotation.z = -s * 0.4; label.add(w); }
  label.position.set(at.x, body * 0.55, at.z);
  label.rotation.y = -Math.PI / 4;
  g.add(label);
  return g;
}

const cherry = () => {
  const g = new THREE.Group();
  g.add(mesh(new THREE.SphereGeometry(0.55, 28, 20), plastic('#d8334a', 0.2), 0, 0.5));
  g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v(0, 0.95, 0), v(0.08, 1.4, 0), v(0.38, 1.8, 0)]), 20, 0.05, 8), thread(C.leaf)));
  return g;
};

function build(f: FoodDef, w: number, h: number, d: number, rng: Rng) {
  if (f.kind === 'cake') return cake(w, h, d, rng, f.color ?? '#f6a9b8');
  if (f.kind === 'sandwich') return sandwich(w, h, d, rng);
  if (f.kind === 'tray') return tray(w, h, d);
  if (f.kind === 'tin') return tin(w, h, d);
  if (f.kind === 'jar') return jar(w, h, d);
  if (f.kind === 'jumpers') return jumpers(w, h, d, rng, f.color ?? C.teal);
  if (f.kind === 'cone') return cone(w / 2 / ROUND, h, f.color ?? C.coral);
  if (f.kind === 'basket') return basket(w, h, d);
  if (f.kind === 'mug') return mug(w / 2 / ROUND, h, f.color ?? '#5aa6a0');
  return honey(w / 2 / ROUND, h);
}

export function buildFood(root: THREE.Object3D, world: World) {
  const rng = new Rng(61);
  for (const f of LEVEL.food ?? []) {
    const [z0, z1, y] = [f.z0 ?? -HALF, f.z1 ?? HALF, f.y ?? 0];
    const [w, d, h] = [f.x1 - f.x0, z1 - z0, f.top - y];
    const g = build(f, w, h, d, rng);
    g.position.set((f.x0 + f.x1) / 2, y, (z0 + z1) / 2);
    root.add(g);
    world.box(f.x0, f.x1, y, f.top, z0, z1, 'prop');
    if (f.kind === 'cake' && y) {
      // The cherry on top, towards the back, out of the way.
      const c = cherry();
      c.position.set(w / 2 - 0.9, h, -d / 2 + 0.8);
      g.add(c);
      const [cx, cz] = [f.x1 - 0.9, z0 + 0.8];
      world.box(cx - 0.44, cx + 0.44, f.top, f.top + 1, cz - 0.44, cz + 0.44, 'prop');
    }
    if (f.kind === 'mug') {
      const b = button(C.white, 0.3, C.coral);
      b.position.y = h + 0.02;
      g.add(b);
      // Its handle. As tall as the mug, or it would be a step on the way up.
      const [r, out] = [(w / 2 / ROUND) * 0.72, (h * 0.24 + 0.2) * Math.SQRT1_2];
      const [ex, ez] = [(f.x0 + f.x1) / 2 + r, (z0 + z1) / 2 + r];
      world.box(ex, ex + out, y, f.top, ez, ez + out, 'prop');
    }
  }
}
