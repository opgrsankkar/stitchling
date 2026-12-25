import * as THREE from 'three';
import { buttonGeo, cottonGeo, heartShape, starShape } from '../art/geo';
import { C, fabric, plastic } from '../art/materials';

type Kind = 'puff' | 'scrap' | 'spark' | 'button' | 'heart';
interface P { pos: THREE.Vector3; vel: THREE.Vector3; rot: THREE.Euler; spin: THREE.Vector3; life: number; max: number; size: number }

class Pool {
  im: THREE.InstancedMesh;
  list: P[] = [];
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, private cap: number, private grav: number, private drag: number, private shape: (k: number) => number) {
    this.im = new THREE.InstancedMesh(geo, mat, cap);
    this.im.frustumCulled = false;
    this.im.castShadow = true;
    this.im.count = 0;
    for (let i = 0; i < cap; i++) this.im.setColorAt(i, new THREE.Color('white'));
  }
  add(p: P, color?: string) {
    if (this.list.length >= this.cap) return;
    this.list.push(p);
    this.im.setColorAt(this.list.length - 1, new THREE.Color(color ?? 'white'));
    this.im.instanceColor!.needsUpdate = true;
  }
  private c = new THREE.Color();
  update(dt: number) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.life -= dt;
      if (p.life > 0) continue;
      // Swap-remove, carrying the colour across.
      const last = this.list.length - 1;
      if (i !== last) {
        this.list[i] = this.list[last];
        this.im.getColorAt(last, this.c);
        this.im.setColorAt(i, this.c);
        this.im.instanceColor!.needsUpdate = true;
      }
      this.list.pop();
    }
    this.list.forEach((p, i) => {
      p.vel.y -= this.grav * dt;
      p.vel.multiplyScalar(Math.exp(-this.drag * dt));
      p.pos.addScaledVector(p.vel, dt);
      p.rot.x += p.spin.x * dt;
      p.rot.y += p.spin.y * dt;
      p.rot.z += p.spin.z * dt;
      s.setScalar(Math.max(0.001, p.size * this.shape(1 - p.life / p.max)));
      m.compose(p.pos, q.setFromEuler(p.rot), s);
      this.im.setMatrixAt(i, m);
    });
    this.im.count = this.list.length;
    this.im.instanceMatrix.needsUpdate = true;
  }
}

const r = (a: number, b: number) => a + Math.random() * (b - a);

/** Cotton puffs, fabric scraps, sequins, hearts and flying buttons. */
export class Particles {
  root = new THREE.Group();
  private pools: Record<Kind, Pool>;
  constructor() {
    const sequin = new THREE.ShapeGeometry(starShape(1, 0.5));
    this.pools = {
      puff: new Pool(cottonGeo(6, 2), fabric('plush', C.white, { repeat: [1, 1] }), 220, -0.6, 3.4, (k) => (1 - k) * (0.6 + k)),
      scrap: new Pool(new THREE.BoxGeometry(1, 0.2, 0.75), fabric('felt', '#ffffff', { tile: 1 }), 220, 24, 0.5, (k) => (k > 0.75 ? (1 - k) * 4 : 1)),
      spark: new Pool(sequin, new THREE.MeshBasicMaterial({ color: '#ffe9a8', side: THREE.DoubleSide }), 160, 2, 1.6, (k) => Math.sin(Math.min(1, k * 1.1) * Math.PI)),
      heart: new Pool(new THREE.ShapeGeometry(heartShape(1)), new THREE.MeshBasicMaterial({ color: new THREE.Color(C.tail).multiplyScalar(1.5), side: THREE.DoubleSide }), 60, -1.2, 2.2, (k) => Math.sin(Math.min(1, k * 1.15) * Math.PI) ** 0.5),
      button: new Pool(buttonGeo, plastic('#ffffff', 0.32), 60, 30, 0, (k) => (k > 0.8 ? (1 - k) * 5 : 1)),
    };
    for (const p of Object.values(this.pools)) this.root.add(p.im);
  }
  burst(kind: Kind, at: THREE.Vector3, n: number, speed: number, colors?: string[]) {
    const size = { puff: [0.13, 0.27], scrap: [0.12, 0.26], spark: [0.06, 0.14], button: [0.2, 0.3], heart: [0.13, 0.2] }[kind];
    for (let i = 0; i < n; i++) {
      const a = r(0, Math.PI * 2);
      const v = new THREE.Vector3(Math.cos(a) * r(0.3, 1), r(0.2, 1.35), Math.sin(a) * r(0.3, 1)).multiplyScalar(speed);
      const life = kind === 'scrap' ? r(0.7, 1.2) : r(0.4, 0.75);
      this.pools[kind].add(
        { pos: at.clone().add(new THREE.Vector3(r(-0.25, 0.25), r(0, 0.3), r(-0.25, 0.25))), vel: v, rot: new THREE.Euler(r(0, 6), r(0, 6), r(0, 6)), spin: new THREE.Vector3(r(-9, 9), r(-9, 9), r(-9, 9)), life, max: life, size: r(size[0], size[1]) },
        colors?.[Math.floor(Math.random() * colors.length)],
      );
    }
  }
  /** Hearts drifting up, turned to face an isometric camera. */
  hearts(at: THREE.Vector3, n: number) {
    for (let i = 0; i < n; i++) {
      const life = r(0.9, 1.4);
      this.pools.heart.add({ pos: at.clone().add(new THREE.Vector3(r(-0.5, 0.5), r(0, 0.4), r(-0.4, 0.4))), vel: new THREE.Vector3(r(-1.2, 1.2), r(1.6, 3), r(-1.2, 1.2)), rot: new THREE.Euler(-0.35, -Math.PI / 4, r(-0.3, 0.3)), spin: new THREE.Vector3(0, 0, r(-0.8, 0.8)), life, max: life, size: r(0.14, 0.24) });
    }
  }
  /** Flat ring of puffs, for landings. */
  ring(at: THREE.Vector3, n: number) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r(-0.2, 0.2);
      const life = r(0.3, 0.5);
      this.pools.puff.add({ pos: at.clone().add(new THREE.Vector3(Math.cos(a) * 0.25, 0.08, Math.sin(a) * 0.25)), vel: new THREE.Vector3(Math.cos(a) * r(2.5, 4), r(0.3, 0.9), Math.sin(a) * r(2.5, 4)), rot: new THREE.Euler(r(0, 6), 0, 0), spin: new THREE.Vector3(2, 2, 0), life, max: life, size: r(0.1, 0.2) });
    }
  }
  popButton(at: THREE.Vector3) {
    const life = 0.62;
    this.pools.button.add({ pos: at.clone().add(new THREE.Vector3(0, 0.3, 0)), vel: new THREE.Vector3(0, 10, 0), rot: new THREE.Euler(Math.PI / 2, 0, 0), spin: new THREE.Vector3(0, 0, 16), life, max: life, size: 0.34 }, C.mustard);
    this.burst('spark', at, 4, 2.4);
  }
  confetti(at: THREE.Vector3) {
    this.burst('scrap', at, 26, 8, [C.coral, C.mustard, C.teal, C.lilac, C.mint, C.pink]);
    this.burst('button', at, 7, 9, [C.coral, C.butter, C.sky, C.mint]);
    this.burst('spark', at, 12, 6);
  }
  update(dt: number) {
    for (const p of Object.values(this.pools)) p.update(dt);
  }
}
