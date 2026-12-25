import * as THREE from 'three';
import { thread } from '../art/materials';

/** Points in one piece of yarn, corners in its cross-section, and how many pieces there are before the oldest is used again. */
const LEN = 100;
const SIDES = 6;
const PIECES = 30;
/** How far apart the points are. */
const GAP = 0.22;

/** A tube of yarn through a list of points that can be moved at any time. */
export class Strand {
  mesh: THREE.Mesh;
  count = 0;
  private pts: THREE.Vector3[] = [];
  private pos: THREE.BufferAttribute;
  private nor: THREE.BufferAttribute;
  constructor(private max: number, private r: number, color: string) {
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(max * SIDES * 3), 3);
    this.nor = new THREE.BufferAttribute(new Float32Array(max * SIDES * 3), 3);
    const uv = new Float32Array(max * SIDES * 2);
    const idx: number[] = [];
    for (let i = 0; i < max; i++)
      for (let k = 0; k < SIDES; k++) {
        uv.set([k / SIDES, i * GAP], (i * SIDES + k) * 2);
        const j = (k + 1) % SIDES;
        if (i < max - 1) idx.push(i * SIDES + k, (i + 1) * SIDES + k, i * SIDES + j, i * SIDES + j, (i + 1) * SIDES + k, (i + 1) * SIDES + j);
      }
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', this.nor);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, thread(color));
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }
  get last() {
    return this.pts[this.count - 1];
  }
  get full() {
    return this.count >= this.max;
  }
  clear(color?: string) {
    this.count = 0;
    this.pts.length = 0;
    this.mesh.geometry.setDrawRange(0, 0);
    if (color) this.mesh.material = thread(color);
  }
  /** Adds one more point at the end. */
  add(p: THREE.Vector3) {
    this.pts.push(p.clone());
    this.count++;
    if (this.count > 1) this.ring(this.count - 2);
    this.ring(this.count - 1);
    this.done();
  }
  /** Puts it through all of these points. */
  set(pts: THREE.Vector3[]) {
    this.pts = pts.slice(0, this.max);
    this.count = this.pts.length;
    for (let i = 0; i < this.count; i++) this.ring(i);
    this.done();
  }
  private done() {
    this.pos.needsUpdate = this.nor.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, Math.max(0, this.count - 1) * SIDES * 6);
  }
  private ring(i: number) {
    const p = this.pts[i];
    dir.copy(this.pts[Math.min(i + 1, this.count - 1)]).sub(this.pts[Math.max(0, i - 1)]);
    if (dir.lengthSq() < 1e-8) dir.set(1, 0, 0);
    dir.normalize();
    // Square to the strand, starting from whichever axis it is least like, so that it never flips over.
    side.set(-dir.z, 0, dir.x);
    if (side.lengthSq() < 0.02) side.set(0, 0, 1);
    side.normalize();
    up.crossVectors(side, dir).normalize();
    for (let k = 0; k < SIDES; k++) {
      const a = (k / SIDES) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const [nx, ny, nz] = [side.x * c + up.x * s, side.y * c + up.y * s, side.z * c + up.z * s];
      this.pos.setXYZ(i * SIDES + k, p.x + nx * this.r, p.y + ny * this.r, p.z + nz * this.r);
      this.nor.setXYZ(i * SIDES + k, nx, ny, nz);
    }
  }
}
const dir = new THREE.Vector3();
const side = new THREE.Vector3();
const up = new THREE.Vector3();

/** The yarn that lies wherever the ball has been. */
export class Trail {
  root = new THREE.Group();
  private pieces: Strand[] = [];
  private now = -1;
  private color = '';
  /** Laid so far, in tiles. */
  laid = 0;

  clear() {
    for (const p of this.pieces) p.clear();
    this.now = -1;
    this.color = '';
    this.laid = 0;
  }
  /** The next point does not join on to the last one. */
  cut() {
    this.color = '';
  }
  lay(x: number, y: number, z: number, color: string) {
    at.set(x, y, z);
    const piece = this.pieces[this.now];
    if (this.color !== color || !piece || piece.full) return this.next(color, this.color === '' ? null : piece?.last ?? null);
    const d = piece.last.distanceTo(at);
    if (d < GAP) return;
    this.laid += d;
    piece.add(at);
  }
  /** Starts another piece where the last one stopped. */
  private next(color: string, from: THREE.Vector3 | null) {
    this.color = color;
    this.now = (this.now + 1) % PIECES;
    let p = this.pieces[this.now];
    if (!p) {
      p = this.pieces[this.now] = new Strand(LEN, 0.078, color);
      this.root.add(p.mesh);
    }
    const start = (from ?? at).clone();
    p.clear(color);
    p.add(start);
  }
}
const at = new THREE.Vector3();
