import * as THREE from 'three';
import type { Game } from '../game';
import type { Solid } from '../core/physics';
import { clamp, damp, lerp, Rng, smooth } from '../core/math';
import { mesh, softBox } from '../art/geo';
import { C, fabric, thread } from '../art/materials';
import { Friend } from '../entities/friend';
import { Cord, CURL, Paw, Shade, Tail, type PawPose } from './kittenModel';
import { HALF, LEVEL } from './current';

type Act = (typeof LEVEL.kitten)[number];

/**
 * The giant knitted kitten behind all the trouble. It only wants to play. It sits
 * somewhere above the quilt, and in this level we just glimpse it: its shadow, a paw
 * reaching down after the loose thread, and the end of its tail.
 * It never touches the hero, and draws back up if the hero comes near.
 */
export class Kitten {
  root = new THREE.Group();
  /** Nudges the camera towards whatever it is up to. */
  peek = 0;
  seam: Seam;
  private paw = new Paw();
  private now: PawPose = { wrist: v(), toes: v(), pads: v(), shoulder: v(), elbow: v(), bend: 1, splay: 0, curl: 0, press: 0 };
  /** Not in the level with the snail: there the paw gets something else. */
  private friend = LEVEL.friend === 'snail' ? null : new Friend(LEVEL.friend);
  private t = 0;
  private beat = 0;
  private playing: { at: Act; keys: Key[]; t: number } | null = null;
  private launched = -1;
  private hide = new Hide();
  private shade = new Shade();
  private cord = new Cord(new THREE.Vector3(THREAD, 0, lane(THREAD)), 3.6);
  /** Where the end of the loose thread is, and how much it is twitching. */
  private bait = BAIT[0].clone();
  private twitch = 1;

  constructor(private game: Game) {
    this.seam = new Seam(game);
    this.hide.game = game;
    this.root.add(this.paw.root, this.hide.root, this.seam.root, this.cord.mesh, this.shade.root);
    if (this.friend) this.root.add(this.friend.root);
    game.level.live.add(this.root);
  }

  reset() {
    this.t = this.beat = this.peek = 0;
    this.playing = null;
    this.launched = -1;
    this.paw.root.visible = this.shade.root.visible = false;
    this.bait.copy(BAIT[0]);
    this.twitch = 1;
    this.hide.reset();
    this.seam.close();
    if (!BOOPS) {
      this.bait.copy(BAIT[2]);
      this.twitch = 0;
    }
    if (!this.friend) return;
    this.friend.root.visible = BOOPS;
    this.friend.root.position.set(FRIEND.x, 0, FRIEND.z);
    this.friend.root.rotation.z = 0;
    this.friend.snap(-Math.PI / 4);
    this.friend.pose = 'wave';
  }

  update(dt: number) {
    const x = this.game.player.body.pos.x;
    if (this.game.inPocket) return;
    this.t += dt;
    // Keeps looking until the friend has been sent flying.
    const watch = this.playing?.at.kind === 'boop' && this.launched < 0;
    if (!watch) this.peek = damp(this.peek, 0, 1.6, dt);
    if (this.playing) this.act(this.playing, dt);

    // Already far past what it is doing: stop the show, but leave things as they should be.
    if (this.playing && x > this.playing.at.x + 3) {
      this.settle(this.playing.at);
      this.playing = null;
      this.paw.root.visible = false;
    }

    // What it does, in order. Beats the hero has already gone past (a
    // playtest warp) are settled without a show.
    const next = LEVEL.kitten[this.beat];
    if (next && !this.playing && (x > next.from || (next.kind === 'boop' && this.t > 0.7))) {
      this.beat++;
      if (x < next.from + 5) {
        const keys = keysOf(next);
        this.playing = { at: next, keys, t: 0 };
        this.follow(keys[0], next, 1);
        this.peek = next.kind === 'boop' ? 2.4 : 3.4;
      } else this.settle(next);
    }
    if (this.launched >= 0 && this.friend) {
      this.launched += dt;
      const k = this.launched / 2.1;
      this.friend.root.position.set(FRIEND.x + k * 26, Math.sin(Math.min(1, k * 0.62) * Math.PI * 0.85) ** 0.75 * 4.6, FRIEND.z - k * 4);
      this.friend.root.rotation.z = -k * 0.8;
      if (k > 1.15) {
        this.launched = -1;
        this.friend.root.visible = false;
      }
    }
    this.hide.update(dt, x);
  }

  /** The end result of an act, without the show. */
  private settle(a: Act) {
    if (a.kind === 'pop') this.seam.open(false);
    if (a.kind === 'boop') {
      this.launched = -1;
      if (this.friend) this.friend.root.visible = false;
      this.bait.copy(BAIT[2]);
      this.twitch = 0;
    }
  }

  /** Nobody is watching any more: it is gone, and the thread lies where it left it. */
  stop() {
    this.beat = LEVEL.kitten.length;
    this.playing = null;
    this.peek = this.twitch = 0;
    this.bait.copy(BAIT[2]);
    this.paw.root.visible = false;
  }

  /** The tail waves goodbye at the end of the level. */
  wave(rise: number) {
    this.hide.wave(rise);
  }

  private act(p: NonNullable<Kitten['playing']>, dt: number) {
    const { at, keys } = p;
    const body = this.game.player.body;
    const hero = body.pos;
    const { fx, audio } = this.game;
    const was = p.t;
    const hit = (m: number) => was < m && p.t >= m;
    if (at.kind === 'boop') {
      // A child who sets off at once gets the short version: straight to the boop.
      const hurry = smooth((hero.x - 3.4) / 1.6);
      const fast = body.vel.x > 6.5;
      p.t += dt * (1 + hurry * (p.t < BOOP.wind ? 2.6 : fast ? 0.9 : 0.25));
      const skip = fast ? BOOP.look : BOOP.slap;
      if (hero.x > 4.4 && p.t > skip && p.t < BOOP.wind - 0.1) p.t = BOOP.wind - 0.1;
      // And if the hero is already running past, it is out of the way at once.
      if (p.t > BOOP.hit + 0.05 && p.t < BOOP.away && hero.x > at.x - 1.6) p.t = BOOP.away;
    } else {
      p.t += dt;
      // Back up in good time for the jump, sooner if the hero is running.
      const soon = 1.8 + Math.max(0, body.vel.x) * 0.38;
      const e = at.kind === 'pop' ? POP : PAT;
      if (hero.x > at.x - soon && p.t > e.busy && p.t < e.away) p.t = e.away;
    }
    this.follow(sample(keys, p.t), at, dt);
    const w = this.now.wrist;
    const thump = (k: number) => {
      // Its weight lands on the quilt.
      audio.fx('land', k);
      this.game.stage.shake(0.22 * k);
      const c = w.clone().addScaledVector(this.now.toes, 0.9);
      for (let i = 0; i < 9; i++) fx.burst('puff', new THREE.Vector3(c.x + Math.cos(i * 0.7) * 1.3, at.y + 0.05, c.z - Math.sin(i * 0.7) * 1.2), 1, 1.5 * k);
    };

    if (at.kind === 'boop') {
      if (hit(BOOP.look)) audio.fx('mew');
      if (hit(BOOP.slap)) thump(1);
      if (hit(BOOP.slap2)) thump(0.6);
      // The thread end slips out from under it each time, and ends up by the friend's feet.
      const spot = p.t < BOOP.slap ? BAIT[0] : p.t < BOOP.slap2 ? BAIT[1] : BAIT[2];
      this.bait.lerp(spot, 1 - Math.exp(-13 * dt));
      this.twitch = damp(this.twitch, p.t < BOOP.hit ? 1 : 0, 4, dt);
      if (hit(BOOP.wind + 0.12)) audio.fx('whoosh');
      if (hit(BOOP.hit)) {
        this.launched = 0;
        if (this.friend) this.friend.pose = 'fly';
        else this.game.basket?.swat();
        audio.fx('boing');
        fx.burst('puff', new THREE.Vector3(FRIEND.x, 0.5, FRIEND.z), 10, 3.4);
        fx.burst('spark', new THREE.Vector3(FRIEND.x, 0.8, FRIEND.z), 8, 4);
      }
    } else if (at.kind === 'pop') {
      // One poke that dents the seam, then one that goes right through it.
      if (hit(POP.poke)) thump(0.7);
      this.seam.bulge(p.t >= POP.poke && p.t < POP.through ? -0.3 * Math.max(0, 1 - (p.t - POP.poke) / 0.16) : 0);
      if (hit(POP.through)) this.seam.open(true);
      if (hit(POP.out)) {
        audio.fx('mew');
        fx.burst('scrap', w, 8, 4, [C.coral, C.cream, C.butter]);
      }
    } else {
      if (hit(PAT.in)) fx.burst('puff', new THREE.Vector3(at.x, at.y, at.z), 6, 2.4);
      if (hit(PAT.out)) audio.fx('mew');
      for (const m of PAT.pats) if (hit(m)) thump(0.4);
    }
    if (p.t >= keys[keys.length - 1].t) {
      this.playing = null;
      this.paw.root.visible = false;
    }
  }

  /** Eases the paw towards a key pose. Toes trail the paw, and the paw trails the arm. */
  private follow(k: Key, at: Act, dt: number) {
    const n = this.now;
    const ease = (rate: number) => (dt >= 1 ? 1 : 1 - Math.exp(-rate * dt));
    // Never within reach of the hero: it lifts out of the way instead.
    const hero = this.game.player.body.pos;
    const goal = v(at.x + k.at[0], at.y + k.at[1], at.z + k.at[2]);
    const tip = goal.clone().addScaledVector(v(...k.toes).normalize(), 1);
    const shy = smooth((3.1 - Math.hypot(tip.x - hero.x, tip.z - hero.z)) / 1.3) * smooth((6 - tip.y + hero.y) / 1.5);
    goal.add(v(0.5, 3.4, -1.6).multiplyScalar(shy));
    n.wrist.lerp(goal, ease(42));
    n.toes.lerp(v(...k.toes).normalize(), ease(26));
    n.pads.lerp(v(...k.pads).normalize(), ease(26));
    const f = ease(20);
    n.splay = lerp(n.splay, k.splay ?? 0, f);
    n.curl = lerp(n.curl, k.curl ?? 0, f);
    n.press = lerp(n.press, k.press ?? 0, ease(34));
    n.bend = lerp(n.bend, k.bend ?? 1.6, ease(26));
    // The rest of the kitten is high above and behind, out of sight.
    const back = upright(at) ? 0.1 : 1;
    n.shoulder.set(at.x - 3 * way(at), at.y + 27, at.z - 17 * back);
    n.elbow.set(n.wrist.x * 0.7 + at.x * 0.3 + 4.4 * way(at), n.wrist.y + 8.5, n.wrist.z - 2.6 * back);
  }

  /** Before the paw comes down, the shadow of a head and two ears slides over the quilt, and tilts. */
  private loom() {
    const p = this.playing?.at.kind === 'boop' ? this.playing.t : -1;
    const here = p >= 0 ? smooth(p / 0.7) * (1 - smooth((p - BOOP.hit - 0.5) / 0.8)) : 0;
    this.shade.root.visible = here > 0.002;
    if (!this.shade.root.visible) return;
    const t = this.game.time;
    const off = (1 - here) * 15;
    this.shade.pose(this.playing!.at.x - 3.4 + off * 0.8, 0.6 - off, this.game.stage.yaw, 0.28 * Math.sin(t * 1.7) * here, Math.max(0, Math.sin(t * 5)) ** 6);
  }

  animate(dt: number) {
    this.friend?.update(dt);
    this.paw.root.visible = !!this.playing;
    if (this.playing) this.paw.pose(this.now);
    this.cord.pose(this.bait, this.game.time, this.twitch);
    this.hide.animate(dt);
    this.loom();
  }
}
/** Whether the friend is there at the start, to be booped away. */
const BOOPS = LEVEL.kitten.some((k) => k.kind === 'boop');
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const way = (a: Act) => (a.flip ? -1 : 1);
/** The boop was made for the start of level 1. This is where the same spot is in this level, which may play it the other way round. */
function along(x: number) {
  const b = LEVEL.kitten.find((k) => k.kind === 'boop');
  return b ? b.x + (x - 8.8) * way(b) : x;
}
/** Where the friend stands at the start, before the boop. */
const FRIEND = { x: along(12.6), z: 0.9 };
/** Where the lasting part of the loose thread begins, and where its twitching end lies: at first, and after each pounce. */
const THREAD = along(10.8);
const BAIT = [v(along(8.7), 0, 1.3), v(along(10), 0, 1.9), v(along(11.9), 0, 1.7)];

// ----------------------------------------------------------------- key poses

type V3 = [number, number, number];
/** One pose on the way: when, where the wrist is, and which way the toes point and the pads face. */
interface Key { t: number; at: V3; toes: V3; pads: V3; splay?: number; curl?: number; press?: number; bend?: number; /** How it gets here: gathering speed, slowing down, or both. */ ease?: 'in' | 'out' }

/** When things happen in the boop, in seconds. */
const BOOP = { look: 0.62, slap: 1.12, slap2: 1.62, wind: 2.5, hit: 2.92, away: 3.75 };
/** Pads to the camera: this is how a paw looks when a child draws one. */
const SHOW: V3 = [-0.55, 0.3, 0.75];
const DOWN: V3 = [0, -1, 0.15];
const BOOP_KEYS: Key[] = [
  { t: 0, at: [-0.4, 14, -5], toes: [0, -1, 0.2], pads: SHOW, curl: 0.5 },
  // Hovers over the twitching thread, toes working.
  { t: 0.5, at: [-0.2, 3.5, -0.5], toes: [-0.25, -1, 0.15], pads: SHOW, splay: 0.9, ease: 'out' },
  { t: 0.7, at: [0.1, 3.7, -0.5], toes: [0.2, -1, 0.15], pads: SHOW, curl: 0.4 },
  { t: 0.9, at: [-0.2, 4, -0.7], toes: [-0.2, -1, 0.25], pads: SHOW, splay: 1 },
  // Pounce! And it puts its weight on it.
  { t: BOOP.slap, at: [-0.2, 0.95, -1.1], toes: [-0.25, -0.24, 0.95], pads: DOWN, press: 1, bend: 1.7, ease: 'in' },
  { t: 1.26, at: [-0.2, 0.88, -1.1], toes: [-0.25, -0.22, 0.95], pads: DOWN, press: 1, bend: 1.7 },
  { t: 1.44, at: [0.7, 2.2, -1], toes: [0.1, -0.2, 0.95], pads: DOWN, splay: 0.6, bend: 1.6, ease: 'out' },
  { t: BOOP.slap2, at: [1.2, 0.95, -0.9], toes: [0.05, -0.24, 0.95], pads: DOWN, press: 0.9, bend: 1.7, ease: 'in' },
  { t: 1.8, at: [1.2, 0.9, -0.9], toes: [0.05, -0.22, 0.95], pads: DOWN, press: 0.9, bend: 1.7 },
  // Up and back, pads out, with a wiggle: here it comes.
  { t: 2.1, at: [-0.2, 3, -0.4], toes: [-0.45, -1, 0.1], pads: SHOW, splay: 0.8 },
  { t: 2.22, at: [0.1, 3, -0.4], toes: [-0.1, -1, 0.1], pads: SHOW, splay: 0.3 },
  { t: 2.36, at: [-0.25, 3, -0.4], toes: [-0.5, -1, 0.1], pads: SHOW, splay: 0.8 },
  { t: BOOP.wind, at: [0, 3, -0.4], toes: [-0.15, -1, 0.1], pads: SHOW, splay: 0.3 },
  { t: 2.74, at: [-0.9, 3.1, -0.4], toes: [-0.85, -0.8, 0.1], pads: SHOW, splay: 1, ease: 'out' },
  // After the thread, and straight into the friend.
  { t: BOOP.hit, at: [2.3, 1.5, -0.3], toes: [0.75, -0.55, 0.35], pads: [0.6, -0.1, 0.75], splay: 0.5, ease: 'in' },
  { t: 3.08, at: [3.5, 2.6, -0.4], toes: [1, 0.15, 0.2], pads: [0, -0.6, 0.8], curl: 0.3, ease: 'out' },
  // Oh! It did not mean to do that.
  { t: 3.3, at: [2.7, 3.7, -0.6], toes: [0.1, -1, 0.1], pads: SHOW, splay: 1 },
  { t: BOOP.away, at: [2.6, 3.8, -0.6], toes: [-0.05, -1, 0.1], pads: SHOW, splay: 1 },
  { t: 4.3, at: [1.5, 15, -5], toes: [0, -1, 0.2], pads: SHOW, curl: 0.8, ease: 'in' },
];

/** Bursting the first seam. */
const POP = { poke: 0.46, busy: 0.8, through: 0.72, out: 1.45, away: 2.1 };
const POP_KEYS: Key[] = [
  { t: 0, at: [-0.4, 14, -4], toes: [0, -1, 0.2], pads: SHOW, curl: 0.5 },
  { t: 0.32, at: [-0.1, 4, -0.2], toes: [-0.15, -1, 0.1], pads: SHOW, splay: 0.8, ease: 'out' },
  { t: POP.poke, at: [0, 1.95, -0.1], toes: [0, -1, 0.1], pads: SHOW, press: 0.6, ease: 'in' },
  { t: 0.6, at: [0, 3.3, -0.2], toes: [0, -1, 0.1], pads: SHOW, curl: 0.3, ease: 'out' },
  // Through it goes, much further than it meant to.
  { t: POP.through, at: [0, 1.2, 0], toes: [0, -1, 0.05], pads: SHOW, curl: 0.5, ease: 'in' },
  { t: 0.84, at: [0, -0.7, 0], toes: [0, -1, 0], pads: SHOW, splay: 0.6, ease: 'out' },
  { t: 1.02, at: [0.18, -0.3, 0], toes: [0.12, -1, 0], pads: SHOW, splay: 0.8 },
  { t: 1.2, at: [-0.18, -0.6, 0], toes: [-0.12, -1, 0], pads: SHOW, splay: 0.8 },
  // Out again, and a shake.
  { t: POP.out, at: [0, 3.6, -0.3], toes: [0, -1, 0.1], pads: SHOW, splay: 1, ease: 'out' },
  { t: 1.57, at: [0.25, 3.6, -0.3], toes: [0.45, -1, 0.1], pads: SHOW, splay: 0.5 },
  { t: 1.69, at: [-0.25, 3.6, -0.3], toes: [-0.45, -1, 0.1], pads: SHOW, splay: 1 },
  { t: 1.81, at: [0.25, 3.6, -0.3], toes: [0.4, -1, 0.1], pads: SHOW, splay: 0.5 },
  { t: 1.95, at: [-0.1, 3.7, -0.3], toes: [-0.2, -1, 0.1], pads: SHOW, splay: 1 },
  { t: POP.away, at: [0, 3.8, -0.4], toes: [0, -1, 0.1], pads: SHOW, splay: 0.8 },
  { t: 2.5, at: [0, 15, -4], toes: [0, -1, 0.2], pads: SHOW, curl: 0.8, ease: 'in' },
];

/** Fishing about in a rip, then patting the far side: where did that thread go? */
const PAT = { in: 0.55, busy: 0.6, out: 1.3, pats: [1.62, 1.95], away: 2.3 };
const PAT_KEYS: Key[] = [
  { t: 0, at: [-0.4, 14, -4], toes: [0, -1, 0.2], pads: SHOW, curl: 0.5 },
  { t: 0.36, at: [-0.1, 3.6, -0.2], toes: [-0.15, -1, 0.1], pads: SHOW, splay: 1, ease: 'out' },
  { t: PAT.in, at: [0, 0.5, 0], toes: [0, -1, 0.05], pads: SHOW, splay: 0.3, ease: 'in' },
  { t: 0.75, at: [-0.15, 0.3, 0], toes: [-0.2, -1, 0], pads: SHOW, splay: 0.6 },
  { t: 0.93, at: [0.15, 0.6, 0], toes: [0.2, -1, 0], pads: SHOW, curl: 0.4 },
  { t: 1.1, at: [-0.1, 0.3, 0], toes: [-0.15, -1, 0], pads: SHOW, splay: 0.6 },
  { t: PAT.out, at: [0.1, 3.2, -0.2], toes: [0, -1, 0.1], pads: SHOW, splay: 1, ease: 'out' },
  { t: 1.46, at: [1.5, 2.4, -0.8], toes: [0.2, -0.3, 0.95], pads: DOWN, splay: 0.7, bend: 1.6 },
  { t: PAT.pats[0], at: [1.9, 0.95, -0.9], toes: [0.25, -0.24, 0.95], pads: DOWN, press: 1, bend: 1.7, ease: 'in' },
  { t: 1.78, at: [2, 1.9, -0.9], toes: [0.35, -0.1, 0.95], pads: DOWN, splay: 0.5, bend: 1.6, ease: 'out' },
  { t: PAT.pats[1], at: [2.1, 0.95, -0.9], toes: [0.35, -0.24, 0.95], pads: DOWN, press: 1, bend: 1.7, ease: 'in' },
  { t: PAT.away, at: [2, 1, -0.9], toes: [0.35, -0.22, 0.95], pads: DOWN, press: 0.8, bend: 1.7 },
  { t: 2.8, at: [0.5, 15, -4], toes: [0, -1, 0.2], pads: SHOW, curl: 0.8, ease: 'in' },
];
const keysOf = (a: Act): Key[] => {
  const keys = { boop: BOOP_KEYS, pop: POP_KEYS, pat: PAT_KEYS }[a.kind];
  const flip = ([x, y, z]: V3): V3 => [-x, y, z];
  // The other way round, but its pads still turn to the camera.
  if (a.flip) return keys.map((k) => ({ ...k, at: flip(k.at), toes: flip(k.toes), pads: k.pads === SHOW ? SHOW : flip(k.pads) }));
  return upright(a) ? keys.map((k) => ({ ...k, at: [k.at[0], k.at[1], k.at[2] * 0.2] })) : keys;
};
/** Buttons hang in an arc over the middle of two of the rips. There the arm comes straight down in front of them. */
const upright = (a: Act) => a.kind !== 'boop' && a.z > 0;

/** The pose at time t, part-way between two keys. */
function sample(keys: Key[], t: number): Key {
  let i = 1;
  while (i < keys.length - 1 && keys[i].t < t) i++;
  const a = keys[i - 1];
  const b = keys[i];
  const u = clamp((t - a.t) / (b.t - a.t), 0, 1);
  const k = b.ease === 'in' ? u * u : b.ease === 'out' ? 1 - (1 - u) ** 2 : smooth(u);
  const mix = (p: V3, q: V3): V3 => [lerp(p[0], q[0], k), lerp(p[1], q[1], k), lerp(p[2], q[2], k)];
  const num = (p?: number, q?: number, d = 0) => lerp(p ?? d, q ?? d, k);
  return { t, at: mix(a.at, b.at), toes: mix(a.toes, b.toes), pads: mix(a.pads, b.pads), splay: num(a.splay, b.splay), curl: num(a.curl, b.curl), press: num(a.press, b.press), bend: num(a.bend, b.bend, 1.6) };
}

// ----------------------------------------------------------------- the tail

/**
 * The end of the kitten's tail, dangling behind the path and swishing while its owner
 * looks at something else. Once the hero has gone by, it is whipped up out of sight.
 */
class Hide {
  root = new THREE.Group();
  game!: Game;
  private tail = new Tail();
  private spot = 0;
  /** Seconds since the hero went by. */
  private seen = 0;
  private t = 0;
  /** At the end: how far down it has come to wave. */
  private rise = 0;

  constructor() {
    this.root.add(this.tail.mesh);
  }
  reset() {
    this.spot = this.seen = this.rise = 0;
  }
  wave(rise: number) {
    this.rise = rise;
  }
  where(spot: number) {
    return LEVEL.tails[spot];
  }

  update(dt: number, x: number) {
    const s = this.where(this.spot);
    if (!s) return;
    const near = s.x - x;
    if (this.seen) this.seen += dt;
    else if (near < -PASSED) {
      this.seen = 0.001;
      if (near > -PASSED - 2) this.game.audio.fx('mew');
    }
    if (this.seen > 0.9) {
      this.spot++;
      this.seen = 0;
    }
  }

  animate(dt: number) {
    this.t += dt;
    const x = this.game.player.body.pos.x;
    const bye = this.rise > 0;
    const s = bye ? LEVEL.goodbye : this.where(this.spot);
    this.tail.mesh.visible = !!s && Math.abs(s.x - x) < 22;
    if (!s || !this.tail.mesh.visible) return;
    // A curl of surprise first, then up it goes.
    const up = bye ? (1 - this.rise) * 15 : 16 * smooth((this.seen - 0.22) / 0.55) ** 1.5;
    const alarm = smooth(this.seen / 0.16);
    this.tail.pose({
      tip: v(s.x, bye ? 2.5 : 1.7, s.z),
      up,
      sway: bye ? 1.5 : 1 - alarm * 0.75,
      curl: bye ? CURL * 0.75 : CURL + alarm * 1.4,
      t: this.t * (bye ? 4.6 : 2.3),
    });
  }
}

/** How far past the tail the hero gets before the kitten notices. Any sooner, and nobody would have seen it. */
const PASSED = 1.4;

// -------------------------------------------------------------- the first seam

/** Whether this level's first gap starts out sewn shut. */
const SEWN = LEVEL.kitten.some((k) => k.kind === 'pop');
/** The first gap starts out sewn shut, until the paw comes through it. */
class Seam {
  root = new THREE.Group();
  isOpen = !SEWN;
  private solid: Solid;
  private halves: THREE.Group[] = [];
  private stitches: THREE.Object3D;
  private k = 0;
  private x0 = LEVEL.pits[0].x0;
  private x1 = LEVEL.pits[0].x1;

  constructor(private game: Game) {
    const back = -HALF - 11;
    const w = (this.x1 - this.x0) / 2;
    // Each half is hinged on its own lip, so scaling x looks like cloth pulling away.
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.position.x = s < 0 ? this.x0 : this.x1;
      const put = (h: number, y: number, z0: number, z1: number, m: THREE.Material) => g.add(mesh(softBox(w, h, z1 - z0, 0.05, 2), m, (-s * w) / 2, y - h / 2, (z0 + z1) / 2));
      put(0.42, 0, -HALF, HALF, fabric(s < 0 ? 'knit' : 'weave', s < 0 ? '#b8c76f' : '#e8cf96'));
      put(0.3, -0.12, back, -HALF, fabric('felt', s < 0 ? '#93b559' : '#dcae58', { tile: 3 }));
      let y = -0.42;
      for (const [h, m] of [[0.58, fabric('corrugated', '#c08f58', { tile: 0.9 })], [0.8, fabric('felt', '#9a5a49', { tile: 2.4 })], [0.45, fabric('corrugated', '#cfa06a', { tile: 0.8 })], [3, fabric('felt', '#6f4a5c', { tile: 2.4 })]] as const) {
        put(h, y, back, HALF - 0.03, m);
        y -= h;
      }
      this.halves.push(g);
      this.root.add(g);
    }
    // Big cross stitches holding the two sides together.
    const list: THREE.Object3D[] = [];
    const yarn = thread(C.coral);
    const mid = (this.x0 + this.x1) / 2;
    for (let z = -3.05; z < 3.3; z += 0.76)
      for (const s of [-1, 1]) {
        const c = mesh(new THREE.CapsuleGeometry(0.055, 0.66, 4, 8).rotateZ(Math.PI / 2), yarn, mid, 0.04, z);
        c.rotation.y = s * 0.72;
        list.push(c);
      }
    this.stitches = new THREE.Group().add(...list);
    this.root.add(this.stitches);
    this.solid = game.world.box(this.x0, this.x1, -2, 0, -HALF, HALF, 'ground');
    if (SEWN) return;
    game.world.remove(this.solid);
    this.root.visible = false;
  }

  close() {
    if (!SEWN) return;
    if (this.isOpen) this.solid = this.game.world.box(this.x0, this.x1, -2, 0, -HALF, HALF, 'ground');
    this.isOpen = false;
    this.k = 0;
    this.root.visible = true;
    this.shape(0);
  }
  bulge(h: number) {
    if (!this.isOpen) this.shape(h);
  }
  private shape(h: number) {
    this.halves.forEach((g, i) => {
      g.rotation.z = (i ? -1 : 1) * h * 0.55;
      g.scale.x = 1;
    });
    this.stitches.position.y = h * 0.62;
    this.stitches.visible = true;
  }
  open(show: boolean) {
    if (this.isOpen) return;
    this.isOpen = true;
    this.game.world.remove(this.solid);
    this.stitches.visible = false;
    this.k = show ? 0.001 : 1;
    this.root.visible = show;
    // Never send a rescued hero back onto the part that is gone.
    const safe = this.game.player.safe;
    if (safe.x > this.x0 - 0.9 && safe.x < this.x1 + 0.9) safe.set(this.x0 - 1.6, 0, safe.z);
    if (!show) return;
    const at = new THREE.Vector3((this.x0 + this.x1) / 2, 0.2, 0);
    this.game.audio.fx('pop');
    this.game.stage.shake(0.45);
    for (const z of [-2.2, -0.6, 1, 2.6]) {
      at.z = z;
      this.game.fx.burst('scrap', at, 6, 5.5, [C.coral, C.cream, C.butter]);
      this.game.fx.burst('puff', at, 6, 3);
    }
  }
  animate(dt: number) {
    if (!this.k || this.k >= 1) return;
    this.k = Math.min(1, this.k + dt * 3.4);
    const e = 1 - (1 - this.k) ** 3;
    this.halves.forEach((g, i) => {
      g.scale.x = Math.max(0.001, 1 - e);
      g.rotation.z = (i ? -1 : 1) * Math.sin(this.k * Math.PI) * 0.3;
    });
    if (this.k >= 1) this.root.visible = false;
  }
}

/**
 * The bright thread the kitten has been chasing. It runs the length of the level,
 * ducking under anything that sits on the path, and leads to the friend.
 */
export function looseThread(root: THREE.Object3D) {
  const rng = new Rng(77);
  const cuts = [...(LEVEL.pocket ? [[LEVEL.pocket.x0 - 1.4, LEVEL.pocket.x1]] : []), ...LEVEL.spools.map((t) => [t.x, t.x + 2]), ...LEVEL.stairs.map(([x]) => [x, x + 1]), ...(LEVEL.food ?? []).filter((f) => !f.y && (f.z0 ?? -9) < -1 && (f.z1 ?? 9) > -2).map((f) => [f.x0, f.x1])].sort((a, b) => a[0] - b[0]);
  const runs: [number, number][] = [];
  let from = THREAD;
  const end = LEVEL.zip?.x1 ?? LEVEL.thread ?? 0;
  for (const [a, b] of [...cuts.filter(([x]) => x < end), [end, 0]]) {
    if (a - from > 1) runs.push([from, a + 0.1]);
    from = Math.max(from, b - 0.1);
  }
  const m = thread(C.tail);
  for (const [a, b] of runs) {
    const pts: THREE.Vector3[] = [];
    let loop = rng.range(2, 4);
    for (let x = a; x < b; x += 0.3) {
      const pit = LEVEL.pits.find((p) => x > p.x0 - 0.1 && x < p.x1 + 0.1);
      const y = pit ? 0.06 - Math.sin(((x - pit.x0) / (pit.x1 - pit.x0)) * Math.PI) * 0.85 : 0.055;
      const z = lane(x);
      pts.push(new THREE.Vector3(x, y, z));
      loop -= 0.3;
      if (loop < 0 && !pit && b - x > 2 && !LEVEL.pits.some((p) => Math.abs(p.x0 - x) < 2)) {
        // A lazy curl, like yarn dropped on the floor.
        const r = rng.range(0.28, 0.46);
        for (let i = 1; i < 11; i++) {
          const q = (i / 11) * Math.PI * 2;
          pts.push(new THREE.Vector3(x + Math.sin(q) * r + i * 0.02, 0.055 + (i > 7 ? 0.05 : 0), z - r + Math.cos(q) * r));
        }
        loop = rng.range(3, 7);
      }
    }
    if (pts.length > 2) root.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 3, 0.062, 7), m));
  }
}
const lane = (x: number) => (x > (LEVEL.zip?.x0 ?? Infinity) ? -2.75 + Math.sin(x * 1.1) * 0.25 : -1.7 + Math.sin(x * 0.7) * 0.5 + Math.sin(x * 0.31) * 0.35);
