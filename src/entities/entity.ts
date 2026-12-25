import * as THREE from 'three';
import type { Game } from '../game';
import type { Body } from '../core/physics';

export abstract class Entity {
  abstract body: Body;
  root = new THREE.Group();
  alive = true;
  /** How far from its middle a punch lands on it. 0 = it cannot be punched. */
  reach = 0;
  /** Nothing more to be had from it, so a punch prefers anything else nearby. */
  get spent() { return false; }
  /** The point on it that a hero at `p` would punch. */
  aim(_p: THREE.Vector3): THREE.Vector3 { return this.body.pos; }
  /** Fixed-step simulation. */
  abstract update(dt: number, game: Game): void;
  /** Per-frame visuals. */
  animate(_dt: number, _game: Game): void {}
  /** The hero's fist arrives, travelling along (dx, dz). */
  punch(_game: Game, _dx: number, _dz: number): void {}
  /** The hero came down on top of it. True if that did something, and bounces them off. */
  land(_game: Game): boolean { return false; }
  /** Unregisters anything it put in the world, when the level is rebuilt. */
  dispose(_game: Game): void {}
}

/** Grumpy things that make the hero tumble until they are mended. */
export abstract class Enemy extends Entity {
  active = false;
  /** Mended (or, for a Yarnail, on its way): no longer a nuisance. */
  done = false;
  abstract name: string;
  /** Turns away after bumping the hero, so it does not keep nudging. `dir` is along x. */
  abstract recoil(dir: number): void;
  /** Reached by a sequin star instead of a bop. */
  abstract knock(game: Game, dir: number): void;
  abstract stomp(game: Game, fromX: number, fromZ: number): void;
  get spent() { return this.done; }
  /** True when touching it from the side makes the hero tumble. */
  harmful() { return !this.done; }
}
