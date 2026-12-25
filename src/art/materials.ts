import * as THREE from 'three';
import { fabricMaps, type FabricKind, type Pattern } from './textures';

/** Dyed-yarn palette. Everything in the game picks from here. */
export const C = {
  cream: '#f3e3c3',
  oat: '#dcc29a',
  kraft: '#c79a63',
  kraftDark: '#9c7040',
  coral: '#ee6a4d',
  brick: '#c9503f',
  berry: '#b2345b',
  mustard: '#f0ae2d',
  butter: '#f9d56b',
  moss: '#7fa544',
  leaf: '#5c9150',
  pine: '#2f6b57',
  mint: '#a5d3b0',
  teal: '#2b9a9a',
  sky: '#8ccbe0',
  denim: '#3f6ba3',
  navy: '#27385c',
  plum: '#6d4376',
  lilac: '#b79ad0',
  pink: '#f3a2b0',
  bark: '#7a4f35',
  ink: '#2b2230',
  white: '#fbf5ea',
  /** The kitten's tail and the loose thread. Used for nothing else but hearts. */
  tail: '#ff3d8f',
} as const;

export interface FabricOpts {
  pattern?: Pattern;
  ink?: number;
  /** World units covered by one texture tile. */
  tile?: number;
  /** Explicit UV repeat, for shapes with 0..1 UVs (spheres, tubes). */
  repeat?: [number, number];
  bump?: number;
  sheen?: number;
  side?: THREE.Side;
  /** Private copy: use when the caller animates this material. */
  unique?: boolean;
}

const cache = new Map<string, THREE.MeshPhysicalMaterial>();
/** Every fabric with a sheen, and how strong it is. */
const sheens = new Map<THREE.MeshPhysicalMaterial, number>();
let sheenOn = true;

/** The soft glow of cloth is pretty but costly, so slow machines go without. */
export function setSheen(on: boolean) {
  if (on === sheenOn) return;
  sheenOn = on;
  for (const [m, sheen] of sheens) m.sheen = on ? sheen : 0;
}

/** A private copy that keeps following `setSheen`, which a plain clone would not. */
export function cloneFabric(m: THREE.MeshPhysicalMaterial): THREE.MeshPhysicalMaterial {
  const copy = m.clone();
  const sheen = sheens.get(m);
  if (sheen !== undefined) sheens.set(copy, sheen);
  return copy;
}

const defaultTile: Record<FabricKind, number> = {
  knit: 1.7,
  rib: 1.6,
  weave: 1.5,
  felt: 2.6,
  plush: 1.4,
  denim: 1.8,
  cardboard: 2.4,
  corrugated: 1.5,
  wood: 2,
};

export function fabric(kind: FabricKind, color: THREE.ColorRepresentation, o: FabricOpts = {}): THREE.MeshPhysicalMaterial {
  const key = JSON.stringify([kind, new THREE.Color(color).getHexString(), { ...o, unique: undefined }]);
  if (!o.unique) {
    const hit = cache.get(key);
    if (hit) return hit;
  }
  const src = fabricMaps(kind, o.pattern, o.ink);
  const map = src.map.clone();
  const normalMap = src.normalMap.clone();
  const r = o.repeat ?? [1 / (o.tile ?? defaultTile[kind]), 1 / (o.tile ?? defaultTile[kind])];
  map.repeat.set(r[0], r[1]);
  normalMap.repeat.set(r[0], r[1]);
  map.needsUpdate = normalMap.needsUpdate = true;

  const base = new THREE.Color(color);
  // The albedo map tops out at 0.62 sRGB (~0.34 linear); undo that here.
  const lit = base.clone().multiplyScalar(kind === 'plush' ? 3.9 : 2.85);
  const hard = kind === 'wood' || kind === 'cardboard' || kind === 'corrugated';
  const m = new THREE.MeshPhysicalMaterial({
    color: lit,
    map,
    normalMap,
    normalScale: new THREE.Vector2(1, 1).multiplyScalar(o.bump ?? 1),
    roughness: kind === 'wood' ? 0.62 : 0.95,
    side: o.side ?? THREE.FrontSide,
  });
  const sheen = o.sheen ?? (hard ? 0 : 0.55);
  if (sheen > 0) {
    sheens.set(m, sheen);
    m.sheen = sheenOn ? sheen : 0;
    m.sheenRoughness = 0.55;
    m.sheenColor = base.clone().lerp(new THREE.Color('#fff1dc'), 0.45);
  }
  if (!o.unique) cache.set(key, m);
  return m;
}

const plasticCache = new Map<string, THREE.MeshPhysicalMaterial>();
/** Glossy moulded plastic / enamel, for buttons, beads and pin heads. */
export function plastic(color: THREE.ColorRepresentation, rough = 0.28): THREE.MeshPhysicalMaterial {
  const key = `${new THREE.Color(color).getHexString()}/${rough}`;
  let m = plasticCache.get(key);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({ color, roughness: rough, clearcoat: 0.8, clearcoatRoughness: 0.25 });
    plasticCache.set(key, m);
  }
  return m;
}

export const metal = new THREE.MeshPhysicalMaterial({ color: '#dfe5ec', roughness: 0.24, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.15 });
export const thread = (color: THREE.ColorRepresentation) => fabric('felt', color, { tile: 0.6, sheen: 0.4 });
