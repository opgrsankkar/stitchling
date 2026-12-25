import * as THREE from 'three';
import { Sound } from './core/audio';
import { Input } from './core/input';
import { clamp, damp, smooth } from './core/math';
import { overlap, World } from './core/physics';
import { Enemy, type Entity } from './entities/entity';
import { Mope, Yarnail } from './entities/enemies';
import { Bubble, type Device, type Picture } from './art/pictures';
import { LooseButton, type PowerKind } from './entities/items';
import { Player } from './entities/player';
import { Biscuit } from './entities/biscuit';
import { Stack } from './entities/stack';
import { Purse } from './entities/purse';
import { Basket } from './level/basket';
import { Kitten } from './level/kitten';
import { LEVEL } from './level/current';
import { Level } from './level/level';
import { Mending } from './level/mending';
import { Pocket } from './level/pocket';
import { Zip } from './level/zip';
import { Particles } from './render/particles';
import { DAY, POCKET, Stage } from './render/stage';
import type { Hud } from './ui/hud';

export type Mode = 'title' | 'play' | 'paused' | 'win';
export const STEP = 1 / 120;
type Script = Generator<void, void, number>;

/** Buttons spilled by a bump. They can be picked straight back up. */
const SPILL = 3;
/** What a heart is worth. */
const TREAT = 10;

export class Game {
  stage: Stage;
  input = new Input();
  audio = new Sound();
  world = new World();
  fx = new Particles();
  player = new Player();
  level: Level;
  mode: Mode = 'title';
  time = 0;

  buttons = 0;
  golds = [false, false, false];
  inPocket = false;

  god = false;
  /** Where children bump or fall, for the playtest panel. */
  oops: { x: number; cause: string }[] = [];
  mending: Mending;
  pocket: Pocket;
  kitten: Kitten;
  /** Only in a level that ends with one. */
  zip: Zip | null;
  /** Only in level 3: the ball, and everything about it. */
  basket: Basket | null;
  /** Punches that hit something, this game. */
  landed = 0;
  /** Thought bubble over the hero, for things worth showing in a picture. */
  private bubble = new Bubble('float', 2.3);
  private bubbleT = 0;

  private entities: Entity[] = [];
  private scripts: Script[] = [];
  private acc = 0;
  private camY = 0;
  private look = 1.5;
  private lift = 0;
  /** Where something is toppling, so that the camera can look, and for how much longer. */
  private topple = 0;
  private toppleH = 0;
  private toppleT = 0;
  private chime = 0;
  private chimeT = 0;
  private shadow: THREE.Mesh;
  private lamp = new THREE.PointLight('#ffd2a0', 0, 26, 1.4);

  constructor(canvas: HTMLCanvasElement, public hud: Hud) {
    this.stage = new Stage(canvas);
    this.level = new Level(this.stage.scene, this.world);
    this.stage.scene.add(this.fx.root, this.player.model.root, ...this.player.model.ribbons.map((r) => r.mesh), this.lamp);
    this.player.model.onStep = () => this.audio.fx('step');

    // Soft contact shadow directly under the hero: the main depth cue in the air.
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const c = cv.getContext('2d')!;
    const gr = c.createRadialGradient(64, 64, 8, 64, 64, 62);
    gr.addColorStop(0, 'rgba(40,20,40,1)');
    gr.addColorStop(0.62, 'rgba(40,20,40,.8)');
    gr.addColorStop(1, 'rgba(40,20,40,0)');
    c.fillStyle = gr;
    c.fillRect(0, 0, 128, 128);
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    );
    this.shadow.renderOrder = 1;
    this.stage.scene.add(this.shadow);

    this.mending = new Mending(this);
    this.pocket = new Pocket(this);
    this.kitten = new Kitten(this);
    this.zip = LEVEL.zip ? new Zip(this) : null;
    this.basket = LEVEL.shell ? new Basket(this) : null;
    this.stage.scene.add(this.bubble.sprite);
    canvas.addEventListener('pointerdown', (e) => {
      const s = this.mending.pick(e.clientX, e.clientY);
      if (s) this.mending.knit(s);
    });
    canvas.addEventListener('pointermove', (e) => (canvas.style.cursor = this.mending.pick(e.clientX, e.clientY) ? 'pointer' : ''));

    this.resetLevel();
    this.stage.iris = 4;
  }

  // ---------------------------------------------------------------- lifecycle

  newGame() {
    this.buttons = 0;
    this.golds = [false, false, false];
    this.player.setForm(0);
    this.mode = 'play';
    this.resetLevel();
    this.openIris();
    this.basket?.open();
    this.updateMusic();
    this.hud.show(null);
    this.hud.banner(LEVEL.name, '');
  }

  /** Fresh stage with the hero at the start. Only for a new game: mistakes never reset anything. */
  resetLevel() {
    for (const e of this.entities) e.dispose(this);
    this.entities = [];
    this.scripts = [];
    this.mending.reset();
    this.kitten.reset();
    this.zip?.reset();
    this.basket?.reset();
    this.bubbleT = 0;
    this.landed = 0;
    this.toppleT = 0;
    this.level.spawn(this, this.golds);
    this.player.model.snag = null;
    this.setZone(false);
    const s = LEVEL.start;
    const p = this.player;
    p.mode = 'play';
    p.star = 0;
    p.invuln = 0;
    p.facing = Math.PI / 2;
    p.place(s.x, s.y, s.z);
    p.safe.set(s.x, s.y, s.z);
    p.model.snap(Math.PI / 2);
    this.camY = 0;
    this.snapCamera();
    this.hud.sync(this);
  }

  warp(x: number, z: number, y = 0) {
    this.scripts = [];
    this.basket?.cut();
    this.zip?.release();
    this.setZone(z > 100);
    this.player.mode = 'play';
    this.player.place(x, y + 0.01, z);
    this.player.safe.set(x, y, z);
    this.player.model.snag = null;
    this.camY = y;
    this.snapCamera();
    this.stage.iris = this.stage.irisTarget = 4;
    if (this.mode !== 'play') {
      this.mode = 'play';
      this.hud.show(null);
    }
    this.updateMusic();
  }

  pause(on: boolean) {
    if (on && this.mode === 'play') {
      this.mode = 'paused';
      this.hud.show('pause');
      this.audio.play('none');
    } else if (!on && this.mode === 'paused') {
      this.mode = 'play';
      this.hud.show(null);
      this.updateMusic();
    }
  }

  updateMusic() {
    if (this.mode !== 'play' && this.mode !== 'title') return;
    const tempo = this.player.star > 0 ? 1.42 : 1;
    this.audio.play(this.inPocket ? 'pocket' : 'day', tempo);
  }

  private setZone(pocket: boolean) {
    this.inPocket = pocket;
    this.level.setZone(pocket);
    this.stage.setMood(pocket ? POCKET : DAY);
    this.lamp.intensity = pocket ? 52 : 0;
    this.lamp.position.set(8, 6, 200);
  }

  // ------------------------------------------------------------------ scripts

  run(s: Script) {
    this.scripts.push(s);
  }
  *wait(sec: number): Script {
    let t = 0;
    while (t < sec) t += yield;
  }
  closeIris() {
    this.stage.iris = Math.min(this.stage.iris, 1.35);
    this.stage.irisTarget = 0;
  }
  openIris() {
    this.stage.iris = 0;
    this.stage.irisTarget = 4;
  }

  /** Swaps between the level and the room inside the pocket, while the screen is closed. */
  enterZone(pocket: boolean) {
    this.setZone(pocket);
    this.updateMusic();
  }
  /** Opens the screen again on wherever the hero has been put. */
  arrive() {
    this.camY = 0;
    this.snapCamera();
    this.openIris();
  }

  // ------------------------------------------------------------------ the fist

  /** What a punch would land on: the nearest thing in front, with plenty of room for error. */
  inReach(): Entity | null {
    const { body: b, facing } = this.player;
    let best: Entity | null = null;
    let low = Infinity;
    for (const e of this.entities) {
      if (!e.reach || !e.alive || e.body.pos.y > b.pos.y + b.height || e.body.pos.y + e.body.height < b.pos.y - 0.35) continue;
      const at = e.aim(b.pos);
      const dx = at.x - b.pos.x;
      const dz = at.z - b.pos.z;
      const d = Math.hypot(dx, dz);
      const gap = d - e.reach - b.half;
      const ahead = d < 0.01 ? 1 : (dx * Math.sin(facing) + dz * Math.cos(facing)) / d;
      if (gap > 0.95 || (ahead < -0.35 && gap > 0.4)) continue;
      const cost = gap + (1 - ahead) * 0.5 + (e.spent ? 3 : 0);
      if (cost < low) {
        low = cost;
        best = e;
      }
    }
    return best;
  }
  /** The hero's fist arrives. */
  punch() {
    const { body: b, facing, big } = this.player;
    const it = this.inReach();
    const [fx, fz] = [Math.sin(facing), Math.cos(facing)];
    const at = b.pos.clone().add(new THREE.Vector3(fx * 0.95, big ? 0.85 : 0.6, fz * 0.95));
    if (it) {
      const to = it.aim(b.pos);
      const l = Math.hypot(to.x - b.pos.x, to.z - b.pos.z) || 1;
      it.punch(this, (to.x - b.pos.x) / l, (to.z - b.pos.z) / l);
      this.landed++;
    } else {
      let solid = false;
      this.world.query(at.x - 0.25, at.x + 0.25, at.y - 0.2, at.y + 0.2, at.z - 0.25, at.z + 0.25, (s) => {
        solid = true;
        if (s.ref === this.pocket) this.pocket.poke();
      });
      if (!solid) return;
    }
    this.audio.fx('punch');
    this.fx.burst('puff', at, 4, 2.2);
    this.fx.burst('spark', at, it ? 5 : 2, 3.4);
    this.stage.shake(it ? 0.16 : 0.08);
  }

  // ------------------------------------------------------------------ pickups

  addButton() {
    this.buttons++;
    this.chime = this.chimeT > 0 ? this.chime + 1 : 0;
    this.chimeT = 0.7;
    this.audio.fx('coin', this.chime);
    this.hud.sync(this, 'buttons');
  }
  /** A heart bursts into buttons. */
  private treat(at: THREE.Vector3) {
    this.buttons += TREAT;
    this.audio.fx('treat');
    this.fx.confetti(at);
    this.hud.pop(this, `+${TREAT}`, at);
    this.hud.sync(this, 'buttons');
  }
  collectGold(i: number, at: THREE.Vector3) {
    this.golds[i] = true;
    this.audio.fx('gold');
    this.fx.burst('spark', at, 26, 6);
    this.hud.sync(this, 'golds');
  }
  /** A biscuit is going over, as far along as `x`, in a row that gets as tall as `h`. */
  toppling(x: number, h: number) {
    this.topple = x;
    this.toppleH = h;
    this.toppleT = 1.3;
  }
  /** Shows a picture over the hero's head for a few seconds. */
  tell(pic: Picture, sec = 4) {
    if (pic !== this.bubble.pic) this.bubble.draw(pic, this.input.device);
    this.bubbleT = sec;
  }
  setDevice(d: Device) {
    this.level.setDevice(d);
    this.bubble.draw(this.bubble.pic, d);
  }
  collectPower(kind: PowerKind, at: THREE.Vector3) {
    const p = this.player;
    this.fx.burst('spark', at, 14, 4.5);
    const next = kind === 'fluff' ? 1 : kind === 'bloom' ? 2 : 0;
    // Hearts, and anything the hero already has, turn into buttons.
    if (kind === 'heart' || (next && next <= p.form)) return this.treat(at);
    this.audio.fx('power');
    if (kind === 'star') {
      p.star = 10;
      this.updateMusic();
      return;
    }
    p.setForm(next);
    this.fx.burst('puff', at, 14, 3.4);
    if (next === 2) this.tell('float');
  }
  reachHalfway(at: THREE.Vector3) {
    this.audio.fx('check');
    this.fx.confetti(at);
  }

  // -------------------------------------------------------------------- mishaps
  // The hero cannot die. A bump is a silly tumble that spills a few buttons, and a
  // fall is undone by the hero's own scarf. Neither resets anything in the level.

  /** Walked into something grumpy. */
  bump(e: Enemy) {
    const p = this.player;
    if (p.mode !== 'play' || p.invuln > 0 || p.star > 0 || this.god) return;
    const b = p.body;
    this.oops.push({ x: Math.round(b.pos.x * 10) / 10, cause: e.name });
    // Roll away from it, but never over an edge.
    let dx = b.pos.x - e.body.pos.x;
    let dz = b.pos.z - e.body.pos.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const landing = this.world.floorBelow(b.pos.x + dx * 2.6, b.pos.z + dz * 1.5, 0.5, b.pos.y + 0.5);
    const push = landing < b.pos.y - 3 ? 0 : 1;
    p.tumble(dx * 5 * push, dz * 3 * push);
    e.recoil(-dx);

    const at = b.pos.clone();
    at.y += 0.7;
    this.audio.fx('tumble');
    this.fx.burst('puff', at, 14, 3.6);
    this.stage.shake(0.25);
    const n = Math.min(SPILL, this.buttons);
    this.buttons -= n;
    for (let i = 0; i < n; i++) this.spawn(new LooseButton(at, (i / n) * Math.PI * 2 + this.time, dx * push * 2.5));
    if (n) this.hud.sync(this, 'buttons');
  }

  /** Fell into a gap: the hero's own scarf catches on the edge, stretches, and springs them back up. */
  private rescue() {
    const p = this.player;
    const b = p.body;
    const from = b.pos.clone();
    const site = this.mending.siteAt(from.x);
    this.oops.push({ x: Math.round(from.x * 10) / 10, cause: 'fell' });
    p.mode = 'rescue';
    b.vel.set(0, 0, 0);
    this.audio.fx('rescue');
    const to = p.safe.clone();
    if (site) this.mending.standBack(site, to);
    // Something may have toppled over the safe place since.
    to.y = this.world.clearAbove(b, to.x, to.z, to.y);
    // The edge it catches on: the first ground on the way back.
    const dir = Math.sign(to.x - from.x) || -1;
    let edge = from.x;
    while (Math.abs(to.x - edge) > 0.05 && this.world.floorBelow(edge, from.z, 0.02, to.y + 0.1) < to.y - 0.1) edge += dir * 0.05;
    p.model.snag = { at: new THREE.Vector3(edge, to.y, from.z), dir };
    this.fx.burst('puff', p.model.snag.at, 5, 1.6);
    const game = this;
    this.run(
      (function* (): Script {
        // Stretches as far as it will go, pulls back, dips once more...
        const low = from.y - 0.7;
        const near = to.y - 0.7; // head and mittens over the edge
        for (let k = 0; k < 1; k += (yield) / 0.2) b.pos.y = from.y - Math.sin((k * Math.PI) / 2) * 0.7;
        for (let k = 0; k < 1; k += (yield) / 0.32) b.pos.y = low + (near - low) * smooth(k);
        for (let k = 0; k < 1; k += (yield) / 0.24) b.pos.y = near - Math.sin((k * Math.PI) / 2) * 0.8;
        // ...and boing! Straight up past the edge first, then over.
        game.audio.fx('boing');
        const start = near - 0.8;
        const top = to.y + 2.3;
        for (let k = 0; k < 1; k += (yield) / 0.92) {
          const s = smooth((k - 0.28) / 0.72);
          const y = k < 0.46 ? start + (top - start) * (1 - (1 - k / 0.46) ** 2) : top - (top - to.y) * ((k - 0.46) / 0.54) ** 2;
          b.pos.set(from.x + (to.x - from.x) * s, y, from.z + (to.z - from.z) * s);
          if (k > 0.36) p.model.snag = null;
        }
        p.model.snag = null;
        p.place(to.x, game.world.clearAbove(b, to.x, to.z, to.y) + 0.02, to.z);
        p.facing = site && to.x > site.x1 ? -Math.PI / 2 : Math.PI / 2;
        p.invuln = 1.2;
        p.mode = 'play';
        game.audio.fx('land', 0.3);
        game.fx.ring(b.pos, 8);
        if (site) game.mending.afterFall(site, to);
      })(),
    );
  }

  // --------------------------------------------------------------------- goal

  /** The zip is shut, the friend hugged and the thread wound up. */
  finish() {
    this.mode = 'win';
    this.hud.results(this);
    this.hud.show('win');
  }

  // --------------------------------------------------------------- simulation

  spawn(e: Entity) {
    this.entities.push(e);
    this.level.dynamic.add(e.root);
  }
  *enemies(): Generator<Enemy> {
    for (const e of this.entities) if (e instanceof Enemy && e.alive) yield e;
  }

  /** Player stick mapped to world axes: right on the stick is always right on screen. */
  moveAxis() {
    const { x, y } = this.input;
    const c = Math.cos(this.stage.yaw);
    const s = Math.sin(this.stage.yaw);
    return { wx: x * c + y * s, wz: x * s - y * c };
  }

  step(dt: number) {
    this.time += dt;
    for (const s of [...this.scripts]) {
      if (s.next(dt).done) this.scripts = this.scripts.filter((q) => q !== s);
    }
    if (this.mode !== 'play') return;
    const p = this.player;
    this.chimeT -= dt;
    p.update(dt, this);
    this.mending.update(dt);
    this.kitten.update(dt);
    this.zip?.update(dt);
    this.pocket.update();

    if (p.mode === 'play') {
      if (p.body.pos.y < -2.6) this.rescue();
    }
    if (p.mode === 'play' || p.mode === 'zip' || p.mode === 'climb') this.level.collect(this);

    // The world holds its breath while the hero is caught by the scarf or in mid-pocket.
    if (p.mode !== 'rescue' && p.mode !== 'pocket') {
      for (const e of this.entities) {
        if (e instanceof Enemy && !e.active) {
          const dx = e.body.pos.x - p.body.pos.x;
          if (dx < 16.5 && dx > -22 && Math.abs(e.body.pos.z - p.body.pos.z) < 40) e.active = true;
          else continue;
        }
        e.update(dt, this);
      }
      this.fight();
    }
    this.basket?.update(dt);
    if (this.entities.some((e) => !e.alive)) {
      this.entities = this.entities.filter((e) => {
        if (!e.alive) e.root.removeFromParent();
        return e.alive;
      });
    }
  }

  private fight() {
    const p = this.player;
    if (p.mode !== 'play') return;
    const b = p.body;
    for (const e of this.enemies()) {
      if (!e.active) continue;
      if (e.done) {
        if (e instanceof Mope) this.cushion(e);
        continue;
      }
      const falling = b.vel.y < -0.5;
      if (!overlap(b, e.body, falling ? 0.1 : -0.05)) continue;
      const dir = Math.sign(e.body.pos.x - b.pos.x) || 1;
      if (p.star > 0) {
        e.knock(this, dir);
        continue;
      }
      if (falling && b.pos.y > e.body.pos.y + e.body.height * 0.38) {
        e.stomp(this, b.pos.x, b.pos.z);
        p.spring(this.input);
        return;
      }
      if (e instanceof Yarnail && e.mode === 'ball') {
        e.kick(this, b.pos.x, b.pos.z);
        continue;
      }
      if (e.harmful()) this.bump(e);
    }
  }

  /** A mended Mope: bounce on top, and a hop up on to it from the side, so it is never in the way. */
  private cushion(e: Mope) {
    const p = this.player;
    const b = p.body;
    const c = e.body.pos;
    const reach = 0.52 + b.half;
    if (Math.abs(b.pos.x - c.x) > reach || Math.abs(b.pos.z - c.z) > reach) return;
    const up = b.pos.y - c.y;
    if (!b.grounded && b.vel.y < 0 && up > 0.12 && up < e.body.height + 0.12) {
      p.spring(this.input);
      e.boing(this);
    } else if (b.grounded && Math.abs(up) < 0.4 && e.age > 0.6) {
      p.spring(this.input, 10.5);
      e.boing(this);
    }
  }

  // ------------------------------------------------------------------- camera

  camTarget() {
    const p = this.player.body.pos;
    if (this.inPocket) {
      const wide = innerWidth / innerHeight > 1.25;
      return new THREE.Vector3(wide ? 9.2 : clamp(p.x, 4, 14), 2, 199.5);
    }
    return new THREE.Vector3(Math.min(p.x + this.look, LEVEL.end - 6), this.camY + 1.35 + this.lift, p.z * 0.4);
  }
  snapCamera() {
    this.look = 2;
    this.lift = this.view()[1];
    this.stage.focus.copy(this.camTarget());
  }
  /** How far back the camera stands and how high it looks, for the tall things in this stretch of the level. */
  private view(): [zoom: number, up: number] {
    const { x } = this.player.body.pos;
    const v = LEVEL.views?.find(([a, b]) => x > a && x < b);
    return v ? [v[2], v[3]] : [1, 0];
  }
  private moveCamera(dt: number) {
    const p = this.player;
    const b = p.body;
    const shot = this.basket?.shot;
    if (this.mode === 'title') this.stage.focus.set((innerWidth < innerHeight ? 4.6 : 9.5) + Math.sin(this.time * 0.12) * 1.2, 1.7, 0);
    else {
      this.toppleT -= dt;
      const peek = this.toppleT > 0 ? clamp(this.topple - b.pos.x - 3, 0, 4) : 0;
      this.look = damp(this.look, 1.7 + clamp(b.vel.x * 0.3, -2.2, 2.4) + this.kitten.peek + peek, 1.8, dt);
      // Follow height only when the hero lands or strays, so jumps feel weighty.
      this.lift = damp(this.lift, this.view()[1], 1.8, dt);
      const y = b.pos.y;
      let want = this.camY;
      if (b.grounded || p.mode === 'zip' || p.mode === 'climb') want = p.mode === 'zip' ? 0 : y;
      else if (y > this.camY + 3.6) want = y - 3.6;
      else if (y < this.camY) want = y;
      this.camY = damp(this.camY, Math.max(-0.6, want), b.grounded ? 4.2 : 6.5, dt);
      const f = this.stage.focus;
      const t = shot?.at ?? this.camTarget();
      if (shot) f.copy(t);
      f.x = damp(f.x, t.x, 7, dt);
      f.y = damp(f.y, t.y, 9, dt);
      f.z = damp(f.z, t.z, 5, dt);
    }
    this.stage.zoom = damp(this.stage.zoom, this.inPocket ? 1.12 : this.mode === 'title' ? 0.92 : shot ? shot.zoom : this.basket?.scene ? 0.7 : Math.max(this.view()[0], this.toppleT > 0 ? 1 + clamp((this.toppleH - 3) * 0.12, 0, 0.5) : 1), this.inPocket ? 5 : 2.2, dt);
    const c = (shot?.at ?? p.body.pos).clone();
    if (!shot) c.y += 0.6;
    this.stage.toScreen(c, this.stage.irisCentre);
    this.stage.irisCentre.set(clamp(this.stage.irisCentre.x, 0.1, 0.9), clamp(this.stage.irisCentre.y, 0.12, 0.88));
    this.stage.updateCamera(dt);
  }

  /** One rendered frame. */
  frame(dt: number) {
    this.input.poll();
    if (this.input.take('mute')) this.audio.toggleMute();
    if (this.input.take('camera')) this.toggleCamera();
    if (this.input.take('pause')) this.pause(this.mode === 'play');
    this.hud.navigate(this.input.navX, this.input.navY);
    if (this.input.take('back') && this.mode === 'paused') this.pause(false);
    if (this.input.take('confirm') && this.mode !== 'play') {
      this.hud.confirm();
      this.input.endFrame(); // the press that chose a menu item is not also a jump
    }

    if (this.mode !== 'paused') {
      this.acc = Math.min(this.acc + dt, 0.1);
      while (this.acc >= STEP) {
        this.step(STEP);
        this.acc -= STEP;
      }
    }
    // A press that no fixed step has seen yet survives to the next frame.
    if (dt >= STEP || this.mode !== 'play') this.input.endFrame();
    this.animate(this.mode === 'paused' ? 0 : dt);
    this.stage.render();
  }

  private animate(dt: number) {
    if (dt > 0) {
      const floor = this.player.animate(dt, this);
      const b = this.player.body;
      const s = this.shadow;
      const up = b.pos.y - floor;
      s.visible = Number.isFinite(floor) && ['play', 'zip', 'scene'].includes(this.player.mode);
      if (s.visible) {
        s.position.set(b.pos.x, floor + 0.025, b.pos.z);
        s.scale.setScalar((this.player.big ? 1.15 : 0.92) * (1 + Math.min(0.35, up * 0.07)));
        (s.material as THREE.MeshBasicMaterial).opacity = up < 0.05 ? 0.35 : 0.62;
      }
      const here = this.basket?.shot?.at.x ?? b.pos.x;
      for (const e of this.entities) if (Math.abs(e.body.pos.x - here) < 34) e.animate(dt, this);
      this.level.animate(this.time);
      this.pocket.animate(dt, this.stage.yaw);
      this.mending.animate(dt);
      this.kitten.animate(dt);
      this.kitten.seam.animate(dt);
      this.zip?.animate(dt);
      this.basket?.animate(dt);
      this.bubbleT -= dt;
      // Shows the hand button beside a purse or a biscuit, until it has been used once.
      if (!this.landed && this.player.mode === 'play') {
        const it = this.inReach();
        if (it instanceof Purse) this.tell('punch', 0.05);
        if (it instanceof Biscuit) this.tell('topple', 0.05);
        if (it instanceof Stack) this.tell('stack', 0.05);
      }
      this.bubble.sprite.position.set(b.pos.x, b.pos.y + (this.player.big ? 2.05 : 1.6), b.pos.z);
      this.bubble.update(dt, this.bubbleT > 0, this.time);
      this.fx.update(dt);
      this.moveCamera(dt);
      this.hud.update(dt, this);
    }
  }

  toggleCamera() {
    const iso = this.stage.yawTarget > 0.7;
    this.stage.yawTarget = iso ? THREE.MathUtils.degToRad(27) : Math.PI / 4;
    this.hud.banner(iso ? 'Side-on angle' : 'Isometric angle', '');
  }
}

