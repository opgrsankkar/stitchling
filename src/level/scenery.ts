import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { button, cottonGeo, cutout, mesh, pomGeo, softBox, starShape, Stitcher, yarnBallGeo } from '../art/geo';
import { C, fabric, metal, plastic, thread } from '../art/materials';
import { Rng } from '../core/math';
import { yarnHill } from './basketScenery';
import { HALF, LEVEL } from './current';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function pomTree(rng: Rng, tint: string, s = 1): THREE.Group {
  const g = new THREE.Group();
  const mat = fabric('plush', tint, { tile: 0.9, side: THREE.DoubleSide });
  const trunk = mesh(new THREE.CylinderGeometry(0.11, 0.17, 1.5, 12), fabric('wood', '#c99561', { repeat: [0.6, 1] }), 0, 0.75);
  g.add(trunk);
  const n = rng.int(1, 3);
  for (let i = 0; i < n; i++) {
    const p = mesh(bigPom, mat, i ? rng.range(-0.55, 0.55) : 0, 1.95 + (i ? rng.range(-0.25, 0.75) : 0.1), i ? rng.range(-0.5, 0.5) : 0);
    p.scale.setScalar(i ? rng.range(0.5, 0.72) : 0.98);
    p.rotation.set(rng.range(0, 6), rng.range(0, 6), 0);
    g.add(p);
  }
  g.scale.setScalar(s);
  return g;
}
const bigPom = pomGeo(420, 3);

/** Slotted-card pine: two cut-outs crossed at right angles. */
function cardTree(tint: string, s = 1) {
  const sh = new THREE.Shape();
  sh.moveTo(-0.14, 0); sh.lineTo(-0.14, 0.5); sh.lineTo(-0.9, 0.5); sh.lineTo(-0.42, 1.25); sh.lineTo(-0.7, 1.25); sh.lineTo(-0.3, 1.95); sh.lineTo(-0.48, 1.95);
  sh.lineTo(0, 2.8); sh.lineTo(0.48, 1.95); sh.lineTo(0.3, 1.95); sh.lineTo(0.7, 1.25); sh.lineTo(0.42, 1.25); sh.lineTo(0.9, 0.5); sh.lineTo(0.14, 0.5); sh.lineTo(0.14, 0);
  const g = new THREE.Group();
  const geo = cutout(sh, 0.09, 0);
  const mats = [fabric('cardboard', tint, { tile: 2 }), fabric('corrugated', C.kraft, { tile: 0.35 })];
  const a = mesh(geo, mats);
  const b = mesh(geo, mats);
  b.rotation.y = Math.PI / 2;
  g.add(a, b);
  g.rotation.y = 0.35;
  g.scale.setScalar(s);
  return g;
}

function buttonFlower(rng: Rng) {
  const g = new THREE.Group();
  const h = rng.range(0.5, 1.15);
  const petal = rng.pick([C.coral, C.pink, C.butter, C.white, C.lilac]);
  g.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, h, 6), fabric('felt', C.pine, { tile: 1 }), 0, h / 2));
  const head = new THREE.Group();
  const pg = new THREE.SphereGeometry(0.15, 10, 8).scale(1.15, 0.35, 0.75);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const p = mesh(pg, fabric('felt', petal, { tile: 1 }), Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2);
    p.rotation.y = -a;
    head.add(p);
  }
  const b = button(rng.pick([C.mustard, C.berry, C.teal]), 0.14, C.white);
  b.position.y = 0.05;
  head.add(b);
  head.position.y = h;
  head.rotation.set(0.55, rng.range(-0.5, 0.3), 0.35);
  g.add(head);
  return g;
}

function spool(color: string, s = 1) {
  const g = new THREE.Group();
  const wood = fabric('wood', '#e6c290', { tile: 1.2 });
  const flange = new THREE.CylinderGeometry(0.8, 0.86, 0.22, 30);
  g.add(mesh(flange, wood, 0, 0.11), mesh(flange, wood, 0, 1.75));
  g.add(mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.45, 30), fabric('rib', color, { repeat: [0.4, 1.2] }), 0, 0.94));
  g.scale.setScalar(s);
  return g;
}

function pin(color: string, h: number) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.03, 0.02, h, 8), metal, 0, h / 2), mesh(new THREE.SphereGeometry(0.17, 18, 14), plastic(color), 0, h));
  return g;
}

export function cloud(rng: Rng, s = 1) {
  const g = new THREE.Group();
  const m = fabric('plush', C.white, { repeat: [3, 2], sheen: 1 });
  const n = rng.int(4, 6);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1) - 0.5;
    const c = mesh(cottons[i % cottons.length], m, t * 2.5, rng.range(-0.1, 0.22) + (0.25 - t * t) * 1.3, rng.range(-0.3, 0.3));
    c.scale.setScalar(0.55 + (0.25 - t * t) * 1.5);
    c.rotation.set(rng.range(0, 6), rng.range(0, 6), 0);
    g.add(c);
  }
  g.scale.setScalar(s);
  return g;
}
const cottons = [1, 2, 3].map((i) => cottonGeo(i, 4));

/** Pennants strung between pencils along the back of the path. */
function bunting(parent: THREE.Object3D, x0: number, x1: number, rng: Rng) {
  const y = 2.7;
  const z = -HALF - 1.85; // behind the signs
  const colors = [C.coral, C.butter, C.teal, C.pink, C.mint];
  const tri = new THREE.Shape();
  tri.moveTo(-0.27, 0); tri.lineTo(0.27, 0); tri.lineTo(0, -0.62); tri.closePath();
  const tg = cutout(tri, 0.03, 0.012);
  const by = new Map<string, THREE.BufferGeometry[]>();
  const n = Math.round((x1 - x0) / 0.82);
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = v(x0 + (x1 - x0) * t, y - 4 * 0.75 * t * (1 - t), z);
    pts.push(p);
    if (i === 0 || i === n) continue;
    const c = colors[i % colors.length];
    const g = tg.clone().rotateX(rng.range(-0.15, 0.15)).translate(p.x, p.y, p.z);
    const l = by.get(c);
    if (l) l.push(g);
    else by.set(c, [g]);
  }
  for (const [c, l] of by) parent.add(mesh(mergeGeometries(l)!, fabric('felt', c, { tile: 1 })));
  parent.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, 0.022, 5), thread(C.cream)));
  for (const [i, x] of [x0, x1].entries()) {
    const col = i ? C.mustard : C.coral;
    parent.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.9, 6), plastic(col, 0.5), x, 1.35, z));
    parent.add(mesh(new THREE.ConeGeometry(0.1, 0.26, 6), fabric('wood', '#ecc996', { tile: 1 }), x, 2.93, z));
    parent.add(mesh(new THREE.ConeGeometry(0.035, 0.1, 6), plastic(C.ink), x, 3.03, z));
  }
}

function hill(r: number, tint: string, st: Stitcher, x: number, y: number, z: number) {
  const g = mesh(new THREE.SphereGeometry(1, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2).scale(r, r * 0.92, r * 0.85), fabric('felt', tint, { repeat: [r * 1.6, r * 0.5], pattern: 'dots', ink: 1.13 }), x, y, z);
  // Seam running over the crown, on the camera side.
  for (const off of [-0.5, 0.35]) {
    let prev: THREE.Vector3 | null = null;
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * Math.PI * 0.5;
      const px = Math.sin(off) * Math.cos(a);
      const pz = Math.cos(off) * Math.cos(a);
      const p = v(x + px * r * 1.005, y + Math.sin(a) * r * 0.925, z + pz * r * 0.855);
      if (prev) st.line(C.cream, prev, p, v(px, Math.sin(a), pz).normalize(), 0.2, 0.14, 0.032);
      prev = p;
    }
  }
  return g;
}

export function buildScenery(root: THREE.Group) {
  const rng = new Rng(1985);
  const st = new Stitcher();
  const isGap = (x: number, pad = 0) => !LEVEL.ground.some((g) => x > g.x0 + (g.x0 === -9 ? 0 : pad && LEVEL.ground.some((h) => h.x1 === g.x0) ? 0 : pad) && x < g.x1 - (LEVEL.ground.some((h) => h.x0 === g.x1) ? 0 : pad));
  const { nook } = LEVEL;
  const inPocket = (x: number, z: number) => !!nook && x > nook.x0 && x < nook.x1 && z > nook.z0;

  /** On (or within `pad` of) a walkable lawn: keep it flat and clear. */
  const onLawn = (x: number, z: number, pad = 0) => LEVEL.lawns.some((l) => x > l.x0 - pad && x < l.x1 + pad && z > l.z0 - pad);

  // Rolling felt meadow behind the path, one piece per unbroken run of ground.
  const depth = 11;
  for (const [x0, x1, tint, trees] of LEVEL.meadows) {
    const len = x1 - x0;
    const g = new THREE.PlaneGeometry(len, depth, Math.round(len * 1.2), 14).rotateX(-Math.PI / 2);
    g.translate((x0 + x1) / 2, 0, -HALF - depth / 2);
    const p = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      const back = Math.min(1, (-HALF - z) / 3);
      const edge = Math.min(1, Math.min(x - x0, x1 - x) / 2.5);
      const n = Math.sin(x * 0.55) * 0.28 + Math.sin(x * 0.23 + z * 0.7) * 0.34 + 0.35;
      p.setY(i, onLawn(x, z, 0.9) ? -0.03 : inPocket(x, z) ? -0.36 : -0.28 + Math.max(0, n) * back * edge);
      // Tuck the lawn under the rounded edge of the quilt so no backing shows.
      if (onLawn(x, z, 0.9) && z > -HALF - 0.01) p.setZ(i, -HALF + 0.3);
      uv.setXY(i, x, -z);
    }
    g.computeVertexNormals();
    const m = mesh(g, fabric('felt', tint, { tile: 3 }));
    m.castShadow = false;
    root.add(m);

    for (const [x, open] of [[x0, LEVEL.pits.some((q) => q.x1 === x0)], [x1, LEVEL.pits.some((q) => q.x0 === x1)]] as const) {
      if (open) root.add(mesh(new THREE.CapsuleGeometry(0.14, depth - 0.4, 6, 12).rotateX(Math.PI / 2), fabric('felt', tint, { tile: 1.5 }), x, -0.38, -HALF - depth / 2));
    }

    // Hills at the very back.
    let hills = 0;
    for (let x = x0 + 4; x < x1 - 3; x += rng.range(5.5, 9)) {
      const r = rng.range(2.1, 3.7);
      if (isGap(x, r * 0.8) || (nook && x > nook.x0 - 3.4 && x < nook.x1 + 3.4)) continue;
      // In the knitting basket every other hill is a ball of yarn.
      if (LEVEL.shell && hills++ % 2 === 0) root.add(yarnHill(r * 0.8, rng.pick(trees), x, -0.5, -HALF - depth + 2.2, hills));
      else root.add(hill(r, rng.pick(trees), st, x, -0.5, -HALF - depth + 2.2 + rng.range(-0.6, 0.6)));
    }
    // Planting.
    for (let x = x0 + 1.4; x < x1 - 1; x += rng.range(1.1, 2)) {
      const z = -HALF - rng.range(2.5, 6.6);
      if (isGap(x, 1.1) || inPocket(x, z) || inPocket(x, z - 1) || onLawn(x, z, 1.3)) continue;
      const k = rng.next();
      let o: THREE.Object3D;
      if (k < 0.32) o = pomTree(rng, rng.pick(trees), rng.range(0.8, 1.15));
      else if (k < 0.5) o = cardTree(rng.pick([C.leaf, C.pine, C.kraft, C.teal]), rng.range(0.75, 1.1));
      else if (k < 0.8) o = buttonFlower(rng);
      else if (k < 0.87) o = spool(rng.pick([C.coral, C.teal, C.mustard, C.lilac]), rng.range(0.5, 0.8));
      else if (k < 0.93) o = pin(rng.pick([C.coral, C.butter, C.sky]), rng.range(1.2, 2.1));
      else {
        o = mesh(yarn, fabric('felt', rng.pick([C.coral, C.butter, C.lilac, C.sky]), { repeat: [3, 0.4] }));
        const s = rng.range(0.4, 0.75);
        o.scale.setScalar(s);
        o.position.y = s * 0.8;
      }
      o.position.x = x;
      o.position.z = z;
      if (!o.rotation.y) o.rotation.y = rng.range(-0.6, 0.6);
      if (!underTail(x, z)) root.add(o);
    }
    // Low flowers right at the lip of the path.
    for (let x = x0 + 1; x < x1 - 1; x += rng.range(1.3, 3.2)) {
      if (inPocket(x, -5) || onLawn(x, -5)) continue;
      const f = buttonFlower(rng);
      f.scale.setScalar(0.62);
      f.position.set(x, -0.2, -HALF - rng.range(0.35, 1.1));
      if (!underTail(x, f.position.z)) root.add(f);
    }
  }
  for (const [a, b] of LEVEL.bunting) bunting(root, a + 0.15, b - 0.15, rng);

  // Pom-pom hedges mark where a lawn stops.
  for (const l of LEVEL.lawns) {
    const spots: [number, number][] = [];
    for (let x = l.x0 + 0.3; x < l.x1 + 0.4; x += 0.82) spots.push([x, l.z0 - 0.42]);
    for (let z = l.z0 + 0.4; z < l.z1 - 0.2; z += 0.82) spots.push([l.x1 + 0.42, z]);
    spots.forEach(([x, z], i) => {
      const h = mesh(bigPom, fabric('plush', [C.leaf, C.moss, C.mint][i % 3], { tile: 0.9, side: THREE.DoubleSide }), x, 0.36, z);
      h.scale.setScalar(rng.range(0.5, 0.62));
      h.rotation.set(rng.range(0, 6), rng.range(0, 6), 0);
      root.add(h);
    });
  }

  // Cotton clouds on strings behind, and drifting underneath in front.
  const string = fabric('felt', C.cream, { tile: 1 });
  for (let x = -14; x < LEVEL.end + 8; x += rng.range(8, 13)) {
    const c = cloud(rng, rng.range(0.9, 1.45));
    c.position.set(x, rng.range(5.2, 8.2), -HALF - depth - rng.range(0.5, 4.5));
    c.rotation.y = -0.6;
    const s = mesh(new THREE.CylinderGeometry(0.018, 0.018, 24, 4), string, 0, 12.6);
    s.castShadow = false;
    c.add(s);
    root.add(c);
  }
  for (let x = -16; x < LEVEL.end + 10; x += rng.range(4.5, 8)) {
    const c = cloud(rng, rng.range(0.9, 1.9));
    c.position.set(x, rng.range(-8.4, -5.8), HALF + rng.range(3.5, 15));
    c.rotation.y = rng.range(-1, 0.4);
    root.add(c);
  }
  // Clouds sitting down in the pits, so a gap reads as depth and not a hole.
  for (const [x, z] of LEVEL.pitClouds) {
    const c = cloud(rng, 1.1);
    c.position.set(x, -7.6, z);
    root.add(c);
  }

  // The crafter's bedspread, far below.
  const quilt = mesh(new THREE.PlaneGeometry(330, 170).rotateX(-Math.PI / 2), fabric('knit', '#86c3d6', { repeat: [44, 23], pattern: 'plain' }), 105, -10.5, -10);
  quilt.castShadow = false;
  root.add(quilt);
  for (let i = 0; i < 44; i++) {
    const s = mesh(cutout(starShape(0.8, 0.5), 0.12, 0.05).rotateX(-Math.PI / 2), fabric('felt', rng.pick([C.white, C.butter, '#b7e0ea']), { tile: 1 }), rng.range(-20, 238), -10.4, rng.range(6, 24));
    s.rotation.y = rng.range(0, 6);
    root.add(s);
  }
  st.build(root);
}
const yarn = yarnBallGeo(30, 4);

/** Where the kitten's tail hangs and swings. */
const underTail = (x: number, z: number) => [...LEVEL.tails, LEVEL.goodbye].some((t) => Math.abs(x - t.x) < 6 && Math.abs(z - t.z) < 2.4);

/** Denim bonus room: the inside of somebody's jeans pocket. */
export function buildPocket(root: THREE.Group, z: number) {
  const rng = new Rng(64);
  const st = new Stitcher();
  const floor = [fabric('denim', C.denim, { tile: 2 }), fabric('denim', '#355377', { tile: 2 }), fabric('denim', '#4b74a3', { tile: 2 })];
  for (let i = 0; i < 6; i++)
    for (let k = 0; k < 2; k++) {
      root.add(mesh(softBox(3, 0.6, 3.5, 0.14), floor[(i * 2 + k) % 3], 1.5 + i * 3, -0.3, z - 1.75 + k * 3.5));
      st.rectTop(C.mustard, i * 3 + 0.17, i * 3 + 2.83, z - 3.33 + k * 3.5, z - 0.17 + k * 3.5, 0.012);
    }
  root.add(mesh(softBox(18.6, 1.4, 7.4, 0.2), fabric('denim', C.navy, { tile: 2 }), 9, -1.2, z));
  const wall = fabric('denim', '#34527a', { tile: 2.2 });
  root.add(mesh(softBox(19.4, 8, 0.8, 0.3), wall, 9.2, 3.6, z - 3.95), mesh(softBox(0.8, 8, 7.8, 0.3), wall, 18.5, 3.6, z - 0.3));
  for (const y of [0.9, 1.15, 6.2, 6.45]) {
    st.line(C.mustard, v(0, y, z - 3.53), v(18, y, z - 3.53), v(0, 0, 1), 0.26, 0.14, 0.035);
    st.line(C.mustard, v(18.08, y, z - 3.4), v(18.08, y, z + 3.4), v(-1, 0, 0), 0.26, 0.14, 0.035);
  }
  const brass = new THREE.MeshStandardMaterial({ color: '#d79a4a', metalness: 0.9, roughness: 0.32 });
  const rivet = new THREE.SphereGeometry(0.22, 16, 10).scale(1, 1, 0.45);
  for (const x of [0.6, 6.2, 11.8, 17.3]) root.add(mesh(rivet, brass, x, 6.9, z - 3.5));
  // Pocket debris: coins, lint, a key.
  const coin = new THREE.CylinderGeometry(0.62, 0.62, 0.1, 30);
  for (const [x, y, dz, r] of [[1.2, 0.62, -3.2, 0.25], [2.1, 0.5, -3.1, 0.35], [12.7, 0.62, -3.2, 0.2]]) {
    const c = mesh(coin, brass, x, y, z + dz);
    c.rotation.x = Math.PI / 2 - r;
    root.add(c);
  }
  for (let i = 0; i < 9; i++) {
    const l = mesh(cottonGeo(20 + i, 2), fabric('plush', rng.pick(['#9aa7bd', '#c9b7c9', '#8796b4']), { repeat: [1, 1] }), rng.range(0.4, 17.4), 0.12, z + rng.pick([-3.1, 3.1]) + rng.range(-0.2, 0.2));
    l.scale.setScalar(rng.range(0.14, 0.32));
    root.add(l);
  }
  // Fairy lights.
  const pts = Array.from({ length: 25 }, (_, i) => v(0.3 + i * 0.73, 5.5 - Math.abs(Math.sin((i / 24) * Math.PI * 3)) * 0.85, z - 3.35));
  root.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 70, 0.025, 5), thread(C.pine)));
  const bulb = new THREE.SphereGeometry(0.1, 12, 10);
  const cols = ['#ffd27a', '#ff9a7a', '#9fe8d2', '#ffc2dd'];
  pts.forEach((p, i) => {
    const m = new THREE.Mesh(bulb, new THREE.MeshBasicMaterial({ color: new THREE.Color(cols[i % 4]).multiplyScalar(1.9) }));
    m.position.copy(p).add(v(0, -0.1, 0.05));
    root.add(m);
  });
  st.build(root);
}
