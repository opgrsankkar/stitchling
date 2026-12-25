import * as THREE from 'three';
import type { Game } from '../game';
import type { Solid } from '../core/physics';
import { clamp, damp, smooth } from '../core/math';
import { button, cutout, mesh, softBox, yarnBallGeo } from '../art/geo';
import { C, fabric, metal, plastic, thread } from '../art/materials';
import { Bubble } from '../art/pictures';
import { Friend } from '../entities/friend';
import { HALF, LEVEL } from './current';
import { gloom } from './pits';

const { x0, x1, near, far, start } = LEVEL.zip ?? { x0: 0, x1: 0, near: 0, far: 0, start: 0 };
const MID = (near + far) / 2;
/** Where the hero runs while holding the pull. */
const LANE = near + 0.75;
const LAST = x1 - 0.25;
const SPEED = 6.2;
/** How far ahead of the slider the cloth starts to come together. */
const TAPER = 2.6;
const PITCH = 0.36;

/**
 * The last big rip, with a friend stranded on the far side. The hero grabs the
 * pull and the child does the running: any push that is roughly forwards moves it
 * along. It cannot be failed. Stopping, letting go and coming back are all fine.
 */
export class Zip {
  root = new THREE.Group();
  /** Position of the slider along the path. */
  at = start;
  held = false;
  done = false;
  friend = new Friend(LEVEL.friend === 'snail' ? undefined : LEVEL.friend);
  private speed = 0;
  private grab = 0;
  private from = new THREE.Vector3();
  private hop = 0;
  private hopV = 0;
  private back = 0;
  private rest = 0;
  private tooth = 0;
  private drawn = -1;
  private flaps: { side: number; cloth: THREE.BufferGeometry; tape: THREE.BufferGeometry }[] = [];
  private teeth: THREE.InstancedMesh;
  private floor: Solid;
  private wall: Solid;
  private slider = new THREE.Group();
  private pull = new THREE.Group();
  private bubble = new Bubble('zip', 2.5);
  private tailEnd: THREE.Mesh;
  private ball: THREE.Mesh;
  /** 0 = the loose thread lies there, 1 = wound up. */
  private wound = 0;
  private hands = 0;

  constructor(private game: Game) {
    // Behind the slider the seam is floor like any other. Ahead of it, the hero can never step in.
    this.floor = game.world.box(x0, x1, -1, 0, far, near, 'ground');
    this.wall = game.world.box(x0, x1, -30, 60, -HALF, near, 'wall');

    for (const side of [1, -1]) {
      const cloth = grid(SEG, 2);
      const tape = grid(SEG, 1);
      const a = mesh(cloth, fabric('felt', side > 0 ? '#a3d1c0' : '#93c9cc', { tile: 3, side: THREE.DoubleSide }));
      const b = mesh(tape, fabric('rib', C.cream, { repeat: [0.8, 0.8], side: THREE.DoubleSide }));
      a.frustumCulled = b.frustumCulled = false;
      this.flaps.push({ side, cloth, tape });
      this.root.add(a, b);
    }
    const n = Math.floor((x1 - x0) / PITCH);
    this.teeth = new THREE.InstancedMesh(softBox(0.2, 0.17, 0.34, 0.05, 2), plastic(C.mustard, 0.35), n * 2);
    this.teeth.castShadow = this.teeth.receiveShadow = true;
    this.teeth.frustumCulled = false;
    this.root.add(this.teeth);

    // Darkness down the far wall, and across the end.
    const wall = gloom(0, 0, x1 - x0, -0.12, 4.6);
    wall.rotation.y = -Math.PI / 2;
    wall.position.set(x1, 0, far + 0.03);
    this.root.add(wall, gloom(x1 - 0.02, far, near, 0, 4));
    const strand = new THREE.CapsuleGeometry(0.028, 0.6, 3, 6);
    for (let x = x0 + 0.6; x < x1 - 0.4; x += 0.43) {
      const k = Math.abs(Math.sin(x * 12.9)) * 0.8 + 0.5;
      const s = mesh(strand, thread([C.coral, C.cream, C.butter][Math.floor(x * 7) % 3]), x, -0.12 - k * 0.42, far + 0.1);
      s.scale.y = k;
      s.rotation.x = Math.sin(x * 5) * 0.12;
      this.root.add(s);
    }

    this.buildSlider();
    this.root.add(this.slider, this.friend.root, this.bubble.sprite);

    // The end of the loose thread, lying where the hero will finish.
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      pts.push(new THREE.Vector3(x1 + 0.7 + t * 5.6, 0.06 + (i % 14 > 10 ? 0.05 : 0), 1.5 + Math.sin(t * 9) * 0.9 - t * 1.6 + Math.sin(t * 26) * 0.24));
    }
    this.tailEnd = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 200, 0.062, 7), thread(C.tail));
    this.ball = mesh(yarnBallGeo(24, 5), thread(C.tail));
    this.root.add(this.tailEnd, this.ball);
    game.level.live.add(this.root);
  }

  private buildSlider() {
    const s = this.slider;
    const teal = plastic(C.teal, 0.3);
    s.add(mesh(softBox(1.35, 0.3, 1.25, 0.14, 4), teal, 0, 0.13));
    s.add(mesh(softBox(0.9, 0.2, 0.7, 0.1, 3), plastic('#37b3b0', 0.3), -0.05, 0.34));
    const arch = mesh(new THREE.TorusGeometry(0.3, 0.085, 10, 22, Math.PI), metal, 0, 0.38);
    s.add(arch);
    const ring = mesh(new THREE.TorusGeometry(0.2, 0.06, 10, 22).rotateY(Math.PI / 2), metal, 0, 0.62, 0.17);
    s.add(ring);
    // The pull tab reaches across to the hero's side.
    const t = new THREE.Shape();
    const w = 0.36;
    const l = 1.35;
    t.moveTo(-w * 0.62, 0); t.lineTo(w * 0.62, 0); t.lineTo(w, l - w); t.absarc(0, l - w, w, 0, Math.PI, false); t.closePath();
    const tab = mesh(cutout(t, 0.09, 0.05).rotateX(Math.PI / 2), fabric('felt', C.coral, { tile: 1 }));
    const heart = button(C.butter, 0.2, C.berry);
    heart.position.set(0, 0.12, l - w);
    this.pull.add(tab, heart);
    this.pull.position.set(0, 0.62, 0.26);
    s.add(this.pull);
  }

  reset() {
    this.at = start;
    this.held = this.done = false;
    this.speed = this.grab = this.hop = this.hopV = this.back = this.rest = this.tooth = this.wound = this.hands = 0;
    this.drawn = -1;
    this.friend.root.position.set(x0 + 1.4, 0, FAR_LANE);
    this.friend.root.rotation.set(0, 0, 0);
    this.friend.snap(-Math.PI / 4);
    this.friend.pose = 'wave';
    this.ball.visible = false;
    this.slider.position.set(this.at, 0, MID);
    this.redraw();
  }

  release() {
    this.held = false;
    this.speed = this.grab = 0;
    this.rest = 0.5;
  }

  update(dt: number) {
    if (this.done || this.game.inPocket) return;
    const p = this.game.player;
    const b = p.body;
    this.rest = Math.max(0, this.rest - dt);
    if (this.drawn !== this.at) this.redraw();
    if (!this.held) {
      // Reaching the pull is enough, wherever the hero is across the path or in the air.
      if (p.mode !== 'play' || this.rest > 0 || b.pos.x < this.at - 0.55) return;
      this.held = true;
      this.grab = 0.001;
      this.from.copy(b.pos);
      this.speed = Math.max(0, b.vel.x) * 0.5;
      this.hop = this.hopV = 0;
      p.mode = 'zip';
      this.game.audio.fx('kick');
      this.game.fx.burst('spark', new THREE.Vector3(this.at, 0.8, LANE - 0.3), 12, 4);
    }
    if (p.mode !== 'zip') return;

    const { wx, wz } = this.game.moveAxis();
    const mag = Math.hypot(wx, wz);
    const ahead = mag > 0.15 ? wx / mag : 0;
    // Full speed for anything within 50 degrees of straight ahead.
    const want = this.grab < 1 ? 0 : SPEED * clamp(ahead * 1.6, 0, 1) * Math.min(1, mag * 1.25);
    this.speed = damp(this.speed, want, want > this.speed ? 7 : 11, dt);
    if (!want && this.speed < 0.05) this.speed = 0;
    this.at = Math.min(LAST, this.at + this.speed * dt);

    // A jump is a happy little hop; the hands stay on the pull.
    if (this.game.input.take('jump') && this.hop <= 0) {
      this.hopV = 6.5;
      this.game.audio.fx('jump');
    }
    this.game.input.take('use');
    if (this.hopV || this.hop > 0) {
      this.hopV -= 34 * dt;
      this.hop = Math.max(0, this.hop + this.hopV * dt);
      if (this.hop === 0) this.hopV = 0;
    }

    const to = new THREE.Vector3(this.at - 0.12, this.hop, LANE);
    if (this.grab < 1) {
      this.grab = Math.min(1, this.grab + dt / (0.28 + this.from.y * 0.05));
      const k = smooth(this.grab);
      b.pos.lerpVectors(this.from, to, k);
      b.pos.y += Math.sin(k * Math.PI) * 0.35;
    } else b.pos.copy(to);
    b.vel.set(this.speed, this.hopV, 0);
    b.grounded = this.hop <= 0.01 && this.grab >= 1;
    p.facing = Math.PI / 2;
    p.safe.set(b.pos.x, 0, LANE);

    if (this.at > this.tooth + PITCH * 0.8) {
      this.tooth = this.at;
      this.game.audio.fx('zip', (this.at - start) / (LAST - start));
      if (Math.random() < 0.4) this.game.fx.burst('spark', new THREE.Vector3(this.at - 0.4, 0.3, MID), 1, 2);
    }

    // Pulling firmly backwards lets go.
    this.back = ahead < -0.55 && this.grab >= 1 ? this.back + dt : 0;
    if (this.back > 0.3) {
      this.back = 0;
      this.release();
      b.pos.set(this.at - 0.7, 0.01, LANE);
      p.mode = 'play';
    }
    if (this.at >= LAST - 0.01) this.finish();
  }

  /** The rip is shut: a hug, the thread wound into a ball, and a tail waving goodbye. */
  private finish() {
    this.done = true;
    this.held = false;
    this.redraw();
    const g = this.game;
    const p = g.player;
    const b = p.body;
    const f = this.friend;
    const camera = () => -g.stage.yaw;
    p.mode = 'scene';
    p.act = 'cheer';
    p.star = 0;
    b.vel.set(0, 0, 0);
    b.pos.y = 0;
    b.grounded = true;
    g.audio.play('none');
    g.audio.fx('zipped');
    g.stage.shake(0.4);
    g.fx.confetti(new THREE.Vector3(x1 - 0.5, 1, MID));
    const zip = this;
    g.run(
      (function* () {
        f.pose = 'cheer';
        f.yaw = p.facing = camera();
        yield* g.wait(0.75);
        // Over the mended seam and into a hug.
        const from = f.root.position.clone();
        const to = new THREE.Vector3(b.pos.x + 0.78, 0, b.pos.z - 0.1);
        f.pose = 'run';
        f.yaw = Math.atan2(to.x - from.x, to.z - from.z);
        p.act = 'idle';
        p.facing = Math.PI / 2;
        for (let k = 0; k < 1; k += (yield) / 0.62) f.root.position.lerpVectors(from, to, k);
        f.pose = p.act = 'hug';
        f.yaw = -Math.PI / 2;
        g.audio.fx('hug');
        for (let i = 0; i < 4; i++) {
          g.fx.hearts(new THREE.Vector3(b.pos.x + 0.4, 1.4, b.pos.z), 4);
          yield* g.wait(0.36);
        }
        // Wind the loose thread into the first small ball.
        f.pose = 'idle';
        f.root.position.x += 0.35;
        f.yaw = -0.9;
        p.act = 'wind';
        p.facing = 0.55;
        zip.ball.visible = true;
        let tick = 0;
        for (let k = 0; k < 1; k += (yield) / 2.1) {
          zip.wound = k;
          if (k * 14 > tick) g.audio.fx('knit', tick++);
        }
        zip.wound = 1;
        p.act = 'hold';
        f.pose = 'cheer';
        p.facing = f.yaw = camera();
        g.audio.fx('win');
        for (let i = 0; i < 3; i++) {
          g.fx.confetti(new THREE.Vector3(b.pos.x + i - 1, 2.4, b.pos.z - 1));
          for (let k = 0; k < 1; k += (yield) / 0.5) g.kitten.wave(smooth((i + k) / 1.4));
        }
        g.audio.fx('mew');
        yield* g.wait(1.1);
        for (let k = 0; k < 1; k += (yield) / 0.6) g.kitten.wave(1 - smooth(k));
        g.closeIris();
        yield* g.wait(0.9);
        g.finish();
      })(),
    );
  }

  /** 1 = shut, 0 = wide open. */
  private shut(x: number) {
    const ends = Math.max(smooth((x0 + 1.2 - x) / 1.2), smooth((x - (x1 - 1.6)) / 1.6));
    return Math.max(ends, x <= this.at ? 1 : 1 - smooth((x - this.at) / TAPER));
  }

  private redraw() {
    this.drawn = this.at;
    this.floor.x1 = this.wall.x0 = this.done ? x1 : this.at;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    const n = this.teeth.count / 2;
    for (const [f, { side, cloth, tape }] of this.flaps.entries()) {
      const lip = side > 0 ? near : far;
      const edge = (x: number) => lip + (MID + side * 0.05 - lip) * this.shut(x);
      const cp = cloth.attributes.position;
      const cu = cloth.attributes.uv;
      const tp = tape.attributes.position;
      const tu = tape.attributes.uv;
      for (let i = 0; i <= SEG; i++) {
        const x = x0 + ((x1 - x0) * i) / SEG;
        const e = edge(x);
        // Tucked under the quilt's rounded edge at one side, running to the zip at the other.
        const rows: [number, number][] = [[lip + side * 0.28, -0.13], [lip + side * 0.02, -0.035], [e, -0.012]];
        // Both ends reach in under the rounded edges of the quilts next door.
        const cx = i === 0 ? x - 0.3 : i === SEG ? x + 0.3 : x;
        rows.forEach(([z, y], r) => {
          const j = i * 3 + r;
          cp.setXYZ(j, cx, y, z);
          cu.setXY(j, x, -z);
        });
        for (const r of [0, 1]) {
          tp.setXYZ(i * 2 + r, x, 0.03 + r * 0.012, e + side * (r ? 0 : 0.34));
          tu.setXY(i * 2 + r, r * 0.4, x);
        }
      }
      for (const g of [cloth, tape]) {
        for (const a of ['position', 'uv']) g.attributes[a].needsUpdate = true;
        g.computeVertexNormals();
      }
      for (let i = 0; i < n; i++) {
        const x = x0 + (i + 0.5 + (side > 0 ? 0 : 0.5)) * PITCH;
        const slope = (edge(x + 0.05) - edge(x - 0.05)) / 0.1;
        q.setFromAxisAngle(up, -Math.atan(slope));
        m.compose(new THREE.Vector3(x, 0.08, edge(x) + side * 0.05), q, one);
        this.teeth.setMatrixAt(f * n + i, m);
      }
    }
    this.teeth.instanceMatrix.needsUpdate = true;
  }

  animate(dt: number) {
    const g = this.game;
    const p = g.player;
    const b = p.body;
    if (Math.abs(b.pos.x - this.at) > 36 && !this.done) return;

    this.slider.position.set(this.at, 0, MID);
    const t = g.time;
    // Waiting: the tab bobs to say "me!". Held: it lifts into the hero's hands.
    this.hands = damp(this.hands, this.held && this.grab > 0.6 ? 1 : 0, 14, dt);
    const idle = this.done ? 0 : 1 - this.hands;
    this.pull.rotation.x = -0.12 * this.hands + idle * (-0.28 + Math.sin(t * 5) * 0.2) + (this.done ? 0.32 : 0);
    this.pull.rotation.y = this.hands * 0.1;
    this.pull.scale.setScalar(1 + idle * Math.max(0, Math.sin(t * 5)) * 0.08);
    if (idle > 0.5 && Math.random() < dt * 3) g.fx.burst('spark', new THREE.Vector3(this.at, 0.9, MID + 1), 1, 1.6);
    const close = b.pos.x > this.at - 13 && b.pos.x < this.at + 2;
    this.bubble.sprite.position.set(this.at, 1.75, MID + 0.3);
    this.bubble.update(dt, !this.held && !this.done && close, t);

    const f = this.friend;
    if (!this.done) {
      // Keeps pace on the far side, a step ahead, and waves whenever things stop.
      const goal = this.held || b.pos.x > this.at - 1 ? this.at + 0.9 : x0 + 1.4;
      const pos = f.root.position;
      const gap = goal - pos.x;
      const step = clamp(gap * 7, -7.5, 7.5) * dt;
      pos.x += step;
      const moving = Math.abs(gap) > 0.12;
      f.pose = moving ? 'run' : 'wave';
      f.yaw = moving ? (gap > 0 ? Math.PI / 2 - 0.35 : -Math.PI / 2 + 0.35) : -g.stage.yaw * 0.7;
    }
    f.update(dt);

    if (this.ball.visible) {
      const s = 0.07 + 0.2 * smooth(this.wound);
      this.ball.scale.setScalar(s);
      const hold = p.act === 'hold' ? 1 : 0;
      const big = p.big ? 1.36 : 1;
      const y = damp(this.ball.position.y, (hold ? 1.72 : 0.62) * big, this.wound < 0.05 ? 99 : 9, dt);
      const reach = hold ? 0 : 0.42 * big;
      this.ball.position.set(b.pos.x + Math.sin(p.facing) * reach, y, b.pos.z + Math.cos(p.facing) * reach);
      if (!hold) this.ball.rotation.set(this.ball.rotation.x + dt * 9, this.ball.rotation.y + dt * 5, 0);
    }
    const all = (this.tailEnd.geometry.index as THREE.BufferAttribute).count;
    this.tailEnd.geometry.setDrawRange(0, Math.floor((all * (1 - this.wound)) / 6) * 6);
    this.tailEnd.visible = this.wound < 1;
  }
}
const FAR_LANE = far - 0.72;
const SEG = 160;

/** Flat grid of (n+1) x (m+1) vertices, facing up once positions are filled in. */
function grid(n: number, m: number) {
  const g = new THREE.BufferGeometry();
  const count = (n + 1) * (m + 1);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  const idx: number[] = [];
  for (let i = 0; i < n; i++)
    for (let k = 0; k < m; k++) {
      const a = i * (m + 1) + k;
      idx.push(a, a + 1, a + m + 1, a + 1, a + m + 2, a + m + 1);
    }
  g.setIndex(idx);
  return g;
}
