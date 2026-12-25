import * as THREE from 'three';
import { damp, dampAngle } from '../core/math';
import { button, mesh } from '../art/geo';
import { C, fabric, thread } from '../art/materials';

/** The snail is made in `snail.ts`. */
export type FriendKind = 'rabbit' | 'mouse' | 'snail';
export type FriendPose = 'idle' | 'wave' | 'run' | 'fly' | 'hug' | 'cheer';

/**
 * A friend sewn from felt: a floppy-eared yellow rabbit, or a round-eared mouse.
 * PLACEHOLDERS: the real cast has not been designed yet; swap these models when it is.
 */
export class Friend {
  root = new THREE.Group();
  pose: FriendPose = 'idle';
  yaw = 0;
  private t = 0;
  private turn = 0;
  private body = new THREE.Group();
  private head = new THREE.Group();
  private arms: THREE.Group[] = [];
  private legs: THREE.Group[] = [];
  private ears: THREE.Group[] = [];
  private floppy = 1;

  constructor(kind: FriendKind = 'rabbit') {
    const mouse = kind === 'mouse';
    if (mouse) this.floppy = 0.35;
    const skin = fabric('felt', mouse ? '#b7a3b8' : C.butter, { repeat: [1.6, 0.8] });
    const pts = [[0, 0], [0.2, 0.015], [0.3, 0.1], [0.3, 0.24], [0.22, 0.42], [0.13, 0.5], [0, 0.52]].map(([x, y]) => new THREE.Vector2(x, y));
    const torso = mesh(new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(20).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), 26), skin, 0, 0.16);
    const tum = mesh(new THREE.SphereGeometry(0.2, 18, 12).scale(1, 1.15, 0.4), fabric('felt', C.white, { repeat: [1, 1] }), 0, 0.38, 0.215);
    const tail = mesh(new THREE.SphereGeometry(0.11, 12, 10), fabric('plush', C.white, { repeat: [1, 1] }), 0, 0.3, -0.3);
    this.body.add(torso, tum);
    if (mouse) {
      const curl = [[0, 0.24, -0.26], [0.06, 0.14, -0.46], [0.22, 0.12, -0.6], [0.36, 0.26, -0.62], [0.34, 0.42, -0.56]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
      this.body.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curl), 24, 0.032, 7), thread(C.oat)));
    } else this.body.add(tail);

    this.head.position.y = 0.82;
    this.head.add(mesh(new THREE.SphereGeometry(0.32, 30, 22).scale(1.08, 0.94, 0.98), skin));
    for (const [x, r, col] of [[-0.13, 0.066, C.ink], [0.13, 0.066, C.ink]] as const) {
      const b = button(col, r, C.white);
      b.position.set(x, 0.03, 0.296);
      b.rotation.set(Math.PI / 2, 0, -x * 1.6);
      this.head.add(b);
    }
    for (const s of [-1, 1]) {
      const cheek = mesh(new THREE.SphereGeometry(0.055, 12, 8).scale(1, 0.75, 0.35), fabric('felt', C.pink, { tile: 0.6 }), s * 0.215, -0.08, 0.24);
      cheek.rotation.y = s * 0.7;
      this.head.add(cheek);
      const ear = new THREE.Group();
      if (mouse) {
        ear.position.set(s * 0.24, 0.17, -0.04);
        ear.add(mesh(new THREE.SphereGeometry(0.21, 24, 16).scale(1, 1, 0.32), skin, 0, 0.15));
        ear.add(mesh(new THREE.SphereGeometry(0.145, 20, 12).scale(1, 1, 0.3), fabric('felt', C.pink, { tile: 0.7 }), 0, 0.15, 0.036));
      } else {
        ear.position.set(s * 0.13, 0.24, -0.02);
        ear.add(mesh(new THREE.CapsuleGeometry(0.085, 0.4, 6, 14).scale(1, 1, 0.55), skin, 0, 0.26));
        ear.add(mesh(new THREE.CapsuleGeometry(0.045, 0.32, 4, 10).scale(1, 1, 0.4), fabric('felt', C.pink, { tile: 0.7 }), 0, 0.26, 0.032));
      }
      this.ears.push(ear);
      this.head.add(ear);
      const arm = new THREE.Group();
      arm.position.set(s * 0.2, 0.56, 0);
      arm.add(mesh(new THREE.CapsuleGeometry(0.07, 0.22, 6, 12).translate(0, -0.14, 0), skin));
      this.arms.push(arm);
      const leg = new THREE.Group();
      leg.position.set(s * 0.13, 0.2, 0);
      leg.add(mesh(new THREE.SphereGeometry(0.12, 14, 10).scale(1, 0.75, 1.5), skin, 0, -0.11, 0.05));
      this.legs.push(leg);
    }
    // The mouse has a pointed snout.
    if (mouse) this.head.add(mesh(new THREE.SphereGeometry(0.12, 18, 12).scale(1, 0.8, 1.25), skin, 0, -0.06, 0.27));
    this.head.add(mesh(new THREE.SphereGeometry(mouse ? 0.05 : 0.036, 10, 8).scale(1.3, 0.9, 1), fabric('felt', mouse ? C.coral : C.brick, { tile: 0.6 }), 0, mouse ? -0.03 : -0.035, mouse ? 0.42 : 0.316));
    this.head.add(mesh(new THREE.TorusGeometry(0.07, 0.0135, 6, 14, Math.PI).rotateZ(Math.PI).rotateX(-0.25), thread(C.ink), 0, -0.09, 0.3));
    // A gingham neckerchief, so it stands out from the ground it is on.
    const scarf = mesh(new THREE.TorusGeometry(0.17, 0.06, 10, 22).rotateX(Math.PI / 2), fabric('felt', C.berry, { repeat: [3, 0.6], pattern: 'dots', ink: 1.5 }), 0, 0.62);
    this.body.add(scarf, this.head, ...this.arms, ...this.legs);
    this.root.add(this.body);
    this.root.scale.setScalar(1.12);
  }

  snap(yaw: number) {
    this.yaw = this.turn = yaw;
  }

  update(dt: number) {
    this.t += dt;
    const t = this.t;
    this.turn = dampAngle(this.turn, this.yaw, 12, dt);
    this.root.rotation.y = this.turn;
    let hop = 0, lz = -0.4, rz = 0.4, ax = 0, leg = 0, lean = 0, roll = 0, flop = 0.25;
    switch (this.pose) {
      case 'wave': rz = 2.5 + Math.sin(t * 11) * 0.45; hop = Math.max(0, Math.sin(t * 6)) * 0.14; roll = Math.sin(t * 6) * 0.06; break;
      case 'run': leg = Math.sin(t * 17) * 0.95; ax = Math.sin(t * 17) * 0.9; hop = Math.abs(Math.cos(t * 17)) * 0.1; lean = 0.16; flop = 0.9; break;
      case 'fly': lz = -2.5 + Math.sin(t * 16) * 0.3; rz = 2.5 - Math.sin(t * 16) * 0.3; leg = Math.sin(t * 14) * 0.6; roll = Math.sin(t * 5) * 0.25; flop = 1.1; break;
      case 'hug': ax = -1.5; lz = 0.3; rz = -0.3; roll = Math.sin(t * 4) * 0.09; lean = 0.12; break;
      case 'cheer': lz = -2.6 + Math.sin(t * 13) * 0.25; rz = 2.6 - Math.sin(t * 13) * 0.25; hop = Math.abs(Math.sin(t * 6.5)) * 0.26; break;
      default: hop = 0; roll = Math.sin(t * 1.6) * 0.03;
    }
    const k = Math.min(1, dt * 16);
    const ease = (g: THREE.Group, x: number, z: number) => { g.rotation.x += (x - g.rotation.x) * k; g.rotation.z += (z - g.rotation.z) * k; };
    ease(this.arms[0], ax, lz);
    ease(this.arms[1], this.pose === 'run' ? -ax : ax, rz);
    ease(this.legs[0], leg, 0);
    ease(this.legs[1], -leg, 0);
    this.body.position.y = damp(this.body.position.y, hop, 26, dt);
    this.body.rotation.x = damp(this.body.rotation.x, lean, 12, dt);
    this.body.rotation.z = damp(this.body.rotation.z, roll, 12, dt);
    this.ears.forEach((e, i) => {
      const s = i ? 1 : -1;
      e.rotation.x = damp(e.rotation.x, -flop * this.floppy - hop * 1.6 + Math.sin(t * 3 + i) * 0.05, 9, dt);
      e.rotation.z = -s * (0.22 + Math.sin(t * 2.2 + i) * 0.04);
    });
  }
}
