import * as THREE from 'three';
import type { Game } from '../game';
import type { Solid } from '../core/physics';
import { makeBody } from '../core/physics';
import { clamp, damp, smooth } from '../core/math';
import { button, mesh, softBox, Stitcher } from '../art/geo';
import { C, fabric, metal } from '../art/materials';
import { LEVEL } from '../level/current';
import { Entity } from './entity';
import { Strand } from './trail';
import { FLIGHT, type Yarn } from './yarn';

/** How far from the wall the hero hangs, how fast they climb, and how far one press of jump takes them. */
const HANG = 0.46;
const CLIMB = 3.3;
const HOP = 1;
/** How far to either side of the thread the hero can catch hold of it. */
const GRAB = 0.95;
/** Seconds between the button going down and the pad going up. */
const WIND = 0.4;

/**
 * A springy pad for the ball, and a big button that sets it off. Jump on the button while the
 * ball is on the pad, and the ball flies up over the edge. Its thread hangs down behind it, and
 * to somebody as small as the hero a thread is a rope. Without the ball the pad only goes boing.
 */
export class Launcher extends Entity {
  /** The button. */
  body;
  /** Out of the way: the thread is hanging. */
  hanging = false;
  /** Used by the playtest: how often the button has been pressed. */
  presses = 0;
  private def = LEVEL.shell!.launch;
  private solids: Solid[];
  private cap: THREE.Group;
  private pad = new THREE.Group();
  private lid = new THREE.Group();
  private coil: THREE.Mesh;
  private lights: THREE.Mesh[] = [];
  private rope: Strand;
  private down = 0;
  private fire = -1;
  private flying = -1;
  private jump = 0;
  private jumpV = 0;
  private rest = 0;
  private hop = 0;
  /** Seconds into getting over the edge; -1 while still climbing. */
  private over = -1;
  private flash = 0;

  constructor(game: Game, private ball: Yarn) {
    super();
    const [x, z] = this.def.button;
    this.body = makeBody(x, 0, z, 0.55, 0.5);
    this.solids = [game.world.box(x - 0.6, x + 0.6, 0, 0.5, z - 0.6, z + 0.6, 'prop', this)];
    // The button: a fat coral one on a cushion.
    const base = mesh(softBox(1.5, 0.34, 1.5, 0.15, 4), fabric('felt', C.teal, { tile: 1.6, pattern: 'dots', ink: 1.3 }), x, 0.17, z);
    this.cap = button(C.coral, 0.58, C.white);
    this.cap.position.set(x, 0.46, z);
    this.root.add(base, this.cap);

    // The pad: a round cushion on a big spring, with a ring the size of the ball.
    const [px, pz] = this.def.pad;
    this.pad.position.set(px, 0, pz);
    // Round, and a small step up.
    for (const [w, d] of [[1.35, 0.7], [0.7, 1.35]]) {
      const s = game.world.box(px - w, px + w, 0, 0.3, pz - d, pz + d, 'prop');
      s.soft = true;
      this.solids.push(s);
    }
    const top = mesh(new THREE.CylinderGeometry(1.42, 1.5, 0.2, 40), fabric('felt', C.coral, { tile: 1.5 }), 0, 0.2);
    const ring = mesh(new THREE.TorusGeometry(1.42, 0.14, 12, 44).rotateX(Math.PI / 2), fabric('rib', C.cream, { repeat: [10, 0.6] }), 0, 0.25);
    const dish = mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.03, 40), fabric('felt', C.butter, { tile: 1.5 }), 0, 0.31);
    const eye = mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.03, 32), fabric('felt', C.coral, { tile: 1.5 }), 0, 0.33);
    this.lid.add(top, ring, dish, eye);
    this.coil = mesh(coilGeo, metal);
    this.pad.add(this.lid, this.coil);
    this.root.add(this.pad);

    // A line of buttons from one to the other lights up, to show that they belong together.
    const a = new THREE.Vector3(x + 0.8, 0.02, z);
    const b = new THREE.Vector3(px - 1.3, 0.02, pz - 0.7);
    const n = 7;
    for (let i = 0; i < n; i++) {
      const dot = mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 16), new THREE.MeshStandardMaterial({ color: C.butter, emissive: new THREE.Color(C.mustard), emissiveIntensity: 0, roughness: 0.6 }), 0, 0.03);
      dot.position.lerpVectors(a, b, (i + 0.5) / n).setY(0.03);
      this.lights.push(dot);
      this.root.add(dot);
    }
    const st = new Stitcher();
    st.line(C.berry, a, b, new THREE.Vector3(0, 1, 0), 0.2, 0.16, 0.04);
    st.build(this.root);

    this.rope = new Strand(90, 0.1, ball.color);
    this.root.add(this.rope.mesh);
  }
  /** Somebody jumped on the button. */
  land(game: Game) {
    this.down = 1;
    this.presses++;
    if (this.fire >= 0 || this.flying >= 0) return true;
    game.audio.fx('click');
    this.flash = 1;
    this.fire = 0;
    return true;
  }

  update(dt: number, game: Game) {
    this.rest = Math.max(0, this.rest - dt);
    this.down = Math.max(0, this.down - dt * 3);
    this.flash = Math.max(0, this.flash - dt * 1.4);
    // The pad's own spring.
    this.jumpV += (-this.jump * 200 - this.jumpV * 9) * dt;
    this.jump += this.jumpV * dt;
    const { ball } = this;
    if (this.fire >= 0) {
      this.fire += dt;
      if (this.fire >= WIND) {
        this.fire = -1;
        this.jumpV = 22;
        game.audio.fx('boing');
        const [x, z] = this.def.pad;
        game.fx.ring(new THREE.Vector3(x, 0.2, z), 10);
        if (ball.mode === 'pad') {
          this.flying = 0;
          this.rope.clear(ball.color);
          ball.launch();
          game.audio.fx('whoosh');
          game.stage.shake(0.3);
          game.toppling(this.def.face + 4, 7.5);
        } else if (!ball.thrown) game.tell('launch', 3);
      }
    }
    if (this.flying >= 0) {
      this.flying += dt;
      this.uncoil();
      if (this.flying >= FLIGHT) {
        this.flying = -1;
        this.hanging = true;
        this.hang();
        game.audio.fx('check');
      }
    }
    if (this.hanging) this.climb(dt, game);
  }

  // ------------------------------------------------------------------- the thread

  /** While the ball is in the air, the thread runs up after it. */
  private uncoil() {
    const [x, z] = this.def.pad;
    const to = this.ball.body.pos;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      pts.push(new THREE.Vector3(x + (to.x - x) * t, 0.3 + (to.y + this.ball.r - 0.3) * t ** 0.8 - Math.sin(t * Math.PI) * 0.9, z + (to.z - z) * t + Math.sin(t * 14 + this.flying * 20) * 0.12 * (1 - t)));
    }
    this.rope.set(pts.map((p) => p.setY(Math.max(0.1, p.y))));
  }
  /** From the pad, along the floor, up the wall, over the edge and on to where the ball came down. */
  private hang() {
    const { pad: [x, z], face, top, land } = this.def;
    const at = face - 0.14;
    const list: [number, number, number][] = [
      [x, 0.34, z], [x + 1, 0.3, z + 0.1], [x + 1.75, 0.1, z + 0.3], [x + 2.5, 0.09, z + 0.75], [at - 0.62, 0.09, z + 0.5], [at - 0.2, 0.12, z + 0.06],
      [at, 0.55, z], [at, 1.6, z + 0.03], [at, 2.8, z - 0.02], [at, 4, z + 0.02], [at, top - 0.5, z], [at + 0.02, top + 0.02, z],
      [face + 0.22, top + 0.14, z], [face + 1.1, top + 0.09, z + 0.1], [face + 2.6, top + 0.09, z + 0.35], [face + 4, top + 0.09, z - 0.3], [land[0], top + 0.09, land[1]],
    ];
    this.rope.set(new THREE.CatmullRomCurve3(list.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.35).getPoints(88));
  }

  /** Hold up, or towards the wall, to go up. That is all there is to it. */
  private climb(dt: number, game: Game) {
    const { face, top, pad: [, z] } = this.def;
    const p = game.player;
    const b = p.body;
    const { wx } = game.moveAxis();
    const { y } = game.input;
    // Up on the stick goes up, and so does heading into the wall. Away from it goes down.
    const want = clamp(Math.max(y, wx) > 0.2 ? Math.max(y, wx) * 1.3 : Math.min(y, wx) < -0.3 ? Math.min(y, wx) * 1.3 : 0, -1, 1);
    if (p.mode === 'play') {
      const near = b.pos.x > face - 1.15 && b.pos.x < face && Math.abs(b.pos.z - z) < GRAB;
      if (!near || this.rest > 0 || want <= 0 || b.pos.y > top - 0.6) return;
      p.mode = 'climb';
      p.facing = Math.PI / 2;
      b.vel.set(0, 0, 0);
      this.hop = 0;
      this.over = -1;
      game.audio.fx('pluck');
      return;
    }
    if (p.mode !== 'climb') return;
    const input = game.input;
    input.take('use');
    if (this.over >= 0) {
      // Over the edge.
      this.over += dt / 0.36;
      const k = Math.min(1, this.over);
      b.pos.set(face - HANG + (HANG + 0.95) * smooth((k - 0.3) / 0.7), top - 0.55 + 0.55 * smooth(k / 0.6) + Math.sin(k * Math.PI) * 0.45, b.pos.z);
      if (k < 1) return;
      p.place(b.pos.x, game.world.clearAbove(b, b.pos.x, b.pos.z, top) + 0.01, b.pos.z);
      p.mode = 'play';
      p.safe.copy(b.pos);
      game.audio.fx('land', 0.2);
      return;
    }
    if (input.take('jump')) {
      this.hop = Math.min(1.4, this.hop + HOP);
      game.audio.fx('jump');
    }
    const step = Math.min(this.hop, 9 * dt);
    this.hop -= step;
    const v = want * CLIMB * dt + step;
    b.pos.x = damp(b.pos.x, face - HANG, 16, dt);
    b.pos.z = damp(b.pos.z, z, 16, dt);
    b.pos.y += v;
    b.vel.set(0, 0, 0);
    p.climbed += v;
    if (b.pos.y >= top - 0.55) {
      b.pos.y = top - 0.55;
      this.over = 0;
      return;
    }
    if (b.pos.y <= 0) {
      p.place(b.pos.x, 0.01, b.pos.z);
      p.mode = 'play';
      this.rest = 0.35;
    }
  }
  /** Near enough to the hanging thread to be shown what it is for. */
  near(p: THREE.Vector3) {
    return this.hanging && this.def.face - p.x < 3.5 && p.x < this.def.face && p.y < 1;
  }

  animate(dt: number, game: Game) {
    const armed = this.ball.mode === 'pad' && this.fire < 0;
    const t = game.time;
    const beat = armed ? Math.max(0, Math.sin(t * 5)) ** 3 : 0;
    const press = smooth(this.down);
    this.cap.position.y = damp(this.cap.position.y, 0.46 + beat * 0.12 - press * 0.16, 30, dt);
    this.cap.scale.setScalar(0.58 * (1 + beat * 0.09));
    // Ready: the row of buttons runs from the big one to the pad.
    this.lights.forEach((l, i) => {
      const run = armed ? Math.max(0, Math.sin(t * 6 - i * 0.8)) : this.flash > 0 ? Math.max(0, 1 - Math.abs((1 - this.flash) * 9 - i) * 0.7) : 0;
      (l.material as THREE.MeshStandardMaterial).emissiveIntensity = run * 1.6;
      l.scale.setScalar(1 + run * 0.35);
    });
    // It squats before it springs.
    const squat = this.fire >= 0 ? -0.1 * smooth(this.fire / WIND) : 0;
    const up = clamp(this.jump * 0.55, -0.12, 0.9) + squat;
    this.lid.position.y = up;
    this.coil.scale.set(1, Math.max(0.05, 0.16 + up), 1);
  }

  dispose(game: Game) {
    for (const s of this.solids) game.world.remove(s);
  }
}

/** A spring one unit high. */
const coilGeo = (() => {
  const pts = Array.from({ length: 90 }, (_, i) => new THREE.Vector3(Math.cos(i * 0.28) * 0.85, i / 89, Math.sin(i * 0.28) * 0.85));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 180, 0.07, 7);
})();
