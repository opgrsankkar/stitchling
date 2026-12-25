import { C } from '../art/materials';
import { arc, HALF, line, pitsOf, type FoodDef, type GroundDef, type LevelData, type ShellDef } from './data';

/**
 * "The Knitting Basket", level 3 of The Big Unravel.
 *
 * It opens at the far end, at a snail's home. The kitten bats the shell off the snail, and it
 * hops back through the whole level and picks up every loose strand on the way, so by the time
 * it comes down near the hero it is far too big. The hero rolls it home. All the way the stray
 * yarn comes off, and never goes back on: the ball gets smaller, and the yarn it leaves is what
 * the hero uses.
 *
 *   1. Slopes. Pushed straight, the ball goes up. Steered off to one side, it slips past the
 *      hero and rolls back down. First a wide one, later a narrow one with a bend in it.
 *   2. The big basket is too high to jump. The ball goes on the springy pad, the hero jumps on
 *      the button, and up it flies, with its thread hanging down behind it to climb.
 *   3. A hoop in a fence, too small for the ball. It has to be rolled about until enough yarn
 *      has come off. Then it goes through, and home.
 *
 * In between, the ball runs ahead over a rip on two knitting needles, and the hero hops
 * after it from one tall thing to the next.
 *
 * The ball cannot be lost. Soft rolls lie along every edge that it could go over, at rest it
 * always leaves room for the hero to get behind it, and each stretch has a size that it never
 * shrinks below, so it is always too big for the hoop when it gets there.
 *
 * Heights: a jump clears 4.1 tiles, or 5 at a run and stuffed, so the basket is 6.
 */
const g = (x0: number, x1: number, quilt: number): GroundDef => ({ x0, x1, z0: -HALF, z1: HALF, quilt });
const ground: GroundDef[] = [g(-9, 24, 6), g(27.6, 82, 6), g(92, 142, 7), g(156, 166, 6), g(178, 219, 7)];
/**
 * Beside the needles only the near side is left to bridge. There a bridge comes down in steps, over the
 * tall things in the rip, so that somebody who left the ball behind can go back up for it. The bent slope needs none.
 */
const NEAR: [number, number] = [-0.15, HALF - 0.08];
const rips: Partial<LevelData['pits'][number]>[] = [
  {},
  { knit: NEAR, steps: [[83.8, 2.1], [88.2, 1], [91.4, 0.4]] },
  { knit: NEAR, steps: [[143.7, 5], [148.1, 3.5], [152.3, 1.7], [155.2, 0.4]] },
  { knit: null },
];

/** How high things are: the first pile, the basket, the last pile. */
const PILE = 2.8;
const BASKET = 6;
const LAST = 3.2;
/** Pillars go down out of sight into the rips. */
const DEEP = -9;

const food: FoodDef[] = [
  // Folded jumpers: up, across and down again, before there is any ball to look after.
  { kind: 'jumpers', x0: 31, x1: 34.4, top: 1.5, color: C.teal },
  { kind: 'jumpers', x0: 34.4, x1: 38, top: 3, color: C.mustard },
  { kind: 'jumpers', x0: 38, x1: 41, top: 1.2, color: C.lilac },
  { kind: 'jumpers', x0: 41, x1: 44, top: 3, color: '#e9826a' },
  { kind: 'jumpers', x0: 44, x1: 46.5, top: 1.5, color: C.sky },
  // Star 1: off to the back, by way of two cones of yarn.
  { kind: 'cone', x0: 35.8, x1: 38.2, z0: -7.4, z1: -5, top: 4.5, color: C.leaf },
  { kind: 'cone', x0: 40.2, x1: 42.6, z0: -7.4, z1: -5, top: 6, color: C.berry },
  // Set piece 1, at the top of the wide slope.
  { kind: 'jumpers', x0: 73, x1: 82, top: PILE, color: C.lilac },
  { kind: 'cone', x0: 84, x1: 86.8, z0: 0.6, z1: 3.4, y: DEEP, top: 2.1, color: C.coral },
  { kind: 'cone', x0: 88.4, x1: 91.2, z0: 0.6, z1: 3.4, y: DEEP, top: 1, color: C.teal },
  // Star 2: steps out on the grass.
  { kind: 'jumpers', x0: 98.6, x1: 101, z0: -7.6, z1: -5, top: 1.6, color: C.sky },
  { kind: 'jumpers', x0: 102.6, x1: 105, z0: -7.6, z1: -5, top: 3.4, color: '#e9826a' },
  { kind: 'cone', x0: 106.8, x1: 109.4, z0: -7.6, z1: -5, top: 5.4, color: C.mustard },
  // Set piece 2: the basket, and the long way down from it.
  { kind: 'basket', x0: 121, x1: 142, top: BASKET },
  { kind: 'cone', x0: 143.9, x1: 146.7, z0: 0.6, z1: 3.4, y: DEEP, top: 5, color: C.mustard },
  { kind: 'jumpers', x0: 148.3, x1: 151, z0: 0, z1: HALF, y: DEEP, top: 3.5, color: C.teal },
  { kind: 'cone', x0: 152.5, x1: 155, z0: 0.6, z1: 3.1, y: DEEP, top: 1.7, color: C.lilac },
  // Set piece 3, at the top of the bent slope.
  { kind: 'jumpers', x0: 178, x1: 184, top: LAST, color: C.mustard },
  // Star 3.
  { kind: 'cone', x0: 185.6, x1: 188.2, z0: -7.6, z1: -5, top: 4.6, color: C.teal },
  { kind: 'cone', x0: 190.2, x1: 192.8, z0: -7.6, z1: -5, top: 6, color: C.coral },
];

const wool = [C.teal, C.cream, '#7cc4bd', C.cream];
const shell: ShellDef = {
  start: { x: 53, z: 0 },
  size: 1.5,
  least: [[0, 1.26], [94, 1.14], [122, 1.05], [190, 0.66]],
  slopes: [
    { x0: 62, x1: 73, y0: 0, y1: PILE, colors: wool },
    { x0: 166, x1: 178, y0: 0, y1: LAST, wide: 3.8, mid: [[166, 1.6], [170.5, 1.6], [178, -1.1]], over: true, colors: ['#e9826a', C.cream, C.butter, C.cream] },
    { x0: 184, x1: 190, y0: LAST, y1: 0, colors: wool },
  ],
  rails: [
    { x0: 82, x1: 93.6, y0: PILE, y1: 0, z: -1.9 },
    { x0: 142, x1: 157.6, y0: BASKET, y1: 0, z: -1.9 },
  ],
  rolls: [
    // Slanted ones lead the ball to where it can go on.
    { a: [78.8, HALF], b: [81.8, -0.3], y: PILE },
    { a: [92.25, -HALF], b: [92.25, HALF], y: 0 },
    { a: [97, -HALF], b: [111, -HALF], y: 0 },
    { a: [121.35, -HALF], b: [121.35, HALF], y: BASKET },
    { a: [138.8, HALF], b: [141.8, -0.3], y: BASKET },
    { a: [156.25, -HALF], b: [156.25, HALF], y: 0 },
    { a: [162.8, -HALF], b: [165.8, -0.45], y: 0 },
    { a: [178.3, 1], b: [178.3, HALF], y: LAST },
    { a: [181, -HALF], b: [184, -HALF], y: LAST },
    { a: [184, -HALF], b: [190, -HALF], y: [LAST, 0] },
    { a: [190, -HALF], b: [194.6, -HALF], y: 0 },
  ],
  launch: { pad: [117, 0.9], button: [112.2, -2.2], face: 121, top: BASKET, land: [126.6, 0.7] },
  hoop: { x: 203, z: 0, r: 0.84 },
  home: { x: 211, z: 0.8 },
  snails: [
    { x: 7, z: -2.9, color: C.sky },
    { x: 36.2, z: -2.7, y: 3, color: C.berry },
    { x: 49.6, z: -2.8, color: C.lilac },
    { x: 60.4, z: -2.9, color: C.mustard },
    { x: 98.4, z: 2.9, color: C.teal },
    { x: 108.1, z: -4.4, color: '#e9826a' },
    // On its way up the basket, right beside where the thread will hang.
    { x: 121, z: 2.5, y: 2.2, wall: true, color: C.butter },
    { x: 131.5, z: -2.8, y: BASKET, color: C.sky },
    { x: 149.6, z: 2.9, y: 3.5, color: C.berry },
    { x: 160.4, z: 2.9, color: C.leaf },
    { x: 199.6, z: 2.9, color: C.lilac },
    // At home, waiting.
    { x: 208.6, z: -2.4, color: C.mustard }, { x: 211.4, z: -2.8, color: C.berry }, { x: 216.2, z: 2.3, color: C.teal },
  ],
  rests: [[53, 0, 0], [77, -1, PILE], [98, -0.6, 0], [126.6, 0.7, BASKET], [136, -1, BASKET], [160.5, 0.6, 0], [181, -0.6, LAST], [195, 0, 0], [207.5, 0.2, 0]],
};

export const LEVEL3: LevelData = {
  name: 'The Knitting Basket',
  friend: 'snail',
  start: { x: 2.5, y: 0, z: 0 },
  ground, pits: pitsOf(ground).map((p, i) => ({ ...p, ...rips[i] })), food, shell,
  thread: 219,
  end: 219,
  halfway: { x: 104.4, z: 1.8 },
  lawns: [{ x0: 33, x1: 45, z0: -9.2, z1: -HALF }, { x0: 97, x1: 111, z0: -9.2, z1: -HALF }, { x0: 181, x1: 194.6, z0: -9.2, z1: -HALF }],
  purses: [{ x: 18.4, z: 1.8, holds: 'button' }, { x: 100, z: -4.6, holds: 'multi' }, { x: 183, z: -6.6, holds: 'treat' }],
  plants: [{ kind: 'fluff', x: 29.4, z: -1.9 }, { kind: 'bloom', x: 135.4, z: 2.4, y: BASKET }],
  stairs: [], spools: [], cushions: [],
  // One to bop, and two for the ball to bowl into. None can wander to the foot of the basket.
  enemies: [{ kind: 'mope', x: 22.2, z: 0 }, { kind: 'mope', x: 100.5, z: -1.6 }, { kind: 'mope', x: 102.5, z: -0.6 }],
  buttons: [
    ...line(4.6, 3, 0.7, 1.4),
    ...arc(23.6, 28, 4, 0.8, 1.9, 1.6),
    [32.6, 2.2, 1.8], [36.2, 3.7, 1.8], [39.5, 1.9, 1.8], [42.5, 3.7, 1.8],
    [36.6, 5.2, -6.2], [39.2, 6.4, -6.2],
    // Along the way the ball should go.
    ...line(56, 3, 0.7, 0, 2), [64, 1.3, 0], [67, 2, 0], [70, 2.7, 0], [75, PILE + 0.7, -0.4], [78, PILE + 0.7, -1.4],
    [85.4, 2.8, 2], [89.8, 1.7, 2],
    [96, 0.7, -1.2], ...line(107, 3, 0.7, 0.4, 2),
    [99.8, 2.3, -6.3], [103.8, 4.1, -6.3],
    // Up the thread.
    [120.5, 1.6, 0.9], [120.5, 3, 0.9], [120.5, 4.4, 0.9],
    ...line(129.6, 4, BASKET + 0.7, 0, 2),
    [145.3, 5.7, 2], [149.6, 4.2, 1.8], [153.7, 2.4, 1.8],
    // The bend.
    [168, 1.3, 1.6], [170.6, 2, 1.5], [173, 2.6, 0.7], [175.4, 3.2, -0.2],
    [186.9, 5.3, -6.3],
    // Round and round the yard.
    [193, 0.7, -1.9], [195.5, 0.7, -2.4], [198, 0.7, -2.4], [200.3, 0.7, -1.4], [200.3, 0.7, 1.2], [198, 0.7, 2.2], [195.5, 0.7, 2.2], [193, 0.7, 1.7],
  ],
  golds: [[41.4, 7.2, -6.2], [108.1, 6.6, -6.3], [191.5, 7.2, -6.3]],
  signs: [
    { x: 27.9, z: -4.5, pic: 'shell' },
    { x: 48, z: -4.5, pic: 'roll' },
    { x: 58.6, z: -4.5, pic: 'uphill' },
    { x: 113, z: -4.6, pic: 'launch' },
    { x: 158.6, z: -4.5, pic: 'uphill' },
    { x: 198.4, z: -4.5, pic: 'squeeze' },
  ],
  // At the snail's home, at the very end: that is where the level opens.
  kitten: [{ kind: 'boop', from: 2.8, x: 214.6, y: 0, z: 0.7, flip: true }],
  tails: [{ x: 57, z: -7.2 }, { x: 114.6, z: -7.4 }, { x: 162, z: -7.4 }],
  goodbye: { x: 212.4, z: -6.6 },
  warps: [
    ['Start', 2.5, 0], ['Jumpers', 29, 1], ['The ball', 49.4, 0], ['Wide slope', 59.6, 0], ['Needles', 76, 0, PILE], ['Halfway flag', 95.5, 1.5], ['Jump pad', 109.5, 1],
    ['On the basket', 123, 0.5, BASKET], ['Long needles', 137, 0.5, BASKET], ['Bent slope', 158.6, 1.6], ['Last pile', 179.4, 0, LAST], ['Hoop', 192, 0], ['Home', 206, 0.5],
  ],
  meadows: [
    [-9, 24, '#b7a06b', [C.mustard, C.coral, C.moss]],
    [27.6, 82, '#b7a06b', [C.mustard, C.coral, C.moss, C.leaf]],
    [92, 142, '#8fa870', [C.teal, C.lilac, C.leaf, C.mint]],
    [156, 166, '#b7a06b', [C.coral, C.mustard]],
    [178, 219, '#8fa870', [C.teal, C.lilac, C.leaf, C.mint]],
  ],
  bunting: [[-6, 3], [3, 12], [48, 57], [57, 66], [112.4, 120], [196, 204], [204, 213]],
  pitClouds: [[87, -2.4], [149, -2.2], [172, 2.8]],
  views: [[31, 44, 1.2, 1.4], [48, 73, 1.18, 0.9], [73, 92, 1.3, 0.4], [97, 106.5, 1.25, 1.6], [106.5, 121.5, 1.42, 2.6], [121.5, 156, 1.35, 0.4], [156, 178, 1.3, 1], [178, 190, 1.3, 1.2], [190, 204, 1.22, 0.8], [204, 219, 1.05, 0.4]],
};
