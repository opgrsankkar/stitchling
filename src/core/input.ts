import type { Device } from '../art/pictures';

export type Action = 'jump' | 'run' | 'use' | 'pause' | 'camera' | 'mute' | 'debug' | 'confirm' | 'back';

const KEYS: Record<string, Action[]> = {
  Space: ['jump', 'confirm'],
  KeyK: ['jump'],
  KeyZ: ['jump'],
  ShiftLeft: ['run'],
  ShiftRight: ['run'],
  KeyE: ['use'],
  KeyX: ['use'],
  Enter: ['confirm'],
  Escape: ['pause'],
  KeyP: ['pause'],
  KeyC: ['camera'],
  KeyM: ['mute'],
  Backquote: ['debug'],
};
/** A jumps and X is the hand. B (outside menus), Y and the left shoulder buttons are kept free for later mechanics. */
const PAD: [number, Action[]][] = [
  [0, ['jump', 'confirm']], [2, ['use']], [1, ['back']], [5, ['run']], [7, ['run']], [9, ['pause']], [8, ['camera']],
];

/** Gamepad, keyboard and touch merged into one set of actions. The gamepad comes first. */
export class Input {
  x = 0;
  y = 0;
  private keys = new Set<string>();
  private held = new Set<Action>();
  private pressed = new Set<Action>();
  private padPrev = new Set<Action>();
  private touchAxis = { x: 0, y: 0 };
  private touchHeld = new Set<Action>();
  /** Test harness override; when set, real devices are ignored. */
  script: { x: number; y: number; held: Set<Action> } | null = null;
  /** Fires on every press: browsers decide which one is allowed to start audio. */
  onGesture?: () => void;
  usingPad = false;
  /** Whose controls the pictures should show. */
  device: Device = 'pad';
  onDevice?: (d: Device) => void;
  /** One-frame menu direction from the pad: d-pad or a flick of the stick. */
  navX = 0;
  navY = 0;
  private navPrev = { x: 0, y: 0 };
  usingTouch = false;

  constructor() {
    const first = () => {
      this.onGesture?.();
      this.setPad(false);
    };
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const inUi = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLButtonElement;
      if (inUi && e.code !== 'Escape' && e.code !== 'Backquote') return;
      if (e.code in KEYS || e.code.startsWith('Arrow')) e.preventDefault();
      if (e.code !== 'Enter' && e.code !== 'Escape') this.show('keys');
      first();
      if (e.repeat) return;
      this.keys.add(e.code);
      KEYS[e.code]?.forEach((a) => this.pressed.add(a));
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('pointerdown', first);
  }

  mountTouch(root: HTMLElement) {
    if (!matchMedia('(pointer: coarse)').matches) return;
    this.usingTouch = true;
    this.show('touch');
    root.hidden = false;
    const stick = root.querySelector<HTMLElement>('[data-stick]')!;
    const nub = stick.firstElementChild as HTMLElement;
    let id = -1;
    const move = (e: PointerEvent) => {
      const r = stick.getBoundingClientRect();
      let dx = (e.clientX - r.left - r.width / 2) / (r.width / 2);
      let dy = (e.clientY - r.top - r.height / 2) / (r.height / 2);
      const l = Math.hypot(dx, dy);
      if (l > 1) { dx /= l; dy /= l; }
      this.touchAxis = { x: dx, y: -dy };
      nub.style.transform = `translate(${dx * 38}px, ${dy * 38}px)`;
    };
    stick.addEventListener('pointerdown', (e) => { id = e.pointerId; stick.setPointerCapture(id); move(e); });
    stick.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
    const end = () => { id = -1; this.touchAxis = { x: 0, y: 0 }; nub.style.transform = ''; };
    stick.addEventListener('pointerup', end);
    stick.addEventListener('pointercancel', end);
    root.querySelectorAll<HTMLElement>('[data-act]').forEach((b) => {
      const acts = b.dataset.act!.split(' ') as Action[];
      b.addEventListener('pointerdown', (e) => {
        b.setPointerCapture(e.pointerId);
        acts.forEach((a) => { this.touchHeld.add(a); this.pressed.add(a); });
      });
      const up = () => acts.forEach((a) => this.touchHeld.delete(a));
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
    });
  }

  private show(d: Device) {
    if (d === this.device) return;
    this.device = d;
    this.onDevice?.(d);
  }
  private setPad(on: boolean) {
    if (on) this.show('pad');
    if (on === this.usingPad) return;
    this.usingPad = on;
    document.body.classList.toggle('using-pad', on);
  }

  /** Call once per rendered frame, before reading. */
  poll() {
    this.navX = this.navY = 0;
    if (this.script) {
      this.x = this.script.x;
      this.y = this.script.y;
      for (const a of this.script.held) if (!this.held.has(a)) this.pressed.add(a);
      this.held = new Set(this.script.held);
      return;
    }
    const k = this.keys;
    let x = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let y = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    if (x && y) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
    this.held.clear();
    for (const c of k) KEYS[c]?.forEach((a) => this.held.add(a));

    const pad = navigator.getGamepads?.().find((p) => p?.connected);
    if (pad) {
      const dz = (v: number) => (Math.abs(v) < 0.2 ? 0 : v);
      const px = dz(pad.axes[0] ?? 0) + (pad.buttons[15]?.pressed ? 1 : 0) - (pad.buttons[14]?.pressed ? 1 : 0);
      const py = -dz(pad.axes[1] ?? 0) + (pad.buttons[12]?.pressed ? 1 : 0) - (pad.buttons[13]?.pressed ? 1 : 0);
      if (px || py) { x = px; y = py; this.setPad(true); }
      const nx = Math.abs(px) > 0.55 ? Math.sign(px) : 0;
      const ny = Math.abs(py) > 0.55 ? Math.sign(py) : 0;
      if (nx !== this.navPrev.x) this.navX = nx;
      if (ny !== this.navPrev.y) this.navY = ny;
      this.navPrev = { x: nx, y: ny };
      const now = new Set<Action>();
      for (const [i, acts] of PAD) if (pad.buttons[i]?.pressed) acts.forEach((a) => now.add(a));
      now.forEach((a) => { this.held.add(a); if (!this.padPrev.has(a)) { this.pressed.add(a); this.setPad(true); this.onGesture?.(); } });
      this.padPrev = now;
    }
    if (this.usingTouch) {
      const t = this.touchAxis;
      if (t.x || t.y) { x = t.x; y = t.y; if (Math.hypot(x, y) > 0.92) this.held.add('run'); }
      this.touchHeld.forEach((a) => this.held.add(a));
    }
    const l = Math.hypot(x, y);
    this.x = l > 1 ? x / l : x;
    this.y = l > 1 ? y / l : y;
  }

  down(a: Action) { return this.held.has(a); }
  /** True once per press. */
  take(a: Action) { return this.pressed.delete(a); }
  endFrame() { this.pressed.clear(); }
}
