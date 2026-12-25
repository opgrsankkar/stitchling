import * as THREE from 'three';

/** Axis-aligned solid. Everything the player can touch is one of these. */
export interface Solid {
  x0: number; x1: number;
  y0: number; y1: number;
  z0: number; z1: number;
  tag: 'ground' | 'wall' | 'prop';
  /** Back-reference to whatever it belongs to. */
  ref?: unknown;
  off?: boolean;
  /** Only there for the hero. The ball of yarn has its own rules for it, and takes no notice of the box. */
  soft?: boolean;
}

export interface Body {
  pos: THREE.Vector3; // centre of the feet
  vel: THREE.Vector3;
  half: number;
  height: number;
  grounded: boolean;
  ground: Solid | null;
  wallX: number; // -1/1 when pushed out of a wall this step
  wallZ: number;
  ceil: Solid | null;
  /** Pops the body onto ledges it only just missed. */
  step: number;
}

export const makeBody = (x: number, y: number, z: number, half: number, height: number, step = 0): Body => ({
  pos: new THREE.Vector3(x, y, z),
  vel: new THREE.Vector3(),
  half, height, step,
  grounded: false, ground: null, wallX: 0, wallZ: 0, ceil: null,
});

const CELL = 4;
const EPS = 1e-4;
/** How many boxes a body is moved clear of at once. Slanted things have several side by side, not quite in line. */
const CLEAR = 4;

export class World {
  solids = new Set<Solid>();
  private grid = new Map<number, Solid[]>();

  add(s: Solid) {
    this.solids.add(s);
    for (let c = Math.floor(s.x0 / CELL); c <= Math.floor(s.x1 / CELL); c++) {
      const l = this.grid.get(c);
      if (l) l.push(s);
      else this.grid.set(c, [s]);
    }
    return s;
  }

  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, tag: Solid['tag'], ref?: unknown) {
    return this.add({ x0, x1, y0, y1, z0, z1, tag, ref });
  }

  /**
   * Something long and thin from a to b, `r` thick to every side, as a row of short boxes. Slanted ones
   * can be walked up and down.
   */
  beam(a: THREE.Vector3, b: THREE.Vector3, r: number, ref?: unknown) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.z - a.z)) / 0.25));
    const [p, q] = [a.clone(), a.clone()];
    return Array.from({ length: n }, (_, i) => {
      p.lerpVectors(a, b, i / n);
      q.lerpVectors(a, b, (i + 1) / n);
      const [x, y, z] = [(p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2];
      const [w, d] = [Math.max(r, Math.abs(q.x - p.x) / 2), Math.max(r, Math.abs(q.z - p.z) / 2)];
      return this.box(x - w, x + w, y - r, y + r, z - d, z + d, 'prop', ref);
    });
  }

  remove(s: Solid) {
    s.off = true;
    this.solids.delete(s);
    for (let c = Math.floor(s.x0 / CELL); c <= Math.floor(s.x1 / CELL); c++) {
      const l = this.grid.get(c);
      if (l) l.splice(l.indexOf(s), 1);
    }
  }

  /** Visits each solid overlapping the box once. Return true to stop. */
  query(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, fn: (s: Solid) => boolean | void) {
    const a = Math.floor(x0 / CELL);
    const b = Math.floor(x1 / CELL);
    for (let c = a; c <= b; c++) {
      const l = this.grid.get(c);
      if (!l) continue;
      for (const s of l) {
        if (s.off || s.x1 <= x0 || s.x0 >= x1 || s.z1 <= z0 || s.z0 >= z1 || s.y1 <= y0 || s.y0 >= y1) continue;
        if (c > a && Math.floor(s.x0 / CELL) < c) continue; // already seen in an earlier cell
        if (fn(s)) return;
      }
    }
  }

  private first(b: Body): Solid | null {
    let hit: Solid | null = null;
    const h = b.half - EPS;
    this.query(b.pos.x - h, b.pos.x + h, b.pos.y + EPS, b.pos.y + b.height - EPS, b.pos.z - h, b.pos.z + h, (s) => {
      hit = s;
      return true;
    });
    return hit;
  }

  private tryStep(b: Body, s: Solid) {
    if (!b.step || b.vel.y > 2) return false;
    const y = b.pos.y;
    // On to the highest of whatever is underfoot: slanted things are made of several boxes.
    for (let on: Solid | null = s; on; on = this.first(b)) {
      if (on.tag === 'wall' || on.y1 <= b.pos.y || on.y1 - y > b.step) {
        b.pos.y = y;
        return false;
      }
      b.pos.y = on.y1 + EPS;
    }
    return true;
  }

  /** Moves a body one fixed step, axis by axis, and records contacts. */
  move(b: Body, dt: number) {
    b.wallX = b.wallZ = 0;
    b.ceil = null;
    let s: Solid | null;
    let dir: number;

    b.pos.x += b.vel.x * dt;
    dir = 0;
    for (let n = 0; n < CLEAR && (s = this.first(b)) && !this.tryStep(b, s); n++) {
      dir ||= b.vel.x || b.pos.x - (s.x0 + s.x1) / 2;
      b.pos.x = dir > 0 ? s.x0 - b.half : s.x1 + b.half;
      b.wallX = Math.sign(dir);
      b.vel.x = 0;
    }
    b.pos.z += b.vel.z * dt;
    dir = 0;
    for (let n = 0; n < CLEAR && (s = this.first(b)) && !this.tryStep(b, s); n++) {
      dir ||= b.vel.z || b.pos.z - (s.z0 + s.z1) / 2;
      b.pos.z = dir > 0 ? s.z0 - b.half : s.z1 + b.half;
      b.wallZ = Math.sign(dir);
      b.vel.z = 0;
    }

    const vy = b.vel.y;
    b.pos.y += vy * dt;
    b.grounded = false;
    b.ground = null;
    const h = b.half - EPS;
    if (vy > 0) {
      // Head bump: of everything touched, take the solid with the most overlap, and stay below the lowest.
      let best = 0;
      let low = Infinity;
      this.query(b.pos.x - h, b.pos.x + h, b.pos.y, b.pos.y + b.height, b.pos.z - h, b.pos.z + h, (o) => {
        if (o.y0 < b.pos.y + b.height - vy * dt - 0.05) return;
        const ov = Math.min(o.x1, b.pos.x + h) - Math.max(o.x0, b.pos.x - h) + (Math.min(o.z1, b.pos.z + h) - Math.max(o.z0, b.pos.z - h));
        low = Math.min(low, o.y0);
        if (ov > best) {
          best = ov;
          b.ceil = o;
        }
      });
      if (b.ceil) {
        b.pos.y = low - b.height - EPS;
        b.vel.y = 0;
      }
    } else {
      let top = -Infinity;
      this.query(b.pos.x - h, b.pos.x + h, b.pos.y - 0.002, b.pos.y + b.height, b.pos.z - h, b.pos.z + h, (o) => {
        if (o.y1 > b.pos.y - vy * dt + 0.06) return;
        if (o.y1 > top) {
          top = o.y1;
          b.ground = o;
        }
      });
      if (b.ground) {
        b.pos.y = top;
        b.vel.y = 0;
        b.grounded = true;
      }
    }
  }

  /** The first height from `y` up where a body has room, standing on top of whatever was in the way. */
  clearAbove(b: Body, x: number, z: number, y: number) {
    const h = b.half - EPS;
    for (let top: number | null = y; top !== null; ) {
      y = top;
      top = null;
      this.query(x - h, x + h, y + EPS, y + b.height, z - h, z + h, (s) => {
        if (s.tag !== 'wall') top = Math.max(top ?? s.y1, s.y1);
      });
    }
    return y;
  }

  /** Highest surface at or below `y` for a footprint; -Infinity over a pit. `ball`: for the ball of yarn. */
  floorBelow(x: number, z: number, half: number, y: number, ball = false) {
    let top = -Infinity;
    this.query(x - half, x + half, -60, y + 0.05, z - half, z + half, (s) => {
      if (s.tag !== 'wall' && !(ball && s.soft) && s.y1 <= y + 0.05 && s.y1 > top) top = s.y1;
    });
    return top;
  }
}

export const overlap = (a: Body, b: Body, pad = 0) =>
  Math.abs(a.pos.x - b.pos.x) < a.half + b.half + pad &&
  Math.abs(a.pos.z - b.pos.z) < a.half + b.half + pad &&
  a.pos.y < b.pos.y + b.height + pad &&
  b.pos.y < a.pos.y + a.height + pad;
