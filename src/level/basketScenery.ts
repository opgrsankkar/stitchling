import * as THREE from 'three';
import type { World } from '../core/physics';
import { Rng } from '../core/math';
import { button, cutout, heartShape, mesh, softBox, worldUv, yarnBallGeo } from '../art/geo';
import { C, fabric, metal, plastic, thread } from '../art/materials';
import { HOOP, NEEDLE } from '../entities/yarn';
import { HALF, LEVEL } from './current';
import { SLOPES, slopeSolids, type Slope } from './slopes';

/** Everything in the knitting basket that stays put: slopes, needles, soft rolls, the fence and the snail's home. */

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const tube = (pts: THREE.Vector3[], r: number, m: THREE.Material, sides = 8) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.max(8, pts.length * 5), r, sides), m);
/** A straight stick from a to b. */
export function stick(a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material, r2 = r) {
  const s = mesh(new THREE.CylinderGeometry(r2, r, a.distanceTo(b), 14), m);
  s.position.lerpVectors(a, b, 0.5);
  s.quaternion.setFromUnitVectors(v(0, 1, 0), b.clone().sub(a).normalize());
  return s;
}
/** A knitting needle: from its head at a to its point at b. */
export function needle(a: THREE.Vector3, b: THREE.Vector3, r: number, color: string) {
  const g = new THREE.Group();
  const dir = b.clone().sub(a).normalize();
  const tip = b.clone().addScaledVector(dir, -r * 5);
  g.add(stick(a, tip, r, metal), stick(tip, b, r, metal, r * 0.12), mesh(new THREE.SphereGeometry(r * 2.5, 20, 14), plastic(color), a.x, a.y, a.z));
  return g;
}

/** Knitted stripes going up a slope, with a rolled edge along each open side. */
function slope(root: THREE.Object3D, s: Slope) {
  const { x0, x1, y0, y1, colors, over } = s.def;
  const n = Math.round((x1 - x0) / 0.5);
  const w = (x1 - x0) / n;
  const tilt = Math.atan(s.grade);
  for (let i = 0; i < n; i++) {
    const x = x0 + (i + 0.5) * w;
    const row = mesh(softBox(w / Math.cos(tilt) + 0.05, 0.3, s.half * 2, 0.12, 3), fabric('knit', colors[i % colors.length], { tile: 1.4 }), x, s.y(x) - 0.14, s.mid(x));
    row.rotation.z = tilt;
    root.add(row);
  }
  if (s.grade > 0) {
    // A hem along the top. The ball stays up once it is over it.
    const hem = tube([-1, 0, 1].map((e) => v(x1 + 0.1, y1 + 0.03, s.mid(x1) + e * (s.half - 0.12))), 0.1, fabric('rib', C.berry, { repeat: [s.half * 5, 0.6] }));
    root.add(hem);
  }
  if (!over) {
    // Padding underneath: the side the camera sees is one big wedge.
    const [low, high] = [Math.min(y0, y1), Math.max(y0, y1)];
    const p = new THREE.Shape();
    const [foot, head] = y1 > y0 ? [x0, x1] : [x1, x0];
    p.moveTo(foot, low);
    p.lineTo(head, low);
    p.lineTo(head, high - 0.2);
    p.closePath();
    const geo = new THREE.ExtrudeGeometry(p, { depth: HALF * 2 - 0.08, bevelEnabled: false }).translate(0, 0, -HALF + 0.04);
    const g = geo.toNonIndexed();
    worldUv(g);
    root.add(mesh(g, fabric('rib', C.cream, { tile: 2.2 })));
    return;
  }
  // Rolled edges, higher than the middle: it reads as a channel.
  const roll = fabric('rib', C.butter, { repeat: [(x1 - x0) * 1.2, 1] });
  for (const e of [-1, 1]) {
    const pts = Array.from({ length: 25 }, (_, i) => { const x = x0 - 0.1 + ((x1 - x0 + 0.2) * i) / 24; return v(x, s.y(x) + 0.13, s.mid(x) + e * (s.half - 0.1)); });
    root.add(tube(pts, 0.25, roll, 12));
    for (const p of [pts[0], pts[24]]) root.add(mesh(new THREE.SphereGeometry(0.26, 16, 12), fabric('rib', C.butter, { repeat: [2, 1] }), p.x, p.y, p.z));
  }
  // It hangs from two needles underneath, so that it does not float.
  for (const e of [-0.6, 0.6]) {
    const at = (x: number) => v(x, s.y(x) - 0.42, s.mid(x) + e * s.half);
    const mid = s.def.mid!.length > 2 ? s.def.mid![1][0] : (x0 + x1) / 2;
    root.add(stick(at(x0 - 0.6), at(mid), 0.12, metal), stick(at(mid), at(x1 + 0.4), 0.12, metal));
  }
}

/** Two needles side by side, just far enough apart to carry the ball. The hero can balance on one. */
function rails(root: THREE.Object3D, world: World) {
  LEVEL.shell!.rails.forEach(({ x0, x1, y0, y1, z }, i) => {
    for (const s of [-1, 1]) {
      const [head, tip] = [v(x1 + 1, y1 + 0.24, z + s * 1.18), v(x0 - 1, y0 + 0.13, z + s * 0.58)];
      root.add(needle(head, tip, 0.12, [C.berry, C.teal][(i + (s > 0 ? 1 : 0)) % 2]));
      // The hero can step over the head. As tall as it looks, it would trap them behind it.
      const knob = world.box(head.x - 0.26, head.x + 0.26, y1, y1 + 0.3, head.z - 0.26, head.z + 0.26, 'prop', NEEDLE);
      for (const b of [knob, ...world.beam(head, tip, 0.12, NEEDLE)]) b.soft = true;
    }
    // Lashed together with yarn here and there.
    const yarn = thread(C.coral);
    const n = Math.round((x1 - x0) / 2.6);
    for (let k = 1; k <= n; k++) {
      const t = k / (n + 1);
      const p = v(x0 - 1 + (x1 - x0 + 2) * t, y0 + 0.13 + (y1 - y0 + 0.11) * t, z);
      const wide = 0.58 + 0.6 * t;
      root.add(tube([v(p.x, p.y + 0.1, z - wide - 0.1), v(p.x, p.y - 0.14, z - wide), v(p.x, p.y - 0.22, z), v(p.x, p.y - 0.14, z + wide), v(p.x, p.y + 0.1, z + wide + 0.1)], 0.05, yarn));
    }
  });
}

/** Stuffed rolls, like the ones that keep the draught out under a door. */
function rolls(root: THREE.Object3D, world: World) {
  const cloth = fabric('felt', '#e9826a', { tile: 1.2, pattern: 'stripes', ink: 1.35 });
  for (const { a, b, y } of LEVEL.shell!.rolls) {
    const [ya, yb] = typeof y === 'number' ? [y, y] : y;
    const [p, q] = [v(a[0], ya + 0.15, a[1]), v(b[0], yb + 0.15, b[1])];
    // Low enough for the hero to step over, and never sticking out over an edge: somebody may be jumping up there.
    for (const s of world.beam(p, q, 0.15)) {
      s.soft = true;
      s.z0 = Math.max(s.z0, -HALF);
      s.z1 = Math.min(s.z1, HALF);
    }
    const l = p.distanceTo(q);
    const r = mesh(new THREE.CapsuleGeometry(0.19, l - 0.3, 6, 14), cloth);
    r.position.lerpVectors(p, q, 0.5);
    r.quaternion.setFromUnitVectors(v(0, 1, 0), q.clone().sub(p).normalize());
    root.add(r);
    // Tied off at both ends.
    for (const t of [0.35 / l, 1 - 0.35 / l]) {
      const tie = mesh(new THREE.TorusGeometry(0.19, 0.035, 6, 18), thread(C.cream));
      tie.position.lerpVectors(p, q, t);
      tie.quaternion.setFromUnitVectors(v(0, 0, 1), q.clone().sub(p).normalize());
      root.add(tie);
    }
  }
}

/** A fence of knitting needles across the path, with room left for the hoop. */
function fence(root: THREE.Object3D, world: World) {
  const { x, z, r } = LEVEL.shell!.hoop;
  const [a, b, top] = [x, x + 0.5, 3.4];
  world.box(a, b, 0, top, -HALF, z - r, 'prop', HOOP);
  world.box(a, b, 0, top, z + r, HALF, 'prop', HOOP);
  world.box(a, b, r * 2 + 0.02, top, z - r, z + r, 'prop', HOOP);
  const at = x + 0.25;
  const tints = [C.coral, C.teal, C.mustard, C.lilac, C.leaf];
  let i = 0;
  for (let q = -HALF + 0.18; q < HALF; q += 0.51) {
    const gap = Math.abs(q - z) < r + 0.2;
    const h = 2.85 + (i % 2) * 0.35;
    root.add(needle(v(at, h, q), v(at, gap ? r * 2 + 0.1 : -0.5, q), 0.085, tints[i++ % tints.length]));
  }
  // Two strands woven in and out hold it together.
  for (const [y, color] of [[2.35, C.butter], [0.75, C.sky]] as const) {
    for (const s of y > r * 2 ? [0] : [-1, 1]) {
      const [from, to] = s ? (s < 0 ? [-HALF, z - r - 0.1] : [z + r + 0.1, HALF]) : [-HALF, HALF];
      const n = Math.round((to - from) / 0.12);
      root.add(tube(Array.from({ length: n + 1 }, (_, k) => { const q = from + ((to - from) * k) / n; return v(at + Math.cos(((q + HALF - 0.18) / 0.51) * Math.PI) * 0.13, y + Math.sin(q * 3) * 0.04, q); }), 0.07, thread(color)));
    }
  }
}

/** Where the snail lives: a crocheted mat, big felt leaves behind it. */
function home(root: THREE.Object3D, world: World) {
  const { x, z } = LEVEL.shell!.home;
  const g = new THREE.Group();
  const rings: [number, string][] = [[2.15, C.cream], [1.8, C.mint], [1.4, C.cream], [1, C.mint], [0.6, C.cream]];
  rings.forEach(([r, color], i) => {
    g.add(mesh(new THREE.CylinderGeometry(r, r, 0.03, 44), fabric('knit', color, { tile: 1 }), 0, 0.02 + i * 0.012));
    g.add(mesh(new THREE.TorusGeometry(r, 0.05, 8, 48).rotateX(Math.PI / 2), fabric('rib', color, { repeat: [r * 5, 0.5] }), 0, 0.035 + i * 0.012));
  });
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    g.add(mesh(new THREE.TorusGeometry(0.2, 0.045, 6, 16).rotateX(Math.PI / 2), fabric('rib', C.cream, { repeat: [2, 0.5] }), Math.cos(a) * 2.32, 0.035, Math.sin(a) * 2.32));
  }
  const heart = mesh(cutout(heartShape(0.36), 0.03, 0.015).rotateX(-Math.PI / 2), fabric('felt', C.coral, { tile: 1 }), 0, 0.1);
  heart.rotation.y = -Math.PI / 4;
  g.add(heart);
  g.position.set(x, 0, z);
  root.add(g);
  // Leaves big enough to live under.
  const leaf = new THREE.SphereGeometry(1, 22, 14).scale(1, 0.1, 0.52).translate(0.95, 0, 0);
  const vein = new THREE.CapsuleGeometry(0.035, 1.5, 3, 6).rotateZ(Math.PI / 2).translate(0.92, 0.1, 0);
  for (const [px, pz, size] of [[206.8, -3.05, 0.95], [210, -3.3, 1.2], [213.4, -3.2, 1.05], [217.5, -2.6, 1.2]] as const) {
    const p = new THREE.Group();
    p.name = 'leaves';
    for (let i = 0; i < 6; i++) {
      const l = new THREE.Group();
      l.add(mesh(leaf, fabric('felt', i % 2 ? C.leaf : C.moss, { tile: 1.2 })), mesh(vein, thread(C.mint)));
      l.rotation.set(0, i * 1.047 + px, 0.5 + (i % 2) * 0.35, 'YXZ');
      p.add(l);
    }
    const bud = button(C.butter, 0.24, C.coral);
    bud.position.y = 0.5;
    p.add(bud);
    p.position.set(px, 0.04, pz);
    p.scale.setScalar(size);
    root.add(p);
    // The thick of it is solid. The tips of the leaves only brush past.
    const w = size * 0.85;
    world.box(px - w, px + w, 0, size * 0.85, -HALF, pz + w, 'prop');
  }
}

/** The heap of loose ends that the ball has rolled itself into. */
function nest(root: THREE.Object3D) {
  const { x, z } = LEVEL.shell!.start;
  const rng = new Rng(5);
  for (const color of [C.butter, C.leaf, C.sky, C.mustard, C.teal]) {
    const a0 = rng.range(0, 6);
    const pts = Array.from({ length: 26 }, (_, i) => {
      const a = a0 + i * 0.52;
      const r = rng.range(0.9, 2.1);
      return v(x + Math.cos(a) * r, 0.07 + rng.range(0, 0.08), z + Math.sin(a) * r);
    });
    root.add(tube(pts, 0.06, thread(color), 6));
  }
}

const big = yarnBallGeo(34, 21);
/** For the skyline: a ball of yarn as big as a hill, with two needles stuck in it. */
export function yarnHill(r: number, tint: string, x: number, y: number, z: number, i: number) {
  const g = new THREE.Group();
  const b = mesh(big, fabric('felt', tint, { repeat: [6, 0.8] }), 0, r * 0.72);
  b.scale.setScalar(r);
  b.rotation.set(i * 1.3, i * 2.1, 0);
  g.add(b);
  if (i % 2) for (const s of [-1, 1]) g.add(needle(v(s * r * 0.95, r * 2.45, r * 0.1), v(-s * r * 0.5, r * 0.2, 0), 0.13, s > 0 ? C.coral : C.butter));
  g.position.set(x, y, z);
  return g;
}

export function buildBasket(root: THREE.Object3D, world: World) {
  if (!LEVEL.shell) return;
  slopeSolids(world);
  for (const s of SLOPES) slope(root, s);
  rails(root, world);
  rolls(root, world);
  fence(root, world);
  home(root, world);
  nest(root);
}
