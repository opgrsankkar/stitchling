import * as THREE from 'three';
import type { Game } from '../game';
import { LEVEL } from '../level/current';

/** Playtest panel (` key): warps, cheats, colliders and live numbers. */
export class Playtest {
  private el = document.querySelector<HTMLElement>('#playtest')!;
  private stats = document.querySelector<HTMLElement>('#pt-stats')!;
  private lines: THREE.LineSegments | null = null;
  private fps = 60;
  private t = 0;

  constructor(private g: Game) {
    const warps = document.querySelector('#pt-warps')!;
    LEVEL.warps.forEach(([name, x, z, y], i) => {
      const b = document.createElement('button');
      b.textContent = `${i + 1}. ${name}`;
      b.onclick = () => {
        if (g.mode !== 'play') g.newGame();
        g.warp(x, z, y);
        b.blur();
      };
      warps.append(b);
    });
    const toggle = (id: string, fn: (on: boolean) => void) => {
      const i = document.querySelector<HTMLInputElement>(id)!;
      i.onchange = () => { fn(i.checked); i.blur(); };
    };
    toggle('#pt-god', (on) => (g.god = on));
    toggle('#pt-hit', (on) => this.colliders(on));
    document.querySelector<HTMLButtonElement>('#pt-kits')!.onclick = (e) => {
      g.mending.offerAll();
      (e.target as HTMLElement).blur();
    };
    document.querySelector<HTMLButtonElement>('#pt-form')!.onclick = (e) => {
      g.player.setForm((g.player.form + 1) % 3);
      (e.target as HTMLElement).blur();
    };
    document.querySelector<HTMLButtonElement>('#pt-reset')!.onclick = (e) => {
      const { x, y, z } = g.player.body.pos;
      g.resetLevel();
      g.warp(x, z, y);
      (e.target as HTMLElement).blur();
    };
  }

  toggle(on = this.el.hidden) {
    this.el.hidden = !on;
  }

  private colliders(on: boolean) {
    this.lines?.removeFromParent();
    this.lines?.geometry.dispose();
    this.lines = null;
    if (!on) return;
    const pts: number[] = [];
    for (const s of this.g.world.solids) {
      if (s.tag === 'wall') continue;
      const X = [s.x0, s.x1], Y = [Math.max(s.y0, -1), s.y1], Z = [s.z0, s.z1];
      for (let a = 0; a < 2; a++)
        for (let b = 0; b < 2; b++) {
          pts.push(X[0], Y[a], Z[b], X[1], Y[a], Z[b], X[a], Y[0], Z[b], X[a], Y[1], Z[b], X[a], Y[b], Z[0], X[a], Y[b], Z[1]);
        }
    }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#ff2f6d', depthTest: false, transparent: true }));
    this.lines.renderOrder = 10;
    this.lines.frustumCulled = false;
    this.g.stage.scene.add(this.lines);
  }

  update(dt: number) {
    this.fps += (1 / Math.max(dt, 1e-3) - this.fps) * 0.05;
    this.t += dt;
    if (this.el.hidden || this.t < 0.15) return;
    this.t = 0;
    const { player: p, stage } = this.g;
    const b = p.body;
    const i = stage.renderer.info.render;
    const n = (v: number) => v.toFixed(1).padStart(6);
    this.stats.textContent =
      `fps ${this.fps.toFixed(0)}  ${stage.quality}\ndraws ${i.calls}  tris ${(i.triangles / 1e6).toFixed(2)}M\n` +
      `pos ${n(b.pos.x)}${n(b.pos.y)}${n(b.pos.z)}\nvel ${n(b.vel.x)}${n(b.vel.y)}${n(b.vel.z)}\n` +
      `${b.grounded ? 'ground' : 'air'}  form ${p.form}\nbumps and falls ${this.g.oops.length}` +
      this.g.oops.slice(-4).map((d) => `\n  x ${d.x} ${d.cause}`).join('');
  }
}
