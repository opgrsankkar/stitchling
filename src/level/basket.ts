import * as THREE from 'three';
import type { Game } from '../game';
import { clamp, damp, lerp, smooth } from '../core/math';
import { mesh } from '../art/geo';
import { C, fabric } from '../art/materials';
import type { Picture } from '../art/pictures';
import { Launcher } from '../entities/launcher';
import { SHELL, shellGeo, Snail, SnailModel } from '../entities/snail';
import { Trail } from '../entities/trail';
import { Yarn } from '../entities/yarn';
import { HALF, LEVEL, type ShellDef } from './current';
import { SLOPES } from './slopes';

/** Size of the snail that lost its shell, and so of the shell. */
const SIZE = 1.25;
const SHELL_R = SHELL * SIZE;
/** The shell's way back through the whole level: seconds, where it comes down, how high that is, and how high it hops. */
const HOPS: { sec: number; x: number; z: number; y: number; up: number }[] = [
  { sec: 0.5, x: 206.3, z: 0.4, y: 0, up: 1.5 },
  // Over the fence, and then from one tall thing to the next.
  { sec: 0.6, x: 196.5, z: -0.3, y: 0, up: 3.3 },
  { sec: 0.55, x: 181.5, z: 0, y: 3.2, up: 3 },
  { sec: 0.6, x: 161, z: 0.5, y: 0, up: 4 },
  { sec: 0.66, x: 132, z: 0, y: 6, up: 5 },
  { sec: 0.64, x: 107, z: 0, y: 0, up: 4 },
  { sec: 0.62, x: 78, z: -0.5, y: 2.8, up: 4 },
  { sec: 0.6, x: 53, z: 0, y: 0, up: 2.8 },
];
/** From this hop on it is a ball of yarn. */
const WOUND = 2;
const STRAYS = [C.teal, C.butter, C.lilac, C.leaf, C.sky, C.mustard];

/**
 * Everything that is special about level 3: the shell that got away, the ball of yarn it is
 * lost in, the thread to climb, the snails, and the way home. Other levels have none of it.
 */
export class Basket {
  root = new THREE.Group();
  ball!: Yarn;
  launcher!: Launcher;
  trail = new Trail();
  /** The snail has its shell again. */
  done = false;
  /** The ball did not fit through the hoop, this many times. */
  jams = 0;
  private def: ShellDef = LEVEL.shell!;
  private lost = new SnailModel(null);
  private snails: Snail[] = [];
  /** The shell by itself: at first in the air, at the end on the mat. */
  private shell = mesh(shellGeo, fabric('knit', C.mustard, { repeat: [5, 0.8] }));
  private hoop = new THREE.Group();
  private wob = 0;
  private wobV = 0;
  /** Seconds since the kitten hit it; -1 = not yet, or long ago. */
  private flown = -1;
  private hop = 0;
  /** Where the camera is in the first scene: far away from the hero. */
  shot: { at: THREE.Vector3; zoom: number } | null = null;
  /** The ending scene is on: the camera comes closer. */
  scene = false;
  private behind = 0;
  private pushed = 0;
  private sulk = 0;

  constructor(private game: Game) {
    const { hoop } = this.def;
    this.lost.root.scale.setScalar(SIZE);
    this.shell.scale.setScalar(SHELL_R);
    // An embroidery hoop, standing in the fence. It is the colour the ball has to be to fit.
    const rim = (r: number, thick: number, color: string) => mesh(new THREE.TorusGeometry(r, thick, 14, 56).rotateY(Math.PI / 2), color ? fabric('rib', color, { repeat: [14, 0.5] }) : wood);
    const wood = fabric('wood', '#e6c290', { repeat: [6, 0.4] });
    this.hoop.add(rim(hoop.r + 0.12, 0.13, C.mustard), rim(hoop.r + 0.3, 0.09, ''));
    const screw = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.42, 12).rotateX(Math.PI / 2), fabric('wood', '#c99561', { tile: 1 }), 0, hoop.r + 0.42, 0);
    this.hoop.add(screw);
    this.hoop.position.set(hoop.x + 0.25, hoop.r + 0.06, hoop.z);
    this.root.add(this.lost.root, this.shell, this.hoop, this.trail.root);
    game.level.live.add(this.root);
  }

  reset() {
    this.done = this.scene = false;
    this.shot = null;
    this.game.player.climbed = 0;
    this.flown = -1;
    this.hop = this.wob = this.wobV = this.behind = this.pushed = this.sulk = this.jams = 0;
    for (const s of SLOPES) [s.lost, s.topped] = [0, false];
    this.trail.clear();
    // On its mat, with its shell on.
    this.lost.root.position.set(this.def.home.x, 0.06, this.def.home.z);
    // Sideways on, so that the shell is what is seen.
    this.lost.snap(Math.PI / 4);
    this.lost.pose = 'idle';
    this.lost.shell.visible = true;
    this.lost.root.rotation.set(0, 0, 0);
    this.shell.visible = false;
  }
  /** Puts out the ball, the pad and the snails for a new game. */
  spawn() {
    this.ball = new Yarn(this.game, this.trail);
    this.launcher = new Launcher(this.game, this.ball);
    this.snails = this.def.snails.map((d, i) => new Snail(d, i));
    for (const e of [this.ball, this.launcher, ...this.snails]) this.game.spawn(e);
  }

  // ----------------------------------------------------------- the opening scene

  /**
   * It opens at the snail's home, at the far end of the level. The kitten bats the shell off,
   * and the camera goes with it, past everything there is to come, back to the hero.
   */
  open() {
    const { game: g, def } = this;
    const p = g.player;
    p.mode = 'scene';
    p.act = 'idle';
    const at = new THREE.Vector3(def.home.x + 0.5, 1.6, 0.4);
    const shot = (this.shot = { at, zoom: 0.82 });
    g.stage.focus.copy(at);
    g.stage.zoom = shot.zoom;
    const show = this.opening(shot);
    const basket = this;
    const again = SEEN;
    g.run(
      (function* () {
        show.next();
        for (let t = 0; ; ) {
          const dt: number = yield;
          t += dt;
          if (show.next(dt).done) break;
          // Whoever has watched it before can jump it.
          if (!again || t < 0.4 || !g.input.take('jump')) continue;
          basket.cut();
          g.snapCamera();
          g.openIris();
          break;
        }
        basket.shot = null;
        p.mode = 'play';
        seen();
      })(),
    );
  }
  private *opening(shot: { at: THREE.Vector3; zoom: number }): Generator<void, void, number> {
    const { at } = shot;
    while (this.flown < 0) yield;
    // A moment for that poor snail, and then after the shell.
    for (let t = 0; this.flown >= 0; ) {
      const dt = yield;
      t += dt;
      const s = this.shell.position;
      const quick = 9 * smooth((t - 0.3) / 0.7);
      at.x = damp(at.x, s.x, quick, dt);
      at.y = damp(at.y, 1.5 + s.y * 0.6, quick * 0.5, dt);
      at.z = damp(at.z, 0, 2, dt);
      if (t > 0.4) shot.zoom = 1.2;
    }
    // So that is where it has got to, and how big it is now.
    for (let t = 0; t < 0.9; ) {
      const dt = yield;
      t += dt;
      at.x = damp(at.x, this.def.start.x, 7, dt);
      at.y = damp(at.y, 1.8, 5, dt);
    }
    const from = at.clone();
    shot.zoom = 1;
    for (let k = 0; k < 1; k += (yield) / 1.7) at.lerpVectors(from, this.game.camTarget(), smooth(k));
  }
  /** Ends it here and now, with everything where it belongs. */
  cut() {
    this.shot = null;
    this.game.kitten.stop();
    this.settle();
  }

  /** The kitten's paw gets the shell instead of the thread. */
  swat() {
    const { fx, audio } = this.game;
    this.lost.shell.visible = false;
    this.lost.pose = 'gasp';
    this.lost.yaw = -Math.PI / 2 + 0.4;
    this.sulk = 2;
    this.shell.visible = true;
    this.flown = this.hop = 0;
    this.shell.position.copy(this.lost.root.position).y = SHELL_R;
    audio.fx('pop');
    fx.burst('puff', this.shell.position, 10, 3.4);
    fx.burst('spark', this.shell.position, 8, 4);
  }
  /** How it ends, without the show. */
  settle() {
    this.flown = -1;
    this.shell.visible = false;
    if (this.done || this.scene) return;
    this.lost.shell.visible = false;
    // Off the middle of the mat, where the shell is to go.
    this.lost.root.position.set(this.def.home.x + 2.4, 0, this.def.home.z + 0.1);
    this.ball.begin();
  }
  /** Back through the level it goes in great big hops, winding up every strand it meets. */
  private fly(dt: number) {
    const { fx, audio } = this.game;
    const { ball } = this;
    const s = this.shell.position;
    this.flown += dt;
    const h = HOPS[this.hop];
    const from = this.hop ? HOPS[this.hop - 1] : { ...this.def.home, y: 0 };
    const k = Math.min(1, this.flown / h.sec);
    const yarn = (this.hop + k - WOUND) / (HOPS.length - WOUND);
    const r = yarn < 0 ? SHELL_R : lerp(SHELL_R * 1.1, this.def.size, yarn);
    s.set(lerp(from.x, h.x, k), lerp(from.y, h.y, k) + r + 4 * h.up * k * (1 - k), lerp(from.z, h.z, k));
    this.shell.rotation.z += dt * 11;
    if (yarn >= 0) {
      this.shell.visible = false;
      ball.body.pos.set(s.x, s.y - r, s.z);
      ball.wind(r, dt * 11);
    }
    if (Math.random() < dt * 22) fx.burst('scrap', s, 1, 2.4, STRAYS);
    if (k < 1) return;
    this.flown = 0;
    this.hop++;
    fx.burst('scrap', s, 12, 5, STRAYS);
    fx.ring(new THREE.Vector3(s.x, h.y + 0.1, s.z), 7);
    ball.bounce(-7);
    if (this.hop < HOPS.length) return audio.fx('boing');
    audio.fx('thud', 0.6);
    this.game.stage.shake(0.3);
    this.settle();
  }

  // ------------------------------------------------------------------- on the way

  /** The ball is stuck in the hoop: too fat. */
  tight() {
    this.jams++;
    this.wobV += 7;
    this.game.audio.fx('boing');
    this.game.stage.shake(0.12);
    this.game.fx.burst('puff', this.hoop.position, 5, 2);
    this.game.tell('squeeze', 3.2);
  }

  update(dt: number) {
    const { game, ball } = this;
    const p = game.player;
    const h = p.body.pos;
    if (this.flown >= 0) this.fly(dt);
    this.keepOn(dt);
    if (this.done || this.scene) return;

    // Home, and the hero is there to see it.
    const { home } = this.def;
    const at = ball.body.pos;
    if (ball.mode === 'free' && Math.hypot(at.x - home.x, at.z - home.z) < 2.3 && p.mode === 'play' && Math.abs(h.x - home.x) < 9) return this.finale();

    // Left the ball behind: a picture of where it is.
    const left = ball.mode === 'free' && h.x - at.x > 13;
    this.behind = left ? this.behind + dt : 0;
    if (this.behind > 1.2) {
      this.behind = -5;
      game.tell('back', 3.4);
    }
    if (p.pushing) this.pushed += dt;
  }

  /** The bent slope has rolled edges: nobody goes over them by accident, not even with a hop. */
  private keepOn(dt: number) {
    const b = this.game.player.body;
    if (this.game.player.mode !== 'play') return;
    for (const s of SLOPES) {
      if (!s.strip || b.pos.x < s.def.x0 - 0.1 || b.pos.x > s.def.x1) continue;
      const most = s.half - 0.5;
      const off = b.pos.z - s.mid(b.pos.x);
      if (b.pos.y < s.y(b.pos.x) - 0.4 || Math.abs(off) < most || Math.abs(off) > most + 0.5) continue;
      const by = Math.min(Math.abs(off) - most, 9 * dt);
      b.pos.z = clamp(b.pos.z - Math.sign(off) * by, -HALF + b.half, HALF - b.half);
      if (b.vel.z * off > 0) b.vel.z = 0;
    }
  }

  // ------------------------------------------------------------ the ending scene

  /** The last of the yarn comes off, the snail climbs back in, and wiggles all over. */
  private finale() {
    this.scene = true;
    const { game: g, ball, lost, shell } = this;
    const { home } = this.def;
    const p = g.player;
    const camera = () => -g.stage.yaw;
    p.mode = 'scene';
    p.act = 'cheer';
    p.star = 0;
    p.body.vel.set(0, 0, 0);
    p.body.pos.y = Math.max(0, g.world.floorBelow(p.body.pos.x, p.body.pos.z, 0.2, p.body.pos.y + 0.1));
    p.body.grounded = true;
    p.facing = camera();
    ball.mode = 'home';
    g.audio.play('none');
    g.audio.fx('check');
    const basket = this;
    g.run(
      (function* () {
        // Rolls to the middle of the mat, and the hero stands clear of it.
        const from = ball.body.pos.clone();
        const hero = p.body.pos.clone();
        const clear = new THREE.Vector3(home.x - 1.9, 0, home.z - 0.7);
        for (let k = 0; k < 1; k += (yield) / 0.6) {
          const s = smooth(k);
          ball.body.pos.set(lerp(from.x, home.x, s), 0.06, lerp(from.z, home.z, s));
          ball.figure.rotation.z -= 0.03;
          p.body.pos.lerpVectors(hero, clear, s);
        }
        p.act = 'idle';
        p.facing = Math.PI / 2 - 0.5;
        lost.pose = 'look';
        lost.yaw = -Math.PI / 2;
        // The last of it whirls off, colour by colour.
        const fat = ball.r;
        let tick = 0;
        for (let k = 0; k < 1; k += (yield) / 1.25) {
          ball.r = lerp(fat, SHELL_R * 0.98, smooth(k));
          ball.figure.rotation.y += 0.05 + 0.22 * Math.sin(k * Math.PI);
          if (k * 11 > tick) {
            g.audio.fx('knit', tick++);
            g.fx.burst('scrap', ball.body.pos.clone().setY(ball.r + 0.2), 4, 4.5, STRAYS);
          }
        }
        ball.root.visible = false;
        shell.visible = true;
        shell.position.set(home.x, SHELL_R + 0.06, home.z);
        shell.rotation.set(0, camera(), 0);
        g.audio.fx('gold');
        g.fx.burst('spark', shell.position, 24, 5);
        for (let k = 0; k < 1; k += (yield) / 0.7) shell.scale.setScalar(SHELL_R * (1 + Math.sin(k * Math.PI * 2) * 0.12 * (1 - k)));
        shell.scale.setScalar(SHELL_R);
        // Is that... ? The snail can hardly believe it.
        const s = lost.root.position;
        const start = s.clone();
        const edge = new THREE.Vector3(home.x + 1.05, 0.06, home.z + 0.05);
        lost.pose = 'gasp';
        yield* g.wait(0.45);
        lost.pose = 'crawl';
        lost.yaw = Math.atan2(edge.x - start.x, edge.z - start.z);
        for (let k = 0; k < 1; k += (yield) / 1.15) s.lerpVectors(start, edge, k);
        // In it goes.
        g.audio.fx('jump');
        lost.yaw = camera() + Math.PI / 2;
        for (let k = 0; k < 1; k += (yield) / 0.42) {
          s.lerpVectors(edge, new THREE.Vector3(home.x, 0.06, home.z), smooth(k));
          s.y = 0.06 + Math.sin(k * Math.PI) * 1.25;
        }
        s.set(home.x, 0.06, home.z);
        shell.visible = false;
        lost.shell.visible = true;
        lost.pose = 'tuck';
        g.audio.fx('pop');
        g.fx.burst('puff', shell.position, 10, 3);
        yield* g.wait(0.62);
        // Out again, and a wiggle from its eyes to its tail.
        lost.pose = 'glad';
        lost.wriggle();
        basket.done = true;
        g.audio.fx('hug');
        for (const q of basket.snails) q.glad = true;
        for (let i = 0; i < 5; i++) {
          g.fx.hearts(new THREE.Vector3(home.x, 1.5, home.z), 4);
          yield* g.wait(0.36);
        }
        p.act = 'cheer';
        p.facing = camera();
        g.audio.fx('win');
        for (let i = 0; i < 3; i++) {
          g.fx.confetti(new THREE.Vector3(home.x + i * 1.4 - 1.4, 2.4, home.z - 1));
          for (let k = 0; k < 1; k += (yield) / 0.5) g.kitten.wave(smooth((i + k) / 1.4));
        }
        g.audio.fx('mew');
        yield* g.wait(1.2);
        for (let k = 0; k < 1; k += (yield) / 0.6) g.kitten.wave(1 - smooth(k));
        g.closeIris();
        yield* g.wait(0.9);
        g.finish();
      })(),
    );
  }

  /** Which picture would help here, if any. */
  private hint(): Picture | null {
    const { game, ball, launcher } = this;
    const p = game.player;
    const h = p.body.pos;
    if (p.mode !== 'play') return null;
    if (this.pushed < 0.6 && ball.mode === 'free' && Math.hypot(ball.body.pos.x - h.x, ball.body.pos.z - h.z) < 3.4) return 'roll';
    if (launcher.near(h) && p.climbed < 0.5) return 'climb';
    if (ball.mode === 'pad' && Math.abs(h.x - ball.body.pos.x) < 9) return 'launch';
    return null;
  }

  animate(dt: number) {
    const { game, lost, ball } = this;
    const hint = this.scene ? null : this.hint();
    if (hint) game.tell(hint, 0.1);
    // The hoop rings when something gets stuck in it, and breathes when the ball would fit.
    this.wobV += (-this.wob * 260 - this.wobV * 7) * dt;
    this.wob += this.wobV * dt;
    const { hoop } = this.def;
    const open = ball.fits && ball.body.pos.x < hoop.x && ball.mode === 'free' ? Math.max(0, Math.sin(game.time * 5)) * 0.045 : 0;
    this.hoop.scale.set(1, 1 + this.wob * 0.12 + open, 1 - this.wob * 0.12 + open);

    if (!this.scene) {
      const h = game.player.body.pos;
      const s = lost.root.position;
      this.sulk = Math.max(0, this.sulk - dt);
      if (!lost.shell.visible && !this.sulk) {
        // Looks out for its shell: droops without it, and perks up when it comes near.
        const near = ball.mode !== 'away' && Math.abs(ball.body.pos.x - s.x) < 9;
        lost.pose = near ? 'glad' : this.flown >= 0 || Math.abs(h.x - s.x) > 6 ? 'sad' : 'look';
        lost.yaw = near ? Math.atan2(ball.body.pos.x - s.x, ball.body.pos.z - s.z) * 0.4 : -game.stage.yaw + 0.35;
      } else if (lost.shell.visible) lost.pose = game.kitten.peek > 1.2 ? 'look' : 'idle';
    }
    if (Math.abs(lost.root.position.x - (this.shot?.at.x ?? game.player.body.pos.x)) < 34) lost.update(dt);
  }
}

/** Whether somebody has watched the first scene to its end on this device. */
const KEY = 'stitchling-snail';
let SEEN = false;
try {
  SEEN = !!localStorage.getItem(KEY);
} catch { /* private mode */ }
function seen() {
  SEEN = true;
  try {
    localStorage.setItem(KEY, '1');
  } catch { /* private mode */ }
}
