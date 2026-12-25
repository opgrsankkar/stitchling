import * as THREE from 'three';
import type { Game } from '../game';

type Screen = 'title' | 'pause' | 'win';
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;

/** DOM overlay: fabric tags, menus and floating numbers. */
export class Hud {
  private pops: { el: HTMLElement; at: THREE.Vector3; t: number }[] = [];
  private bannerT = 0;
  private current: Screen | null = null;
  onConfirm: Partial<Record<Screen, () => void>> = {};

  show(s: Screen | null) {
    this.current = s;
    document.querySelectorAll<HTMLElement>('[data-screen]').forEach((e) => (e.hidden = e.dataset.screen !== s));
    document.body.dataset.mode = s ?? 'play';
    if (s && s !== 'title') $(`[data-screen="${s}"] .primary`)?.focus({ preventScroll: true });
    else (document.activeElement as HTMLElement | null)?.blur();
  }
  confirm() {
    if (!this.current) return;
    const f = document.activeElement;
    if (f instanceof HTMLButtonElement && f.closest(`[data-screen="${this.current}"]`)) f.click();
    else this.onConfirm[this.current]?.();
  }
  /** Gamepad menu control: up/down moves focus, left/right adjusts a setting. */
  navigate(dx: number, dy: number) {
    if (!this.current || (!dx && !dy)) return;
    const items = [...document.querySelectorAll<HTMLElement>(`[data-screen="${this.current}"] :is(button, select, input)`)];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (dy) {
      items[i < 0 ? 0 : (i - dy + items.length) % items.length]?.focus();
      return;
    }
    if (this.current === 'title') {
      // The level patches sit side by side, starting from the one being shown.
      const patches = items.filter((e) => e.parentElement?.id === 'levels');
      const at = patches.indexOf(items[i]);
      const from = at < 0 ? patches.findIndex((e) => e.hasAttribute('aria-current')) : at;
      patches[Math.max(0, Math.min(patches.length - 1, from + dx))]?.focus();
      return;
    }
    const f = items[i];
    if (f instanceof HTMLSelectElement) {
      f.selectedIndex = Math.max(0, Math.min(f.options.length - 1, f.selectedIndex + dx));
      f.dispatchEvent(new Event('change'));
    } else if (f instanceof HTMLInputElement) {
      f.value = `${+f.value + dx * 10}`;
      f.dispatchEvent(new Event('input'));
    }
  }

  sync(g: Game, bump?: 'buttons' | 'golds') {
    $('#buttons b').textContent = `${g.buttons}`.padStart(2, '0');
    document.querySelectorAll('#golds i').forEach((e, i) => e.classList.toggle('on', g.golds[i]));
    if (bump) {
      const el = $(`#${bump}`);
      el.classList.remove('bump');
      void el.offsetWidth;
      el.classList.add('bump');
    }
  }

  pop(g: Game, text: string, at: THREE.Vector3) {
    if (this.pops.length > 14) this.pops.shift()!.el.remove();
    const el = document.createElement('div');
    el.className = 'pop';
    el.textContent = text;
    $('#pops').append(el);
    this.pops.push({ el, at: at.clone().add(new THREE.Vector3(0, 0.9, 0)), t: 0 });
    void g;
  }

  banner(title: string, sub: string) {
    const b = $('#banner');
    b.querySelector('strong')!.textContent = title;
    b.querySelector('span')!.textContent = sub;
    b.classList.add('on');
    this.bannerT = 2.6;
  }

  results(g: Game) {
    $('#res-buttons').textContent = `${g.buttons}`;
    document.querySelectorAll('#res-golds i').forEach((e, i) => e.classList.toggle('on', g.golds[i]));
  }

  private v = new THREE.Vector2();
  update(dt: number, g: Game) {
    if (this.bannerT > 0 && (this.bannerT -= dt) <= 0) $('#banner').classList.remove('on');
    this.pops = this.pops.filter((p) => {
      p.t += dt;
      if (p.t > 0.95) {
        p.el.remove();
        return false;
      }
      g.stage.toScreen(p.at, this.v);
      const y = (1 - this.v.y) * innerHeight - 54 * (1 - Math.pow(1 - p.t / 0.95, 3));
      p.el.style.transform = `translate(${this.v.x * innerWidth}px, ${y}px) translate(-50%, -50%) scale(${Math.min(1, 0.5 + p.t * 6)})`;
      p.el.style.opacity = `${Math.min(1, (0.95 - p.t) * 4)}`;
      return true;
    });
  }
}
