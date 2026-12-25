import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Game } from '../game';
import { makeBody } from '../core/physics';
import { clamp, damp, dampAngle } from '../core/math';
import { button, mesh } from '../art/geo';
import { C, fabric, plastic, thread } from '../art/materials';
import type { SnailDef } from '../level/current';
import { Entity } from './entity';
import { LooseButton } from './items';

/** A knitted cord wound into a snail shell: a spiral seen from either side. Radius about 1, standing in the plane of x and y. */
export const shellGeo = (() => {
  const parts: THREE.BufferGeometry[] = [];
  const turns = 2.55;
  for (const s of [-1, 1]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 80; i++) {
      const t = i / 80;
      const a = -t * turns * Math.PI * 2 + 0.5;
      const r = 0.07 + t * 0.71;
      pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, s * (0.44 - t * 0.27)));
    }
    parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 130, 0.185, 9));
  }
  // What is wound round: fills the middle, so nothing shows through.
  parts.push(new THREE.SphereGeometry(1, 26, 18).scale(0.86, 0.86, 0.42));
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))!;
})();

export type SnailPose = 'idle' | 'crawl' | 'look' | 'gasp' | 'sad' | 'tuck' | 'glad';

/** A small felt snail. It faces +z. With its shell it can hide; without one it can only try. */
export class SnailModel {
  root = new THREE.Group();
  pose: SnailPose = 'idle';
  yaw = 0;
  /** Where the shell sits. */
  shell: THREE.Mesh;
  private soft = new THREE.Group();
  private head = new THREE.Group();
  private stalks: THREE.Group[] = [];
  private smile: THREE.Mesh;
  private gasp: THREE.Mesh;
  private foot: THREE.Mesh;
  private turn = 0;
  private in = 0;
  private t = 0;
  private jig = 0;
  private body = new THREE.Group();

  constructor(color: string | null, seed = 0) {
    this.t = seed * 1.7;
    const skin = fabric('felt', '#bfe0b4', { repeat: [1.4, 0.7] });
    // A soft foot that tapers to a tail, a neck and a round head.
    const pts = [[0, -0.86], [0.06, -0.8], [0.16, -0.5], [0.235, -0.1], [0.24, 0.25], [0.2, 0.5], [0.1, 0.64], [0, 0.67]].map(([r, y]) => new THREE.Vector2(r, y));
    const lathe = new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(26).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), 22).rotateX(Math.PI / 2).scale(1, 0.62, 1);
    this.foot = mesh(lathe, skin, 0, 0.14);
    const frill = mesh(new THREE.TorusGeometry(0.42, 0.035, 6, 36).rotateX(Math.PI / 2).scale(0.55, 1, 1.45), fabric('felt', C.cream, { tile: 0.8 }), 0, 0.035, -0.04);
    this.head.position.set(0, 0.2, 0.46);
    const neck = mesh(new THREE.CapsuleGeometry(0.15, 0.3, 6, 14), skin, 0, 0.12, 0.03);
    neck.rotation.x = 0.25;
    this.head.add(neck, mesh(new THREE.SphereGeometry(0.215, 22, 16), skin, 0, 0.38, 0.1));
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(s * 0.1, 0.52, 0.1);
      g.add(mesh(new THREE.CapsuleGeometry(0.034, 0.22, 4, 8), skin, 0, 0.12));
      const eye = button(C.white, 0.105);
      eye.position.set(0, 0.29, 0.035);
      eye.rotation.x = Math.PI / 2;
      g.add(mesh(new THREE.SphereGeometry(0.088, 14, 10), skin, 0, 0.28), eye, mesh(new THREE.SphereGeometry(0.043, 10, 8), plastic(C.ink), 0, 0.29, 0.066));
      this.stalks.push(g);
      const cheek = mesh(new THREE.SphereGeometry(0.045, 10, 8).scale(1, 0.75, 0.4), fabric('felt', C.pink, { tile: 0.6 }), s * 0.135, 0.34, 0.255);
      cheek.rotation.y = s * 0.6;
      this.head.add(g, cheek);
    }
    this.smile = mesh(new THREE.TorusGeometry(0.062, 0.014, 6, 12, Math.PI).rotateZ(Math.PI), thread(C.ink), 0, 0.35, 0.312);
    this.gasp = mesh(new THREE.SphereGeometry(0.05, 12, 10).scale(1, 1.2, 0.35), fabric('felt', '#5b1f2c', { tile: 0.7 }), 0, 0.31, 0.3);
    this.head.add(this.smile, this.gasp);
    this.soft.add(this.foot, frill, this.head);
    this.shell = mesh(shellGeo, fabric('knit', color ?? C.mustard, { repeat: [5, 0.8] }));
    this.shell.scale.setScalar(SHELL);
    this.shell.visible = color !== null;
    // Sideways on, so that the spiral shows.
    this.shell.rotation.y = -Math.PI / 2;
    this.body.add(this.soft, this.shell);
    this.root.add(this.body);
  }

  snap(yaw: number) {
    this.yaw = this.turn = yaw;
  }
  /** One wriggle. */
  wriggle() {
    this.jig = 1;
  }

  update(dt: number) {
    this.t += dt;
    const { t } = this;
    this.jig = Math.max(0, this.jig - dt * 1.6);
    this.turn = dampAngle(this.turn, this.yaw, 7, dt);
    this.root.rotation.y = this.turn;
    this.in = damp(this.in, this.pose === 'tuck' ? 1 : 0, this.pose === 'tuck' ? 20 : 9, dt);
    const out = 1 - this.in;
    this.soft.scale.set(0.3 + out * 0.7, 0.3 + out * 0.7, Math.max(0.12, out));
    this.soft.visible = out > 0.08;
    let nod = 0, up = 1, spread = 0.28, bob = 0, stretch = 0, tilt = 0;
    switch (this.pose) {
      case 'crawl': stretch = Math.sin(t * 7) * 0.13; nod = 0.12; bob = Math.abs(Math.sin(t * 3.5)) * 0.03; break;
      case 'look': nod = -0.12 + Math.sin(t * 2.4) * 0.05; up = 1.15; spread = 0.4; break;
      case 'gasp': nod = -0.25; up = 1.45; spread = 0.12 + Math.sin(t * 30) * 0.03; bob = Math.abs(Math.sin(t * 12)) * 0.07; break;
      case 'sad': nod = 0.5 + Math.sin(t * 1.5) * 0.04; up = 0.8; spread = 1; break;
      case 'glad': tilt = Math.sin(t * 13) * 0.24; bob = Math.abs(Math.sin(t * 6.5)) * 0.22; up = 1.2; spread = 0.45 + Math.sin(t * 13) * 0.2; break;
      default: nod = Math.sin(t * 1.3) * 0.05; stretch = Math.sin(t * 1.9) * 0.02;
    }
    tilt += Math.sin(this.jig * 26) * 0.25 * this.jig;
    const k = Math.min(1, dt * 12);
    this.head.rotation.x += (nod - this.head.rotation.x) * k;
    this.head.rotation.z += (tilt * 0.8 - this.head.rotation.z) * k;
    this.foot.scale.z = 1 + stretch;
    this.head.position.z = 0.46 + stretch * 0.4;
    this.stalks.forEach((g, i) => {
      const s = i ? 1 : -1;
      g.rotation.z += (-s * (spread + Math.sin(t * 2.1 + i * 1.3) * 0.07) - g.rotation.z) * k;
      g.scale.y += (up - g.scale.y) * k;
    });
    this.body.rotation.z += (tilt - this.body.rotation.z) * k;
    this.body.position.y += (bob - this.body.position.y) * Math.min(1, dt * 22);
    const wow = this.pose === 'gasp' || this.pose === 'glad';
    this.gasp.visible = wow;
    this.smile.visible = !wow;
    // A sad mouth is a smile the other way up.
    this.smile.rotation.z = this.pose === 'sad' ? Math.PI : 0;
    this.smile.position.y = this.pose === 'sad' ? 0.3 : 0.35;
    this.shell.position.set(0, 0.15 + SHELL * 0.86 - this.in * 0.12, -0.16);
    this.shell.rotation.x = Math.sin(t * 7) * (this.pose === 'crawl' ? 0.04 : 0);
  }
}
/** Size of the shell on a snail's back, before the whole snail is scaled. */
export const SHELL = 0.46;

/**
 * One of the snails along the way. It watches the hero, and if anybody comes too near it pops
 * into its shell and peeps out again. That is just what the one without a shell cannot do.
 */
export class Snail extends Entity {
  body;
  reach = 0.4;
  private snail: SnailModel;
  private hide = 0;
  private paid = false;
  private y0: number;
  private t: number;
  private hung = new THREE.Group();

  constructor(private def: SnailDef, i: number) {
    super();
    const y = def.y ?? 0;
    this.y0 = y;
    this.t = i * 2.3;
    this.body = makeBody(def.wall ? def.x - 0.3 : def.x, y, def.z, 0.4, 0.8);
    this.snail = new SnailModel(def.color, i);
    this.snail.root.scale.setScalar(0.86);
    this.snail.snap(def.wall ? 0 : 0.5);
    this.hung.add(this.snail.root);
    // On a wall: its foot against it, its head up.
    if (def.wall) this.hung.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
    this.root.add(this.hung);
    this.root.position.set(def.x, y, def.z);
  }
  get spent() {
    return true;
  }
  /** A pat: it pops in, and a button pops out. */
  punch(game: Game) {
    this.hide = 0.9;
    this.snail.wriggle();
    game.audio.fx('pop');
    if (this.paid) return;
    this.paid = true;
    game.spawn(new LooseButton(this.body.pos.clone().setY(this.body.pos.y + 0.9), this.t, 0, true));
  }
  /** Everybody at home is glad. */
  glad = false;

  update(dt: number, game: Game) {
    this.t += dt;
    const { pos } = this.body;
    const h = game.player.body.pos;
    const ball = game.basket?.ball;
    const near = (p: THREE.Vector3, r: number) => Math.hypot(p.x - pos.x, p.z - pos.z) < r && Math.abs(p.y - pos.y) < 1.2;
    const scared = !this.def.wall && (near(h, 0.85) || (!!ball && ball.mode !== 'away' && near(ball.body.pos, ball.r + 0.6)));
    if (scared) {
      if (this.hide <= 0) game.audio.fx('pop');
      this.hide = 0.7;
    }
    this.hide -= dt;
    // Up and down the wall, taking its time.
    if (this.def.wall) pos.y = this.y0 + Math.sin(this.t * 0.35) * 1.1;
  }

  animate(dt: number, game: Game) {
    const { pos } = this.body;
    this.root.position.set(this.def.x, pos.y, pos.z);
    const h = game.player.body.pos;
    const d = Math.hypot(h.x - pos.x, h.z - pos.z);
    const s = this.snail;
    if (this.hide > 0) s.pose = 'tuck';
    else if (this.glad) s.pose = 'glad';
    else if (this.def.wall) {
      s.pose = 'crawl';
      s.yaw = Math.cos(this.t * 0.35) > 0 ? 0 : Math.PI;
    } else {
      s.pose = d < 7 ? 'look' : 'idle';
      // Follows the hero with its eyes, but keeps its face where the camera can see it.
      const camera = -game.stage.yaw;
      const to = Math.atan2(h.x - pos.x, h.z - pos.z);
      const off = Math.atan2(Math.sin(to - camera), Math.cos(to - camera));
      s.yaw = camera + clamp(d < 7 ? off : 0.7, -1.1, 1.1);
    }
    s.update(dt);
  }
}
