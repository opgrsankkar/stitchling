import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../core/math';
import { plastic, thread } from './materials';

const boxes = new Map<string, THREE.BufferGeometry>();

/**
 * Rounded box whose UVs are in world units, so fabric keeps the same thread
 * size no matter how big the box is.
 */
export function softBox(w: number, h: number, d: number, r = 0.12, seg = 3): THREE.BufferGeometry {
  const key = [w, h, d, r, seg].map((n) => +n.toFixed(3)).join();
  let g = boxes.get(key);
  if (g) return g;
  g = new RoundedBoxGeometry(w, h, d, seg, r);
  worldUv(g);
  boxes.set(key, g);
  return g;
}

/** Box-projects UVs from positions, choosing the axis per triangle. */
export function worldUv(g: THREE.BufferGeometry) {
  const p = g.attributes.position;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const n = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    n.copy(b).sub(a).cross(c.sub(a));
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    for (let k = 0; k < 3; k++) {
      const x = p.getX(i + k);
      const y = p.getY(i + k);
      const z = p.getZ(i + k);
      if (ay >= ax && ay >= az) uv.setXY(i + k, x, -z);
      else if (ax >= az) uv.setXY(i + k, z, y);
      else uv.setXY(i + k, x, y);
    }
  }
  uv.needsUpdate = true;
}

export function mesh(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = o.receiveShadow = true;
  return o;
}

/** Collects running stitches and bakes them into one instanced mesh per colour. */
export class Stitcher {
  private runs = new Map<string, THREE.Matrix4[]>();
  private up = new THREE.Vector3(0, 1, 0);

  /** Dashes along a segment. `n` is the surface normal the thread lies on. */
  line(color: string, a: THREE.Vector3, b: THREE.Vector3, n: THREE.Vector3, len = 0.2, gap = 0.13, thick = 0.028) {
    const dir = b.clone().sub(a);
    const total = dir.length();
    if (total < 0.05) return;
    dir.normalize();
    const count = Math.max(1, Math.round(total / (len + gap)));
    const step = total / count;
    const dash = step * (len / (len + gap));
    const list = this.runs.get(color) ?? [];
    this.runs.set(color, list);
    const x = dir.clone().cross(n).normalize();
    const m = new THREE.Matrix4();
    for (let i = 0; i < count; i++) {
      const c = a.clone().addScaledVector(dir, (i + 0.5) * step);
      m.makeBasis(x, dir, n);
      m.scale(new THREE.Vector3(thick, dash / 2, thick * 0.75));
      m.setPosition(c);
      list.push(m.clone());
    }
  }

  /** Closed rectangle of stitches on the top (y) face. */
  rectTop(color: string, x0: number, x1: number, z0: number, z1: number, y: number, len?: number, gap?: number, thick?: number) {
    const v = (x: number, z: number) => new THREE.Vector3(x, y, z);
    this.line(color, v(x0, z0), v(x1, z0), this.up, len, gap, thick);
    this.line(color, v(x0, z1), v(x1, z1), this.up, len, gap, thick);
    this.line(color, v(x0, z0), v(x0, z1), this.up, len, gap, thick);
    this.line(color, v(x1, z0), v(x1, z1), this.up, len, gap, thick);
  }

  build(parent: THREE.Object3D) {
    // One instanced mesh per ~24 world units so frustum culling still helps.
    for (const [color, list] of this.runs) {
      const chunks = new Map<number, THREE.Matrix4[]>();
      for (const m of list) {
        const k = Math.floor(m.elements[12] / 24);
        const c = chunks.get(k);
        if (c) c.push(m);
        else chunks.set(k, [m]);
      }
      for (const c of chunks.values()) {
        const im = new THREE.InstancedMesh(stitchGeo, thread(color), c.length);
        c.forEach((m, i) => im.setMatrixAt(i, m));
        im.receiveShadow = true;
        im.computeBoundingSphere();
        parent.add(im);
      }
    }
    this.runs.clear();
  }
}
/** Unit capsule-ish lozenge: y from -1 to 1, radius 1. */
const stitchGeo = (() => {
  const g = new THREE.SphereGeometry(1, 6, 5);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, Math.sign(p.getY(i)) * Math.pow(Math.abs(p.getY(i)), 0.6));
  g.computeVertexNormals();
  return g;
})();

/** Four-hole sewing button lying in the XZ plane, facing +Y. Radius 1. */
export const buttonGeo = (() => {
  const pts = [
    [0, -0.12], [0.86, -0.12], [0.97, -0.07], [1, 0.02], [0.96, 0.12], [0.86, 0.16], [0.76, 0.13], [0.7, 0.05], [0.62, 0.03], [0, 0.03],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(pts, 28);
})();
const holeGeo = new THREE.CircleGeometry(0.115, 10).rotateX(-Math.PI / 2);
export const holesGeo = mergeGeometries(
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => holeGeo.clone().translate(x * 0.21, 0.045, z * 0.21)),
)!;
/** Two-sided button for loose pickups, which spin and show both faces. */
export const coinGeo = (() => {
  const half = [[0, 0.03], [0.6, 0.03], [0.69, 0.06], [0.76, 0.14], [0.86, 0.17], [0.96, 0.12], [1, 0]];
  const pts = [...half, ...half.slice(0, -1).reverse().map(([x, y]) => [x, -y])].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(pts.reverse(), 28);
})();
export const coinHolesGeo = mergeGeometries([holesGeo, holesGeo.clone().rotateX(Math.PI)])!;
const dark = new THREE.MeshStandardMaterial({ color: '#2a1d22', roughness: 1 });
const crossGeo = (() => {
  const a = new THREE.CapsuleGeometry(0.055, 0.5, 2, 6).rotateZ(Math.PI / 2).rotateY(Math.PI / 4).translate(0, 0.08, 0);
  const b = new THREE.CapsuleGeometry(0.055, 0.5, 2, 6).rotateZ(Math.PI / 2).rotateY(-Math.PI / 4).translate(0, 0.11, 0);
  return mergeGeometries([a, b])!;
})();

/** Decorative button. With `sewn` it gets a cross of thread; otherwise open holes. */
export function button(color: string, radius: number, sewn?: string): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(buttonGeo, plastic(color)));
  const h = mesh(holesGeo, dark);
  h.castShadow = false;
  g.add(h);
  if (sewn) g.add(mesh(crossGeo, thread(sewn)));
  g.scale.setScalar(radius);
  return g;
}

/** Pom-pom: a core plus hundreds of yarn ends, merged into one geometry. Radius 1. */
export function pomGeo(strands = 420, seed = 3): THREE.BufferGeometry {
  const rng = new Rng(seed);
  const parts: THREE.BufferGeometry[] = [new THREE.IcosahedronGeometry(0.78, 3)];
  const strand = new THREE.ConeGeometry(0.075, 0.44, 5, 1, true).translate(0, 0.12, 0).toNonIndexed();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < strands; i++) {
    const y = 1 - (2 * (i + 0.5)) / strands;
    const a = i * 2.39996;
    const r = Math.sqrt(1 - y * y);
    const dir = new THREE.Vector3(Math.cos(a) * r + rng.range(-0.14, 0.14), y + rng.range(-0.14, 0.14), Math.sin(a) * r + rng.range(-0.14, 0.14)).normalize();
    q.setFromUnitVectors(up, dir);
    const s = rng.range(0.8, 1.2);
    const m = new THREE.Matrix4().compose(dir.clone().multiplyScalar(0.76), q, new THREE.Vector3(1, s, 1));
    parts.push(strand.clone().applyMatrix4(m));
  }
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))!;
}

/** Lumpy ball for cotton-wool clouds and stuffing. Radius ~1. */
export function cottonGeo(seed: number, detail = 4): THREE.BufferGeometry {
  const rng = new Rng(seed);
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const ph = Array.from({ length: 6 }, () => rng.range(0, 6.28));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n =
      Math.sin(v.x * 4.1 + ph[0]) * Math.sin(v.y * 3.7 + ph[1]) * Math.sin(v.z * 4.3 + ph[2]) * 0.16 +
      Math.sin(v.x * 9.3 + ph[3]) * Math.sin(v.y * 8.9 + ph[4]) * Math.sin(v.z * 9.7 + ph[5]) * 0.07;
    v.multiplyScalar(1 + n);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Yarn wound around a sphere: overlapping great-circle wraps. Radius 1. */
export function yarnBallGeo(wraps = 26, seed = 9): THREE.BufferGeometry {
  const rng = new Rng(seed);
  const parts: THREE.BufferGeometry[] = [new THREE.SphereGeometry(0.9, 16, 12)];
  for (let i = 0; i < wraps; i++) {
    const t = new THREE.TorusGeometry(rng.range(0.9, 0.95), 0.075, 5, 26);
    const cluster = Math.floor(i / 5);
    const base = new THREE.Euler(cluster * 1.1 + (i % 5) * 0.13, cluster * 1.9 + (i % 5) * 0.06, 0);
    t.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(base));
    parts.push(t);
  }
  return mergeGeometries(parts)!;
}

/** Extruded, slightly pillowed cut-out from a 2D shape (felt appliques, card trees). */
export function cutout(shape: THREE.Shape, depth = 0.1, bevel = 0.03): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 10 });
  g.translate(0, 0, -depth / 2);
  return g;
}

export function starShape(r = 1, inner = 0.5, points = 5) {
  const s = new THREE.Shape();
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const k = i % 2 ? inner * r : r;
    pts.push(new THREE.Vector2(Math.cos(a) * k, Math.sin(a) * k));
  }
  s.setFromPoints(pts);
  s.closePath();
  return s;
}

export function heartShape(k = 1) {
  const s = new THREE.Shape();
  s.moveTo(0, -0.9 * k);
  s.bezierCurveTo(-1.3 * k, 0.05 * k, -0.95 * k, 0.95 * k, 0, 0.42 * k);
  s.bezierCurveTo(0.95 * k, 0.95 * k, 1.3 * k, 0.05 * k, 0, -0.9 * k);
  return s;
}
