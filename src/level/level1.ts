import { C } from '../art/materials';
import { arc, HALF, line, pitsOf, POCKET_Z, type EnemyDef, type GroundDef, type LevelData, type PlantDef, type PurseDef, type SpoolDef } from './data';

/**
 * "First Stitch", level 1 of The Big Unravel.
 *
 * A giant playful kitten has pulled the quilt world apart, and a friend is
 * stranded on the far side of the last big rip. The hero mends their way there.
 *
 * Teaching order: safe start, a purse to punch, the first Mope to mend, cotton to pick,
 * spools and cushions to climb, the cushion with a pocket, the first rip, a ribbon to roll
 * across the second, purses of all sorts, a cushion hill to float down from, paired
 * staircases, the final climb, and the zip. The main path only asks for the stick and
 * the jump button; the hand button (punch, climb in, knit) opens up the rest.
 *
 * Everything stands on the ground. In an isometric view a floating thing looks just like
 * one standing further back, so nothing hangs in the air except buttons to pick up, and
 * things are used by touching, punching or landing on them, never from underneath.
 *
 * Right on the stick is right on screen, which is diagonal to the path. A child who
 * simply holds right ends up running along the near edge (z = +3), so that edge is
 * kept straight, and the low steps past each obstacle are on that side.
 *
 * Units: 1 tile = 1 world unit. The path runs along +X, is 7 deep (z -3.5..3.5)
 * and its walking surface is y = 0.
 */
const g = (x0: number, x1: number, quilt: number, z0 = -HALF, z1 = HALF): GroundDef => ({ x0, x1, z0, z1, quilt });
const ground: GroundDef[] = [
  g(-9, 31, 0), g(31, 36, 0, -8.5), g(36, 69, 0),
  g(71, 86, 1),
  g(89, 153, 2),
  // The last quilt is ripped lengthwise between x 198 and 218.
  g(155, 198, 3), g(198, 218, 3, 0.4), { ...g(198, 218, 3, -HALF, -2), inner: true }, g(218, 226, 3),
];
/** The rip that the giant zip closes: where it is, and where the slider starts. */
const zip = { x0: 198, x1: 218, near: 0.4, far: -2, start: 199.5 };

/** Grass you can stand on, level with the path. Edges get a pom-pom hedge. */
const lawns = [{ x0: 36, x1: 44, z0: -9, z1: -HALF }, { x0: 119, x1: 126, z0: -8, z1: -HALF }];

/** Mostly beside the near edge, where holding right leads: within arm's reach, but not in the way. */
const purses: PurseDef[] = [
  { x: 16.5, z: 1.8, holds: 'button' },
  { x: 64, z: 1.8, holds: 'treat' },
  // The big one takes several punches.
  { x: 94.8, z: 1.5, holds: 'multi' },
  { x: 101.5, z: 1.8, holds: 'star' },
  // Three in a row, spread out into depth.
  { x: 106.5, z: -2, holds: 'button' }, { x: 109.5, z: 0, holds: 'button' }, { x: 112.5, z: 1.9, holds: 'button' },
  { x: 145.6, z: 1.8, holds: 'button' },
  { x: 169.5, z: 1.5, holds: 'multi' },
];

const plants: PlantDef[] = [
  // One of each beside the path, and one in the way of a child who just holds right.
  { kind: 'fluff', x: 21.2, z: -1.5 }, { kind: 'fluff', x: 25, z: 2.7 },
  { kind: 'bloom', x: 75.5, z: 2.7 },
  // On top of the cushion hill, with buttons to follow on the way down.
  { kind: 'bloom', x: 125.1, y: 4, z: -6.6 },
  // One more, for floating down off the final climb.
  { kind: 'bloom', x: 173.5, z: 2.7 },
];

/** A roll of ribbon that lays itself across the second rip. The star button `gold` is at its end. */
const ribbon = { x0: 82.4, x1: 91.4, z0: 0.05, z1: HALF - 0.05, gold: 1 };

/** Toy-block stairs: [column, height]. */
const stairs: [number, number][] = [
  [134, 1], [135, 2], [136, 3], [137, 4],
  [140, 4], [141, 3], [142, 2], [143, 1],
  [148, 1], [149, 2], [150, 3], [151, 4], [152, 4],
  [155, 4], [156, 3], [157, 2], [158, 1],
  [181, 1], [182, 2], [183, 3], [184, 4], [185, 5], [186, 6], [187, 7], [188, 8], [189, 8],
];

const spools: SpoolDef[] = [
  { x: 28, h: 2, front: 1, back: 2, color: '#b2345b' },
  { x: 38, h: 3, front: 1, back: 3, color: '#2b9a9a' },
  { x: 46, h: 4, front: 2, back: 4, color: '#e79a2b' },
  { x: 163, h: 2, front: 1, back: 2, color: '#8a5aa8' },
  { x: 179, h: 2, front: 1, back: 2, color: '#d9573f' },
];

const enemies: EnemyDef[] = [
  { kind: 'mope', x: 22.5, z: 0 },
  { kind: 'mope', x: 41, z: -1 },
  { kind: 'mope', x: 51, z: 0 }, { kind: 'mope', x: 52.6, z: 1 },
  { kind: 'mope', x: 79, z: 0 },
  { kind: 'mope', x: 97, z: 0 }, { kind: 'mope', x: 98.6, z: -1 },
  { kind: 'mope', x: 107, z: 0 },
  { kind: 'mope', x: 114, z: 1 }, { kind: 'mope', x: 115.6, z: 0 },
  { kind: 'mope', x: 124, z: 0 }, { kind: 'mope', x: 125.6, z: 2 },
  { kind: 'mope', x: 128, z: -1 }, { kind: 'mope', x: 129.6, z: 0 },
  { kind: 'mope', x: 174, z: 0 }, { kind: 'mope', x: 175.6, z: 1 },
];

/** Loose buttons as [x, y, z]. They double as route hints. */
const buttons: [number, number, number][] = [
  // Where holding right leads: out to the near edge, then along it.
  [4.6, 0.7, 1.4], [6, 0.7, 2.6], ...line(13.6, 3, 0.7, 3), ...line(50, 4, 0.7, 3), ...line(92.6, 4, 0.7, 3), ...line(160, 3, 0.7, 3),
  // Side pocket behind the first spool.
  [33.5, 0.7, -4.4], [33.5, 0.7, -5.6], [32.2, 1.9, -7.2], [33.7, 2.9, -7.2],
  // Lawn beyond the cushions, curving back round to the path.
  [37.6, 0.7, -7.2], [39.1, 0.7, -7.2], [40.6, 0.7, -6.9], [41.9, 0.7, -6], [42.4, 0.7, -4.7],
  // Up the step and on to the cushion with the pocket.
  ...line(49, 4, 0.7, -2), [55.5, 1.7, -2.4], [57, 3.3, -2.5], [59.8, 3.3, -2.5],
  ...arc(67.6, 72.4, 5, 1.6, 2.2),
  // Along the ribbon and over the rip.
  ...line(84.6, 5, 0.7, 1.7, 1.35),
  ...line(120.2, 3, 0.7, -4.5),
  // Floating down off the cushion hill, back to the path.
  [125.4, 4.9, -5.2], [125.6, 4.3, -4], [126.5, 3.7, -2.9], [127.7, 3, -2.1], [129, 2.4, -1.4], [130.3, 1.8, -0.8], [131.5, 1.2, -0.3],
  ...line(138.3, 2, 0.7, 0), ...line(138.3, 2, 0.7, -2), ...line(138.3, 2, 0.7, 2),
  ...arc(151.6, 156.4, 4, 5.6, 1.4),
  ...line(173, 4, 0.7, -2),
  // Drifting down from the top of the final climb.
  [191, 8.3, 0.5], [192.2, 7.4, 1], [193.3, 6.3, 1.4], [194.3, 5, 1.7], [195.2, 3.6, 1.9], [196, 2.2, 2],
  // Pocket room.
  ...[0, 1, 2].flatMap((r) => line(5.3, 5, 2.9 + (r === 1 ? 0.6 : 0), POCKET_Z - 1.2 + r * 1.2, 1.3)),
];

export const LEVEL1: LevelData = {
  /** The cushion with a pocket on its front, on the far half of the path. `h` is its height. */
  pocket: { x0: 56.2, x1: 60.6, z0: -HALF, z1: -1.5, h: 2.6 },
  name: 'First Stitch',
  friend: 'rabbit',
  meadows: [
    [-9, 69, '#93b559', [C.leaf, C.moss, C.mint, C.pine]],
    [71, 86, '#dcae58', [C.mustard, C.coral, '#d98b4a']],
    [89, 153, '#cf98a8', [C.pink, C.lilac, C.berry, '#d9798c']],
    [155, 226, '#79b2b8', [C.teal, C.sky, C.mint, '#5f8fc0']],
  ],
  bunting: [[-6, 3], [3, 12], [12, 21], [44, 53], [53, 62], [73, 84], [91, 100], [100, 109], [109, 118], [128, 138], [138, 148], [160, 170], [170, 180], [189, 198], [198, 207], [207, 216]],
  pitClouds: [[70, 1], [87.5, -2], [87.5, 3], [154, 0]],
  nook: { x0: 29.4, x1: 37.6, z0: -9.6 },
  start: { x: 2.5, y: 0, z: 0 },
  halfway: { x: 91, z: -2.4 },
  ground, pits: pitsOf(ground), lawns, purses, plants, ribbon, stairs, spools, enemies, buttons,
  /** Cushion steps in the side pocket, on the far lawn, and up to the big pocket: x, z, height. */
  cushions: [[32.2, -7.2, 1], [33.7, -7.2, 2], [35.1, -7.2, 3], [120.2, -6.6, 1], [121.85, -6.6, 2], [123.5, -6.6, 3], [125.15, -6.6, 4], [55.5, -2.4, 1]],
  golds: [[35.1, 6.2, -7.2], [91.6, 1.2, 1.75], [15.2, 4.4, POCKET_Z - 2.4]],
  /**
   * Drawings on cardboard. Most players cannot read. Clear of everything tall at both
   * camera angles, and just off the path, so nobody gets caught on a post.
   */
  signs: [
    { x: 0.6, z: -4.5, pic: 'move' },
    { x: 7.4, z: -4.5, pic: 'friend' },
    { x: 12.6, z: -4.5, pic: 'punch' },
    { x: 18.4, z: -4.5, pic: 'bop' },
    { x: 25.2, z: -4.5, pic: 'jump' },
    { x: 66.6, z: -4.5, pic: 'gap' },
    { x: 73.6, z: -4.5, pic: 'float' },
    { x: 93.8, z: -4.5, pic: 'friend' },
    { x: 160.6, z: -4.5, pic: 'friend' },
  ],
  zip,
  end: 226,
  /**
   * What the kitten gets up to, in order. It is somewhere above, out of sight, and
   * reaches down: after the end of the pink thread (booping the friend by accident), on
   * to the first seam (which bursts), then into the next two rips. `from` is how far the
   * hero has to get, and `y` the height of whatever it pats. `z` keeps it clear of the
   * buttons, the ribbon and the last few threads across the rips.
   */
  kitten: [
    { kind: 'boop', from: 2.8, x: 8.8, y: 0, z: 0.7 },
    { kind: 'pop', from: 58, x: 70, y: 0, z: 1.45 },
    { kind: 'pat', from: 78.8, x: 87.5, y: 0, z: -1.05 },
    { kind: 'pat', from: 147.4, x: 154, y: 4, z: 2.1 },
  ],
  /**
   * Where the kitten's tail hangs down behind the path, until the hero has gone by.
   * Nothing tall is planted underneath.
   */
  tails: [{ x: 22.4, z: -7.2 }, { x: 64.4, z: -7.2 }, { x: 113, z: -7.4 }, { x: 174, z: -7.4 }],
  /** The last one, which waves goodbye. */
  goodbye: { x: 220.4, z: -6.6 },
  /** Playtest warps, one per beat. */
  warps: [
    ['Start', 2.5, 0], ['Spools', 26, 0], ['Pocket cushion', 53, 0], ['Second quilt', 72.5, 0], ['Ribbon', 79.5, 1.7], ['Halfway flag', 90.5, 0],
    ['Purses', 92.5, 0], ['Cushion hill', 118, -3], ['Twin stairs', 132.5, 0], ['Last stretch', 160.5, 0], ['Final climb', 180.2, 0], ['Big zip', 191.5, 1.5], ['The Pocket', 2.5, POCKET_Z],
  ],
};
