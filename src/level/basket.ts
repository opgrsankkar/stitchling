import * as THREE from 'three';
import type { Game } from '../game';
import { clamp, lerp, smooth } from '../core/math';
import { mesh, yarnBallGeo } from '../art/geo';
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
/** Where it sits at the start: right where the kitten's paw comes swinging by. */
const SPOT = { x: 12.4, z: 0.9 };
/** The shell's way out of sight: seconds, where to, and how high in between. */
const HOPS = [{ sec: 0.66, x: 14.9, z: 0.2, up: 1.7 }, { sec: 0.7, x: 18.2, z: -0.4, up: 2.2 }, { sec: 0.78, x: 23.2, z: -0.4, up: 2.9 }, { sec: 1, x: 48, z: -0.4, up: 6.4 }];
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
  /** Which of its places the snail without a shell is at. -1 = where it all began. */
  spot = -1;
  /** The ball did not fit through the hoop, this many times. */
  jams = 0;
  private def: ShellDef = LEVEL.shell!;
  private lost = new SnailModel(null);
  private snails: Snail[] = [];
  /** The shell by itself: at first in the air, at the end on the mat. */
  private shell = mesh(shellGeo, fabric('knit', C.mustard, { repeat: [5, 0.8] }));
  /** The yarn it picks up on the way. */
  private fluff: THREE.Mesh[] = [];
  private hoop = new THREE.Group();
  private wob = 0;
  private wobV = 0;
  /** Seconds since the kitten hit it; -1 = not yet, or long ago. */
  private flown = -1;
  private hop = 0;
  /** The ending scene is on: the camera comes closer. */
  scene = false;
  private behind = 0;
  private pushed = 0;
  private sulk = 0;

  constructor(private game: Game) {
    const { hoop } = this.def;
    this.lost.root.scale.setScalar(SIZE);
    this.shell.scale.setScalar(SHELL_R);
    for (const [i, c] of [C.teal, C.lilac, '#ee7f63'].entries()) {
      const m = mesh(yarnBallGeo(12, 30 + i), fabric('felt', c, { repeat: [3, 0.4] }));
      this.fluff.push(m);
      this.root.add(m);
    }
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
    this.game.player.climbed = 0;
    this.spot = this.flown = -1;
    this.hop = this.wob = this.wobV = this.behind = this.pushed = this.sulk = this.jams = 0;
    for (const s of SLOPES) [s.lost, s.topped] = [0, false];
    this.trail.clear();
    this.lost.root.position.set(SPOT.x, 0, SPOT.z);
    this.lost.snap(0.5);
    this.lost.pose = 'idle';
    this.lost.shell.visible = true;
    this.lost.root.rotation.set(0, 0, 0);
    this.shell.visible = false;
    for (const f of this.fluff) f.visible = false;
  }
  /** Puts out the ball, the pad and the snails for a new game. */
  spawn() {
    this.ball = new Yarn(this.game, this.trail);
    this.launcher = new Launcher(this.game, this.ball);
    this.snails = this.def.snails.map((d, i) => new Snail(d, i));
    for (const e of [this.ball, this.launcher, ...this.snails]) this.game.spawn(e);
  }

  // ----------------------------------------------------------- the opening scene

  /** How far ahead the camera looks, to see it go. */
  get peek() {
    return this.flown >= 0 ? 5 : 0;
  }

  /** The kitten's paw gets the shell instead of the thread. */
  swat() {
    const { fx, audio } = this.game;
    this.lost.shell.visible = false;
    this.lost.pose = 'gasp';
    this.sulk = 1.5;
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
    for (const f of this.fluff) f.visible = false;
    this.lost.shell.visible = false;
    if (this.lost.pose === 'idle') this.lost.pose = 'sad';
    this.ball.begin();
  }
  /** Over the quilt it goes in great big hops, winding up every strand it meets. */
  private fly(dt: number) {
    const { fx, audio } = this.game;
    const s = this.shell.position;
    this.flown += dt;
    const h = HOPS[this.hop];
    const from = this.hop ? HOPS[this.hop - 1] : SPOT;
    const k = Math.min(1, this.flown / h.sec);
    s.set(lerp(from.x, h.x, k), lerp(this.hop ? 0.6 + this.hop * 0.25 : SHELL_R, 0.6 + (this.hop + 1) * 0.25, k) + 4 * h.up * k * (1 - k), lerp(from.z, h.z, k));
    this.shell.rotation.z -= dt * 11;
    const size = (this.hop + k) / HOPS.length;
    this.fluff.forEach((f, i) => {
      const on = clamp((size - 0.2) * 5 - i * 1.1, 0, 1);
      f.visible = on > 0;
      f.position.copy(s);
      f.rotation.set(this.flown * 4 + i, i * 2, -this.flown * 9 - this.hop * 5);
      f.scale.setScalar((SHELL_R * 1.05 + i * 0.16) * (0.75 + on * 0.25 + size * 0.35));
    });
    if (Math.random() < dt * 22) fx.burst('scrap', s, 1, 2.4, STRAYS);
    if (k < 1) return;
    this.flown = 0;
    this.hop++;
    fx.burst('scrap', s, 12, 5, STRAYS);
    if (this.hop < HOPS.length) {
      audio.fx('boing');
      fx.ring(s.clone().setY(0.1), 7);
    } else this.settle();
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
    this.follow(h);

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

  /** The snail without a shell goes on ahead, as snails do: nobody ever sees it hurry. */
  private follow(h: THREE.Vector3) {
    if (this.flown >= 0 || this.ball.mode === 'away') return;
    const { lost } = this.def;
    const next = lost.findIndex(([x]) => x > h.x - 6);
    if (next < 0 || next === this.spot) return;
    const from = this.lost.root.position.x;
    const seen = (x: number) => Math.abs(x - h.x) < 19;
    if (next < this.spot || seen(from) || (seen(lost[next][0]) && Math.abs(from - h.x) < 45)) return;
    this.spot = next;
    this.lost.root.position.set(lost[next][0], lost[next][2], lost[next][1]);
    this.lost.pose = 'look';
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
        lost.yaw = near ? Math.atan2(ball.body.pos.x - s.x, ball.body.pos.z - s.z) * 0.4 : this.spot < 0 ? 0.9 : -game.stage.yaw + 0.35;
      } else if (lost.shell.visible) lost.pose = game.kitten.peek > 1.2 ? 'look' : 'idle';
    }
    if (Math.abs(lost.root.position.x - game.player.body.pos.x) < 34) lost.update(dt);
  }
}
