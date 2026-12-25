import * as THREE from 'three';
import { Rng } from '../core/math';
import { mesh, softBox } from './geo';
import { LEVEL } from '../level/current';
import { C, fabric } from './materials';

/**
 * Pictograms. Most players cannot read, so every hint is a drawing: on cardboard
 * signs along the path, and in speech bubbles.
 */
export type Picture = 'move' | 'jump' | 'punch' | 'bop' | 'pocket' | 'gap' | 'float' | 'friend' | 'zip' | 'bridge' | 'topple' | 'stack' | 'shell' | 'roll' | 'uphill' | 'launch' | 'climb' | 'squeeze' | 'back';
export type Device = 'pad' | 'keys' | 'touch';

type Ctx = CanvasRenderingContext2D;
const INK = '#2b2230';
/** Every picture is drawn inside a box this big. */
const W = 440;
const H = 290;

const blob = (c: Ctx, fill: string, path: () => void, line = 9) => {
  c.beginPath();
  path();
  c.fillStyle = fill;
  c.strokeStyle = INK;
  c.lineWidth = line;
  c.lineJoin = c.lineCap = 'round';
  c.fill();
  if (line) c.stroke();
};
const stroke = (c: Ctx, color: string, width: number, path: () => void) => {
  c.beginPath();
  path();
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = c.lineJoin = 'round';
  c.stroke();
};
const dot = (c: Ctx, x: number, y: number, r: number, fill = INK) => {
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.fillStyle = fill;
  c.fill();
};

function arrow(c: Ctx, x: number, y: number, len: number, angle: number, color: string = C.coral) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  blob(c, color, () => {
    c.moveTo(0, -13); c.lineTo(len - 38, -13); c.lineTo(len - 38, -34); c.lineTo(len, 0); c.lineTo(len - 38, 34); c.lineTo(len - 38, 13); c.lineTo(0, 13); c.closePath();
  }, 7);
  c.restore();
}
function heart(c: Ctx, x: number, y: number, s: number) {
  blob(c, C.tail, () => {
    c.moveTo(x, y + s);
    c.bezierCurveTo(x - s * 1.5, y - s * 0.1, x - s * 0.9, y - s * 1.2, x, y - s * 0.35);
    c.bezierCurveTo(x + s * 0.9, y - s * 1.2, x + s * 1.5, y - s * 0.1, x, y + s);
  }, 6);
}

/** The hero: hat, button eyes, smile. `s` is the head radius. */
function hero(c: Ctx, x: number, y: number, s: number, armsUp = false) {
  const limb = (x1: number, y1: number, x2: number, y2: number) => {
    stroke(c, INK, s * 0.62, () => { c.moveTo(x + x1 * s, y + y1 * s); c.lineTo(x + x2 * s, y + y2 * s); });
    stroke(c, '#efcf9c', s * 0.36, () => { c.moveTo(x + x1 * s, y + y1 * s); c.lineTo(x + x2 * s, y + y2 * s); });
  };
  limb(-0.3, 1.5, -0.45, 2.25);
  limb(0.3, 1.5, 0.45, 2.25);
  if (armsUp) { limb(-0.5, 1.1, -1.25, 0.1); limb(0.5, 1.1, 1.25, 0.1); }
  else { limb(-0.5, 1.1, -1.1, 1.55); limb(0.5, 1.1, 1.1, 0.75); }
  blob(c, '#efcf9c', () => c.ellipse(x, y + s * 1.3, s * 0.62, s * 0.62, 0, 0, 7), 7);
  blob(c, '#efcf9c', () => c.ellipse(x, y, s * 1.05, s * 0.95, 0, 0, 7), 7);
  dot(c, x - s * 0.36, y + s * 0.18, s * 0.17);
  dot(c, x + s * 0.4, y + s * 0.18, s * 0.17);
  stroke(c, INK, s * 0.12, () => c.arc(x, y + s * 0.4, s * 0.24, 0.3, Math.PI - 0.3));
  blob(c, C.coral, () => { c.arc(x, y - s * 0.12, s * 1.02, Math.PI, 0); c.closePath(); }, 7);
  stroke(c, INK, s * 0.5, () => { c.moveTo(x - s * 0.95, y - s * 0.1); c.lineTo(x + s * 0.95, y - s * 0.1); });
  stroke(c, C.cream, s * 0.26, () => { c.moveTo(x - s * 0.95, y - s * 0.1); c.lineTo(x + s * 0.95, y - s * 0.1); });
  blob(c, C.white, () => c.arc(x, y - s * 1.2, s * 0.28, 0, 7), 6);
}

function pin(c: Ctx, x: number, y: number, s: number, open: boolean) {
  stroke(c, '#7c8794', 9, () => { c.moveTo(x - s, y); c.lineTo(x + s, y); });
  const a = open ? -0.75 : -0.16;
  stroke(c, '#7c8794', 9, () => { c.moveTo(x - s, y); c.lineTo(x - s + Math.cos(a) * s * 2, y + Math.sin(a) * s * 2); });
  dot(c, x - s, y, 9, '#7c8794');
  blob(c, C.butter, () => c.roundRect(x + s - 9, y - 18, 20, 28, 6), 5);
}
function mope(c: Ctx, x: number, y: number, s: number) {
  blob(c, C.plum, () => { c.moveTo(x - s, y + s); c.bezierCurveTo(x - s * 1.15, y - s * 0.3, x - s * 0.5, y - s * 1.05, x, y - s * 1.05); c.bezierCurveTo(x + s * 0.5, y - s * 1.05, x + s * 1.15, y - s * 0.3, x + s, y + s); c.closePath(); });
  for (const d of [-1, 1]) {
    dot(c, x + d * s * 0.34, y, s * 0.2, C.white);
    dot(c, x + d * s * 0.34, y, s * 0.09);
    stroke(c, INK, 9, () => { c.moveTo(x + d * s * 0.6, y - s * 0.42); c.lineTo(x + d * s * 0.15, y - s * 0.2); });
  }
  stroke(c, INK, 8, () => c.arc(x, y + s * 0.66, s * 0.26, Math.PI + 0.2, -0.2));
  pin(c, x, y - s * 1.02, s * 0.5, true);
}
function cushion(c: Ctx, x: number, y: number, s: number) {
  blob(c, '#cfa2ec', () => c.ellipse(x, y, s * 1.35, s * 0.72, 0, 0, 7));
  for (const d of [-1, 1]) {
    stroke(c, INK, 8, () => c.arc(x + d * s * 0.42, y, s * 0.17, Math.PI, 0));
    dot(c, x + d * s * 0.78, y + s * 0.18, s * 0.13, C.pink);
  }
  stroke(c, INK, 8, () => c.arc(x, y + s * 0.12, s * 0.27, 0.15, Math.PI - 0.15));
  pin(c, x, y - s * 0.72, s * 0.42, false);
}
/** A purse with its zip wide open. */
function purse(c: Ctx, x: number, y: number, s: number) {
  blob(c, '#a87fd0', () => c.ellipse(x, y, s * 1.15, s * 0.9, 0, 0, 7));
  blob(c, '#2a1728', () => c.ellipse(x, y - s * 0.28, s * 0.86, s * 0.4, 0, 0, 7), 7);
  for (let i = 0; i < 7; i++) {
    const a = (i / 6) * Math.PI;
    for (const d of [-1, 1]) blob(c, C.butter, () => c.roundRect(x - Math.cos(a) * s * 0.8 - 5, y - s * 0.28 + d * Math.sin(a) * s * 0.34 - 6, 10, 12, 3), 3);
  }
}
/** A ball of yarn. */
function yarn(c: Ctx, x: number, y: number, r: number, color: string, line = 8) {
  blob(c, color, () => c.arc(x, y, r, 0, 7), line);
  c.save();
  c.beginPath();
  c.arc(x, y, r - line / 2, 0, 7);
  c.clip();
  for (let i = -2; i <= 2; i++) {
    stroke(c, 'rgba(43,34,48,.38)', Math.max(3, r * 0.07), () => c.ellipse(x + i * r * 0.36, y - r * 0.1, r * 0.5, r * 1.25, 0.6, -1.3, 1.3));
  }
  for (let i = 0; i < 3; i++) stroke(c, 'rgba(255,255,255,.4)', Math.max(3, r * 0.07), () => c.ellipse(x - r * 0.2 + i * r * 0.3, y + r * 0.2, r * 0.9, r * 0.42, -0.7, 3.4, 5.6));
  c.restore();
}
function spiral(c: Ctx, x: number, y: number, r: number) {
  blob(c, C.mustard, () => c.arc(x, y, r, 0, 7), 7);
  stroke(c, INK, Math.max(4, r * 0.13), () => { for (let i = 0; i <= 44; i++) { const a = i * 0.29 - 0.6, q = r * 0.86 * (i / 44); c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } });
}
/** A snail looking right. Without its shell it looks sad about it. */
function snail(c: Ctx, x: number, y: number, s: number, shell: boolean) {
  const skin = '#bfe0b4';
  blob(c, skin, () => { c.moveTo(x - s * 1.5, y + s * 0.62); c.quadraticCurveTo(x - s * 0.7, y - s * (shell ? 0.1 : 0.35), x + s * 0.4, y + s * 0.05); c.lineTo(x + s * 0.55, y - s * 0.55); c.quadraticCurveTo(x + s * 0.95, y - s * 1.2, x + s * 1.35, y - s * 0.6); c.quadraticCurveTo(x + s * 1.5, y + s * 0.62, x + s * 0.9, y + s * 0.62); c.closePath(); }, 7);
  for (const [dx, a] of [[0.74, -0.3], [1.16, 0.25]]) {
    const [ex, ey] = [x + s * (dx + a * 0.7), y - s * (shell ? 1.5 : 1.3)];
    stroke(c, INK, s * 0.26, () => { c.moveTo(x + s * dx, y - s * 0.8); c.lineTo(ex, ey); });
    stroke(c, skin, s * 0.13, () => { c.moveTo(x + s * dx, y - s * 0.8); c.lineTo(ex, ey); });
    blob(c, C.white, () => c.arc(ex, ey, s * 0.2, 0, 7), 5);
    dot(c, ex + s * 0.05, ey + (shell ? 0 : s * 0.06), s * 0.09);
  }
  if (shell) stroke(c, INK, 6, () => c.arc(x + s * 1.02, y - s * 0.52, s * 0.18, 0.3, Math.PI - 0.3));
  else stroke(c, INK, 6, () => c.arc(x + s * 1.02, y - s * 0.24, s * 0.18, Math.PI + 0.3, -0.3));
  if (shell) spiral(c, x - s * 0.3, y - s * 0.28, s * 0.82);
}
/** The hoop, standing up, seen from the front. */
function hoopRing(c: Ctx, x: number, y: number, r: number) {
  for (const [w, color] of [[30, INK], [17, C.mustard]] as const) stroke(c, color, w, () => c.arc(x, y, r, 0, 7));
}
/** The hero leaning on something to their right. */
function pusher(c: Ctx, x: number, y: number, s: number, tilt = 0.16) {
  c.save();
  c.translate(x, y);
  c.rotate(tilt);
  for (const dy of [0.75, 1.15]) {
    stroke(c, INK, s * 0.62, () => { c.moveTo(s * 0.4, s * 1.1); c.lineTo(s * 1.5, s * dy); });
    stroke(c, '#efcf9c', s * 0.36, () => { c.moveTo(s * 0.4, s * 1.1); c.lineTo(s * 1.5, s * dy); });
  }
  hero(c, 0, 0, s);
  c.restore();
}

/** Placeholder friend, until the real one is designed. */
function friend(c: Ctx, x: number, y: number, s: number) {
  if (LEVEL.friend === 'mouse') {
    for (const d of [-1, 1]) {
      blob(c, MOUSE, () => c.arc(x + d * s * 0.85, y - s * 0.85, s * 0.62, 0, 7), 7);
      blob(c, C.pink, () => c.arc(x + d * s * 0.85, y - s * 0.85, s * 0.36, 0, 7), 0);
    }
    blob(c, MOUSE, () => c.ellipse(x, y, s * 1.05, s * 0.95, 0, 0, 7), 7);
    for (const d of [-1, 1]) dot(c, x + d * s * 0.4, y - s * 0.1, s * 0.15);
    dot(c, x, y + s * 0.24, s * 0.17, C.coral);
    stroke(c, INK, s * 0.1, () => c.arc(x, y + s * 0.42, s * 0.22, 0.3, Math.PI - 0.3));
    return;
  }
  for (const d of [-1, 1])
    blob(c, C.butter, () => c.ellipse(x + d * s * 0.5, y - s * 1.35, s * 0.3, s * 0.85, d * 0.22, 0, 7), 7);
  for (const d of [-1, 1]) blob(c, C.pink, () => c.ellipse(x + d * s * 0.5, y - s * 1.35, s * 0.12, s * 0.55, d * 0.22, 0, 7), 0);
  blob(c, C.butter, () => c.ellipse(x, y, s * 1.08, s * 0.95, 0, 0, 7), 7);
  for (const d of [-1, 1]) { dot(c, x + d * s * 0.4, y - s * 0.05, s * 0.15); dot(c, x + d * s * 0.72, y + s * 0.28, s * 0.15, C.pink); }
  dot(c, x, y + s * 0.2, s * 0.1, C.brick);
  stroke(c, INK, s * 0.1, () => c.arc(x, y + s * 0.32, s * 0.24, 0.3, Math.PI - 0.3));
}

const MOUSE = '#cbb9cc';

/** The pad's four buttons with one lit up. Shown by position, so it is right for any make. */
function padGlyph(c: Ctx, x: number, y: number, r: number, lit: [number, number], color: string) {
  blob(c, '#4a3f55', () => c.arc(x, y, r, 0, 7));
  for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) if (dx !== lit[0] || dy !== lit[1]) dot(c, x + dx * r * 0.56, y + dy * r * 0.56, r * 0.22, '#8d8299');
  dot(c, x + lit[0] * r * 0.5, y + lit[1] * r * 0.5, r * 0.42, C.white);
  dot(c, x + lit[0] * r * 0.5, y + lit[1] * r * 0.5, r * 0.33, color);
}
/** The jump button on whichever device is in use: always coral. */
function jumpGlyph(c: Ctx, d: Device, x: number, y: number, r: number) {
  if (d === 'pad') padGlyph(c, x, y, r, [0, 1], C.coral);
  else if (d === 'keys') {
    blob(c, '#c9b48d', () => c.roundRect(x - r * 1.1, y - r * 0.3, r * 2.2, r * 0.85, 14));
    blob(c, C.white, () => c.roundRect(x - r * 1.1, y - r * 0.42, r * 2.2, r * 0.78, 14));
    stroke(c, INK, 7, () => { c.moveTo(x - r * 0.45, y - r * 0.1); c.lineTo(x - r * 0.45, y + r * 0.1); c.lineTo(x + r * 0.45, y + r * 0.1); c.lineTo(x + r * 0.45, y - r * 0.1); });
  } else {
    blob(c, C.coral, () => c.arc(x, y, r * 0.85, 0, 7));
    arrow(c, x, y + r * 0.5, r, -Math.PI / 2, C.white);
  }
}
/** The hand button: always teal, with the same mitten as the touch button. */
function useGlyph(c: Ctx, d: Device, x: number, y: number, r: number) {
  if (d === 'pad') padGlyph(c, x, y, r, [-1, 0], C.teal);
  else if (d === 'keys') {
    blob(c, '#c9b48d', () => c.roundRect(x - r * 0.72, y - r * 0.5, r * 1.44, r * 1.36, 14));
    blob(c, C.white, () => c.roundRect(x - r * 0.72, y - r * 0.72, r * 1.44, r * 1.36, 14));
    c.fillStyle = C.teal;
    c.font = `900 ${r * 1.1}px "Arial Rounded MT Bold", "Nunito", system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('E', x, y);
  } else {
    blob(c, C.teal, () => c.arc(x, y, r * 0.85, 0, 7));
    mitten(c, x, y, r * 0.5);
  }
}
function mitten(c: Ctx, x: number, y: number, s: number) {
  blob(c, C.white, () => c.ellipse(x - s * 0.62, y + s * 0.12, s * 0.28, s * 0.52, -0.7, 0, 7), 0);
  blob(c, C.white, () => c.roundRect(x - s * 0.5, y - s, s * 1.15, s * 1.75, s * 0.56), 0);
}
function moveGlyph(c: Ctx, d: Device, x: number, y: number, r: number) {
  if (d === 'keys') {
    for (const [dx, dy, a] of [[0, -1, -Math.PI / 2], [-1, 0, Math.PI], [0, 0, Math.PI / 2], [1, 0, 0]]) {
      const on = a === 0;
      const [kx, ky] = [x + dx * r * 0.74, y + dy * r * 0.74 + r * 0.35];
      blob(c, on ? C.coral : C.white, () => c.roundRect(kx - r * 0.33, ky - r * 0.33, r * 0.66, r * 0.66, 10), 7);
      c.save();
      c.translate(kx, ky);
      c.rotate(a);
      c.beginPath();
      c.moveTo(-r * 0.12, -r * 0.16); c.lineTo(r * 0.17, 0); c.lineTo(-r * 0.12, r * 0.16);
      c.fillStyle = on ? C.white : INK;
      c.fill();
      c.restore();
    }
    return;
  }
  blob(c, '#4a3f55', () => c.arc(x, y, r, 0, 7));
  blob(c, C.coral, () => c.arc(x + r * 0.42, y, r * 0.52, 0, 7), 7);
}
const ground = (c: Ctx, x: number, y: number, w: number, color: string = C.moss) => blob(c, color, () => c.roundRect(x, y, w, 46, 10), 8);
function hopLine(c: Ctx, x0: number, y0: number, x1: number, y1: number, up: number) {
  c.setLineDash([3, 19]);
  stroke(c, C.brick, 9, () => { c.moveTo(x0, y0); c.quadraticCurveTo((x0 + x1) / 2, Math.min(y0, y1) - up, x1, y1); });
  c.setLineDash([]);
}

const PICTURES: Record<Picture, (c: Ctx, d: Device) => void> = {
  move(c, d) {
    moveGlyph(c, d, 100, 140, 76);
    hero(c, 260, 108, 42);
    arrow(c, 326, 148, 100, 0);
  },
  jump(c, d) {
    jumpGlyph(c, d, 92, 140, 72);
    ground(c, 190, 244, 240);
    blob(c, '#6fb3b0', () => c.roundRect(300, 184, 122, 62, 24));
    stroke(c, C.cream, 8, () => { c.moveTo(322, 215); c.lineTo(400, 215); });
    hopLine(c, 226, 206, 360, 116, 110);
    hero(c, 362, 92, 32, true);
  },
  punch(c, d) {
    useGlyph(c, d, 84, 140, 70);
    ground(c, 170, 244, 266);
    hero(c, 216, 152, 34);
    // One big fist.
    stroke(c, INK, 27, () => { c.moveTo(236, 196); c.lineTo(292, 186); });
    stroke(c, '#efcf9c', 15, () => { c.moveTo(236, 196); c.lineTo(292, 186); });
    blob(c, C.coral, () => c.arc(298, 184, 21, 0, 7), 7);
    purse(c, 374, 200, 48);
    for (const [x, y, r] of [[332, 88, 17], [378, 60, 20], [420, 96, 16]]) {
      blob(c, C.mustard, () => c.arc(x, y, r, 0, 7), 6);
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) dot(c, x + dx * r * 0.3, y + dy * r * 0.3, r * 0.15, C.brick);
    }
  },
  topple(c, d) {
    useGlyph(c, d, 74, 140, 66);
    ground(c, 144, 244, 292);
    hero(c, 176, 158, 31);
    stroke(c, INK, 25, () => { c.moveTo(194, 200); c.lineTo(226, 186); });
    stroke(c, '#efcf9c', 14, () => { c.moveTo(194, 200); c.lineTo(226, 186); });
    blob(c, C.coral, () => c.arc(234, 184, 18, 0, 7), 7);
    // Three biscuits, the first already leaning on the next.
    for (const [x, h, a] of [[282, 96, 0.42], [338, 136, 0.2], [400, 180, 0]]) {
      c.save();
      c.translate(x, 244);
      c.rotate(a);
      blob(c, '#d08a3c', () => c.roundRect(-40, -h, 40, h, 9), 8);
      stroke(c, '#fff0cf', 11, () => { c.moveTo(-20, -h + 15); c.lineTo(-20, -15); });
      c.restore();
    }
    arrow(c, 214, 78, 104, 0.12);
  },
  stack(c, d) {
    useGlyph(c, d, 62, 112, 56);
    ground(c, 8, 432, 268);
    const cookie = (x: number, y: number, a = 0) => {
      c.save();
      c.translate(x, y);
      c.rotate(a);
      blob(c, '#d08a3c', () => c.roundRect(-31, -17, 62, 34, 9), 7);
      stroke(c, '#fff0cf', 8, () => { c.moveTo(-22, 0); c.lineTo(22, 0); });
      c.restore();
    };
    // The tower, already bending over, and the stairs it turns into.
    for (let i = 0; i < 6; i++) cookie(160 + i * i * 1.7, 248 - i * 35, i * 0.055);
    arrow(c, 222, 92, 62, 0.5);
    for (let col = 0; col < 3; col++) for (let row = 0; row <= col; row++) cookie(276 + col * 63, 248 - row * 35);
    hero(c, 402, 104, 27, true);
  },
  bop(c) {
    hero(c, 96, 40, 27, true);
    arrow(c, 96, 112, 52, Math.PI / 2);
    mope(c, 96, 230, 52);
    arrow(c, 184, 210, 74, 0, C.butter);
    cushion(c, 344, 222, 66);
    hero(c, 344, 66, 30, true);
    heart(c, 428, 110, 18);
    heart(c, 262, 90, 14);
  },
  pocket(c, d) {
    useGlyph(c, d, 88, 144, 70);
    // The cushion, the back of the pocket, then the hero, then the front of it.
    blob(c, '#f3cf7a', () => c.roundRect(178, 88, 256, 200, 40));
    blob(c, '#1b2440', () => { c.moveTo(196, 118); c.quadraticCurveTo(306, 96, 416, 118); c.lineTo(410, 180); c.lineTo(202, 180); c.closePath(); });
    hero(c, 306, 74, 36, true);
    blob(c, '#5a88bd', () => { c.moveTo(192, 120); c.quadraticCurveTo(306, 176, 420, 120); c.lineTo(410, 236); c.lineTo(306, 280); c.lineTo(202, 236); c.closePath(); });
    c.setLineDash([15, 11]);
    stroke(c, '#ffbf45', 7, () => { c.moveTo(210, 146); c.quadraticCurveTo(306, 194, 402, 146); });
    stroke(c, '#ffbf45', 7, () => { c.moveTo(218, 166); c.lineTo(219, 226); c.lineTo(306, 262); c.lineTo(393, 226); c.lineTo(394, 166); });
    c.setLineDash([]);
    heart(c, 306, 216, 17);
  },
  gap(c, d) {
    jumpGlyph(c, d, 220, 226, 48);
    ground(c, 6, 164, 128);
    ground(c, 306, 164, 128, C.butter);
    hopLine(c, 78, 96, 362, 96, 120);
    hero(c, 64, 78, 32);
    arrow(c, 372, 60, 80, Math.PI / 2 + 0.1);
  },
  float(c, d) {
    jumpGlyph(c, d, 96, 146, 72);
    stroke(c, C.butter, 11, () => c.arc(96, 146, 90, -2.4, 2.4));
    for (const x of [244, 292, 336]) stroke(c, INK, 5, () => { c.moveTo(x, 92); c.lineTo(290, 158); });
    for (let i = 0; i < 5; i++) blob(c, i % 2 ? C.pink : C.coral, () => c.ellipse(210 + i * 40, 84 - Math.sin((i / 4) * Math.PI) * 26, 32, 26, 0, 0, 7), 7);
    blob(c, C.butter, () => c.ellipse(290, 50, 34, 26, 0, 0, 7), 7);
    hero(c, 290, 178, 32, true);
    arrow(c, 404, 104, 110, Math.PI / 2);
  },
  friend(c) {
    friend(c, 128, 180, 68);
    arrow(c, 230, 176, 176, 0);
    stroke(c, C.tail, 11, () => { c.moveTo(214, 262); c.bezierCurveTo(262, 220, 300, 300, 342, 254); c.bezierCurveTo(366, 228, 398, 262, 424, 246); });
  },
  zip(c) {
    // Shut on the left of the slider, gaping on the right.
    blob(c, '#93c9cc', () => c.roundRect(10, 44, 420, 214, 22));
    blob(c, INK, () => { c.moveTo(196, 150); c.bezierCurveTo(280, 90, 340, 84, 430, 84); c.lineTo(430, 216); c.bezierCurveTo(340, 216, 280, 210, 196, 150); }, 0);
    for (let i = 0; i < 7; i++) for (const s of [-1, 1]) blob(c, C.mustard, () => c.roundRect(24 + i * 24 + (s > 0 ? 9 : 0), 150 + (s > 0 ? -2 : -16), 14, 18, 4), 4);
    for (let i = 0; i < 7; i++) for (const s of [-1, 1]) {
      const t = (i + 0.7) / 7;
      blob(c, C.mustard, () => c.roundRect(204 + i * 32, 141 + s * 66 * Math.sin(Math.min(1, t * 1.25) * 1.57), 16, 18, 4), 4);
    }
    blob(c, C.teal, () => c.roundRect(158, 116, 66, 68, 16));
    blob(c, C.coral, () => c.roundRect(170, 166, 42, 92, 18));
    arrow(c, 244, 150, 150, 0);
  },
  shell(c) {
    snail(c, 92, 214, 62, false);
    // What it is thinking of, and where that went.
    dot(c, 186, 96, 9, C.white);
    dot(c, 208, 76, 13, C.white);
    blob(c, C.white, () => c.ellipse(310, 84, 92, 74, 0, 0, 7));
    spiral(c, 310, 84, 48);
    arrow(c, 232, 226, 176, 0);
  },
  roll(c, d) {
    moveGlyph(c, d, 62, 84, 50);
    ground(c, 8, 244, 424);
    pusher(c, 168, 156, 32);
    yarn(c, 282, 172, 72, C.teal);
    arrow(c, 368, 172, 66, 0);
    stroke(c, C.teal, 9, () => { c.moveTo(12, 236); c.lineTo(250, 236); });
  },
  uphill(c) {
    // Straight behind it: up it goes. Off to one side: back it comes.
    const hill = (x: number, w: number, h: number) => blob(c, C.cream, () => { c.moveTo(x, 268); c.lineTo(x + w, 268 - h); c.lineTo(x + w, 268); c.closePath(); });
    hill(4, 268, 134);
    yarn(c, 158, 132, 48, C.teal);
    pusher(c, 68, 158, 25, -0.12);
    arrow(c, 206, 78, 72, -0.46, C.leaf);
    c.save();
    c.translate(300, 0);
    hill(0, 136, 96);
    yarn(c, 34, 206, 32, C.teal, 7);
    arrow(c, 96, 128, 70, Math.PI - 0.66);
    hero(c, 112, 66, 18);
    c.restore();
  },
  launch(c, d) {
    ground(c, 4, 250, 300);
    blob(c, '#d8a866', () => c.roundRect(316, 92, 120, 200, 8));
    stroke(c, '#9c6a34', 6, () => { for (const y of [130, 168, 206, 244]) { c.moveTo(324, y); c.lineTo(430, y); } });
    // The button, with somebody about to land on it.
    blob(c, C.teal, () => c.roundRect(26, 226, 100, 28, 10), 7);
    blob(c, C.coral, () => c.roundRect(40, 204, 72, 24, 12), 7);
    hero(c, 76, 68, 25, true);
    arrow(c, 76, 134, 60, Math.PI / 2);
    // The pad, and the ball on its way.
    blob(c, C.coral, () => c.roundRect(182, 232, 112, 22, 10), 7);
    c.setLineDash([5, 16]);
    stroke(c, C.teal, 11, () => { c.moveTo(238, 226); c.quadraticCurveTo(236, 20, 356, 40); });
    c.setLineDash([]);
    yarn(c, 238, 190, 38, C.teal);
    yarn(c, 374, 54, 34, C.teal);
    void d;
  },
  climb(c) {
    blob(c, '#d8a866', () => c.roundRect(212, 64, 222, 226, 8));
    stroke(c, '#9c6a34', 6, () => { for (const y of [106, 150, 194, 238]) { c.moveTo(224, y); c.lineTo(428, y); } });
    yarn(c, 330, 34, 34, C.teal);
    stroke(c, INK, 23, () => { c.moveTo(306, 60); c.quadraticCurveTo(202, 48, 200, 96); c.lineTo(200, 276); });
    stroke(c, C.teal, 13, () => { c.moveTo(306, 60); c.quadraticCurveTo(202, 48, 200, 96); c.lineTo(200, 276); });
    hero(c, 170, 152, 33, true);
    arrow(c, 74, 232, 150, -Math.PI / 2);
  },
  squeeze(c) {
    // Too fat. Round and round it goes. Now it fits.
    hoopRing(c, 98, 86, 50);
    yarn(c, 64, 92, 62, '#ee7f63');
    stroke(c, INK, 26, () => { c.moveTo(128, 20); c.lineTo(168, 60); c.moveTo(168, 20); c.lineTo(128, 60); });
    stroke(c, C.coral, 14, () => { c.moveTo(128, 20); c.lineTo(168, 60); c.moveTo(168, 20); c.lineTo(128, 60); });
    stroke(c, '#ee7f63', 11, () => { c.moveTo(22, 214); c.bezierCurveTo(96, 176, 150, 188, 166, 222); c.bezierCurveTo(176, 262, 80, 286, 62, 246); c.bezierCurveTo(52, 210, 128, 206, 206, 236); });
    arrow(c, 192, 230, 62, 0.1, '#ee7f63');
    hoopRing(c, 346, 196, 62);
    yarn(c, 346, 196, 44, C.mustard);
    arrow(c, 300, 76, 104, 0, C.leaf);
  },
  back(c) {
    yarn(c, 88, 186, 66, C.teal);
    arrow(c, 306, 196, 136, Math.PI);
    ground(c, 8, 254, 424);
    hero(c, 366, 158, 36);
    stroke(c, INK, 11, () => { c.moveTo(352, 66); c.quadraticCurveTo(352, 34, 374, 34); c.quadraticCurveTo(398, 36, 392, 58); c.quadraticCurveTo(386, 70, 374, 76); c.lineTo(374, 86); });
  },
  bridge(c, d) {
    useGlyph(c, d, 220, 218, 66);
    c.save();
    c.translate(0, -62);
    ground(c, 14, 168, 122);
    ground(c, 304, 168, 122);
    const stripes = [C.coral, C.teal, C.mustard, C.coral, C.teal, C.mustard, C.coral, C.teal];
    stripes.forEach((s, i) => blob(c, s, () => c.roundRect(112 + i * 27, 142 - Math.sin(((i + 0.5) / 8) * Math.PI) * 30, 27, 44, 9), 6));
    c.restore();
  },
};

function frame(c: Ctx, w: number, h: number, pic: Picture, d: Device) {
  // Draw to fit, centred.
  const k = Math.min(w / W, h / H);
  c.save();
  c.translate(c.canvas.width / 2 - (W * k) / 2, 0);
  c.scale(k, k);
  PICTURES[pic](c, d);
  c.restore();
}

const texture = (cv: HTMLCanvasElement) => {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};

/** Cardboard sign on a post. Call `show` to redraw it for another device. */
export function pictureSign(pic: Picture) {
  const w = 2.35;
  const h = 1.68;
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = Math.round((512 * h) / w);
  const c = cv.getContext('2d')!;
  const tex = texture(cv);
  const show = (d: Device) => {
    c.fillStyle = '#d9b27c';
    c.fillRect(0, 0, cv.width, cv.height);
    const rng = new Rng(pic.length * 7);
    for (let i = 0; i < 500; i++) {
      c.fillStyle = rng.chance(0.5) ? 'rgba(90,55,20,.12)' : 'rgba(255,240,210,.16)';
      c.fillRect(rng.range(0, 512), rng.range(0, cv.height), rng.range(2, 14), 1.4);
    }
    blob(c, '#fdf3dd', () => c.roundRect(16, 16, cv.width - 32, cv.height - 32, 34), 0);
    c.setLineDash([18, 14]);
    stroke(c, '#d2b88e', 5, () => c.roundRect(26, 26, cv.width - 52, cv.height - 52, 26));
    c.setLineDash([]);
    c.save();
    c.translate(0, 40);
    frame(c, 432, cv.height - 78, pic, d);
    c.restore();
    tex.needsUpdate = true;
  };
  show('pad');
  const root = new THREE.Group();
  const top = new THREE.Group();
  const face = mesh(new THREE.PlaneGeometry(w - 0.05, h - 0.05), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }), 0, 0, 0.056);
  face.castShadow = false;
  top.add(mesh(softBox(w, h, 0.1, 0.05, 2), fabric('corrugated', C.kraft, { tile: 0.5 })), face);
  top.position.y = 0.8 + h / 2;
  root.add(top, mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.5, 10), fabric('wood', '#e2bd86', { repeat: [0.4, 1] }), 0, 0.75, -0.1));
  return { root, show };
}

const bubbles = new Map<string, THREE.CanvasTexture>();
function bubbleTexture(pic: Picture, d: Device) {
  const key = `${pic}/${d}`;
  const hit = bubbles.get(key);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  cv.width = 384;
  cv.height = 352;
  const c = cv.getContext('2d')!;
  const shape = (o: number, fill: string) => blob(c, fill, () => {
    c.roundRect(10 + o, 10 + o, 364 - o * 2, 270 - o * 2, 60 - o);
    c.moveTo(150 + o, 276 - o);
    c.lineTo(234 - o, 276 - o);
    c.lineTo(192, 342 - o * 1.7);
    c.closePath();
  }, 0);
  shape(0, INK);
  shape(12, '#fdf3dd');
  c.save();
  c.translate(0, 44);
  frame(c, 300, 200, pic, d);
  c.restore();
  const t = texture(cv);
  bubbles.set(key, t);
  return t;
}

/** Speech bubble that always draws on top. */
export class Bubble {
  sprite: THREE.Sprite;
  private k = 0;
  private device: Device = 'pad';
  constructor(public pic: Picture, private size = 2.2) {
    // Brighter than white, to survive the tone mapping.
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: bubbleTexture(pic, 'pad'), depthTest: false, depthWrite: false, color: new THREE.Color(1.5, 1.5, 1.5) }));
    this.sprite.center.set(0.5, 0);
    this.sprite.renderOrder = 6;
    this.sprite.visible = false;
  }
  draw(pic: Picture, d: Device) {
    if (this.pic === pic && this.device === d) return;
    this.device = d;
    this.pic = pic;
    this.sprite.material.map = bubbleTexture(pic, d);
  }
  update(dt: number, on: boolean, t: number) {
    this.k = Math.max(0, Math.min(1, this.k + (on ? dt : -dt) * 5));
    const s = this.size * (this.k + Math.sin(this.k * Math.PI) * 0.22);
    this.sprite.visible = this.k > 0;
    this.sprite.scale.set(Math.max(0.001, s), Math.max(0.001, s * (352 / 384)), 1);
    this.sprite.material.rotation = Math.sin(t * 2.6) * 0.035;
  }
}
