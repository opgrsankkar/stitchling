import { C } from '../art/materials';
import { HALF, line, pitsOf, type FoodDef, type GroundDef, type LevelData, type RowDef, type StackDef } from './data';

/**
 * "The Knocked-Over Picnic", level 2 of The Big Unravel.
 *
 * One little push makes something enormous happen, and what it makes is the way up. The
 * hero knocks giant biscuits over to build bridges, ramps and stairs, and climbs the picnic:
 * a sandwich, a cake, teacups, a biscuit tin, a jam jar.
 *
 * One idea, three times, a bit harder each time:
 *   1. A row of biscuits bridges a small rip. A good running jump would nearly do it anyway.
 *   2. High up on the cake, a rip far too wide to jump. The bridge is the only way.
 *   3. Up on the biscuit tin: a narrower bridge on to a tray, then straight away a jump
 *      over a small rip and up on to the jam jar.
 *
 * Each star button stands on something too tall to jump, in plain sight, beside what it
 * takes to build the way up: a biscuit that falls into a ramp, a stack of cookies that
 * tumbles into stairs, and a ramp again, on top of the jam jar.
 *
 * Heights: a jump clears 4.1 tiles, or 4.6 at a run, so anything 4.8 or more above its
 * surroundings has to be built up to. A running jump crosses 7.4 tiles from lip to lip, so
 * the two big rips are 8. Nothing bouncy grows near them.
 */
const g = (x0: number, x1: number, quilt: number, z0 = -HALF, z1 = HALF): GroundDef => ({ x0, x1, z0, z1, quilt });
const zip = { x0: 186, x1: 202, near: 0.4, far: -2, start: 187.5 };
const ground: GroundDef[] = [
  g(-9, 46, 4),
  g(51.2, 92, 5),
  g(100, 148, 4),
  // A narrow piece between the two last rips, with the tray on it.
  g(156, 159.4, 5),
  g(161.6, 186, 5), g(186, 202, 5, 0.4), { ...g(186, 202, 5, -HALF, -2), inner: true }, g(202, 210, 5),
];

/** How high the climbing is done: on the cake, the tin and the jar. */
const CAKE = 5;
const TIN = 5.2;
const JAR = 6.2;

const food: FoodDef[] = [
  // Off to the back: the first star, on an upturned mug.
  { kind: 'mug', x0: 29, x1: 32, z0: -8.3, z1: -5.3, top: 4.9 },
  // The first thing in the way: a hop up.
  { kind: 'sandwich', x0: 34.5, x1: 38.5, top: 1.4 },
  // The cake, with a second tier at the back, and the way down on the other side of the rip.
  { kind: 'cake', x0: 70, x1: 92, top: CAKE },
  { kind: 'cake', x0: 76, x1: 81.6, z0: -HALF, z1: -0.4, y: CAKE, top: CAKE * 2, color: '#fff4e0' },
  { kind: 'cake', x0: 100, x1: 105.6, top: CAKE, color: '#fff4e0' },
  { kind: 'sandwich', x0: 105.6, x1: 108.8, top: 3.3 },
  { kind: 'tray', x0: 108.8, x1: 112, top: 1.7 },
  // Up again: teacups, a sandwich, the biscuit tin.
  { kind: 'tray', x0: 126, x1: 130.6, top: 2 },
  { kind: 'sandwich', x0: 130.6, x1: 134.4, top: 3.7 },
  { kind: 'tin', x0: 134.4, x1: 148, top: TIN },
  { kind: 'tray', x0: 156, x1: 159.4, top: TIN },
  // The jam jar, the honey pot with the last star, and the way down in front of it.
  { kind: 'jar', x0: 161.6, x1: 169, top: JAR },
  { kind: 'honey', x0: 169, x1: 172.2, z0: -HALF, z1: -0.3, top: JAR + 5 },
  { kind: 'sandwich', x0: 169, x1: 172.2, z0: -0.3, z1: HALF, top: 4.2 },
  { kind: 'tray', x0: 172.2, x1: 175.4, z0: -0.3, z1: HALF, top: 2.1 },
];

const biscuits: RowDef[] = [
  // On their own: what happens if I push this?
  { row: [{ x: 10, h: 1.4, d: 1.8 }] },
  { row: [{ x: 15.5, h: 2, d: 2.1, z: 0.6 }] },
  // Star 1: falls against the mug, and there is a ramp.
  { row: [{ x: 23.8, h: 7.6, d: 2.6, z: -5.5 }], onto: [29, 4.9] },
  // Set piece 1.
  { row: [{ x: 41.3, h: 1.6, d: 2.2 }, { x: 42.8, h: 2.8, d: 3 }, { x: 45.4, h: 6.4, d: 4.2 }] },
  // Set piece 2, on top of the cake.
  { row: [{ x: 83.8, h: 1.7, d: 2, y: CAKE }, { x: 85, h: 2.7, d: 2.6, y: CAKE }, { x: 86.7, h: 4.1, d: 3.1, y: CAKE }, { x: 88.8, h: 6, d: 3.5, y: CAKE }, { x: 91.4, h: 9.3, d: 3.9, y: CAKE }] },
  // Set piece 3, on top of the tin.
  { row: [{ x: 139.2, h: 1.6, d: 2, y: TIN }, { x: 140.4, h: 2.6, d: 2.3, y: TIN }, { x: 142.1, h: 4, d: 2.5, y: TIN }, { x: 144.4, h: 6, d: 2.7, y: TIN }, { x: 147.4, h: 9.3, d: 2.7, y: TIN }] },
  // Star 3: a ramp from the jam jar up to the honey pot.
  { row: [{ x: 164, h: 7.6, d: 2.4, z: -0.7, y: JAR }], onto: [169, JAR + 5] },
];

const stacks: StackDef[] = [
  // The only way on to the cake.
  { x: 65.2, n: 3 },
  // Star 2: up to the cherry.
  { x: 71.2, n: 3, y: CAKE, z: -0.6, d: 2.6 },
];

export const LEVEL2: LevelData = {
  name: 'The Knocked-Over Picnic',
  friend: 'mouse',
  start: { x: 2.5, y: 0, z: 0 },
  ground, pits: pitsOf(ground), zip, food, biscuits, stacks,
  end: 210,
  halfway: { x: 115, z: -2.4 },
  lawns: [{ x0: 17, x1: 33.6, z0: -9.4, z1: -HALF }],
  purses: [{ x: 121, z: 1.6, holds: 'treat' }, { x: 180, z: 1.6, holds: 'multi' }],
  plants: [], stairs: [], spools: [], cushions: [],
  // Never close to a wall that has to be built up to: they are good for a bounce.
  enemies: [{ kind: 'mope', x: 54.5, z: 0 }, { kind: 'mope', x: 117.5, z: 0 }, { kind: 'mope', x: 119.4, z: -1 }],
  /** They double as route hints: they hang where the stairs, ramps and bridges are going to be. */
  buttons: [
    [4.6, 0.7, 1.4], [6, 0.7, 2.6],
    // Off to the lawn, then up the ramp that is not there yet.
    [18.4, 0.7, -2.6], [19.4, 0.7, -4.2], [20.6, 0.7, -5.8], [25.4, 2.5, -6.8], [27, 4, -6.8], [28.6, 5.5, -6.8],
    ...line(35.4, 3, 2.1, 2.4, 1.1),
    ...line(46.8, 4, 1.4, 1.6, 1.3),
    ...line(57.4, 3, 0.7, 2.8),
    // Up the cookies.
    [66, 1.8, 2], [67.6, 2.8, 2], [69.2, 3.8, 2], ...line(71, 3, CAKE + 0.7, 1.8),
    [72, CAKE + 1.8, -1.9], [73.6, CAKE + 2.8, -1.9], [75.2, CAKE + 3.8, -1.9],
    ...line(93.4, 5, CAKE + 1.4, 1.6, 1.3),
    // Hopping down.
    [102, CAKE + 0.7, 1.6], [104, CAKE + 0.7, 1.6], [107.2, 4, 1.8], [110.4, 2.4, 2],
    [127.6, 2.7, 1.8], [129.2, 2.7, 1.8], [132.5, 4.4, 1.8], [136, TIN + 0.7, 1.8],
    ...line(149.4, 5, TIN + 1.4, 2, 1.3),
    // The jump on to the jar, and the ramp from it.
    [159.5, TIN + 2.2, 1.6], [160.5, TIN + 2.7, 1.6], [161.5, TIN + 2.8, 1.6],
    [165.6, JAR + 2.5, -1.9], [167.2, JAR + 4.1, -1.9], [168.6, JAR + 5.5, -1.9],
    [170.6, 4.9, 1.8], [173.8, 2.8, 1.8],
  ],
  golds: [[30.8, 6.1, -6.8], [78, CAKE * 2 + 1.2, -1.9], [170.6, JAR + 6.2, -1.9]],
  signs: [
    { x: 0.6, z: -4.5, pic: 'move' },
    { x: 7, z: -4.5, pic: 'topple' },
    { x: 53, z: -4.5, pic: 'friend' },
    { x: 61.5, z: -4.5, pic: 'stack' },
    { x: 123, z: -4.5, pic: 'friend' },
  ],
  kitten: [],
  tails: [{ x: 57.5, z: -7.2 }, { x: 118.6, z: -7.4 }, { x: 179, z: -7.4 }],
  goodbye: { x: 204.4, z: -6.6 },
  warps: [
    ['Start', 2.5, 0], ['Mug ramp', 20.5, -5.6], ['First bridge', 39.5, 2], ['Cookie stairs', 61, 2], ['Cake', 71, 1.6, CAKE], ['Big bridge', 82.6, 2, CAKE],
    ['Halfway flag', 113.5, 0], ['Teacups', 123.5, 1.5], ['Tin bridge', 136, 2, TIN], ['Tray', 157, 1.8, TIN], ['Jam jar', 162.8, 1.6, JAR], ['Big zip', 180, 1.5],
  ],
  meadows: [
    [-9, 46, '#93b559', [C.leaf, C.moss, C.mint, C.pine]],
    [51.2, 92, '#a5bd5e', [C.leaf, C.mustard, C.moss, C.coral]],
    [100, 148, '#93b559', [C.leaf, C.moss, C.mint, C.pine]],
    [156, 159.4, '#a5bd5e', [C.leaf]],
    [161.6, 210, '#a5bd5e', [C.leaf, C.mustard, C.moss, C.coral]],
  ],
  bunting: [[-6, 3], [3, 12], [37, 45], [52, 61], [114, 123], [176, 185], [185, 194], [194, 203]],
  pitClouds: [[48.6, -2.4], [96, -2], [96, 2.6], [152, 1]],
  views: [[18, 33, 1.35, 2.7], [60, 84, 1.3, 1.6], [84, 100, 1.3, 1], [134, 161.6, 1.3, 1], [161.6, 173, 1.4, 2.6]],
};
