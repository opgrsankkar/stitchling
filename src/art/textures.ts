import * as THREE from 'three';
import { Rng } from '../core/math';

/**
 * Every surface in the game is generated here. Each generator fills a tileable
 * height field; the height field is then turned into a normal map plus a
 * greyscale albedo (with baked cavity shading) that materials tint.
 */
export type FabricKind = 'knit' | 'weave' | 'felt' | 'denim' | 'cardboard' | 'corrugated' | 'wood' | 'rib' | 'plush';

const N = 512;

interface Field {
  h: Float32Array;
  /** Extra albedo multiplier, 1 = unchanged. */
  a: Float32Array;
  normal: number;
  /** How much height darkens the albedo. */
  cavity: number;
}

const field = (normal: number, cavity: number): Field => ({
  h: new Float32Array(N * N),
  a: new Float32Array(N * N).fill(1),
  normal,
  cavity,
});

const fract = (x: number) => x - Math.floor(x);

/** Tileable value noise. `fx`/`fy` are integer cell counts across the tile. */
function noise(rng: Rng, fx: number, fy: number) {
  const g = new Float32Array(fx * fy).map(() => rng.next());
  return (x: number, y: number) => {
    const u = (x / N) * fx;
    const v = (y / N) * fy;
    const x0 = Math.floor(u);
    const y0 = Math.floor(v);
    let tx = u - x0;
    let ty = v - y0;
    tx = tx * tx * (3 - 2 * tx);
    ty = ty * ty * (3 - 2 * ty);
    const at = (i: number, j: number) => g[(((j % fy) + fy) % fy) * fx + (((i % fx) + fx) % fx)];
    const a = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
    const b = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
    return a * (1 - ty) + b * ty;
  };
}

/** Draws loose fibres into the field. This is what sells "felt" and "wool". */
function fibres(f: Field, rng: Rng, count: number, len: number, height: number, tone: number) {
  for (let i = 0; i < count; i++) {
    let x = rng.next() * N;
    let y = rng.next() * N;
    let ang = rng.next() * Math.PI * 2;
    const curl = rng.range(-0.09, 0.09);
    const l = len * rng.range(0.4, 1.3);
    const up = height * rng.range(0.3, 1);
    const t = 1 + tone * rng.range(-1, 1);
    for (let s = 0; s < l; s++) {
      const p = (((y | 0) + N) % N) * N + (((x | 0) + N) % N);
      f.h[p] = Math.min(1.25, f.h[p] + up * Math.sin((s / l) * Math.PI));
      f.a[p] *= 1 + (t - 1) * 0.6;
      x += Math.cos(ang);
      y += Math.sin(ang);
      ang += curl;
    }
  }
}

function each(fn: (x: number, y: number, i: number) => void) {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) fn(x, y, y * N + x);
}

const builders: Record<FabricKind, () => Field> = {
  /** Stockinette: columns of interlocking V stitches. 12 x 12 per tile. */
  knit() {
    const f = field(5.5, 0.62);
    const rng = new Rng(11);
    const vary = noise(rng, 12, 12);
    const n = 12;
    each((x, y, i) => {
      const u = fract((x / N) * n) - 0.5;
      const v = (y / N) * n;
      const lx = (Math.abs(u) - 0.25) / 0.25;
      const t = fract(v + Math.abs(u) * 1.5) - 0.5;
      const across = Math.sqrt(Math.max(0, 1 - lx * lx * 0.96));
      const along = 1 - Math.pow(Math.abs(t * 2), 3.2) * 0.85;
      const ply = Math.sin((t * 5 + lx * 1.4 * Math.sign(u)) * Math.PI * 2) * 0.07;
      f.h[i] = across * along * 0.92 + ply * across;
      f.a[i] = 0.93 + vary(x, y) * 0.12;
    });
    fibres(f, rng, 2600, 15, 0.13, 0.12);
    return f;
  },
  /** Chunky vertical ribbing, for tubes and cuffs. */
  rib() {
    const f = field(6, 0.7);
    const rng = new Rng(23);
    const n = 8;
    each((x, y, i) => {
      const u = fract((x / N) * n) - 0.5;
      const ridge = Math.sqrt(Math.max(0, 1 - Math.pow(u * 2.05, 2)));
      const t = fract((y / N) * 12 + Math.abs(u) * 1.1) - 0.5;
      f.h[i] = ridge * (0.72 + 0.28 * (1 - Math.pow(Math.abs(t * 2), 3)));
    });
    fibres(f, rng, 2400, 15, 0.12, 0.12);
    return f;
  },
  /** Burlap: over-under plain weave with uneven threads. */
  weave() {
    const f = field(4.2, 0.6);
    const rng = new Rng(5);
    const n = 28;
    const wob = noise(rng, 14, 14);
    const tx = new Float32Array(n).map(() => rng.range(0.86, 1.1));
    const ty = new Float32Array(n).map(() => rng.range(0.86, 1.1));
    each((x, y, i) => {
      const w = (wob(x, y) - 0.5) * 0.25;
      const u = (x / N) * n + w;
      const v = (y / N) * n + w;
      const cu = ((Math.floor(u) % n) + n) % n;
      const cv = ((Math.floor(v) % n) + n) % n;
      const fu = fract(u) - 0.5;
      const fv = fract(v) - 0.5;
      const over = (cu + cv) % 2 === 0;
      const c = over ? fv : fu;
      const l = over ? fu : fv;
      f.h[i] = Math.sqrt(Math.max(0, 1 - Math.pow(c * 2.15, 2))) * (0.55 + 0.45 * Math.cos(l * Math.PI));
      f.a[i] = over ? ty[cv] : tx[cu];
    });
    fibres(f, rng, 900, 18, 0.14, 0.15);
    return f;
  },
  felt() {
    const f = field(2.4, 0.3);
    const rng = new Rng(7);
    const a = noise(rng, 9, 9);
    const b = noise(rng, 40, 40);
    each((x, y, i) => {
      f.h[i] = 0.35 + a(x, y) * 0.18 + b(x, y) * 0.16;
      f.a[i] = 0.95 + a(y, x) * 0.09;
    });
    fibres(f, rng, 15000, 24, 0.22, 0.11);
    return f;
  },
  plush() {
    const f = field(4.5, 0.42);
    const rng = new Rng(77);
    const b = noise(rng, 48, 48);
    const c = noise(rng, 90, 90);
    each((x, y, i) => {
      f.h[i] = b(x, y) * 0.55 + c(x, y) * 0.35;
    });
    fibres(f, rng, 11000, 13, 0.26, 0.1);
    return f;
  },
  denim() {
    const f = field(2.6, 0.5);
    const rng = new Rng(31);
    const fade = noise(rng, 6, 6);
    const n = 40;
    each((x, y, i) => {
      const t = fract(((x + y) / N) * n);
      const s = fract((x / N) * 80);
      f.h[i] = Math.sin(t * Math.PI) * 0.7 + Math.sin(s * Math.PI) * 0.2;
      f.a[i] = (t < 0.28 ? 1.22 : 0.96) * (0.88 + fade(x, y) * 0.26);
    });
    fibres(f, rng, 1200, 12, 0.1, 0.12);
    return f;
  },
  cardboard() {
    const f = field(1.1, 0.12);
    const rng = new Rng(41);
    const g = noise(rng, 5, 5);
    const s = noise(rng, 180, 180);
    each((x, y, i) => {
      const flute = Math.sin((y / N) * Math.PI * 2 * 22) * 0.5 + 0.5;
      f.h[i] = 0.5 + flute * 0.16 + s(x, y) * 0.1;
      f.a[i] = 0.93 + g(x, y) * 0.09 + (flute - 0.5) * 0.045 + (s(y, x) > 0.94 ? -0.13 : 0);
    });
    fibres(f, rng, 700, 16, 0.05, 0.22);
    return f;
  },
  /** The cut edge of corrugated board: liners with a wavy medium between. */
  corrugated() {
    const f = field(5, 0.85);
    const rng = new Rng(43);
    const s = noise(rng, 120, 120);
    const layers = 4;
    each((x, y, i) => {
      const v = fract((y / N) * layers);
      const wave = 0.5 + 0.33 * Math.sin((x / N) * Math.PI * 2 * 10 + Math.floor((y / N) * layers) * 1.7);
      const liner = v < 0.11 || v > 0.89 ? 1 : 0;
      const med = Math.max(0, 1 - Math.abs(v - wave) / 0.085);
      f.h[i] = Math.max(liner, med * 0.92) * 0.9 + s(x, y) * 0.08;
    });
    return f;
  },
  wood() {
    const f = field(1.5, 0.3);
    const rng = new Rng(53);
    const g = noise(rng, 3, 5);
    const fine = noise(rng, 5, 150);
    each((x, y, i) => {
      const r = fract((y / N) * 5 + g(x, y) * 1.9);
      const ring = Math.pow(Math.abs(r - 0.5) * 2, 2.4);
      f.h[i] = 0.6 - ring * 0.22 + fine(x, y) * 0.3;
      f.a[i] = 1.04 - ring * 0.17 - fine(x, y) * 0.1;
    });
    return f;
  },
};

export interface FabricMaps {
  map: THREE.DataTexture;
  normalMap: THREE.DataTexture;
}

const cache = new Map<string, FabricMaps>();

function dataTexture(data: Uint8Array<ArrayBuffer>, srgb: boolean) {
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export type Pattern = 'plain' | 'dots' | 'gingham' | 'stripes' | 'stars' | 'zigzag';

/** Printed pattern, returned as 0..1 "ink" coverage for a texel. */
function ink(p: Pattern, x: number, y: number): number {
  const u = x / N;
  const v = y / N;
  switch (p) {
    case 'dots': {
      const row = Math.floor(v * 6);
      const du = fract(u * 6 + (row % 2) * 0.5) - 0.5;
      const dv = fract(v * 6) - 0.5;
      return Math.hypot(du, dv) < 0.23 ? 1 : 0;
    }
    case 'gingham':
      return ((Math.floor(u * 10) % 2) + (Math.floor(v * 10) % 2)) * 0.5;
    case 'stripes':
      return fract(u * 6) < 0.42 ? 1 : 0;
    case 'zigzag':
      return fract(v * 6 + Math.abs(fract(u * 6) - 0.5) * 1.2) < 0.36 ? 1 : 0;
    case 'stars': {
      const row = Math.floor(v * 4);
      const du = fract(u * 4 + (row % 2) * 0.5) - 0.5;
      const dv = fract(v * 4) - 0.5;
      const a = Math.atan2(dv, du) + Math.PI / 2;
      return Math.hypot(du, dv) < 0.17 + 0.09 * Math.cos(a * 5) ? 1 : 0;
    }
    default:
      return 0;
  }
}

const fields = new Map<FabricKind, Field>();

export function fabricMaps(kind: FabricKind, pattern: Pattern = 'plain', inkLevel = 1.45): FabricMaps {
  const key = `${kind}/${pattern}/${inkLevel}`;
  const hit = cache.get(key);
  if (hit) return hit;

  let f = fields.get(kind);
  if (!f) fields.set(kind, (f = builders[kind]()));

  const col = new Uint8Array(N * N * 4);
  each((x, y, i) => {
    const cav = 1 - f.cavity * (1 - Math.min(1, f.h[i]));
    const k = pattern === 'plain' ? 1 : 1 + (inkLevel - 1) * ink(pattern, x, y);
    // Stored at 0.62 so printed patterns have head-room to go brighter than base.
    const c = Math.min(255, f.a[i] * cav * k * 158);
    col[i * 4] = col[i * 4 + 1] = col[i * 4 + 2] = c;
    col[i * 4 + 3] = 255;
  });

  const plainKey = `${kind}/normal`;
  let nm = cache.get(plainKey)?.normalMap;
  if (!nm) {
    const nor = new Uint8Array(N * N * 4);
    each((x, y, i) => {
      const l = f.h[y * N + ((x + N - 1) % N)];
      const r = f.h[y * N + ((x + 1) % N)];
      const d = f.h[((y + N - 1) % N) * N + x];
      const u = f.h[((y + 1) % N) * N + x];
      const nx = (l - r) * f.normal;
      const ny = (d - u) * f.normal;
      const inv = 1 / Math.hypot(nx, ny, 1);
      nor[i * 4] = (nx * inv * 0.5 + 0.5) * 255;
      nor[i * 4 + 1] = (ny * inv * 0.5 + 0.5) * 255;
      nor[i * 4 + 2] = (inv * 0.5 + 0.5) * 255;
      nor[i * 4 + 3] = 255;
    });
    nm = dataTexture(nor, false);
    cache.set(plainKey, { map: nm, normalMap: nm });
  }
  const maps = { map: dataTexture(col, true), normalMap: nm };
  cache.set(key, maps);
  return maps;
}
