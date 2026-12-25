import * as THREE from 'three';
import { clamp, damp, dampAngle, smooth } from '../core/math';
import { button, mesh, pomGeo } from '../art/geo';
import { C, cloneFabric, fabric, thread, type FabricOpts } from '../art/materials';

export interface Pose {
  speed: number; // 0..1.6, 1 = full walk
  grounded: boolean;
  vy: number;
  /** 0 = not punching, otherwise progress through the punch. */
  punch: number;
  /** Which fist is out. */
  fist: 0 | 1;
  skid: boolean;
  /** Running with the zip pull. */
  pull: boolean;
  /** Leaning into something heavy, with both hands. */
  push: boolean;
  /** Going up a thread hand over hand: how far so far. */
  climb: number | null;
  /** Under the flower parachute. */
  float: boolean;
  /** 0 = not tumbling, otherwise progress through the roll. */
  tumble: number;
  /** Hanging by the scarf, or flung up by it. */
  dangle: boolean;
  /** What to do in a scripted scene. */
  act: 'idle' | 'cheer' | 'hug' | 'wind' | 'hold' | null;
  facing: number;
  form: number;
  star: number;
  blink: boolean;
  /** Yaw that points at the camera. */
  camYaw: number;
}

/** Where the scarf has caught: a point on an edge, and which way along x the ground goes on. */
export interface Snag { at: THREE.Vector3; dir: number }

/** World-space cloth ribbon for the scarf tail. */
class Ribbon {
  mesh: THREE.Mesh;
  private pts: THREE.Vector3[] = [];
  private prev: THREE.Vector3[] = [];
  private pos: THREE.BufferAttribute;
  constructor(private n: number, private seg: number, private width: number, mat: THREE.Material) {
    for (let i = 0; i < n; i++) {
      this.pts.push(new THREE.Vector3());
      this.prev.push(new THREE.Vector3());
    }
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3);
    const uv = new Float32Array(n * 4);
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      uv.set([0, i * 0.35, 0.5, i * 0.35], i * 4);
      if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    g.setAttribute('position', this.pos);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
  }
  reset(p: THREE.Vector3) {
    this.pts.forEach((q, i) => q.set(p.x, p.y - i * this.seg, p.z));
    this.prev.forEach((q, i) => q.copy(this.pts[i]));
  }
  update(anchor: THREE.Vector3, back: THREE.Vector3, floor: number, scale: number, dt: number, t: number) {
    if (this.pts[0].distanceToSquared(anchor) > 9) this.reset(anchor);
    const h = Math.min(dt, 1 / 30);
    const seg = this.seg * scale;
    for (let i = 1; i < this.n; i++) {
      const p = this.pts[i];
      const q = this.prev[i];
      const vx = (p.x - q.x) * 0.93;
      const vy = (p.y - q.y) * 0.93;
      const vz = (p.z - q.z) * 0.93;
      q.copy(p);
      p.x += vx + (back.x * 4 + Math.sin(t * 5 + i) * 0.8) * h * h * 4;
      p.y += vy - 17 * h * h;
      p.z += vz + (back.z * 4 + Math.cos(t * 4.3 + i) * 0.8) * h * h * 4;
    }
    this.pts[0].copy(anchor);
    for (let k = 0; k < 4; k++)
      for (let i = 1; i < this.n; i++) {
        const a = this.pts[i - 1];
        const b = this.pts[i];
        const d = b.clone().sub(a);
        const l = d.length() || 1e-5;
        d.multiplyScalar((l - seg) / l);
        if (i === 1) b.sub(d);
        else {
          a.addScaledVector(d, 0.5);
          b.addScaledVector(d, -0.5);
        }
        b.y = Math.max(b.y, floor + 0.05);
      }
    this.draw(new THREE.Vector3(-back.z, 0, back.x).normalize().multiplyScalar(this.width * scale * 0.5));
  }
  /**
   * Caught on an edge: pulled tight from the neck up to the edge, with the end lying
   * over it. Much wider than life, or nobody would see what is holding the hero.
   */
  stretch(neck: THREE.Vector3, snag: Snag, scale: number, t: number) {
    const lap = 3; // points lying on top
    const last = this.n - 1 - lap;
    for (let i = 0; i < this.n; i++) {
      const p = this.pts[i];
      const on = i - last;
      if (on <= 0) p.lerpVectors(neck, snag.at, i / last);
      else p.set(snag.at.x + snag.dir * on * 0.36 * scale, snag.at.y, snag.at.z + Math.sin(on) * 0.05);
      // It hums like a plucked string, and the end strains to hold on.
      if (i && on < 0) p.x += Math.sin(t * 50) * 0.06;
      if (on >= 0) p.y += on === lap ? 0.09 : on ? 0.14 + Math.sin(t * 50 + on * 2) * 0.03 : 0.2;
      this.prev[i].copy(p);
    }
    this.draw(new THREE.Vector3(0, 0, 0.2 * scale), last);
  }
  /** `wide`: the point from which it opens out towards its end. */
  private draw(side: THREE.Vector3, wide = 99) {
    side = side.clone();
    for (let i = 0; i < this.n; i++) {
      const p = this.pts[i];
      if (i > wide) side.multiplyScalar(1.13);
      this.pos.setXYZ(i * 2, p.x - side.x, p.y - side.y, p.z - side.z);
      this.pos.setXYZ(i * 2 + 1, p.x + side.x, p.y + side.y, p.z + side.z);
    }
    this.pos.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}

/** Shown through scenery when something is standing in front of the hero. */
const ghostMat = new THREE.ShaderMaterial({
  depthFunc: THREE.GreaterDepth,
  depthWrite: false,
  vertexShader: `void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z -= 0.0065; }`,
  fragmentShader: `void main(){ if (mod(gl_FragCoord.x + gl_FragCoord.y, 9.0) < 3.6) discard; gl_FragColor = vec4(1.35, 1.12, 0.78, 1.0); }`,
});

export class PlayerModel {
  root = new THREE.Group();
  /** Scarf lives in world space, so it is added to the scene separately. */
  ribbons: Ribbon[];
  /** Set while the scarf is caught on the edge of a gap. */
  snag: Snag | null = null;
  private body = new THREE.Group();
  private hips = new THREE.Group();
  private torso = new THREE.Group();
  private head = new THREE.Group();
  private arms: THREE.Group[] = [];
  private legs: THREE.Group[] = [];
  private mitts: THREE.Mesh[] = [];
  private pom: THREE.Group;
  private smile: THREE.Object3D;
  private gasp: THREE.Object3D;
  private belly: THREE.Mesh;
  private phase = 0;
  private squash = 0;
  private squashV = 0;
  private yaw = 0;
  private t = 0;
  private lean = 0;
  private scale = 1;
  private pomV = new THREE.Vector2();
  private pomP = new THREE.Vector2();
  private skin: THREE.MeshPhysicalMaterial;
  private hatMat: THREE.MeshPhysicalMaterial;
  private pomMat: THREE.MeshPhysicalMaterial;
  private bud = new THREE.Group();
  private chute = new THREE.Group();
  private open = 0;
  private baseSkin: THREE.Color;
  onStep?: () => void;

  constructor() {
    const o = (repeat: [number, number]): FabricOpts => ({ repeat });
    this.skin = fabric('knit', '#efcf9c', { repeat: [2.6, 1.3], unique: true, sheen: 0.8 });
    this.baseSkin = this.skin.color.clone();
    const limb = cloneFabric(this.skin);
    limb.map = limb.map!.clone();
    limb.normalMap = limb.normalMap!.clone();
    limb.map.repeat.set(1, 0.7);
    limb.normalMap.repeat.set(1, 0.7);
    this.limb = limb;
    this.hatMat = fabric('rib', C.coral, { repeat: [2.6, 0.8], unique: true, sheen: 0.8 });
    this.pomMat = fabric('plush', C.white, { tile: 1, unique: true, side: THREE.DoubleSide });
    const scarf = fabric('knit', C.teal, { ...o([3, 0.35]), side: THREE.DoubleSide });

    // Torso: a little stuffed pear.
    const pts = [[0, 0], [0.17, 0.015], [0.255, 0.09], [0.265, 0.2], [0.215, 0.35], [0.14, 0.45], [0, 0.48]].map(([x, y]) => new THREE.Vector2(x, y));
    const lathe = new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(22).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), 30);
    this.belly = mesh(lathe, this.skin);
    this.torso.add(this.belly);
    // Belly seam and heart-side patch.
    for (let i = 0; i < 6; i++) {
      const a = i / 5;
      const y = 0.08 + a * 0.3;
      const r = 0.262 - Math.pow(Math.abs(y - 0.17) * 1.7, 2) * 0.55;
      const s = mesh(new THREE.CapsuleGeometry(0.011, 0.055, 3, 6), thread(C.brick), 0, y, r);
      s.rotation.z = Math.PI / 2;
      this.belly.add(s);
    }
    const patch = mesh(new THREE.SphereGeometry(0.275, 12, 10, Math.PI * 0.6, 0.52, 1.25, 0.5), fabric('weave', C.plum, { repeat: [0.4, 0.4] }), 0, 0.17, 0);
    this.belly.add(patch);
    this.torso.position.y = 0.2;

    // Head.
    const skull = mesh(new THREE.SphereGeometry(0.345, 36, 26).scale(1.1, 0.94, 1), this.skin);
    this.head.add(skull);
    this.head.position.y = 0.66;
    for (const [sx, r, col] of [[-0.135, 0.092, C.navy], [0.14, 0.076, C.teal]] as const) {
      const b = button(col, r, C.white);
      b.position.set(sx, 0.0, 0.318);
      b.rotation.set(Math.PI / 2, 0, -sx * 1.6);
      this.head.add(b);
    }
    const ink = thread(C.ink);
    const cheekM = fabric('felt', C.pink, { tile: 0.6 });
    for (const s of [-1, 1]) {
      const ch = mesh(new THREE.SphereGeometry(0.052, 12, 8).scale(1, 0.75, 0.35), cheekM, s * 0.235, -0.105, 0.248);
      ch.rotation.y = s * 0.75;
      this.head.add(ch);
      // Small round ears stitched on under the hat.
      const ear = mesh(new THREE.SphereGeometry(0.105, 16, 12).scale(1, 1, 0.55), limb, s * 0.355, 0.02, -0.02);
      ear.rotation.y = s * 0.5;
      this.head.add(ear);
    }
    this.smile = mesh(new THREE.TorusGeometry(0.075, 0.0135, 6, 14, Math.PI).rotateZ(Math.PI).rotateX(-0.25), ink, 0, -0.095, 0.322);
    this.gasp = new THREE.Group();
    this.gasp.add(mesh(new THREE.SphereGeometry(0.062, 16, 12).scale(1, 1.1, 0.3), fabric('felt', '#5b1f2c', { tile: 0.7 }), 0, -0.13, 0.305));
    this.gasp.add(mesh(new THREE.SphereGeometry(0.038, 12, 10).scale(1, 0.6, 0.3), cheekM, 0, -0.163, 0.318));
    this.head.add(this.smile, this.gasp);

    // Beanie with a folded cuff and a bouncy pom.
    const hat = new THREE.Group();
    hat.add(mesh(new THREE.SphereGeometry(0.372, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.46).scale(1.08, 1.02, 1), this.hatMat));
    hat.add(mesh(new THREE.TorusGeometry(0.352, 0.058, 12, 34).rotateX(Math.PI / 2).scale(1.09, 1.25, 1.02), fabric('rib', C.cream, { repeat: [5, 0.6] }), 0, 0.055, 0));
    hat.position.set(0, 0.07, -0.035);
    hat.rotation.x = -0.24;
    this.pom = new THREE.Group();
    const pm = mesh(pomGeo(170, 5), this.pomMat, 0, 0.09);
    pm.scale.setScalar(0.135);
    this.pom.add(pm);
    this.pom.position.y = 0.36;
    hat.add(this.pom);
    this.head.add(hat);

    // Limbs, pivoting at the shoulder and hip.
    const armG = new THREE.CapsuleGeometry(0.066, 0.2, 6, 14).translate(0, -0.13, 0);
    const legG = new THREE.CapsuleGeometry(0.078, 0.12, 6, 14).translate(0, -0.08, 0);
    const shoe = fabric('felt', C.denim, { tile: 0.8 });
    const mitt = fabric('knit', C.coral, { repeat: [1, 0.7] });
    for (const s of [-1, 1]) {
      const a = new THREE.Group();
      a.position.set(s * 0.17, 0.36, 0);
      const fist = mesh(new THREE.SphereGeometry(0.088, 14, 12), mitt, 0, -0.27, 0);
      this.mitts.push(fist);
      a.add(mesh(armG, limb), fist);
      this.arms.push(a);
      this.torso.add(a);
      const l = new THREE.Group();
      l.position.set(s * 0.115, 0.235, 0);
      l.add(mesh(legG, limb), mesh(new THREE.SphereGeometry(0.1, 14, 10).scale(1, 0.72, 1.35), shoe, 0, -0.165, 0.035));
      this.legs.push(l);
      this.hips.add(l);
    }
    const wrap = mesh(new THREE.TorusGeometry(0.165, 0.062, 10, 24).rotateX(Math.PI / 2), scarf, 0, 0.415, 0);
    wrap.rotation.x = 0.08;
    this.torso.add(wrap);
    this.torso.add(this.head);

    // A felt flower tucked into the hat: the parachute, folded away.
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      this.bud.add(mesh(new THREE.SphereGeometry(0.075, 12, 8).scale(1, 1, 0.45), fabric('felt', i % 2 ? C.coral : C.pink, { tile: 0.8 }), Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0));
    }
    const eye = button(C.butter, 0.07, C.brick);
    eye.rotation.x = Math.PI / 2;
    eye.position.z = 0.04;
    this.bud.add(eye);
    this.bud.position.set(0.24, 0.2, 0.24);
    this.bud.rotation.set(-0.35, 0.75, 0);
    this.bud.scale.setScalar(1.25);
    this.head.add(this.bud);

    this.body.add(this.hips, this.torso);
    this.root.add(this.body);

    // Draw order: world, then ghost where hidden, then the hero.
    const all: THREE.Mesh[] = [];
    this.root.traverse((c) => c instanceof THREE.Mesh && all.push(c));
    for (const m of all) {
      m.renderOrder = 2;
      const g = new THREE.Mesh(m.geometry, ghostMat);
      g.renderOrder = 1;
      m.add(g);
    }
    this.buildChute();
    this.ribbons = [new Ribbon(8, 0.085, 0.13, scarf), new Ribbon(5, 0.09, 0.12, scarf)];
    this.ribbons.forEach((r) => (r.mesh.renderOrder = 2));
  }
  private limb: THREE.MeshPhysicalMaterial;

  /** The flower, opened out into a canopy on four threads. */
  private buildChute() {
    const g = this.chute;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const petal = mesh(new THREE.SphereGeometry(0.4, 20, 14).scale(1, 0.3, 0.72), fabric('felt', i % 2 ? C.coral : C.pink, { repeat: [1.2, 0.8] }), Math.cos(a) * 0.56, 0, -Math.sin(a) * 0.56);
      petal.rotation.set(0, a, -0.3, 'YXZ');
      g.add(petal);
      if (i % 2 || i === 0) {
        const from = new THREE.Vector3(Math.cos(a) * 0.72, -0.06, -Math.sin(a) * 0.72);
        const to = new THREE.Vector3(Math.sign(Math.cos(a)) * 0.24, -0.98, 0);
        const line = mesh(new THREE.CylinderGeometry(0.013, 0.013, from.distanceTo(to), 5), thread(C.cream));
        line.position.copy(from).lerp(to, 0.5);
        line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), from.clone().sub(to).normalize());
        g.add(line);
      }
    }
    const mid = button(C.butter, 0.34, C.brick);
    mid.position.y = 0.13;
    g.add(mid);
    g.position.y = 1.85;
    g.visible = false;
    g.traverse((o) => (o.renderOrder = 2));
    this.body.add(g);
  }

  /** Whether the hero shows through things in front. Off while hidden on purpose. */
  seeThrough(on: boolean) {
    ghostMat.visible = on;
  }
  bounce(v: number) {
    this.squashV += v;
  }
  snap(yaw: number) {
    this.yaw = yaw;
  }

  update(dt: number, p: Pose, pos: THREE.Vector3, floor: number) {
    this.t += dt;
    const t = this.t;
    this.root.position.copy(pos);
    this.scale = damp(this.scale, p.form > 0 ? 1.36 : 1, 9, dt);
    this.yaw = dampAngle(this.yaw, p.facing, p.punch ? 40 : p.grounded ? 17 : 11, dt);
    this.root.rotation.y = this.yaw;
    const plump = p.form > 0 ? 1.1 : 0.96;
    this.belly.scale.x = damp(this.belly.scale.x, plump, 6, dt);
    this.belly.scale.z = this.belly.scale.x;
    this.open = damp(this.open, p.float ? 1 : 0, p.float ? 13 : 18, dt);
    this.chute.visible = this.open > 0.04;
    this.chute.scale.set(this.open, 0.4 + this.open * 0.6, this.open);
    this.chute.rotation.set(Math.sin(t * 2.3) * 0.07, 0, Math.sin(t * 1.9) * 0.1);
    this.bud.visible = p.form === 2 && !this.chute.visible;

    // Jelly spring for squash and stretch.
    this.squashV += (-this.squash * 420 - this.squashV * 20) * dt;
    this.squash = clamp(this.squash + this.squashV * dt, -0.42, 0.42);
    const stretch = p.grounded || p.float || p.climb !== null ? 0 : clamp(Math.abs(p.vy) * 0.007, 0, 0.13);
    const sy = 1 + this.squash + stretch;
    const sx = 1 / Math.sqrt(Math.max(0.35, sy));
    this.root.scale.set(this.scale * sx, this.scale * sy, this.scale * sx);

    const running = p.grounded && p.speed > 0.06 && !p.skid;
    const amp = clamp(p.speed, 0, 1.35);
    const before = Math.floor(this.phase / Math.PI);
    if (running) this.phase += dt * (6.5 + p.speed * 8.5);
    if (running && Math.floor(this.phase / Math.PI) !== before) this.onStep?.();
    const s = Math.sin(this.phase);
    const c = Math.cos(this.phase);

    let la = 0, ra = 0, lz = -0.42, rz = 0.42, ll = 0, rl = 0, bob = 0, leanX = 0, headX = 0, headZ = 0, roll = 0;
    if (p.tumble) {
      lz = -1.7 + Math.sin(t * 20) * 0.35; rz = 1.7 - Math.sin(t * 20) * 0.35;
      ll = -0.9; rl = -0.5;
    } else if (p.dangle) {
      lz = -2.75; rz = 2.75;
      ll = Math.sin(t * 9) * 0.6; rl = -ll; headZ = Math.sin(t * 4.2) * 0.12;
    } else if (p.climb !== null) {
      // One hand over the other, in time with the way up.
      const k = Math.sin(p.climb * 4.2);
      la = -2.55 - k * 0.5; ra = -2.55 + k * 0.5; lz = 0.14; rz = -0.14;
      ll = -0.75 + k * 0.45; rl = -0.75 - k * 0.45; leanX = -0.08; roll = k * 0.06; headX = -0.3;
    } else if (p.push) {
      la = ra = -1.5 + (running ? s * 0.08 : 0); lz = -0.12; rz = 0.12; leanX = 0.34;
      if (running) { ll = s * 0.9; rl = -ll; bob = Math.abs(c) * 0.05; }
    } else if (p.pull) {
      // Both hands on the pull, which is off to the hero's left.
      la = -1.35; lz = 0.75; ra = -0.75; rz = 1.15;
      if (running) { ll = s * 0.95 * amp; rl = -ll; bob = Math.abs(c) * 0.07 * amp; leanX = 0.24; roll = 0.1; }
      else if (!p.grounded) { ll = -0.8; rl = 0.5; }
    } else if (p.act === 'hug') {
      la = ra = -1.5; lz = 0.32; rz = -0.32; leanX = 0.12; headZ = Math.sin(t * 4) * 0.12; roll = Math.sin(t * 4) * 0.07;
    } else if (p.act === 'wind') {
      la = -1.35 + Math.sin(t * 13) * 0.4; ra = -1.35 - Math.sin(t * 13) * 0.4; lz = 0.25; rz = -0.25; headX = 0.2;
    } else if (p.act === 'hold') {
      la = ra = -2.95; lz = 0.2; rz = -0.2; bob = Math.abs(Math.sin(t * 5)) * 0.12;
    } else if (p.act === 'cheer') {
      la = ra = 0; lz = -2.6 + Math.sin(t * 13) * 0.25; rz = 2.6 - Math.sin(t * 13) * 0.25;
      bob = Math.abs(Math.sin(t * 6.5)) * 0.22;
    } else if (p.float) {
      lz = -2.7; rz = 2.7; ll = Math.sin(t * 5) * 0.4; rl = -ll; headX = -0.05;
    } else if (!p.grounded) {
      if (p.vy > 0) { la = -2.5; ra = 0.7; ll = -0.95; rl = 0.55; leanX = 0.08; }
      else { const f = Math.sin(t * 22) * 0.3; lz = -1.75 + f; rz = 1.75 - f; ll = 0.35; rl = -0.35; leanX = -0.05; headX = 0.12; }
    } else if (p.skid) {
      leanX = -0.38; la = ra = -1.2; ll = -0.55; rl = -0.25;
    } else if (running) {
      ll = s * 0.95 * amp; rl = -ll; la = -s * 1.05 * amp; ra = -la;
      const wide = p.speed > 1.25 ? 0.5 : 0;
      lz = -0.35 - wide; rz = 0.35 + wide;
      bob = Math.abs(c) * 0.06 * amp;
      leanX = 0.1 * amp + (p.speed > 1.25 ? 0.13 : 0);
      roll = s * 0.075 * amp; headZ = -roll * 0.8;
    } else {
      const br = Math.sin(t * 2.6);
      bob = br * 0.008; lz = -0.38 - br * 0.05; rz = 0.38 + br * 0.05;
      headZ = Math.sin(t * 0.7) * 0.07; headX = Math.sin(t * 1.1) * 0.04;
    }
    const k = Math.min(1, dt * (running ? 26 : 16));
    const ease = (g: THREE.Group, x: number, z: number) => { g.rotation.x += (x - g.rotation.x) * k; g.rotation.z += (z - g.rotation.z) * k; };
    ease(this.arms[0], la, lz);
    ease(this.arms[1], ra, rz);
    ease(this.legs[0], ll, 0);
    ease(this.legs[1], rl, 0);
    // A punch: out fast, back slowly. The arm stretches and the mitten swells, or it
    // would be far too small to see.
    const out = p.punch ? smooth(p.punch / 0.24) * (1 - smooth((p.punch - 0.5) / 0.5)) : 0;
    this.arms.forEach((arm, i) => {
      const k = i === p.fist ? out : 0;
      if (p.punch) {
        const side = i ? 1 : -1;
        if (i === p.fist) arm.rotation.set(-1.62 * smooth(p.punch / 0.12) * (1 - smooth((p.punch - 0.8) / 0.2)), 0, side * -0.16);
        else arm.rotation.set(0.9 * out, 0, side * 0.6);
      }
      // No ghost of a fist inside whatever it hits.
      for (const m of arm.children) m.children[0].visible = !p.punch;
      const long = 1 + k * 1.75;
      arm.scale.set(1, long, 1);
      const big = 1 + k * 1.7;
      this.mitts[i].scale.set(big, big / long, big);
    });
    leanX += out * 0.22;
    this.lean = damp(this.lean, leanX, 13, dt);
    this.torso.rotation.x = this.lean;
    this.torso.rotation.z = roll;
    this.head.rotation.x = damp(this.head.rotation.x, headX - this.lean * 0.7, 12, dt);
    this.head.rotation.z = damp(this.head.rotation.z, headZ, 10, dt);
    // Glance back over the shoulder, so the face is on show while running away.
    const rel = Math.atan2(Math.sin(p.camYaw - this.yaw), Math.cos(p.camYaw - this.yaw));
    const glance = p.tumble ? 0 : clamp(rel, -0.85, 0.85) * (Math.abs(rel) > 2.9 ? 0.4 : 1);
    this.head.rotation.y = damp(this.head.rotation.y, glance, 7, dt);
    this.torso.rotation.y = damp(this.torso.rotation.y, p.punch ? (p.fist ? -0.55 : 0.55) * out : glance * 0.3, p.punch ? 40 : 7, dt);
    this.body.position.y = damp(this.body.position.y, bob, 30, dt);
    this.body.rotation.z = damp(this.body.rotation.z, p.dangle ? Math.sin(t * 4.2) * 0.24 : 0, 12, dt);
    if (p.tumble) {
      // One backward roll about the tummy rather than the feet.
      const k = 1 - (1 - p.tumble) ** 2;
      const a = -k * Math.PI * 2;
      const mid = 0.55;
      this.body.rotation.x = a;
      this.body.position.set(0, mid - mid * Math.cos(a), -mid * Math.sin(a));
    } else {
      this.body.rotation.x = 0;
      this.body.position.z = 0;
    }
    const wow = p.tumble > 0 || p.dangle || p.float || p.act === 'cheer' || p.act === 'hold' || (!p.grounded && p.vy < -9) || (!p.grounded && p.vy > 9);
    this.smile.visible = !wow;
    this.gasp.visible = wow;

    // Pom wobble: a 2D spring driven by motion.
    const tx = clamp(-p.speed * 0.35, -0.6, 0) + clamp(p.vy * 0.02, -0.25, 0.25);
    this.pomV.x += ((tx - this.pomP.x) * 190 - this.pomV.x * 9) * dt;
    this.pomV.y += ((roll * -2.5 - this.pomP.y) * 190 - this.pomV.y * 9) * dt;
    this.pomP.addScaledVector(this.pomV, dt);
    this.pom.rotation.set(this.pomP.x, 0, this.pomP.y);

    // The sequin star shimmers through the palette.
    this.skin.color.copy(this.baseSkin);
    this.hatMat.color.set(C.coral).multiplyScalar(2.85);
    if (p.star > 0) {
      const h = (t * (p.star < 2 ? 0.9 : 1.9)) % 1;
      this.skin.color.setHSL(h, 0.75, 0.62).multiplyScalar(2.6);
      this.hatMat.color.setHSL((h + 0.4) % 1, 0.8, 0.5).multiplyScalar(2.6);
    }
    this.limb.color.copy(this.skin.color);
    this.root.visible = !p.blink || Math.sin(t * 38) > -0.2;

    // Scarf tails trail from the back of the neck.
    const back = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.root.updateMatrixWorld();
    this.ribbons.forEach((r, i) => {
      const a = this.torso.localToWorld(new THREE.Vector3(i ? 0.07 : -0.05, 0.4, -0.2));
      if (this.snag && !i) r.stretch(a, this.snag, this.scale, t);
      else r.update(a, back, floor, this.scale, dt, t + i);
      r.mesh.visible = this.root.visible;
    });
  }
}

