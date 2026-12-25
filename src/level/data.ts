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
/** Something from the picnic to climb on: always solid, from `y` (the ground) up to `top`. Round ones fill the box they are given. */
export interface FoodDef { kind: 'cake' | 'sandwich' | 'tray' | 'tin' | 'jar' | 'mug' | 'honey'; x0: number; x1: number; top: number; z0?: number; z1?: number; y?: number; color?: string }

export interface LevelData {
  name: string;
  /** Who is stranded beyond the last rip. */
  friend: FriendKind;
  start: { x: number; y: number; z: number };
  end: number;
  halfway?: { x: number; z: number };
  ground: GroundDef[];
  /** The gaps between `ground`, worked out by `pitsOf`. */
  pits: { x0: number; x1: number }[];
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
  zip: { x0: number; x1: number; near: number; far: number; start: number };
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
