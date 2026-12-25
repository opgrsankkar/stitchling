import { C } from '../art/materials';
import { HALF, line, pitsOf, type GroundDef, type LevelData, type RowDef } from './data';

/**
 * "The Knocked-Over Picnic", level 2 of The Big Unravel. PROTOTYPE: only the biscuits.
 *
 * One little push makes something enormous happen. Giant biscuits stand on end all over a
 * picnic blanket: first on their own, then a short row, then a row that ends in one big
 * enough to fall across a rip and bridge it. After that comes a clearing full of them with
 * nothing to win but the falling over, and the zip.
 *
 * Holding right leads along the near edge (z = +3), straight into the first biscuit of the
 * big row, so nobody has to find it. The rip can also be jumped, on the far side.
 */
const g = (x0: number, x1: number, quilt: number, z0 = -HALF, z1 = HALF): GroundDef => ({ x0, x1, z0, z1, quilt });
const zip = { x0: 92, x1: 106, near: 0.4, far: -2, start: 93.5 };
const ground: GroundDef[] = [
  g(-9, 50, 4),
  g(54, 92, 5), g(92, 106, 5, 0.4), { ...g(92, 106, 5, -HALF, -2), inner: true }, g(106, 114, 5),
];

const biscuits: RowDef[] = [
  // On their own. Mostly where holding right leads.
  { row: [{ x: 10, h: 1.3, d: 1.7 }] },
  { row: [{ x: 15.5, h: 1.8, d: 2, z: 0.4 }] },
  { row: [{ x: 20, h: 2.3, d: 2.2 }] },
  // A short row, on safe ground.
  { row: [{ x: 27, h: 1.2, d: 1.8 }, { x: 28.1, h: 1.6, d: 2 }, { x: 29.4, h: 2, d: 2.2 }, { x: 31, h: 2.5, d: 2.4 }] },
  // The big one. The last lands across the rip.
  { row: [{ x: 41, h: 1, d: 1.9 }, { x: 42, h: 1.5, d: 2.3 }, { x: 43.3, h: 2.2, d: 2.8 }, { x: 44.9, h: 3.1, d: 3.3 }, { x: 46.9, h: 4.1, d: 3.9 }, { x: 49.4, h: 5.3, d: 4.5 }], gold: 0 },
  // The clearing: all for fun.
  { row: [{ x: 60, h: 1.4, d: 1.6 }] },
  { row: [{ x: 64.5, h: 2.6, d: 2.4, z: 0.6 }] },
  { row: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ x: 70 + i * 1.15, h: 1.5 + Math.sin((i / 7) * Math.PI) * 1.3, d: 2 })), gold: 1 },
  { row: Array.from({ length: 13 }, (_, i) => ({ x: 63.5 + i * 0.95, h: 1.25, d: 1.3, z: -5.4 })), gold: 2 },
  { row: [{ x: 80.5, h: 1.1, d: 1.2, z: -2 }] },
  { row: [{ x: 84, h: 3.4, d: 2.8 }] },
];

export const LEVEL2: LevelData = {
  name: 'The Knocked-Over Picnic',
  friend: 'mouse',
  start: { x: 2.5, y: 0, z: 0 },
  ground, pits: pitsOf(ground), zip,
  end: 114,
  lawns: [{ x0: 60, x1: 80, z0: -9, z1: -HALF }],
  biscuits,
  purses: [], plants: [], stairs: [], spools: [], cushions: [], enemies: [],
  buttons: [
    [4.6, 0.7, 1.4], [6, 0.7, 2.6], ...line(23, 2, 0.7, 3), ...line(35.4, 4, 0.7, 3),
    // Over the bridge.
    ...line(50.6, 4, 1.4, 1.6, 1.1),
    // Off to the lawn.
    [58, 0.7, -1.6], [59.4, 0.7, -3], [60.8, 0.7, -4.4],
    ...line(88, 3, 0.7, 2.4),
  ],
  // Each appears where a row ends, in the lane that holding right leads along.
  golds: [[56, 1.2, 2.7], [80.6, 1.2, 2.7], [77.6, 1.2, -6]],
  signs: [
    { x: 0.6, z: -4.5, pic: 'move' },
    { x: 7, z: -4.5, pic: 'topple' },
    { x: 37.5, z: -4.5, pic: 'topple' },
    { x: 56.6, z: -4.5, pic: 'friend' },
  ],
  kitten: [],
  tails: [{ x: 34, z: -7.2 }],
  goodbye: { x: 108.4, z: -6.6 },
  warps: [['Start', 2.5, 0], ['Short row', 24, 2], ['Biscuit bridge', 37.5, 2.5], ['Clearing', 56, 1], ['Lawn row', 61.5, -5.8], ['Big zip', 88, 1.5]],
  meadows: [
    [-9, 50, '#93b559', [C.leaf, C.moss, C.mint, C.pine]],
    [54, 114, '#a5bd5e', [C.leaf, C.mustard, C.moss, C.coral]],
  ],
  bunting: [[-6, 3], [3, 12], [12, 21], [21, 30], [41, 49], [81, 90], [90, 99]],
  pitClouds: [[52, -2.4]],
};
