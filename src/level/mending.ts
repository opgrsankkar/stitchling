import * as THREE from 'three';
import type { Game } from '../game';
import type { Solid } from '../core/physics';
import { clamp } from '../core/math';
import { button, mesh, softBox, yarnBallGeo } from '../art/geo';
import { C, fabric, metal, plastic } from '../art/materials';
import { Bubble, type Device } from '../art/pictures';
import { HALF, LEVEL } from './current';

/** Falls into the same gap before help is offered. */
export const TRIES = 3;
/**
 * Bridges span the whole path, because holding right drifts across it. RAISE is how
 * far they sit proud of the ground (covers the lips).
 */
const WIDE = HALF - 0.08;
const RAISE = 0.15;
const LAP = 0.35;
const ROW = 0.29;

interface Site {
  x0: number;
  x1: number;
  /** Height of the ground either side. */
  lip: number;
  falls: number;
  kit: Kit | null;
  bridge: Bridge | null;
}

/**
 * Help with gaps. Nothing is offered at first; after a few falls a knitting kit
 * appears beside the gap, and it is the child who chooses to use it.
 */
export class Mending {
  sites: Site[];
  constructor(private game: Game) {
    const high = new Map(LEVEL.stairs);
    // Up on the food, if the gap is at the end of some.
    const food = (x: number) => LEVEL.food?.find((f) => f.x1 === x && !f.z0 && !f.z1)?.top;
    this.sites = LEVEL.pits.map((p) => ({ ...p, lip: high.get(p.x0 - 1) ?? food(p.x0) ?? 0, falls: 0, kit: null, bridge: null }));
  }

  /** Puts every gap back to how the level starts. */
  reset() {
    for (const s of this.sites) {
      s.kit?.remove(this.game);
      s.bridge?.remove(this.game);
      s.falls = 0;
      s.kit = s.bridge = null;
    }
  }

  siteAt(x: number) {
    return this.sites.find((s) => x > s.x0 - 1 && x < s.x1 + 1);
  }

  /** Room for the kit: a hero who is about to be offered one comes back a step further away. */
  standBack(site: Site, to: THREE.Vector3) {
    if (site.bridge || (!site.kit && site.falls + 1 < TRIES)) return;
    to.x = to.x < site.x0 ? Math.min(to.x, site.x0 - 1.65) : Math.max(to.x, site.x1 + 1.65);
    to.y = this.game.world.floorBelow(to.x, to.z, 0.3, to.y + 1);
  }

  /** Called once the hero is back on the ground at `safe`. */
  afterFall(site: Site, safe: THREE.Vector3) {
    if (++site.falls >= TRIES) this.offer(site, safe.x < site.x0 ? -1 : 1, safe.z);
  }

  private offer(site: Site, side: number, heroZ: number) {
    if (site.kit || site.bridge) return;
    // Between the hero and the gap, so going the same way again leads straight to it.
    const x = side < 0 ? site.x0 - 0.55 : site.x1 + 0.55;
    const z = clamp(heroZ, -2.55, 2.85);
    // The far side can be higher.
    site.kit = new Kit(this.game, x, this.game.world.floorBelow(x, z, 0.3, site.lip + 2), z);
  }
  /** Playtest shortcut. */
  offerAll() {
    for (const s of this.sites) this.offer(s, -1, 0);
  }

  /** Uses a kit within reach of the hero. */
  useNear(reach = 1.7) {
    const p = this.game.player.body.pos;
    const s = this.sites.find((q) => q.kit && Math.hypot(q.kit.pos.x - p.x, q.kit.pos.z - p.z) < reach && Math.abs(q.kit.pos.y - p.y) < 1.4);
    if (s) this.knit(s);
    return !!s;
  }

  /** Which kit, if any, is under a screen point. Generous, for small fingers. */
  pick(px: number, py: number) {
    if (this.game.mode !== 'play' || this.game.inPocket) return undefined;
    const v = new THREE.Vector2();
    const near = (at: THREE.Vector3) => {
      this.game.stage.toScreen(at, v);
      return Math.hypot(v.x * innerWidth - px, (1 - v.y) * innerHeight - py) < 64;
    };
    return this.sites.find((s) => s.kit && (near(s.kit.pos.clone().setY(s.kit.pos.y + 0.4)) || near(s.kit.pos.clone().setY(s.kit.pos.y + 2))));
  }

  knit(s: Site) {
    if (!s.kit) return;
    s.kit.remove(this.game);
    s.kit = null;
    s.bridge = new Bridge(this.game, s);
  }

  update(dt: number) {
    const ground = this.game.player.body.ground;
    for (const s of this.sites) {
      if (s.kit && ground === s.kit.solid) this.knit(s); // hopped onto the button
      s.bridge?.update(dt, this.game);
    }
  }
  animate(dt: number) {
    for (const s of this.sites) s.kit?.animate(dt, this.game.input.device);
  }
}

const ball = yarnBallGeo(22, 12);

/** A pincushion with one big button to press, yarn and needles beside it. */
class Kit {
  root = new THREE.Group();
  solid: Solid;
  private t = 0;
  private bubble = new Bubble('bridge', 2);
  private top: THREE.Group;

  constructor(game: Game, x: number, y: number, z: number) {
    this.root.position.set(x, y, z);
    this.solid = game.world.box(x - 0.5, x + 0.5, y, y + 0.5, z - 0.5, z + 0.5, 'prop', this);
    this.root.add(mesh(softBox(1.05, 0.42, 1.05, 0.18, 4), fabric('felt', C.teal, { tile: 1.6, pattern: 'dots', ink: 1.3 }), 0, 0.21));
    this.top = button(C.coral, 0.42, C.white);
    this.top.position.y = 0.46;
    this.root.add(this.top);
    const yarn = mesh(ball, fabric('felt', C.butter, { repeat: [3, 0.4] }), -0.1, 0.36, -0.86);
    yarn.scale.setScalar(0.36);
    this.root.add(yarn);
    for (const s of [-1, 1]) this.root.add(needle(s > 0 ? C.berry : C.mustard, 1.25, -0.1 + s * 0.02, 0.42, -0.86, s * 0.5));
    this.root.add(this.bubble.sprite);
    this.root.scale.setScalar(0.001);
    game.level.dynamic.add(this.root);
    game.audio.fx('sprout');
    game.fx.burst('spark', this.pos, 12, 4);
  }
  get pos() {
    return this.root.position;
  }
  animate(dt: number, device: Device) {
    this.t += dt;
    const k = Math.min(1, this.t / 0.45);
    this.root.scale.setScalar(Math.max(0.001, k + Math.sin(k * Math.PI) * 0.28));
    const beat = Math.max(0, Math.sin(this.t * 4)) ** 4;
    this.top.scale.set(0.42 * (1 + beat * 0.12), 0.42 * (1 + beat * 0.5), 0.42 * (1 + beat * 0.12));
    this.bubble.sprite.position.y = 1.15 + Math.sin(this.t * 3) * 0.09;
    this.bubble.draw('bridge', device);
    this.bubble.update(dt, true, this.t);
  }
  remove(game: Game) {
    game.world.remove(this.solid);
    this.root.removeFromParent();
    game.fx.burst('puff', this.pos, 8, 2.6);
  }
}

function needle(color: string, len: number, x: number, y: number, z: number, tilt: number) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.035, 0.02, len, 8), metal, 0, len / 2), mesh(new THREE.SphereGeometry(0.095, 14, 10), plastic(color), 0, len));
  g.position.set(x, y, z);
  g.rotation.z = tilt;
  return g;
}

/** Knits itself across, row by row, and can be walked on as it grows. */
class Bridge {
  private root = new THREE.Group();
  private rows: THREE.Group[] = [];
  private needles = new THREE.Group();
  private solid: Solid;
  private x0: number;
  private x1: number;
  private t = 0;
  private done = -1;

  constructor(game: Game, s: Site) {
    this.x0 = s.x0 - LAP;
    this.x1 = s.x1 + LAP;
    const top = s.lip + RAISE;
    this.solid = game.world.box(this.x0, this.x1, top - 0.3, top, -WIDE, WIDE, 'prop');
    this.solid.x1 = this.x0 + 0.01;
    const n = Math.round((this.x1 - this.x0) / ROW);
    const w = (this.x1 - this.x0) / n;
    const colors = [C.coral, C.cream, C.teal, C.cream, C.butter, C.cream];
    for (let i = 0; i < n; i++) {
      const g = new THREE.Group();
      const t = (i + 0.5) / n;
      g.position.set(this.x0 + (i + 0.5) * w, top - 0.12 - Math.sin(t * Math.PI) * 0.05, 0);
      g.add(mesh(softBox(w + 0.03, 0.24, WIDE * 2, 0.1, 3), fabric('knit', colors[i % colors.length], { tile: 1.2 })));
      // Cast-off loops along both edges.
      for (const e of [-1, 1]) g.add(mesh(loop, fabric('felt', C.coral, { tile: 1 }), 0, 0.03, e * (WIDE + 0.02)));
      g.scale.setScalar(0.001);
      this.rows.push(g);
      this.root.add(g);
    }
    this.needles.add(needle(C.berry, 2.4, 0, top, -0.9, 0.35), needle(C.mustard, 2.4, 0, top, 0.9, -0.35));
    this.root.add(this.needles);
    game.level.dynamic.add(this.root);
  }

  update(dt: number, game: Game) {
    if (this.done >= this.rows.length + 4) return;
    this.t += dt;
    const at = this.t * 9; // rows per second
    this.rows.forEach((g, i) => {
      const k = clamp((at - i) / 1.6, 0, 1);
      g.scale.setScalar(Math.max(0.001, k + Math.sin(k * Math.PI) * 0.22));
    });
    const row = Math.floor(at);
    if (row !== this.done) {
      this.done = row;
      if (row < this.rows.length) game.audio.fx('knit', row);
      if (row === this.rows.length) {
        this.needles.visible = false;
        game.audio.fx('check');
        game.fx.confetti(new THREE.Vector3((this.x0 + this.x1) / 2, this.solid.y1 + 0.6, 0));
      }
    }
    const edge = this.x0 + clamp((at + 0.5) / this.rows.length, 0, 1) * (this.x1 - this.x0);
    this.solid.x1 = edge;
    this.needles.position.x = edge;
    this.needles.children.forEach((c, i) => (c.rotation.x = Math.sin(this.t * 30 + i * Math.PI) * 0.22));
  }
  remove(game: Game) {
    // The grid indexed the full span, so restore it before unregistering.
    this.solid.x1 = this.x1;
    game.world.remove(this.solid);
    this.root.removeFromParent();
  }
}
const loop = new THREE.TorusGeometry(0.1, 0.035, 6, 14).rotateY(Math.PI / 2);
