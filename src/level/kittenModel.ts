import * as THREE from 'three';
import { clamp, lerp, smooth } from '../core/math';
import { mesh } from '../art/geo';
import { C, fabric, thread } from '../art/materials';

/**
 * The parts of the giant kitten that level 1 shows: a paw on a bendy arm, a tail, and
 * its shadow. Paw and tail are one knitted skin over a spine, re-shaped every frame, so
 * they bend and squash like a stuffed toy and never show a joint or a cut end.
 */
const CREAM = '#fff0d9';
type V3 = [number, number, number];

/** Stitch columns round a limb, and vertex columns. One texture tile is 12 stitches. */
const COLS = 36;
const SIDES = 48;
/** World length of one texture tile along a limb: keeps the stitches square at the wrist. */
const TILE = 1.38;

/** A coloured band knitted into a limb. Rows are stitches from the wrist or the tail tip. */
interface Band { row: number; half: number; /** Where it is thickest, 0..1 round the limb. */ at: number; /** How far it reaches each way. Past 0.5 it meets itself, and at 1 it is an even ring. */ reach: number }

/**
 * Knit with colour work in it. The bands snap to whole stitches, so their edges
 * step the way real knitting does.
 */
function colourwork(base: string, dye: string, bands: Band[], sewn = false) {
  const m = fabric('knit', base, { repeat: [1, 1], sheen: 0.8, unique: true });
  const other = fabric('knit', dye, { repeat: [1, 1], sheen: 0.8 });
  const ratio = new THREE.Color(other.color.r / m.color.r, other.color.g / m.color.g, other.color.b / m.color.b);
  const list = bands.map((b) => new THREE.Vector4(b.row, b.half, b.at, b.reach));
  m.customProgramCacheKey = () => `colourwork${bands.length}${sewn}`;
  m.onBeforeCompile = (s) => {
    s.uniforms.uDye = { value: ratio };
    s.uniforms.uDyeSheen = { value: other.sheenColor };
    s.uniforms.uBands = { value: list };
    if (sewn) s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float crease; varying float vCrease;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCrease = crease;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
${sewn ? 'varying float vCrease;' : ''}
uniform vec3 uDye, uDyeSheen; uniform vec4 uBands[${bands.length}];
float dyed;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  float c = vMapUv.x * 12.0;
  float row = floor(vMapUv.y * 12.0 + abs(fract(c) - 0.5) * 1.5);
  float a = (floor(c) + 0.5) / ${COLS}.0;
  dyed = 0.0;
  for (int i = 0; i < ${bands.length}; i++) {
    vec4 b = uBands[i];
    float d = abs(fract(a - b.z + 0.5) - 0.5) / b.w;
    float h = b.w >= 1.0 ? b.y : b.y * sqrt(max(0.0, 1.0 - d * d));
    dyed = max(dyed, step(abs(row - b.x), h - 0.5));
  }
  diffuseColor.rgb *= mix(vec3(1.0), uDye, dyed);
  ${sewn ? 'diffuseColor.rgb *= mix(vec3(0.32, 0.12, 0.16), vec3(1.0), smoothstep(0.045, 0.075, vCrease));' : ''}
}`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
#ifdef USE_SHEEN
  material.sheenColor = mix(material.sheenColor, uDyeSheen, dyed);
#endif`);
  };
  return m;
}

/** Rings of vertices along a limb, filled in every frame. */
class Skin {
  mesh: THREE.Mesh;
  private pos: Float32Array;
  private nor: Float32Array;
  private sin: number[];
  private cos: number[];
  constructor(readonly rings: number, v: (ring: number) => number, m: THREE.Material, private sides = SIDES, around = COLS / 12) {
    this.sin = Array.from({ length: sides + 1 }, (_, k) => Math.sin((k / sides) * Math.PI * 2));
    this.cos = Array.from({ length: sides + 1 }, (_, k) => Math.cos((k / sides) * Math.PI * 2));
    const g = new THREE.BufferGeometry();
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < rings; i++)
      for (let k = 0; k <= sides; k++) {
        uv.push((k / sides) * around, v(i));
        if (i === rings - 1 || k === sides) continue;
        const a = i * (sides + 1) + k;
        idx.push(a, a + 1, a + sides + 1, a + 1, a + sides + 2, a + sides + 1);
      }
    const n = rings * (sides + 1) * 3;
    this.pos = new Float32Array(n);
    this.nor = new Float32Array(n);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.mesh = mesh(g, m);
    this.mesh.frustumCulled = false;
  }
  /** Puts one vertex at `o` + x X + y Y + z Z, with its normal in the same axes. */
  put(ring: number, k: number, o: THREE.Vector3, X: THREE.Vector3, Y: THREE.Vector3, Z: THREE.Vector3, x: number, y: number, z: number, nx: number, ny: number, nz: number) {
    const j = (ring * (this.sides + 1) + k) * 3;
    const p = this.pos;
    const n = this.nor;
    p[j] = o.x + X.x * x + Y.x * y + Z.x * z;
    p[j + 1] = o.y + X.y * x + Y.y * y + Z.y * z;
    p[j + 2] = o.z + X.z * x + Y.z * y + Z.z * z;
    n[j] = X.x * nx + Y.x * ny + Z.x * nz;
    n[j + 1] = X.y * nx + Y.y * ny + Z.y * nz;
    n[j + 2] = X.z * nx + Y.z * ny + Z.z * nz;
  }
  /** A round ring facing along Y, closing over a rounded end when `cap` is above 0. */
  hoop(ring: number, o: THREE.Vector3, X: THREE.Vector3, Y: THREE.Vector3, Z: THREE.Vector3, r: number, cap = 0) {
    const side = Math.sqrt(1 - cap * cap);
    for (let k = 0; k <= this.sides; k++) this.put(ring, k, o, X, Y, Z, this.sin[k] * r, 0, this.cos[k] * r, this.sin[k] * side, cap, this.cos[k] * side);
  }
  done() {
    this.mesh.geometry.attributes.position.needsUpdate = this.mesh.geometry.attributes.normal.needsUpdate = true;
  }
}
const SIN = Array.from({ length: SIDES + 1 }, (_, k) => Math.sin((k / SIDES) * Math.PI * 2));
const COS = Array.from({ length: SIDES + 1 }, (_, k) => Math.cos((k / SIDES) * Math.PI * 2));

// ------------------------------------------------------------------------ paw

/** One shape the paw can take. +Y points out along the toes, +Z is the padded side. */
interface Shape { palm: V3; at: V3; toes: [V3, number][] }
const four = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, r: number): [V3, number][] =>
  [[[-x2, y2, z2], r], [[-x1, y1, z1], r * 1.06], [[x1, y1, z1], r * 1.06], [[x2, y2, z2], r]];
const SHAPES = {
  /** At ease: toes tucked in a little. */
  rest: { palm: [0.98, 0.8, 0.66], at: [0, 0.88, 0], toes: four(0.34, 1.56, 0.1, 0.86, 1.24, 0.14, 0.44) },
  /** Stretched wide, as when it reaches or lands. */
  splay: { palm: [1.04, 0.82, 0.58], at: [0, 0.9, 0], toes: four(0.43, 1.74, 0.02, 1.12, 1.28, 0.06, 0.45) },
  /** Toes curled in over the pads. */
  curl: { palm: [0.93, 0.78, 0.68], at: [0, 0.84, 0], toes: four(0.33, 1.34, 0.44, 0.82, 1.06, 0.42, 0.43) },
  /** Weight on it: flat and wide. */
  press: { palm: [1.08, 0.84, 0.5], at: [0, 0.88, 0], toes: four(0.38, 1.62, 0.06, 1, 1.24, 0.08, 0.48) },
} satisfies Record<string, Shape>;
type PawShape = keyof typeof SHAPES;
const NAMES = Object.keys(SHAPES) as PawShape[];

const WRIST = 0.6;
/** Rays are cast from here to find the paw's surface. */
const HEART: V3 = [0, 0.9, 0];
const FROM = (152 * Math.PI) / 180;
const PAW = 42;
const ARM = 60;
/** How much of the arm is drawn: enough to reach past the top of any screen. */
const REACH = 24;
/** Distance back from the wrist of each ring of the arm, closer together near the paw. */
const back = (ring: number) => (1 - ring / ARM) ** 1.5 * REACH;

const ellipsoid = (x: number, y: number, z: number, c: V3, a: number, b: number, d: number) => {
  const px = x - c[0], py = y - c[1], pz = z - c[2];
  const k0 = Math.hypot(px / a, py / b, pz / d);
  const k1 = Math.hypot(px / (a * a), py / (b * b), pz / (d * d));
  return k1 < 1e-6 ? -Math.min(a, b, d) : (k0 * (k0 - 1)) / k1;
};
const blend = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
};
/** Distance to the paw's skin: palm, toes and wrist melted together. */
function skin(s: Shape, x: number, y: number, z: number) {
  let toes = 9;
  for (const [c, r] of s.toes) toes = blend(toes, ellipsoid(x, y, z, c, r, r * 1.1, r * 0.96), 0.05);
  const arm = Math.hypot(x, Math.max(0, y - 0.4), z) - WRIST;
  return blend(blend(ellipsoid(x, y, z, s.at, ...s.palm), arm, 0.55), toes, 0.16);
}
/** Where the skin is in each direction, and which way it faces there. */
function cast(s: Shape) {
  const out = new Float32Array(PAW * (SIDES + 1) * 6);
  for (let i = 0; i < PAW; i++) {
    const a = FROM * (1 - i / (PAW - 1));
    for (let k = 0; k <= SIDES; k++) {
      const dx = SIN[k] * Math.sin(a), dy = Math.cos(a), dz = COS[k] * Math.sin(a);
      let t = 0.15;
      for (let n = 0; n < 60; n++) {
        const d = skin(s, HEART[0] + dx * t, HEART[1] + dy * t, HEART[2] + dz * t);
        if (d > -0.002) break;
        t += Math.max(0.002, -d * 0.8);
      }
      const x = HEART[0] + dx * t, y = HEART[1] + dy * t, z = HEART[2] + dz * t;
      const e = 0.02;
      const nx = skin(s, x + e, y, z) - skin(s, x - e, y, z);
      const ny = skin(s, x, y + e, z) - skin(s, x, y - e, z);
      const nz = skin(s, x, y, z + e) - skin(s, x, y, z - e);
      const l = Math.hypot(nx, ny, nz) || 1;
      out.set([x, y, z, nx / l, ny / l, nz / l], (i * (SIDES + 1) + k) * 6);
    }
  }
  return out;
}

/** How far a point is from the nearest crease between two toes. Big numbers mean "nowhere near". */
function crease(x: number, y: number, z: number) {
  const d = SHAPES.rest.toes.map(([c, r]) => ellipsoid(x, y, z, c, r, r, r)).sort((a, b) => a - b);
  // Sewn over the top and the tips only: the soft side has pads instead.
  return Math.max(d[1] - d[0], (1.04 - y) * 0.6, (z - 0.08) * 0.5);
}

export interface PawPose {
  /** The wrist, which way the toes point, and which way the pads face. */
  wrist: THREE.Vector3;
  toes: THREE.Vector3;
  pads: THREE.Vector3;
  /** The hidden end of the arm, and the point the arm bends towards on the way. */
  shoulder: THREE.Vector3;
  elbow: THREE.Vector3;
  /** Length of the straight bit behind the wrist: small bends it sharply. */
  bend: number;
  splay: number;
  curl: number;
  press: number;
}

/** A chubby paw on an arm that thickens towards an elbow somewhere out of sight. */
export class Paw {
  root = new THREE.Group();
  private skin: Skin;
  private table: Record<PawShape, Float32Array>;
  private pads = new THREE.Group();
  private beans: THREE.Mesh[] = [];
  private heel: THREE.Group;

  constructor() {
    this.table = Object.fromEntries(NAMES.map((n) => [n, cast(SHAPES[n])])) as Record<PawShape, Float32Array>;
    // Rows are counted from the wrist, up the arm (negative) and out to the toes.
    const t = this.table.rest;
    const along = [0];
    for (let i = 1; i < PAW; i++) {
      let d = 0;
      for (let k = 0; k < SIDES; k++) {
        const a = (i * (SIDES + 1) + k) * 6, b = a - (SIDES + 1) * 6;
        d += Math.hypot(t[a] - t[b], t[a + 1] - t[b + 1], t[a + 2] - t[b + 2]) / SIDES;
      }
      along.push(along[i - 1] + d);
    }
    this.skin = new Skin(ARM + PAW, (i) => (i < ARM ? -back(i) : along[i - ARM]) / TILE, colourwork(CREAM, C.tail, STRIPES, true));
    const sewn = new Float32Array((ARM + PAW) * (SIDES + 1)).fill(9);
    for (let i = 0; i < PAW * (SIDES + 1); i++) sewn[ARM * (SIDES + 1) + i] = crease(t[i * 6], t[i * 6 + 1], t[i * 6 + 2]);
    this.skin.mesh.geometry.setAttribute('crease', new THREE.BufferAttribute(sewn, 1));
    const pad = fabric('felt', C.pink, { repeat: [1, 1] });
    for (let i = 0; i < 4; i++) this.beans.push(mesh(new THREE.SphereGeometry(0.2, 20, 14).scale(1, 1.18, 0.55), pad));
    // The big pad has three lobes, like a soft little triangle.
    this.heel = new THREE.Group();
    this.heel.add(mesh(new THREE.SphereGeometry(0.4, 26, 18).scale(1.12, 0.84, 0.44), pad, 0, 0.06));
    for (const s of [-1, 1]) this.heel.add(mesh(new THREE.SphereGeometry(0.25, 20, 14).scale(1, 0.94, 0.62), pad, s * 0.3, -0.13, -0.01));
    this.pads.add(...this.beans, this.heel);
    this.pads.matrixAutoUpdate = false;
    // Its own head is between it and the sun, which would leave it grey.
    this.skin.mesh.receiveShadow = false;
    for (const m of [...this.beans, ...this.heel.children]) m.receiveShadow = false;
    this.root.add(this.skin.mesh, this.pads);
    this.root.visible = false;
  }

  pose(p: PawPose) {
    const Y = p.toes.clone().normalize();
    const Z = p.pads.clone().addScaledVector(Y, -p.pads.dot(Y)).normalize();
    const X = Y.clone().cross(Z);
    // The arm: a curve from the hidden end that arrives in line with the paw.
    const end = p.wrist.clone().addScaledVector(Y, this.table.rest[1]);
    const c = new THREE.CubicBezierCurve3(p.shoulder, p.elbow, end.clone().addScaledVector(Y, -p.bend), end);
    const o = new THREE.Vector3();
    const T = new THREE.Vector3();
    const Zi = new THREE.Vector3();
    const Xi = new THREE.Vector3();
    const Z0 = Z.clone().addScaledVector(Y, 0.6); // the soft side stays inside the bend
    // Walk the curve back from the wrist, so the stitches keep their size however it bends.
    let u = 1;
    let gone = 0;
    const last = end.clone();
    for (let i = ARM - 1; i >= 0; i--) {
      const goal = back(i);
      while (gone < goal && u > 0) {
        u = Math.max(0, u - 0.004);
        c.getPoint(u, o);
        gone += o.distanceTo(last);
        last.copy(o);
      }
      c.getPoint(u, o);
      c.getTangent(u, T);
      Zi.lerpVectors(Z0, Z, smooth(1.4 - goal / 5)).addScaledVector(T, -Zi.dot(T)).normalize();
      Xi.crossVectors(T, Zi);
      this.skin.hoop(i, o, Xi, T, Zi, girth(goal));
    }
    const { rest, splay, curl, press } = this.table;
    const w = 1 - p.splay - p.curl - p.press;
    for (let i = 0; i < PAW; i++)
      for (let k = 0; k <= SIDES; k++) {
        const j = (i * (SIDES + 1) + k) * 6;
        const at = (n: number) => rest[j + n] * w + splay[j + n] * p.splay + curl[j + n] * p.curl + press[j + n] * p.press;
        this.skin.put(ARM + i, k, p.wrist, X, Y, Z, at(0), at(1), at(2), at(3), at(4), at(5));
      }
    this.skin.done();

    const mix = (f: (s: Shape) => number) => f(SHAPES.rest) * w + f(SHAPES.splay) * p.splay + f(SHAPES.curl) * p.curl + f(SHAPES.press) * p.press;
    this.beans.forEach((b, i) => {
      // On the inside of each toe, tipping over as it curls.
      const tip = 0.15 - p.curl * 0.75 + p.splay * 0.1;
      const r = mix((s) => s.toes[i][1]) * 0.9;
      b.position.set(mix((s) => s.toes[i][0][0]), mix((s) => s.toes[i][0][1]) + Math.sin(tip) * r, mix((s) => s.toes[i][0][2]) + Math.cos(tip) * r);
      b.rotation.set(-tip, 0, [0.22, 0.05, -0.05, -0.22][i]);
    });
    this.heel.position.set(0, mix((s) => s.at[1]) - 0.1, mix((s) => s.at[2] + s.palm[2]) - 0.02);
    this.pads.matrix.makeBasis(X, Y, Z).setPosition(p.wrist);
    this.pads.matrixWorldNeedsUpdate = true;
  }
}
/** Thickness of the arm: slim behind the paw, plump towards the elbow. */
const girth = (d: number) => WRIST + 0.16 * smooth(d / 1.7) + 0.6 * smooth((d - 1) / 8);
/** Tabby bars: thick over the back of the arm, thin or missing on the soft side. */
const STRIPES: Band[] = [
  { row: 4, half: 2, at: 0.5, reach: 0.17 },
  { row: -4, half: 2.6, at: 0.47, reach: 0.31 },
  { row: -13, half: 3.4, at: 0.54, reach: 0.42 },
  { row: -21, half: 2, at: 0.44, reach: 0.3 },
  ...Array.from({ length: 13 }, (_, i) => ({ row: -31 - i * 12.6 - (i % 3), half: 3 + ((i * 5) % 4) * 0.5, at: 0.46 + ((i * 7) % 5) * 0.02, reach: 0.56 + (i % 3) * 0.05 })),
];

// ----------------------------------------------------------------------- tail

const TAIL = 84;
const TAIL_LENGTH = 17;

export interface TailPose {
  /** Where the bottom of the hook hangs when it is still, and how far it has been pulled up out of sight. */
  tip: THREE.Vector3;
  up: number;
  /** How far it swings, how far round the end curls, and when. */
  sway: number;
  curl: number;
  t: number;
}

/** The tail, hanging down from wherever the kitten is sitting. The end curls up in a hook. */
export class Tail {
  mesh: THREE.Mesh;
  private skin: Skin;
  constructor() {
    this.skin = new Skin(TAIL, (i) => ((i / (TAIL - 1) - 1) * TAIL_LENGTH) / 1.02, colourwork(C.tail, CREAM, RINGS));
    this.mesh = this.skin.mesh;
    this.mesh.visible = false;
  }
  pose(p: TailPose) {
    const T = new THREE.Vector3();
    const Z = new THREE.Vector3(0.1, 0.1, 1);
    const X = new THREE.Vector3();
    const o = p.tip.clone().sub(this.drop);
    o.y += p.up;
    for (let i = 0; i < TAIL; i++) {
      const s = i / (TAIL - 1);
      this.heading(s, p, T);
      if (i) o.addScaledVector(T, TAIL_LENGTH / (TAIL - 1));
      const cap = clamp((s - 0.977) / 0.023, 0, 1);
      const r = lerp(0.76, 0.36, smooth(s * 1.05)) * (1 + 0.14 * smooth((s - 0.9) * 12)) * Math.sqrt(1 - cap * cap * 0.999);
      Z.addScaledVector(T, -Z.dot(T)).normalize();
      X.crossVectors(T, Z);
      this.skin.hoop(i, o, X, T, Z, r, cap * 0.98);
    }
    this.skin.done();
  }
  /** Which way it runs at `s`, from where it hangs (0) to its tip (1). */
  private heading(s: number, p: Pick<TailPose, 't' | 'sway' | 'curl'>, out: THREE.Vector3) {
    // Swings like a rope: the lower it is, the further it goes and the later it gets there.
    const lag = Math.sin(p.t - s * 3.4) * p.sway;
    const hook = smooth((s - 0.66) / 0.34);
    const a = Math.sin(s * 5.6 + 0.4) * 0.26 + lag * (0.08 + 0.5 * s * s) + hook * p.curl * (1 + 0.12 * Math.sin(p.t * 1.9 - 1));
    // Swings along the path, not across it, so it stays in its lane behind the signs.
    out.set(Math.sin(a), -Math.cos(a), Math.sin(a) * 0.12 + 0.1).normalize();
  }
  /** From where it hangs to the lowest point of the curl, when still. */
  private drop = (() => {
    const at = new THREE.Vector3();
    const low = new THREE.Vector3();
    const T = new THREE.Vector3();
    for (let i = 1; i < TAIL; i++) {
      this.heading(i / (TAIL - 1), { t: 0, sway: 0, curl: CURL }, T);
      at.addScaledVector(T, TAIL_LENGTH / (TAIL - 1));
      if (at.y < low.y) low.copy(at);
    }
    return low;
  })();
}
/** How far round the end of a contented tail curls. */
export const CURL = 2.5;
/** Uneven rings, and a cream tip. Rows are counted back from the tip. */
const RINGS: Band[] = [
  { row: 0, half: 9.6, at: 0, reach: 1 },
  ...Array.from({ length: 13 }, (_, i) => ({ row: -21 - i * 13.4 - ((i * 2) % 5), half: 1.6 + ((i * 3) % 4) * 0.45, at: 0, reach: 1 })),
];

// --------------------------------------------------------------- loose thread

const CORD = 44;

/** The loose end of the pink thread. It twitches, which no kitten can resist. */
export class Cord {
  mesh: THREE.Mesh;
  private skin: Skin;
  constructor(private from: THREE.Vector3, private length: number) {
    this.skin = new Skin(CORD, (i) => i * 0.11, thread(C.tail), 8, 0.6);
    this.mesh = this.skin.mesh;
  }
  /** Runs along the ground to `end`, taking up any slack in lazy bends. */
  pose(end: THREE.Vector3, t: number, twitch: number) {
    const dx = end.x - this.from.x;
    const dz = end.z - this.from.z;
    const d = Math.hypot(dx, dz) || 1;
    const bend = Math.sqrt(Math.max(0, this.length - d) * d) * 0.36;
    const at = (s: number, out: THREE.Vector3) => {
      const w = Math.sin(s * Math.PI * 2.5) * bend * Math.sin(Math.min(1, s * 1.1) * Math.PI) + Math.sin(t * 17 - s * 9) * 0.13 * twitch * s * s;
      out.set(this.from.x + dx * s - (dz / d) * w, 0.055 + Math.max(0, Math.sin(t * 17 - 7)) * 0.3 * twitch * smooth((s - 0.6) / 0.4), this.from.z + dz * s + (dx / d) * w);
    };
    const o = new THREE.Vector3();
    const T = new THREE.Vector3();
    const X = new THREE.Vector3();
    const Z = new THREE.Vector3();
    for (let i = 0; i < CORD; i++) {
      const s = i / (CORD - 1);
      at(Math.min(1, s + 0.01), T);
      at(Math.max(0, s - 0.01), o);
      T.sub(o).normalize();
      at(s, o);
      X.crossVectors(T, UP).normalize();
      Z.crossVectors(X, T);
      this.skin.hoop(i, o, X, T, Z, i === CORD - 1 ? 0.001 : 0.062);
    }
    this.skin.done();
  }
}
const UP = new THREE.Vector3(0, 1, 0);

// --------------------------------------------------------------------- shadow

/**
 * The kitten itself is out of sight above the screen, but its shadow falls on the
 * quilt: a round head and two ears. A shape that casts a shadow and is never drawn.
 */
export class Shade {
  root = new THREE.Group();
  private ears: THREE.Mesh[] = [];
  constructor() {
    const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
    const add = (g: THREE.BufferGeometry, x: number, y: number) => {
      const m = new THREE.Mesh(g.rotateX(-Math.PI / 2), unseen);
      m.position.set(x, 0, -y);
      m.castShadow = true;
      m.frustumCulled = false;
      this.root.add(m);
      return m;
    };
    // Lying flat, and stretched away from the camera so that it looks round on the ground.
    add(new THREE.CircleGeometry(1, 40).scale(2.5, 3.1, 1), 0, 0);
    add(new THREE.CircleGeometry(1, 40).scale(2.9, 5, 1), 0, -6);
    for (const s of [-1, 1]) {
      const e = new THREE.Shape();
      e.moveTo(-0.95, 0);
      e.quadraticCurveTo(-0.62, 2.2, s * 0.3, 3);
      e.quadraticCurveTo(0.85, 1.9, 0.95, 0);
      e.closePath();
      this.ears.push(add(new THREE.ShapeGeometry(e, 10), s * 1.5, 1.9));
      this.ears[this.ears.length - 1].rotation.y = -s * 0.34;
    }
  }
  /** Puts the shadow of the head on the ground at x, z, leaning by `tilt`. `flick` twitches an ear. */
  pose(x: number, z: number, yaw: number, tilt: number, flick: number) {
    // Up along the light, so that it lands where it is asked to.
    this.root.position.set(x - (17 / 36) * HIGH, HIGH, z + (9 / 36) * HIGH);
    this.root.rotation.y = -yaw + tilt;
    this.ears[1].rotation.y = -0.34 - flick * 0.4;
  }
}
/** How high up it hangs: above anything on screen, and below the sun. */
const HIGH = 26;
