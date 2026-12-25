import type { FriendKind } from '../entities/friend';
import type { Picture } from '../art/pictures';

/** What every level is made of. The levels themselves are plain data: see `level1.ts`. */

/** What is in a purse: a few buttons, a lot of them (several punches), a star, or a heart. */
export type Holds = 'button' | 'multi' | 'star' | 'treat';
export interface PurseDef { x: number; z: number; holds: Holds }
/** Cotton gives stuffing, a felt flower is the parachute. */
export interface PlantDef { kind: 'fluff' | 'bloom'; x: number; z: number; y?: number }
/** A thread spool in the middle of the path, with a pile of cushions either side. */
export interface SpoolDef { x: number; h: number; front: number; back: number; color: string }
/** `inner`: its front edge faces the zip, not open air, so it has no hem. */
export interface GroundDef { x0: number; x1: number; z0: number; z1: number; quilt: number; inner?: boolean }
export interface EnemyDef { kind: 'mope' | 'yarnail'; x: number; z: number; y?: number }

export const HALF = 3.5;
/** How far the layers under a pit's lip are cut back, so the quilt overhangs. */
export const UNDERCUT = 0.45;
/** The Pocket (bonus room) is built well away from the main path. */
export const POCKET_Z = 200;
/** One biscuit standing on end: its front foot, height and width. Its near edge is `z`, by default the near edge of the path. `y` is what it stands on. */
export interface BiscuitDef { x: number; h: number; d: number; z?: number; y?: number }
/** Biscuits that topple one another, from the first to the last. `onto`: the edge [x, y] that a single one falls against, to make a ramp. */
export interface RowDef { row: BiscuitDef[]; onto?: [number, number] }
/** A tower of fat cookies. Pushed over, it lands as stairs of `n` steps going up from `x`. `z` is its near edge, `y` what it stands on. */
export interface StackDef { x: number; n: number; y?: number; z?: number; d?: number }
/** Width and height of one cookie, and so of one step. */
export const COOKIE = { w: 1.6, h: 1 };
/** Something to climb on, from the picnic or the knitting basket: always solid, from `y` (the ground) up to `top`. Round ones fill the box they are given. */
export interface FoodDef { kind: 'cake' | 'sandwich' | 'tray' | 'tin' | 'jar' | 'mug' | 'honey' | 'jumpers' | 'basket' | 'cone'; x0: number; x1: number; top: number; z0?: number; z1?: number; y?: number; color?: string }

/**
 * A slope from (x0, y0) to (x1, y1). It covers the path, unless it is `wide` wide: then it is a
 * strip with rolled edges, and `mid` is where its middle runs, as [x, z] points.
 */
export interface SlopeDef { x0: number; x1: number; y0: number; y1: number; wide?: number; mid?: [number, number][]; colors: string[]; /** Hangs over a rip, instead of lying on something solid. */ over?: boolean }
/** Two knitting needles leaning across a rip. The ball rolls down them by itself. */
export interface RailDef { x0: number; x1: number; y0: number; y1: number; z: number }
/** A small snail with its shell on. `wall`: it sits on a wall facing the camera, at x. */
export interface SnailDef { x: number; z: number; y?: number; color: string; wall?: boolean }
/**
 * Level 3: the snail's shell, buried in stray yarn, and everything it takes to roll it home.
 * The yarn comes off as the ball rolls and never goes back on.
 */
export interface ShellDef {
  /** Where the ball comes to rest after the kitten has swatted it. */
  start: { x: number; z: number };
  /** How big it starts, and how small each stretch may make it: from x on, never below r. */
  size: number;
  least: [number, number][];
  slopes: SlopeDef[];
  rails: RailDef[];
  /** Soft rolls lying on the floor that stop the ball but not the hero: from [x, z] to [x, z], at height y (or from one height to another). */
  rolls: { a: [number, number]; b: [number, number]; y: number | [number, number] }[];
  /** The springy pad, the button that sets it off, and the edge the thread then hangs down from: its face, its top, and where the ball lands. */
  launch: { pad: [number, number]; button: [number, number]; face: number; top: number; land: [number, number] };
  /** The fence with the hoop in it. `r` is the inside of the hoop: the ball has to be smaller. */
  hoop: { x: number; z: number; r: number };
  home: { x: number; z: number };
  snails: SnailDef[];
  /** Where the snail without a shell turns up on the way, always ahead of the hero: x, z, y. */
  lost: [number, number, number][];
  /** Good places to put the ball back if it is ever lost: x, z, y. */
  rests: [number, number, number][];
}

export interface LevelData {
  name: string;
  /** Who is stranded beyond the last rip. */
  friend: FriendKind;
  start: { x: number; y: number; z: number };
  end: number;
  halfway?: { x: number; z: number };
  ground: GroundDef[];
  /** The gaps between `ground`, worked out by `pitsOf`. */
  pits: { x0: number; x1: number; /** What a knitted bridge covers, if not the whole path. `null`: there is another way across, so none is offered. */ knit?: [number, number] | null; /** Where the far side is lower: how the bridge comes down, as [x, height] of each step after the first. */ steps?: [number, number][] }[];
  /** Grass you can stand on, level with the path. */
  lawns: { x0: number; x1: number; z0: number; z1: number }[];
  purses: PurseDef[];
  plants: PlantDef[];
  biscuits?: RowDef[];
  stacks?: StackDef[];
  food?: FoodDef[];
  ribbon?: { x0: number; x1: number; z0: number; z1: number; gold: number };
  pocket?: { x0: number; x1: number; z0: number; z1: number; h: number };
  /** Toy-block stairs: [column, height]. */
  stairs: [number, number][];
  spools: SpoolDef[];
  /** Cushion steps: x, z, height. */
  cushions: [number, number, number][];
  enemies: EnemyDef[];
  /** Loose buttons as [x, y, z]. */
  buttons: [number, number, number][];
  /** Star buttons as [x, y, z]. */
  golds: [number, number, number][];
  signs: { x: number; z: number; pic: Picture }[];
  /** The last rip, and the zip that closes it. A level without one ends in its own way. */
  zip?: { x0: number; x1: number; near: number; far: number; start: number };
  shell?: ShellDef;
  /** Where the loose thread leaves the path, if it does not lead to the zip. */
  thread?: number;
  kitten: { kind: 'boop' | 'pop' | 'pat'; from: number; x: number; y: number; z: number }[];
  tails: { x: number; z: number }[];
  goodbye: { x: number; z: number };
  /** Playtest warps, one per beat: name, x, z, and the height if it is up on something. */
  warps: [string, number, number, number?][];
  /** Stretches where the camera stands further back, to show something tall: from, to, how much further, and how much higher it looks. */
  views?: [number, number, number, number][];
  /** Meadow behind each run of ground: from, to, colour, and the colours of its trees. */
  meadows: [number, number, string, string[]][];
  /** Where bunting hangs along the back of the path. */
  bunting: [number, number][];
  /** Clouds sitting down in the pits: x, z. */
  pitClouds: [number, number][];
  /** A place behind the path to keep clear of plants. */
  nook?: { x0: number; x1: number; z0: number };
}

/** A row of loose buttons along the path. */
export const line = (x0: number, n: number, y: number, z: number, dx = 1.4): [number, number, number][] =>
  Array.from({ length: n }, (_, i) => [x0 + i * dx, y, z]);
/** Loose buttons along a jump. */
export const arc = (x0: number, x1: number, n: number, y: number, up: number, z = 0): [number, number, number][] =>
  Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    return [x0 + (x1 - x0) * t, y + up * 4 * t * (1 - t), z];
  });

/** The gaps between unbroken runs of ground. */
export const pitsOf = (ground: GroundDef[]) => {
  const edges = [...ground].sort((a, b) => a.x0 - b.x0);
  const pits: LevelData['pits'] = [];
  for (let i = 1; i < edges.length; i++) if (edges[i].x0 > edges[i - 1].x1) pits.push({ x0: edges[i - 1].x1, x1: edges[i].x0 });
  return pits;
};
