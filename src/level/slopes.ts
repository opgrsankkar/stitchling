import type { World } from '../core/physics';
import { clamp } from '../core/math';
import { HALF, LEVEL, type SlopeDef } from './current';

/** Slopes are flights of thin steps this wide: the hero walks up them, and the picture on top is smooth. */
const SLICE = 0.25;

/** A slope as the ball feels it: smooth, with a middle that may bend. */
export class Slope {
  /** Half its width. */
  half: number;
  /** Whether it is a strip with rolled edges that keep everybody on it. */
  strip: boolean;
  /** How steep it is: height per tile, along x. */
  grade: number;
  /** How often the ball has got away here in this game. */
  lost = 0;
  /** The ball has been all the way up: the hem at the top keeps it there. */
  topped = false;
  constructor(public def: SlopeDef) {
    this.strip = !!def.wide;
    this.half = (def.wide ?? HALF * 2) / 2;
    this.grade = (def.y1 - def.y0) / (def.x1 - def.x0);
  }
  y(x: number) {
    return this.def.y0 + clamp(x - this.def.x0, 0, this.def.x1 - this.def.x0) * this.grade;
  }
  /** Where its middle runs, across the path. */
  mid(x: number) {
    const m = this.def.mid;
    if (!m) return 0;
    let i = 1;
    while (i < m.length - 1 && m[i][0] < x) i++;
    const [[ax, az], [bx, bz]] = [m[i - 1], m[i]];
    return az + (bz - az) * clamp((x - ax) / (bx - ax), 0, 1);
  }
  /** The way straight up it, level with the ground. */
  up(x: number): [number, number] {
    const dz = this.mid(x + 0.3) - this.mid(x - 0.3);
    const l = Math.hypot(0.6, dz) * Math.sign(this.grade);
    return [0.6 / l, dz / l];
  }
  /** 0 to 1: how much steadier the ball is for whoever keeps losing it here. Pushing it up is still up to them. */
  get ease() {
    return clamp((this.lost - 1) / 4, 0, 1);
  }
  has(x: number, z: number) {
    return x > this.def.x0 && x < this.def.x1 && Math.abs(z - this.mid(x)) <= this.half + 0.01;
  }
}

export const SLOPES = (LEVEL.shell?.slopes ?? []).map((s) => new Slope(s));
export const slopeAt = (x: number, z: number) => SLOPES.find((s) => s.has(x, z));

/** The steps the hero walks on, and the rolled edges of a strip, just low enough to step on. The ball knows the real slope, and leaves them alone. */
export function slopeSolids(world: World) {
  for (const s of SLOPES) {
    const { x0, x1, over } = s.def;
    const n = Math.round((x1 - x0) / SLICE);
    for (let i = 0; i < n; i++) {
      const a = x0 + (i * (x1 - x0)) / n;
      const b = x0 + ((i + 1) * (x1 - x0)) / n;
      const y = s.y((a + b) / 2);
      const m = s.mid((a + b) / 2);
      world.box(a, b, over ? y - 0.6 : 0, y, m - s.half, m + s.half, 'prop', s);
      if (!s.strip) continue;
      for (const e of [-1, 1]) world.box(a, b, y - 0.1, y + 0.22, m + e * (s.half - 0.1) - 0.2, m + e * (s.half - 0.1) + 0.2, 'prop', s).soft = true;
    }
  }
}
