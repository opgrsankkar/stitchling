import * as THREE from 'three';
import { Rng } from '../core/math';
import { button, cutout, heartShape, mesh, softBox, starShape, Stitcher } from '../art/geo';
import { C, fabric } from '../art/materials';

/** What there is to climb on in the knitting basket: folded jumpers, cones of yarn, and the big basket itself. */

/** A pile of folded jumpers. Only the top one shows its collar. */
export function jumpers(w: number, h: number, d: number, rng: Rng, color: string) {
  const g = new THREE.Group();
  const tints = [color, C.cream, C.teal, '#e9826a', C.butter, C.lilac, C.sky, C.leaf].filter((c, i, a) => a.indexOf(c) === i);
  const n = Math.max(1, Math.round(h / 0.78));
  const each = h / n;
  let last = 0;
  for (let i = n - 1; i >= 0; i--) {
    // From the top down, so that the one that shows most has the colour asked for.
    const k = i === n - 1 ? 0 : (last + rng.int(1, tints.length - 1)) % tints.length;
    last = k;
    const y = each * i;
    const pattern = rng.pick(['plain', 'stripes', 'dots', 'plain'] as const);
    const wool = fabric('knit', tints[k], { tile: 1.5, pattern, ink: 1.25 });
    // Folded once: two thick layers and the fold between them.
    const half = each / 2;
    for (const s of [0, 1]) g.add(mesh(softBox(w - 0.02 - s * 0.03, half + 0.03, d - 0.02 - s * 0.03, half * 0.46, 4), wool, 0, y + half * (s + 0.5)));
    // A ribbed cuff peeping out at the front, and at the side.
    const cuff = fabric('rib', tints[(k + 3) % tints.length], { tile: 1 });
    const at = rng.range(-w * 0.25, w * 0.25);
    g.add(mesh(softBox(Math.min(0.9, w * 0.35), half * 0.8, 0.16, 0.07, 3), cuff, at, y + half * 0.52, d / 2 + 0.02));
    g.add(mesh(softBox(0.16, half * 0.8, Math.min(1, d * 0.3), 0.07, 3), cuff, -w / 2 - 0.02, y + half * 0.52, rng.range(-d * 0.25, d * 0.25)));
  }
  // The collar and two buttons, sewn flat on top.
  const neck = mesh(new THREE.TorusGeometry(0.42, 0.075, 10, 30).rotateX(Math.PI / 2).scale(1.3, 0.55, 1), fabric('rib', C.cream, { repeat: [6, 0.6] }), 0, h, -d * 0.24);
  neck.receiveShadow = true;
  g.add(neck);
  for (const z of [0.05, 0.62]) {
    const b = button(C.white, 0.13, C.coral);
    b.position.set(0, h + 0.01, -d * 0.24 + 0.6 + z);
    if (-d * 0.24 + 0.6 + z < d / 2 - 0.2) g.add(b);
  }
  return g;
}

/** A tall cone of machine yarn with a flat wooden lid to stand on. `r` is the radius of the lid. */
export function cone(r: number, h: number, color: string) {
  const g = new THREE.Group();
  const lathe = (pts: [number, number][], m: THREE.Material) => mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 52), m);
  const wood = fabric('wood', '#e6c290', { tile: 1.2 });
  g.add(lathe([[0, h - 0.3], [r - 0.06, h - 0.3], [r, h - 0.25], [r, h - 0.06], [r - 0.06, h], [0, h]], wood));
  // Yarn in fat rows, a little wider lower down.
  const pts: [number, number][] = [];
  const rows = Math.round((h - 0.3) / 0.16);
  for (let i = 0; i <= rows * 4; i++) {
    const y = ((h - 0.3) * i) / (rows * 4);
    pts.push([r * (0.93 - 0.13 * (y / h)) + Math.abs(Math.sin((i / 4) * Math.PI)) * 0.05, y]);
  }
  g.add(lathe(pts, fabric('felt', color, { repeat: [8, h * 0.9] })));
  g.add(lathe([[r * 0.96, 0], [r * 0.99, 0.08], [r * 0.99, 0.24], [r * 0.9, 0.3]], wood));
  const star = mesh(cutout(starShape(r * 0.42, 0.5), 0.02, 0).rotateX(-Math.PI / 2), fabric('felt', color, { tile: 1 }), 0, h + 0.012);
  star.rotation.y = -Math.PI / 4;
  g.add(star);
  return g;
}

/** The basket: woven sides, a braided rim, and a cloth lid to walk about on. */
export function basket(w: number, h: number, d: number) {
  const g = new THREE.Group();
  const cane = ['#d8a866', '#c8924e'].map((c) => fabric('wood', c, { tile: 1.6 }));
  g.add(mesh(softBox(w - 0.3, h - 0.3, d - 0.3, 0.2, 3), fabric('weave', '#8a5a30', { tile: 1.6 }), 0, (h - 0.3) / 2));
  // Woven for real: canes going in and out of uprights, on the two sides that show.
  const rows = Math.round((h - 0.75) / 0.36);
  const strand = (len: number) => {
    const step = 0.62;
    const n = Math.round(len / step) * 4;
    const pts = Array.from({ length: n + 1 }, (_, i) => new THREE.Vector3(-len / 2 + (len * i) / n, 0, Math.cos((i / 4) * Math.PI) * 0.09));
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, 0.155, 7);
  };
  const [front, side] = [strand(w - 0.1), strand(d - 0.1)];
  for (const [geo, len, turn] of [[front, w, 0], [side, d, -Math.PI / 2]] as const) {
    const lists: THREE.Matrix4[][] = [[], []];
    for (let i = 0; i < rows; i++) {
      const m = new THREE.Matrix4().makeRotationY(turn);
      const out = (turn ? w : d) / 2 - 0.13;
      // Every other row goes the other way round the uprights.
      const flip = new THREE.Matrix4().makeScale(1, 1, i % 2 ? -1 : 1);
      m.setPosition(turn ? -out : 0, 0.42 + i * 0.36, turn ? 0 : out);
      lists[i % 2].push(m.multiply(flip));
    }
    lists.forEach((l, k) => l.forEach((m) => {
      const o = mesh(k ? flipped(geo) : geo, cane[k]);
      const at = new THREE.Vector3().setFromMatrixPosition(m);
      o.position.copy(at);
      o.rotation.y = turn;
      g.add(o);
    }));
    const posts = Math.round(len / 0.62);
    for (let i = 0; i <= posts; i++) {
      const q = -len / 2 + (len * i) / posts;
      const p = mesh(new THREE.CylinderGeometry(0.07, 0.07, h - 0.4, 7), cane[1]);
      if (turn) p.position.set(-w / 2 + 0.13, (h - 0.4) / 2, q);
      else p.position.set(q, (h - 0.4) / 2, d / 2 - 0.13);
      g.add(p);
    }
  }
  // Braided round the top and the bottom.
  for (const y of [h - 0.27, 0.16]) for (const phase of [0, Math.PI]) {
    const braid = (len: number) => {
      const n = Math.round(len * 5);
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: n + 1 }, (_, i) => new THREE.Vector3(-len / 2 + (len * i) / n, Math.sin(i * 0.75 + phase) * 0.11, Math.cos(i * 0.75 + phase) * 0.08))), n * 2, 0.15, 7);
    };
    const a = mesh(braid(w + 0.1), cane[phase ? 1 : 0], 0, y, d / 2 - 0.02);
    const b = mesh(braid(d + 0.1), cane[phase ? 1 : 0], -w / 2 + 0.02, y, 0);
    b.rotation.y = -Math.PI / 2;
    g.add(a, b);
  }
  // The lid: gingham squares, stitched.
  const n = Math.round(w / 3.5);
  const st = new Stitcher();
  for (let i = 0; i < n; i++) for (const k of [0, 1]) {
    const x = -w / 2 + ((i + 0.5) * w) / n;
    const z = (k - 0.5) * (d / 2);
    const [pw, pd] = [w / n, d / 2];
    g.add(mesh(softBox(pw + 0.01, 0.34, pd + 0.01, 0.13, 3), fabric('felt', (i + k) % 2 ? '#f3e3c3' : '#e8958a', { tile: 3, pattern: (i + k) % 2 ? 'dots' : 'gingham', ink: 1.2 }), x, h - 0.17, z));
    st.rectTop(C.white, x - pw / 2 + 0.2, x + pw / 2 - 0.2, z - pd / 2 + 0.2, z + pd / 2 - 0.2, h + 0.01, 0.2, 0.15, 0.03);
  }
  st.build(g);
  // A leather label on the front.
  const tag = mesh(softBox(3.4, 1.7, 0.14, 0.06, 3), fabric('felt', '#a5683a', { tile: 1.6 }), 0, h * 0.5, d / 2 + 0.12);
  g.add(tag, mesh(cutout(heartShape(0.5), 0.1, 0.04), fabric('felt', C.cream, { tile: 1 }), 0, h * 0.5, d / 2 + 0.24));
  return g;
}
const flips = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
/** The same cane, bending the other way. */
function flipped(g: THREE.BufferGeometry) {
  let f = flips.get(g);
  if (!f) {
    f = g.clone().rotateX(Math.PI);
    flips.set(g, f);
  }
  return f;
}
