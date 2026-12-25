import type { Game } from '../game';
import type { Solid } from '../core/physics';
import { Entity } from './entity';

/** Seconds of leaning on something before it goes. */
const LEAN = 0.18;
/** The hero is only popped up into the air when lifted further than this. */
const STEP = 0.3;

/** Something big that stands on the path until it is punched, leaned on or landed on. */
export abstract class Toppler extends Entity {
  /** Over it goes, or gone. */
  tipped = false;
  /** Lying still. */
  down = false;
  private lean = 0;
  protected wob = 0;
  protected wobV = 0;

  get spent() {
    return this.tipped;
  }
  protected abstract shove(game: Game, dir: number, speed: number): void;

  punch(game: Game, dx: number) {
    this.shove(game, dx < -0.6 ? -1 : 1, 1.5);
  }
  land(game: Game) {
    this.shove(game, 1, 1.2);
    return true;
  }

  /** While upright: gives way to a push along the path, or to somebody standing on top. */
  protected push(dt: number, game: Game, box: Solid, bothWays: boolean) {
    const b = game.player.body;
    if (game.player.mode !== 'play') return;
    if (b.ground === box) return this.shove(game, 1, 1.2);
    const level = b.pos.y < box.y1 && b.pos.y > box.y0 - 0.5 && b.pos.z > box.z0 - b.half && b.pos.z < box.z1 + b.half;
    const face = b.wallX > 0 ? box.x0 - b.half : box.x1 + b.half;
    const pushed = level && b.wallX && Math.abs(b.pos.x - face) < 0.06 && (b.wallX > 0 || bothWays);
    this.lean = pushed ? this.lean + dt : Math.max(0, this.lean - dt * 2);
    if (this.lean > LEAN) this.shove(game, b.wallX, 0.9);
  }

  /** Puts a hero who was in the way on top instead, and on top of whatever else is leaning over that. */
  protected lift(game: Game, top: number) {
    const { body: b, mode } = game.player;
    if (mode !== 'play') return;
    top = game.world.clearAbove(b, b.pos.x, b.pos.z, top);
    const up = top - b.pos.y;
    b.pos.y = top + 0.001;
    if (up > STEP) b.vel.y = Math.max(b.vel.y, 6.5);
  }

  protected sway(dt: number) {
    this.wobV += (-this.wob * 150 - this.wobV * 6) * dt;
    this.wob += this.wobV * dt;
  }
  /** How far it leans while upright. It rocks now and then when somebody is near: "go on, push me". */
  protected rock(game: Game, tempting = true) {
    const p = game.player.body.pos;
    const at = this.body.pos;
    const beat = (game.time + at.x * 0.3) % 2.2;
    const near = tempting && Math.abs(p.x - at.x) < 6 && Math.abs(p.y - at.y) < 4;
    const tease = near && beat < 0.7 ? Math.sin((beat / 0.7) * Math.PI * 2) * 0.045 * (1 - beat / 0.7) : 0;
    return tease + (this.lean / LEAN) * 0.05 + this.wob * 0.05;
  }
}
