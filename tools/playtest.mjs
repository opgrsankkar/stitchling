/**
 * Automated playtest: drives the real game in a headless browser and checks
 * each mechanic, then lets bots play the level from start to zip: a tidy one,
 * walking and running, one that just holds right, at both camera angles, and a
 * clumsy one that mashes buttons like a small child.
 *
 *   npm run playtest              all parts, side by side
 *   npm run playtest -- pocket   just one part
 *
 * The simulation is stepped synchronously, so results do not depend on wall
 * clock. That lets the independent parts run side by side in separate pages.
 *
 * Uses installed Chrome; set CHROME_PATH to use another Chromium build.
 */
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { port: 0 }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
});
const errors = [];
const ALL = ['hands', 'mend', 'ribbon', 'pocket', 'oops', 'bounds', 'steer', 'zip', 'kitten', 'gamepad', 'touch', 'phone', 'quality', 'walk', 'run', 'right45', 'right27', 'child1', 'child2', 'child3',
  'biscuits', 'climb', '2walk', '2run', '2right45', '2right27', '2child1', '2child2', '2child3', '2child4', '2child5'];
/** Parts that play level 2. */
const second = (part) => part === 'biscuits' || part === 'climb' || part.startsWith('2');
const picked = process.argv.slice(2).filter((a) => ALL.includes(a));
const PARTS = picked.length ? picked : ALL;

async function boot(page, part = '') {
  await page.goto(url + (second(part) ? '?level=2' : ''));
  await page.waitForSelector('body.ready', { timeout: 30000 });
}

async function runPart(part) {
  const t0 = Date.now();
  const size = { touch: { width: 1024, height: 768 }, phone: { width: 844, height: 390 } }[part];
  const context = await browser.newContext(size ? { viewport: size, screen: size, hasTouch: true, isMobile: true } : { viewport: { width: 640, height: 360 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`[${part}] ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`[${part}] ${m.text()}`));
  // A save from before right was always screen right.
  if (part === 'steer') await context.addInitScript(() => localStorage.setItem('stitchling', JSON.stringify({ controls: 'path', music: 0.4 })));
  // A part that breaks counts as one failure and leaves the others running.
  const results = await boot(page, part).then(() => (part === 'touch' ? touch(page) : part === 'phone' ? phone(page) : part === 'quality' ? quality(page) : page.evaluate(suite, part))).catch((e) => [{ name: `${part} runs to the end`, ok: false, note: e.message.split('\n')[0] }]);
  await context.close();
  console.log(`-- ${part}: ${results.length} checks in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  return results;
}

/** Starting or resuming a level on a phone fills the screen. */
async function phone(page) {
  const out = [];
  const look = () => page.evaluate(() => ({ full: !!document.fullscreenElement, mode: window.game.mode }));
  const check = (name, s, full) => out.push({ name, ok: s.full === full && s.mode === 'play', note: `${s.mode}, fullscreen ${s.full}` });
  const settle = () => page.waitForTimeout(500);
  await page.tap('#btn-play', { timeout: 10000 });
  await settle();
  check('phone: Play fills the screen', await look(), true);
  await page.evaluate(() => document.exitFullscreen());
  await settle();
  await page.evaluate(() => window.game.pause(true));
  await page.tap('#btn-resume', { timeout: 10000 });
  await settle();
  check('phone: Resume fills it again', await look(), true);
  return out;
}

/** Auto graphics settles where the game holds 60 frames a second. Fed made-up frame times. */
async function quality(page) {
  await page.setViewportSize({ width: 1920, height: 1080 });
  return page.evaluate(() => {
    const out = [];
    const check = (name, ok, note = '') => out.push({ name, ok: !!ok, note: String(note) });
    const g = window.game, s = g.stage, r = s.renderer;
    g.input.script = { x: 0, y: 0, held: new Set() }; // the page's own frames leave quality alone
    const run = (fps, seconds) => { for (let t = 0; t < seconds; t += 1 / fps) s.autoQuality(1 / fps); return s.quality; };
    const from = (q) => s.setQuality(q);
    const woolly = [];
    s.scene.traverse((m) => m.isMesh && [m.material].flat().forEach((x) => x.sheen > 0 && woolly.push([x, x.sheen])));
    const shadows = () => { let n = 0; for (let i = 0; i < 6; i++) { s.render(); n += r.shadowMap.autoUpdate || i % 2 === 0 ? 1 : 0; } return n; };

    from('high');
    check('auto: 60 frames a second keeps the best looks', run(60, 20) === 'high', s.quality);
    run(45, 1.5); run(60, 5);
    check('auto: so does one slow second', run(45, 1.5) === 'high', s.quality);
    from('high');
    check('auto: a steady 50 is not good enough', run(50, 4.5) === 'low', s.quality);
    check('auto: once 60 is reached it stays there', run(60, 20) === 'low', s.quality);
    from('high');
    check('auto: a very slow machine gets there within 4 seconds', run(12, 4) === 'least', s.quality);
    check('least: draws 540 lines', r.domElement.height === 540, r.domElement.height);
    check('low: cloth has no sheen', woolly.length > 50 && woolly.every(([m]) => m.sheen === 0), woolly.length);
    check('low: shadows are drawn every other frame', shadows() === 3);
    from('low');
    check('low: draws 720 lines', r.domElement.height === 720, r.domElement.height);
    from('high');
    check('high: full sharpness, sheen and shadows come back', r.domElement.height === 1080 && woolly.every(([m, v]) => m.sheen === v) && shadows() === 6, r.domElement.height);
    return out;
  });
}

/** Real finger taps on a tablet-sized page. */
async function touch(page) {
  const out = [];
  const check = (name, ok, note = '') => out.push({ name, ok: !!ok, note: String(note) });
  await page.tap('#btn-play', { timeout: 10000 }).catch(async (e) => { throw new Error(`Play cannot be tapped (${await page.evaluate(() => `${window.game?.mode}, ${document.body.outerHTML.slice(0, 60)}`)}) ${e.message}`); });
  await page.waitForFunction(() => window.game.mode === 'play');
  for (const [i, x] of [[0, 67], [1, 84], [2, 151.5]]) {
    // Fall three times, then wait for the camera to settle on the kit.
    const at = await page.evaluate(([i, x]) => {
      const g = window.game, p = g.player, s = g.mending.sites[i];
      g.pause(false); // it pauses itself whenever another page takes the focus
      for (const e of g.enemies()) e.alive = false;
      g.warp(x, 0);
      for (let n = 0; n < 3; n++) {
        p.body.pos.set(x, s.lip + 0.02, 0); p.body.vel.set(0, 0, 0);
        for (let k = 0; k < 12; k++) g.step(1 / 120);
        p.body.pos.x = (s.x0 + s.x1) / 2;
        for (let k = 0; k < 480; k++) g.step(1 / 120);
      }
      for (let k = 0; k < 90; k++) g.frame(1 / 60);
      if (!s.kit) throw new Error(`no kit at gap ${i + 1} after ${s.falls} falls (${g.mode}, ${p.mode}, x ${p.body.pos.x.toFixed(1)}, seam ${g.kitten.seam.isOpen})`);
      const v = g.stage.irisCentre.clone();
      g.stage.toScreen(s.kit.pos.clone().setY(s.kit.pos.y + 0.4), v);
      return [v.x * innerWidth, (1 - v.y) * innerHeight];
    }, [i, x]);
    await page.touchscreen.tap(...at);
    const ok = await page.waitForFunction((i) => !!window.game.mending.sites[i].bridge, i, { timeout: 3000 }).then(() => true, () => false);
    check(`touch: tapping the kit at gap ${i + 1} knits the bridge`, ok, at.map(Math.round).join(','));
  }
  return out;
}

/** Runs inside the page. */
async function suite(part) {
  const two = part.startsWith('2');
  if (two) part = part.slice(1);
  const g = window.game;
  const out = [];
  const held = new Set();
  g.input.script = { x: 0, y: 0, held };
  const STEP = 1 / 120;
  const p = g.player;
  const pos = p.body.pos;
  /** Raw stick: x is right on screen, y is up on screen. */
  const stick = (x, y, ...a) => { g.input.script.x = x; g.input.script.y = y; held.clear(); a.forEach((k) => held.add(k)); };
  /** Pushes the stick so that the hero heads along the path (x) and away from the camera (y). */
  const keys = (x, y, ...a) => { const c = Math.cos(g.stage.yaw), s = Math.sin(g.stage.yaw); stick(c * x - s * y, s * x + c * y, ...a); };
  /** The furthest the hero ever moved in one step while under control. More than a stride is a glitch. */
  const leapt = { far: 0, at: '' };
  /** Runs the simulation synchronously until `until` is true or time is up. */
  const run = (sec, until, each) => {
    for (let t = 0; t < sec; t += STEP) {
      each?.(t);
      g.input.poll();
      const [px, pz, free] = [pos.x, pos.z, p.mode === 'play'];
      g.step(STEP);
      const far = Math.hypot(pos.x - px, pos.z - pz);
      if (free && p.mode === 'play' && far > leapt.far) { leapt.far = far; leapt.at = `${px.toFixed(1)} to ${pos.x.toFixed(1)}, z ${pos.z.toFixed(1)}`; }
      if (until?.()) return true;
    }
    return !until;
  };
  const fresh = (x, z = 0) => { g.god = false; g.newGame(); keys(0, 0); g.warp(x, z); run(0.1); };
  const check = (name, ok, note = '') => out.push({ name, ok: !!ok, note: String(note) });
  const purse = (x) => g.entities.find((e) => e.left !== undefined && Math.abs(e.body.pos.x - x) < 0.6);
  /** Sets the hero down beside a purse. */
  const beside = (x, dx = -1.3, dz = 0) => { const q = purse(x).body.pos; g.warp(x + dx, q.z + dz); run(0.1); };
  const plant = (x) => g.entities.find((e) => e.picked !== undefined && Math.abs(e.body.pos.x - x) < 0.6);
  const jump = (sec = 0.9) => { keys(0, 0, 'jump'); run(sec); keys(0, 0); run(0.25); };
  /** Presses the hand button once and lets the punch finish. */
  const punch = (sec = 0.3) => { keys(0, 0, 'use'); run(0.03); keys(0, 0); run(sec); };
  const mopes = () => [...g.enemies()].filter((e) => e.name === 'mope');
  const clear = () => { for (const e of g.enemies()) e.alive = false; run(0.02); };

  if (part === 'hands') {
  // --- movement numbers
  fresh(5); clear();
  let top = 0;
  keys(0, 0, 'jump'); run(0.9, null, () => (top = Math.max(top, pos.y)));
  check('held jump clears 4 tiles', top > 4.05 && top < 4.6, top.toFixed(2));
  fresh(5); clear(); top = 0;
  keys(0, 0, 'jump'); run(0.05); keys(0, 0); run(0.8, null, () => (top = Math.max(top, pos.y)));
  check('tapped jump is short', top > 0.8 && top < 2.4, top.toFixed(2));
  fresh(3); clear(); keys(1, 0, 'run'); run(0.8);
  const vx = p.body.vel.x; const x0 = pos.x;
  keys(1, 0, 'run', 'jump'); run(0.1); run(2, () => p.body.grounded);
  check('running jump distance', pos.x - x0 > 5.5, `${(pos.x - x0).toFixed(2)} tiles at ${vx.toFixed(1)}/s`);

  // --- purses
  const shut = () => g.entities.filter((e) => e.left > 0).length;
  const by = (x, dx, dz) => { fresh(5); clear(); beside(x, dx, dz); };
  for (const [from, dx, dz] of [['the left', -1.3, 0], ['the right', 1.3, 0], ['behind', 0, -1.3], ['in front', 0, 1.3]]) {
    by(16.5, dx, dz); p.facing = 1; punch(); run(3.5, () => g.buttons === 3);
    check(`a punch from ${from} opens the purse, and its buttons come to the hero`, purse(16.5).open && g.buttons === 3, `${g.buttons} buttons`);
  }
  by(16.5); p.facing = -Math.PI / 2; punch(); check('the hero turns to it, even with their back to it', purse(16.5).open);
  punch(3); check('an empty purse gives nothing more', g.buttons === 3 && purse(16.5).open, g.buttons);
  by(16.5, -3.2); p.facing = Math.PI / 2; const all = shut(); punch(); check('a punch at thin air does nothing', shut() === all && p.mode === 'play' && g.landed === 0);
  by(16.5); pos.set(16.5, 3, purse(16.5).body.pos.z); run(1, () => purse(16.5).open); run(3.5, () => g.buttons === 3);
  check('landing on a purse opens it too', purse(16.5).open && g.buttons === 3, g.buttons);
  by(16.5); pos.y = 0.6; punch(); check('so does a punch in mid-air', purse(16.5).open);
  by(94.8, -1.6); let hits = 0; const paid = []; for (; hits < 6 && !purse(94.8).open; hits++) { punch(0.4); run(2.5); paid.push(g.buttons); }
  check('the big purse pays out over three punches', hits === 3 && g.buttons === 10, paid.join(', '));
  by(94.8, -1.6); for (let i = 0; i < 14; i++) { held.add('use'); run(0.04); held.delete('use'); run(0.04); } run(3);
  check('mashing the button punches again and again', purse(94.8).open && g.buttons === 10, g.buttons);
  by(64); punch(); run(4, () => g.buttons >= 10);
  check('the purse with a heart is worth ten buttons', g.buttons === 10, g.buttons);
  by(101.5); punch(); run(4, () => p.star > 0);
  check('the star comes to the hero by itself', p.star > 0, p.star.toFixed(1));
  by(16.5); for (let i = 0; i < 10; i++) g.frame(1 / 60);
  check('beside a purse, a picture shows which button to press', g.bubble.sprite.visible && g.bubble.pic === 'punch', g.bubble.pic);
  punch(); for (let i = 0; i < 40; i++) g.frame(1 / 60); check('and goes away once it has been pressed', !g.bubble.sprite.visible);
  // Holding right slides past along the near edge: close enough to punch, but never blocked.
  fresh(4); clear(); let within = new Set(); let slow = 99;
  stick(1, 0); run(5.2, () => pos.x > 26, () => { if (g.inReach()?.left) within.add(Math.round(g.inReach().body.pos.x)); if (pos.x > 13 && pos.x < 20) slow = Math.min(slow, p.body.vel.x); }); stick(0, 0);
  check('holding right passes the first purse within reach, and is not blocked by it', within.has(17) && slow > 3.6, `reached ${[...within]}, slowest ${slow.toFixed(1)}/s`);
  fresh(27.3, 0); clear(); p.facing = Math.PI / 2; punch(); check('punching a spool is harmless', p.mode === 'play' && p.body.grounded);
  g.newGame(); check('a new game shuts every purse again', shut() === all, shut());

  // --- things that grow
  fresh(20, -1.5); clear(); keys(1, 0); run(0.6); keys(0, 0);
  check('walking into cotton stuffs the hero', p.form === 1 && plant(21.2).picked, p.form);
  fresh(74, 2.7); clear(); keys(1, 0); run(0.6); keys(0, 0);
  check('walking into the flower gives the parachute', p.form === 2 && plant(75.5).picked, p.form);
  g.buttons = 0; g.collectPower('bloom', pos.clone()); g.collectPower('fluff', pos.clone());
  check('power-ups the hero already has turn into buttons', p.form === 2 && g.buttons === 20, `form ${p.form}, ${g.buttons} buttons`);
  g.buttons = 0; g.warp(74, 2.7); keys(1, 0); run(0.6); keys(0, 0); check('a plant can only be picked once', g.buttons === 0);

  // --- parachute
  const drop = (form, ...a) => { fresh(75); clear(); p.setForm(form); pos.y = 7; keys(0, 0, ...a); let fast = 0; const t = { s: 0 }; run(6, () => p.body.grounded, () => { t.s += STEP; fast = Math.max(fast, -p.body.vel.y); }); keys(0, 0); return { fast, sec: t.s }; };
  const chute = drop(2, 'jump'), plain = drop(2), none = drop(1, 'jump');
  check('holding jump floats down under the flower', chute.fast < 2.7 && chute.sec > 2.2, `${chute.fast.toFixed(1)}/s for ${chute.sec.toFixed(1)}s`);
  check('without holding jump, or without the flower, the fall is normal', plain.fast > 15 && none.fast > 15, `${plain.fast.toFixed(1)}/s and ${none.fast.toFixed(1)}/s`);
  fresh(84); clear(); p.setForm(2); keys(1, 0, 'jump'); run(3, () => p.body.grounded && pos.x > 87);
  check('the parachute carries the hero over a gap', pos.x > 89 && p.mode === 'play', `x ${pos.x.toFixed(1)}`);
  // The cushion hill: up its steps, take the flower, and follow the buttons down.
  fresh(118, -3); clear();
  for (const [x, y] of [[120.2, 1], [121.85, 2], [123.5, 3], [125.15, 4]]) {
    run(3, () => p.body.grounded && pos.y > y - 0.05, () => { const dx = x - pos.x, dz = -6.6 - pos.z, l = Math.hypot(dx, dz) || 1, k = Math.min(1, l * 1.6); keys((dx / l) * k, (-dz / l) * k, ...(pos.y < y - 0.02 && (l < 2 || p.body.vel.y > 0) && (p.body.grounded || p.body.vel.y > 0) ? ['jump'] : [])); if (p.body.grounded && Math.random() < 0.1) held.delete('jump'); });
  }
  keys(0, 0); run(0.4); check('the cushion hill can be climbed to the flower', p.form === 2 && pos.y > 3.9, `y ${pos.y.toFixed(1)} form ${p.form}`);
  g.buttons = 0; const trail = g.level.coins.filter((c) => c.x > 125.3 && c.x < 132 && c.y > 1 && c.z < 0);
  run(5, () => p.body.grounded && pos.x > 127, () => { const c = trail.find((q) => !q.got && q.y < pos.y + 1.6); const t = c ?? { x: 134, z: 0 }; const dx = t.x - pos.x, dz = t.z - pos.z, l = Math.hypot(dx, dz) || 1; keys(dx / l, -dz / l, 'jump'); });
  check('and floated down from, along the buttons', g.buttons >= 5 && p.mode === 'play', `${g.buttons} of ${trail.length}, x ${pos.x.toFixed(1)}`);
  }

  if (part === 'mend') {
    /** Sets one Mope down at x and removes the others. */
    const only = (x) => { const [keep, ...rest] = mopes(); for (const e of rest) e.alive = false; run(0.02); keep.body.pos.set(x, 0, 0); keep.body.vel.set(0, 0, 0); keep.active = true; return keep; };
    const clicks = []; const fx = g.audio.fx.bind(g.audio); g.audio.fx = (n, k) => { clicks.push(n); fx(n, k); };
    const still = (m, x) => m.alive && m.done && Math.abs(m.body.pos.x - x) < 0.6 && Math.abs(m.body.pos.y) < 0.05;

    // --- the pin click
    fresh(104); clicks.length = 0; let m = only(104.2); pos.y = 3; run(1, () => m.done);
    check('a bop clicks the pin shut', m.done && clicks.includes('click') && p.mode === 'play', clicks.join(' '));
    check('the hero bounces up off it', p.body.vel.y > 10, p.body.vel.y.toFixed(1));
    keys(-1, 0); run(1.2); keys(0, 0); const kept = m.body.pos.x; run(8);
    check('the cushion stays where it is', still(m, kept), `x ${m.body.pos.x.toFixed(1)}`);
    check('a mended Mope never bumps the hero', !g.oops.length || g.oops.at(-1).cause !== 'mope' || !p.stun);

    // --- bouncing on the cushion
    const bounce = (...a) => { g.warp(kept, 0); pos.y = 2; keys(0, 0, ...a); run(1, () => p.body.vel.y > 5); let top = 0; run(1.4, () => p.body.vel.y < 0, () => (top = Math.max(top, pos.y))); keys(0, 0); return top; };
    const low = bounce(), high = bounce('jump');
    check('the cushion can be bounced on, higher with jump held', low > 2 && high > 4.5 && high > low + 1, `${low.toFixed(1)} and ${high.toFixed(1)} tiles`);
    let times = 0, was = false; g.warp(kept, 0); pos.y = 2;
    run(6, null, () => { const up = p.body.vel.y > 12; if (up && !was) times++; was = up; });
    check('it keeps on bouncing', times >= 4 && still(m, kept), `${times} bounces in 6s`);
    for (const dir of [1, -1]) {
      g.warp(kept - dir * 3, 0); keys(dir, 0); const ok = run(3, () => (pos.x - kept) * dir > 1.4); keys(0, 0);
      check(`walking into a cushion hops over it (${dir > 0 ? 'forwards' : 'backwards'})`, ok, `x ${(pos.x - kept).toFixed(1)}`);
    }

    // --- every other way mends too, and nothing leaves the screen
    fresh(100); m = only(103); p.star = 8; keys(1, 0); run(1.5, () => m.done); keys(0, 0); run(1.5);
    check('the star mends a Mope on the way past', m.done && m.alive && Math.abs(m.body.pos.x - 103) < 2.5 && m.body.pos.y > -0.05, `at ${m.body.pos.x.toFixed(1)}, ${m.body.pos.y.toFixed(1)}`);

    // --- a punch does not mend, it buys time
    fresh(104); m = only(105.2); p.facing = Math.PI / 2; punch(); const far = m.body.pos.x;
    check('a punch rolls a Mope back, dizzy but not mended', !m.done && m.dizzy > 1 && far > 105.6, `x ${far.toFixed(1)}, dizzy ${m.dizzy.toFixed(1)}s`);
    g.oops.length = 0; pos.set(m.body.pos.x, 0.01, m.body.pos.z); run(0.5); check('a dizzy Mope does not bump the hero', !g.oops.length && !p.stun);
    pos.set(m.body.pos.x, 3, m.body.pos.z); p.body.vel.set(0, 0, 0); run(1, () => m.done); check('and can be bopped as usual', m.done);
    fresh(104); m = only(105.2); p.facing = Math.PI / 2; punch(); g.warp(99, 0); m.dir = 1; run(3); check('it gets over it', !m.done && m.dizzy <= 0 && m.harmful());
    fresh(67.4); m = only(68.3); p.facing = Math.PI / 2; for (let i = 0; i < 5; i++) { punch(0.2); keys(1, 0); run(0.08); keys(0, 0); } run(1);
    check('it cannot be knocked into a gap', m.alive && m.body.pos.y > -0.05, `x ${m.body.pos.x.toFixed(1)}`);
    fresh(104); m = only(105.2); m.mend(g); run(0.5); p.facing = Math.PI / 2; punch(); check('a cushion only wobbles', m.done && m.dizzy <= 0 && Math.abs(m.body.pos.x - 105.2) < 0.3);
    fresh(66); m = only(66.4); m.dir = 1; g.warp(63, 0); run(12);
    check('a Mope turns back at a gap', m.alive && m.body.pos.y > -0.05, `x ${m.body.pos.x.toFixed(1)}`);

    // --- the Yarnail is not in this level, but later ones need it
    const { Yarnail } = await import('/src/entities/enemies.ts');
    fresh(112); clear(); m = new Yarnail(112.1, 0, 0); m.active = true; g.spawn(m); pos.y = 3; run(1, () => m.mode === 'ball');
    check('stomped Yarnail becomes a ball', m.mode === 'ball');
    run(1.5, () => p.body.grounded); m.body.pos.set(pos.x + 1.2, 0, 0); keys(1, 0); run(1, () => m.mode === 'roll');
    check('ball can be kicked', m.mode === 'roll' && p.mode === 'play', p.mode);
    check('there are no Yarnails in level 1', (fresh(5), [...g.enemies()].every((e) => e.name === 'mope')));
  }

  if (part === 'ribbon') {
    const roll = () => g.entities.find((e) => e.rolling !== undefined);
    const over = (z) => { pos.set(83.5, 0.12, z); p.body.vel.set(0, 0, 0); g.oops.length = 0; keys(1, 0); const ok = run(3, () => pos.x > 90); keys(0, 0); return ok && !g.oops.length; };
    fresh(81, 1.7); clear(); run(2); check('the ribbon waits, rolled up', !roll().rolling && roll().out === 0);
    p.facing = Math.PI / 2; punch(); check('a punch sets it rolling', roll().rolling); run(3, () => roll().done);
    check('it rolls out across the rip', roll().done && g.world.floorBelow(87.5, 1.7, 0.1, 1) > 0);
    check('and is safe to walk on in every lane', [0.3, 1.2, 2, 3.1].every(over));
    check('back over it as well', (() => { pos.set(90.5, 0.12, 1.7); keys(-1, 0); const ok = run(3, () => pos.x < 84); keys(0, 0); return ok; })());
    pos.set(91.5, 0.12, 1.75); run(0.2); check('a star button is waiting at the end', g.golds[1]);
    fresh(79, 1.7); clear(); g.oops.length = 0; keys(1, 0); run(4, () => pos.x > 91); keys(0, 0);
    check('walking into it is enough: it rolls ahead of the hero', roll().done && pos.x > 90.9 && !g.oops.length, `x ${pos.x.toFixed(1)}`);
    fresh(77, 2.7); clear(); g.oops.length = 0; stick(1, 0); run(6, () => pos.x > 91); stick(0, 0);
    check('so is just holding right', pos.x > 90.9 && !g.oops.length, `x ${pos.x.toFixed(1)}, ${g.oops.length} falls`);
    fresh(84.4, 1.7); clear(); p.facing = -Math.PI / 2; punch(1); check('from the far side it only wobbles', !roll().rolling);
    fresh(80, 1.7); clear(); keys(1, 0, 'run'); run(0.12); keys(1, 0, 'run', 'jump'); run(0.6); keys(0, 0); run(1); check('it can be jumped over too', pos.x > 83, `x ${pos.x.toFixed(1)}`);
    fresh(81, 1.7); clear(); p.facing = Math.PI / 2; punch(); run(3); g.newGame(); run(0.1);
    check('a new game rolls it up again', !roll().done && g.world.floorBelow(87.5, 1.7, 0.1, 1) < -5 && g.entities.filter((e) => e.rolling !== undefined).length === 1);
    const solids = g.world.solids.size; for (let i = 0; i < 3; i++) g.newGame(); check('new games leave nothing behind', g.world.solids.size === solids, `${solids} and ${g.world.solids.size}`);
  }

  if (part === 'pocket') {
  // --- halfway flag, and the pocket
  fresh(90.5, -2.4); let cheers = 0; const reach = g.reachHalfway.bind(g); g.reachHalfway = (at) => { cheers++; reach(at); };
  keys(1, 0); run(0.5); keys(-1, 0); run(0.5); keys(1, 0); run(0.5); keys(0, 0); check('halfway flag cheers, once', cheers === 1, cheers);
  check('there is no score', !('score' in g) && !/score/i.test(document.body.textContent));
  const go = (tx, tz, ty, sec = 3) => run(sec, () => Math.hypot(tx - pos.x, tz - pos.z) < 0.25 && p.body.grounded && pos.y >= ty - 0.05, () => {
    const dx = tx - pos.x, dz = tz - pos.z, l = Math.hypot(dx, dz) || 1;
    const k = Math.min(1, l * 1.6);
    keys((dx / l) * k, (-dz / l) * k, ...(pos.y < ty - 0.02 || p.body.vel.y > 0 ? ['jump'] : []));
    if (p.body.grounded && pos.y < ty - 0.02 && Math.random() < 0.05) held.delete('jump');
  });
  // --- the way in: up the step, on to the cushion, and the hand button
  fresh(58.4, 0.2); clear(); run(0.5); p.facing = Math.PI; punch(); run(1);
  check('punching the pocket from the ground only wobbles it', p.mode === 'play' && !g.inPocket && !g.pocket.near);
  fresh(53.6, -2.4); clear(); go(55.5, -2.4, 1); check('the step is easy to hop on', Math.abs(pos.y - 1) < 0.05 && !g.pocket.near, `y ${pos.y.toFixed(1)}`);
  go(57.4, -2.5, 2.6); keys(0, 0); check('and from there, the cushion', Math.abs(pos.y - 2.6) < 0.05, `y ${pos.y.toFixed(1)}`);
  run(2); check('standing on the cushion does nothing by itself', !g.inPocket && p.mode === 'play' && g.pocket.near);
  for (let i = 0; i < 20; i++) g.frame(1 / 60);
  check('but shows which button to press', g.bubble.sprite.visible && g.bubble.pic === 'pocket', g.bubble.pic);
  g.buttons = 7; punch(); check('the hand button hops into the pocket', p.mode === 'pocket'); run(4, () => g.inPocket && p.mode === 'play');
  run(1.5); check('and the hero lands safely inside', g.inPocket && p.body.grounded && p.mode === 'play', `${pos.x.toFixed(1)},${pos.y.toFixed(1)},${pos.z.toFixed(1)}`);
  run(5); check('there is no hurry to leave', g.inPocket && p.mode === 'play');
  run(8, () => p.mode === 'pocket', () => { const dx = 15.6 - pos.x, dz = 201.5 - pos.z, l = Math.hypot(dx, dz) || 1; keys(dx / l, -dz / l, ...(p.body.wallX || p.body.vel.y > 0 ? ['jump'] : [])); }); keys(0, 0); check('walking on to the big button bounces out', p.mode === 'pocket', `${pos.x.toFixed(1)},${pos.z.toFixed(1)}`);
  run(6, () => !g.inPocket && p.mode === 'play');
  check('out of the same pocket, on to the path in front of it', !g.inPocket && p.mode === 'play' && Math.abs(pos.x - 59.4) < 0.5 && Math.abs(pos.y) < 0.05, `x ${pos.x.toFixed(1)}`);
  run(1); check('and stays out', !g.inPocket && p.mode === 'play' && p.body.grounded);
  pos.set(58.4, 4, -0.8); p.body.vel.set(0, 0, 0); run(1, () => p.body.grounded); check('landing in the mouth of the pocket counts too', g.pocket.near && !g.inPocket, `y ${pos.y.toFixed(1)}`);
  punch(); run(4, () => g.inPocket && p.mode === 'play'); check('it can be visited again', g.inPocket);
  // Nothing hangs in the air any more, apart from what is there to be collected.
  const hang = [...g.world.solids].filter((s) => s.tag !== 'wall' && s.y0 > 0.01 && g.world.floorBelow((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, 0.1, s.y0 + 0.02) < s.y0 - 0.1);
  check('nothing solid floats in the air', !hang.length, hang.length);

  // --- star buttons are physically reachable
  fresh(33.5, -5.2); clear();
  go(32.2, -7.2, 1); go(33.7, -7.2, 2); go(35.1, -7.2, 3); keys(0, 0); run(0.1); jump();
  check('star button 1 (side pocket)', g.golds[0], `y ${pos.y.toFixed(1)}`);
  fresh(13, 198.4); go(15.2, 197.6, 2, 4); keys(0, 0); jump();
  check('star button 3 (Pocket)', g.golds[2], `y ${pos.y.toFixed(1)}`);

  }

  if (part === 'oops') {
    const mope = (x, at = 0) => { let keep; for (const e of g.enemies()) { if (!keep && e.name === 'mope') keep = e; else e.alive = false; } run(0.02); keep.body.pos.set(x, at, 0); keep.active = true; return keep; };
    const loose = () => g.entities.filter((e) => e.constructor.name.includes('LooseButton')).length;
    const bumped = () => g.oops.at(-1)?.cause === 'mope' && p.stun > 0;

    // --- bumps
    fresh(119); g.oops.length = 0; g.buttons = 5; mope(120.5); run(2, bumped);
    check('a bump tumbles the hero and spills 3 buttons', bumped() && g.buttons === 2 && loose() === 3 && p.mode === 'play', `${g.buttons} left, ${loose()} loose`);
    run(1.2); clear(); const spread = Math.max(...g.entities.filter((e) => e.t !== undefined && e.coin).map((e) => Math.hypot(e.body.pos.x - pos.x, e.body.pos.z - pos.z)));
    const gather = (sec) => run(sec, () => !loose(), () => {
      const it = g.entities.find((e) => e.constructor.name.includes('LooseButton'));
      if (!it) return;
      const dx = it.body.pos.x - pos.x, dz = it.body.pos.z - pos.z, l = Math.hypot(dx, dz) || 1;
      keys(dx / l, -dz / l);
    });
    gather(8); keys(0, 0);
    check('spilled buttons can all be picked up again', g.buttons === 5, `${g.buttons}, up to ${spread.toFixed(1)} tiles away`);
    fresh(119); g.oops.length = 0; mope(120.5); run(2, bumped);
    check('a bump with no buttons costs nothing', bumped() && g.buttons === 0 && !loose());
    fresh(119); g.oops.length = 0; p.setForm(2); mope(120.5); run(2, bumped);
    check('a bump does not take the stuffing', bumped() && p.form === 2, p.form);
    run(0.7); keys(1, 0); run(0.3); check('controls return right after the tumble', p.body.vel.x > 3, p.body.vel.x.toFixed(1));
    // Whenever the coast is clear, another grump is set down right beside the hero. The
    // others wait far away, and a mended one is taken out, or the hero would bounce on it for good.
    fresh(119); g.oops.length = 0;
    const queue = [...g.enemies()].filter((e) => e.name === 'mope'); let now = queue.shift(), side = 1, seen = -1, since = 0;
    for (const e of queue) { e.body.pos.x = 900; e.active = false; }
    run(60, null, () => {
      if ((since += STEP) > 2) seen = -1; // turned away by another one: try again
      if (!now.alive || now.done) { now.alive = false; now = queue.shift() ?? now; seen = -1; }
      if (p.invuln > 0 || !p.body.grounded || p.mode !== 'play' || seen === g.oops.length) return;
      seen = g.oops.length; since = 0; side = -side;
      now.body.pos.set(pos.x + side, pos.y, pos.z); now.body.vel.set(0, 0, 0); now.dir = -side; now.active = true;
    });
    check('a minute of being bumped never ends the game', g.mode === 'play' && p.mode === 'play' && g.oops.length > 10, `${g.oops.length} bumps`);
    fresh(68.2); g.oops.length = 0; mope(67.2); run(2, bumped); run(1.5);
    check('a bump beside a gap does not throw the hero in', !g.oops.some((o) => o.cause === 'fell') && p.body.grounded, `x ${pos.x.toFixed(1)}`);

    // --- falls and the knitting kit, for each gap and from both sides
    const settle = () => run(4, () => p.mode === 'play' && p.body.grounded);
    const fall = (site, z) => {
      const n = g.oops.length;
      const from = site.x0 - 1.5;
      pos.set(from, site.lip + 0.02, z); p.body.vel.set(0, 0, 0); run(0.1);
      pos.set((site.x0 + site.x1) / 2, site.lip, z); run(3, () => g.oops.length > n);
      settle();
    };
    g.mending.sites.forEach((_, i) => {
      const site = () => g.mending.sites[i];
      const at = `gap ${i + 1}`;
      const begin = () => { fresh(30); clear(); g.warp(site().x0 - 3, 0); g.oops.length = 0; g.buttons = 7; };
      begin();
      fall(site(), 1);
      check(`${at}: a fall puts the hero back beside it, losing nothing`, pos.x < site().x0 && pos.x > site().x0 - 2.5 && Math.abs(pos.y - site().lip) < 0.05 && g.buttons >= 7, `x ${pos.x.toFixed(1)} y ${pos.y.toFixed(1)}`);
      // Its own scarf does it: caught on the edge, and never lifted from above.
      let snag = null, top = -99; pos.set((site().x0 + site().x1) / 2, site().lip, 1); p.body.vel.set(0, 0, 0);
      run(4, () => p.mode === 'play' && !!snag && p.body.grounded, () => { if (p.model.snag) snag = p.model.snag.at.clone(); if (p.mode === 'rescue') top = Math.max(top, pos.y); });
      check(`${at}: the scarf catches on the edge and springs the hero back`, snag && Math.min(Math.abs(snag.x - site().x0), Math.abs(snag.x - site().x1)) < 0.2 && Math.abs(snag.y - site().lip) < 0.01 && top < site().lip + 2.6 && !p.model.snag, `caught at ${snag?.x.toFixed(1)}, top ${(top - site().lip).toFixed(1)}`);
      const early = !!site().kit;
      fall(site(), 1);
      check(`${at}: the kit appears on the third fall, not before`, !early && !!site().kit && !site().bridge);
      run(3); check(`${at}: the kit waits to be used`, !!site().kit && !site().bridge);
      // The hand button, beside it.
      const k = site().kit.pos;
      pos.set(k.x - 0.2, k.y + 0.02, k.z - 1.1); run(0.1); keys(0, 0, 'use'); run(0.05); keys(0, 0); run(2);
      check(`${at}: the hand button beside the kit knits a bridge`, !!site().bridge && !site().kit);
      // The bridge fills the gap: no lane misses it, nor does simply holding right.
      const cross = (z, how) => {
        pos.set(site().x0 - 1.2, site().lip + 0.02, z); p.body.vel.set(0, 0, 0); run(0.1); const n = g.oops.length;
        how(); const ok = run(4, () => pos.x > site().x1 + 0.4); keys(0, 0);
        return ok && g.oops.length === n;
      };
      check(`${at}: the bridge can be crossed in any lane`, [-3.15, -1.7, 0, 1.7, 3.15].every((z) => cross(z, () => keys(1, 0))));
      check(`${at}: holding right crosses the bridge`, [-2, 0, 2].every((z) => cross(z, () => stick(1, 0))), `z ${pos.z.toFixed(1)}`);
      check(`${at}: crosses back too`, (() => { pos.set(site().x1 + 0.6, site().lip + 0.02, 0); keys(-1, 0); const ok = run(4, () => pos.x < site().x0 - 0.4); keys(0, 0); return ok; })());
      // Or hop onto it.
      begin(); for (let j = 0; j < 3; j++) fall(site(), 0);
      const h = site().kit.pos; pos.set(h.x, h.y + 2, h.z); run(1.5, () => !!site().bridge);
      check(`${at}: hopping on the kit works too`, !!site().bridge);
      // Or click it, through the real canvas handler.
      begin(); for (let j = 0; j < 3; j++) fall(site(), 0);
      g.snapCamera(); g.animate(0.5); g.stage.updateCamera(0.5);
      const v = g.stage.irisCentre.clone(); g.stage.toScreen(site().kit.pos.clone().setY(site().kit.pos.y + 0.4), v);
      const [cx, cy] = [v.x * innerWidth, (1 - v.y) * innerHeight];
      const over = document.elementFromPoint(cx, cy);
      over?.dispatchEvent(new PointerEvent('pointerdown', { clientX: cx, clientY: cy, bubbles: true }));
      check(`${at}: clicking the kit works too`, !!site().bridge, `${over?.tagName} at ${cx.toFixed(0)},${cy.toFixed(0)}`);
    });
    // Nothing else in the level changes because of a mistake.
    fresh(5); clear(); beside(16.5); punch(); run(3); const paid = purse(16.5).open; g.warp(67, 0); fall(g.mending.sites[0], 0);
    check('a fall does not reset the level', paid && purse(16.5).open && g.buttons === 3, g.buttons);
    g.newGame(); check('a new game clears bridges and kits', g.mending.sites.every((q) => !q.kit && !q.bridge && !q.falls));
  }

  /** Looks for places the hero can get to that have no floor and are not a rip. */
  const sweep = () => {
    // Flood-fill everywhere the hero could drift at a height above all blocks.
    // Any reachable spot must have a floor under it, unless it is a real pit.
    fresh(2.5); clear();
    const C = 0.25, R = 0.32, Y = 14;
    const pits = g.mending.sites.map((s) => [s.x0, s.x1]);
    const seen = new Set(), holes = [];
    const todo = [[10, 0]];
    while (todo.length) {
      const [i, k] = todo.pop();
      const id = `${i},${k}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const x = i * C, z = k * C;
      let blocked = Math.abs(z) > 14 || x < -12 || x > 229;
      g.world.query(x - R, x + R, Y, Y + 1, z - R, z + R, () => (blocked = true));
      if (blocked) continue;
      const pit = pits.some(([a, b]) => x > a - 0.01 && x < b + 0.01);
      if (!pit && g.world.floorBelow(x, z, 0.12, Y) < -1) holes.push([x, z]);
      todo.push([i + 1, k], [i - 1, k], [i, k + 1], [i, k - 1]);
    }
    const xs = holes.map((h) => h[0]), zs = holes.map((h) => h[1]);
    check('no reachable spot lacks a floor', !holes.length, holes.length ? `${holes.length} cells, x ${Math.min(...xs)}..${Math.max(...xs)}, z ${Math.min(...zs)}..${Math.max(...zs)}` : `${seen.size} cells swept`);
  };
  if (part === 'bounds') {
    sweep();

    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0.7, 0.7]]) {
      fresh(121, -5); clear(); pos.set(125.15, 4.01, -6.6); run(0.1);
      keys(x, z, 'run', 'jump'); run(1.2); keys(0, 0); run(3);
      check(`jumping off the cushion hill is safe (${x}, ${z})`, p.mode === 'play' && p.body.grounded && pos.y > -0.05, `${p.mode} at ${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}, ${pos.z.toFixed(1)}`);
    }
    // The reported jump: off the top cushion of the side pocket, to the right.
    for (const z of [-7.9, -7.2, -6.4]) {
      fresh(33, -5); clear(); pos.set(35.1, 3.01, z); run(0.1);
      keys(1, 0, 'run', 'jump'); run(0.8); keys(0, 0); run(1.5);
      check(`jumping off the pocket cushions is safe (z ${z})`, p.mode === 'play' && p.body.grounded, `${p.mode} at ${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}, ${pos.z.toFixed(1)}`);
    }
  }

  /** Swings the camera to the other angle, or back. */
  const angle = (deg) => { if ((g.stage.yawTarget > 0.7 ? 45 : 27) !== deg) g.toggleCamera(); for (let i = 0; i < 200 && Math.abs(g.stage.yaw - g.stage.yawTarget) > 1e-4; i++) g.stage.updateCamera(0.1); };

  if (part === 'steer') {
    const saved = JSON.parse(localStorage.getItem('stitchling'));
    check('an old saved steering choice is dropped, the rest is kept', saved?.music === 0.4 && !('controls' in saved), JSON.stringify(saved));
    for (const deg of [45, 27]) {
      for (const [name, x, y] of [['right', 1, 0], ['left', -1, 0], ['up', 0, 1], ['down', 0, -1]]) {
        fresh(14, 0); clear(); angle(deg); g.stage.updateCamera(0);
        const a = g.stage.irisCentre.clone(), b = a.clone();
        g.stage.toScreen(pos, a); stick(x, y); run(0.4); g.stage.toScreen(pos, b); stick(0, 0);
        const dx = (b.x - a.x) * innerWidth, dy = (b.y - a.y) * innerHeight;
        const along = dx * x + dy * y, across = Math.abs(dx * y) + Math.abs(dy * x);
        check(`${deg}°: stick ${name} is ${name} on screen`, along > 8 && across < along * 0.05, `${dx.toFixed(0)}, ${dy.toFixed(0)} px`);
      }
      // Drifting to the near edge while holding right: slides on along it, no slower, never off.
      for (const run2 of [false, true]) for (const z of [-3, 0, 3.1]) {
        fresh(4, z); clear(); angle(deg);
        stick(1, 0, ...(run2 ? ['run'] : []));
        let slow = 99, low = 0, edge = 0;
        run(run2 ? 1.5 : 2.6, () => pos.x > 15.5, (t) => { if (t > 0.35) slow = Math.min(slow, p.body.vel.x); low = Math.min(low, pos.y); edge = Math.max(edge, pos.z); });
        check(`${deg}°: holding right ${run2 ? 'at a run ' : ''}from z ${z} never catches or falls`, slow > (run2 ? 5 : 3.6) && low > -0.01 && edge < 3.3, `slowest ${slow.toFixed(1)}/s, x ${pos.x.toFixed(1)} z ${pos.z.toFixed(2)}`);
      }
      // And off the edge again as soon as the stick says so.
      fresh(5, 3.17); clear(); angle(deg); stick(1, 0); run(1); stick(0, 1); run(0.4); stick(0, 0);
      check(`${deg}°: pushing up leaves the edge at once`, pos.z < 2.4, `z ${pos.z.toFixed(1)}`);
      fresh(12, -3.1); clear(); angle(deg); stick(-1, 0); run(1.6); check(`${deg}°: holding left slides along the far side`, pos.x < 6.5 && p.body.vel.x < -3, `x ${pos.x.toFixed(1)}`); stick(0, 0);
    }
    angle(45);
  }

  if (part === 'zip') {
    const z = g.zip;
    const near = 0.4;
    const grab = (lane = 1.5, y = 0) => { fresh(196.5, lane); clear(); if (y) pos.y = y; keys(1, 0); const ok = run(3, () => p.mode === 'zip'); keys(0, 0); return ok; };
    check('the friend waits on the far side', (fresh(196.5, 1.5), z.friend.root.position.z < -2 && !z.done && !z.held));
    check('reaching the pull is enough to take hold', grab() && z.held && p.mode === 'zip');
    check('from any lane, or in mid-air', [-3, -1, 0, 1.5, 3.1].every((l) => grab(l)) && grab(1.5, 2.5));

    // --- stop halfway
    grab(); run(0.5); keys(1, 0); run(6, () => z.at > 208); keys(0, 0); run(0.6); const half = z.at; run(10);
    check('letting go of the stick halfway just waits', p.mode === 'zip' && g.mode === 'play' && z.at === half && half > 207.5 && half < 212, `at ${half.toFixed(1)}`);
    for (let i = 0; i < 150; i++) g.animate(1 / 60);
    check('the friend waits too, and waves', z.friend.pose === 'wave' && Math.abs(z.friend.root.position.x - z.at) < 1.5);
    keys(-1, 0); run(1.2); const left = pos.x; keys(0, 0); run(0.5);
    check('pulling back lets go, and the zip stays shut so far', p.mode === 'play' && z.at === half && left < half, `hero x ${left.toFixed(1)}`);
    // The mended part is solid ground, in every lane, right up to the slider.
    check('the mended seam can be walked over', [-2.8, -1.2, 0, 1].every((l) => { pos.set(199, 0.01, l); p.body.vel.set(0, 0, 0); z.rest = 9; keys(1, 0); const ok = run(3, () => pos.x > 206) && pos.y > -0.05 && p.body.grounded; keys(0, 0); return ok; }));
    pos.set(203, 0.01, 1.5); z.rest = 0;
    run(4); check('nothing is lost by wandering off', z.at === half && g.mode === 'play' && !z.done);
    keys(1, 0); check('coming back picks it up again', run(4, () => p.mode === 'zip' && z.at > half + 0.5));
    check('and the run can be finished', run(8, () => z.done), `at ${z.at.toFixed(1)}`);
    keys(0, 0); check('the friend comes over for a hug', run(4, () => p.act === 'hug') && z.friend.root.position.distanceTo(pos) < 1.2, z.friend.root.position.distanceTo(pos).toFixed(2));
    check('the loose thread is wound into a ball', run(6, () => p.act === 'hold') && z.ball.visible);
    check('and the level is complete', run(8, () => g.mode === 'win'));
    check('with a clear way to play again', !document.querySelector('[data-screen=win]').hidden);
    g.newGame(); check('a new game opens the rip again', !z.done && z.at < 200 && !z.ball.visible);

    // --- steering it
    for (const deg of [45, 27]) {
      const far = {};
      for (const [name, x, y] of [['right', 1, 0], ['up', 0, 1], ['up-right', 0.7, 0.7], ['half right', 0.5, 0], ['left', -1, 0], ['down', 0, -1]]) {
        grab(); angle(deg); run(0.6); const a = z.at; stick(x, y); run(1.5); far[name] = z.at - a; stick(0, 0);
      }
      const ok = far.right > 5 && far['up-right'] > 5 && far['half right'] > 1.5 && far.up > (deg === 45 ? 5 : 2);
      check(`${deg}°: any push that is roughly forwards closes it`, ok, Object.entries(far).map(([n, d]) => `${n} ${d.toFixed(1)}`).join(', '));
      check(`${deg}°: other pushes never undo it`, far.left === 0 && far.down === 0);
    }
    angle(45);

    // --- it cannot be failed
    let seed = 5, turn = 0, into = false; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
    grab(); g.oops.length = 0; let sec = 0;
    const done = run(240, () => z.done, () => {
      sec += STEP;
      if ((turn -= STEP) <= 0) { turn = 0.2 + rnd() * 0.7; const q = rnd(); stick(q < 0.5 ? 1 : rnd() * 2 - 1, rnd() * 2 - 1, ...(rnd() < 0.3 ? ['jump'] : []), ...(rnd() < 0.15 ? ['use'] : [])); }
      if (pos.x > 199 && pos.x < 217.5 && pos.z < near - 0.05 && pos.z > -2 && p.mode !== 'scene' && pos.x > z.at + 1.5) into = true;
    });
    check('mashing everything still closes it, and never falls in', done && !into && !g.oops.length, `${sec.toFixed(0)}s, ${g.oops.length} falls`);
  }

  if (part === 'kitten') {
    const k = g.kitten;
    /** Plays an act and watches the paw: how near it comes, and whether it ever covers the hero. */
    const watch = (sec, how, begin) => {
      g.newGame(); clear(); begin?.();
      const seen = { near: 99, covered: 0, open: null, boop: null, shown: 0 };
      let n = 0;
      run(sec, null, (t) => {
        const [x, y, ...a] = how(t);
        stick(x, y, ...a);
        if (seen.open === null && k.seam.isOpen) seen.open = pos.x;
        if (seen.boop === null && k.launched >= 0) seen.boop = t;
        if (!k.playing || n++ % 4) return;
        seen.shown++;
        k.paw.pose(k.now);
        g.stage.updateCamera(0);
        const e = g.stage.camera.matrixWorld.elements;
        const on = (c, x, y, z) => (x - pos.x) * e[c] + (y - pos.y - 0.6) * e[c + 1] + (z - pos.z) * e[c + 2];
        const v = k.paw.root.children[0].geometry.attributes.position.array;
        let over = 0;
        for (let i = 0; i < v.length; i += 6) {
          const [x, y, z] = [v[i], v[i + 1], v[i + 2]];
          seen.near = Math.min(seen.near, Math.hypot(Math.max(0, Math.abs(x - pos.x) - 0.33), Math.max(0, y - pos.y - 1.1, pos.y - y), Math.max(0, Math.abs(z - pos.z) - 0.33)));
          if (Math.abs(on(0, x, y, z)) < 0.35 && Math.abs(on(4, x, y, z)) < 0.6 && on(8, x, y, z) > 0) over++;
        }
        if (over > 6) seen.covered++;
      });
      stick(0, 0);
      return seen;
    };
    const say = (s) => `${s.near.toFixed(1)} away, covered for ${s.covered} frames`;
    const clean = (s) => s.shown > 3 && s.near > 0.6 && s.covered < 3;

    for (const deg of [45, 27]) {
      angle(deg);
      const c = Math.cos(g.stage.yaw), n = Math.sin(g.stage.yaw);
      const along = [c, n];
      for (const [name, how] of [['standing still', () => [0, 0]], ['holding right', () => [1, 0]], ['running', () => [1, 0, 'run']], ['running down the middle', () => [...along, 'run']], ['setting off late', (t) => (t < 1.5 ? [0, 0] : [1, 0, 'run'])]]) {
        const s = watch(6.5, how);
        check(`${deg}°: the boop keeps clear of the hero, ${name}`, clean(s) && s.boop !== null && !k.friend.root.visible, `${say(s)}, boop at ${s.boop?.toFixed(1)}s`);
      }
      const hop = (a, b, ...m) => () => [...along, ...m, ...(pos.x > a && pos.x < b ? ['jump'] : [])];
      for (const [name, m] of [['walking', []], ['running', ['run']]]) {
        let s = watch(3, hop(67.6, 70, ...m), () => g.warp(57, 0));
        check(`${deg}°: the paw opens the seam in good time, ${name}`, clean(s) && s.open < 65, `${say(s)}, open with the hero at ${s.open?.toFixed(1)}`);
        s = watch(3, hop(85, 87, ...m), () => g.warp(76, -1.4));
        check(`${deg}°: and keeps clear at the second rip, ${name}`, clean(s), say(s));
        s = watch(4, (t) => [...along, ...m, ...(t % 0.55 < 0.35 ? ['jump'] : [])], () => g.warp(145.2, -1.5));
        check(`${deg}°: and at the third, ${name}`, clean(s), say(s));
      }
    }
    angle(45);

    // --- the tail
    const h = k.hide, v = h.tail.mesh.geometry.attributes.position.array;
    /** Where the tail is, over a whole swing. */
    const swing = (sec = 3) => { let low = 99, front = -99, shown = false; for (let j = 0; j < sec * 30; j++) { k.animate(1 / 30); if (!h.tail.mesh.visible) continue; shown = true; for (let n = 0; n < v.length; n += 9) { low = Math.min(low, v[n + 1]); front = Math.max(front, v[n + 1] < 4 ? v[n + 2] : -99); } } return { low, front, shown }; };
    const spots = [0, 1, 2, 3].map((i) => {
      g.newGame(); clear(); h.spot = i; const s = h.where(i);
      g.warp(s.x - 2, 0); run(0.2); h.spot = i; const still = swing();
      g.warp(s.x + 1.6, -1.6); run(0.8); const gone = swing(0.03);
      const ok = still.shown && still.low < 1.6 && still.low > -0.4 && still.front < -3.6 && (!gone.shown || gone.low > 9);
      return ok ? 'ok' : `${i + 1}: low ${still.low.toFixed(1)}, front ${still.front.toFixed(1)}, then ${gone.low.toFixed(1)}`;
    });
    check('the tail hangs behind the path, clear of the ground, until the hero has gone by', spots.every((q) => q === 'ok'), spots.join(' '));
    g.newGame(); g.warp(212, 1); run(0.5); h.spot = 4;
    const before = swing(0.1).shown; k.wave(1); const bye = swing();
    check('it only comes to say goodbye once the zip is shut', !before && bye.shown && bye.low < 1.8);
    g.newGame(); check('a new game starts the whole show again', h.spot === 0 && !h.rise && k.friend.root.visible && !k.seam.isOpen);
  }

  if (part === 'gamepad') {
    // An emulated pad with the browser's "standard" layout, read by the real input code.
    const pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) };
    navigator.getGamepads = () => [pad];
    const press = (...n) => pad.buttons.forEach((b, i) => (b.pressed = n.includes(i)));
    const stick = (x, y) => { pad.axes[0] = x; pad.axes[1] = y; };
    const speed = () => Math.hypot(p.body.vel.x, p.body.vel.z);
    const frames = (n) => { for (let i = 0; i < n; i++) g.frame(1 / 60); };
    const tap = (b) => { press(b); frames(2); press(); frames(2); };
    const at = (x, form = 0) => { g.warp(x, 0); clear(); p.setForm(form); frames(6); };
    const focus = () => document.activeElement?.id;
    g.input.script = null;
    frames(2);

    tap(15); check('pad: right on the title moves to level 2', document.activeElement?.getAttribute('aria-label') === 'Level 2'); document.activeElement.blur();
    tap(0); check('pad: A starts the game from the title', g.mode === 'play');
    check('pad: starting does not also jump', p.body.grounded);
    at(5); check('pad: pictures show the pad first', g.input.device === 'pad', g.input.device);
    at(5); stick(1, 0); frames(40); const walk = speed();
    press(5); frames(40); const fast = speed(); press(); stick(0, 0); frames(30);
    for (const n of [7]) { at(5); stick(1, 0); press(n); frames(50); check(`pad: button ${n} runs too`, speed() > 8, speed().toFixed(1)); press(); stick(0, 0); frames(30); }
    check('pad: stick walks, RB runs', walk > 5 && walk < 6 && fast > 8, `${walk.toFixed(1)} then ${fast.toFixed(1)}`);
    at(5); stick(0.5, 0); frames(40); check('pad: half stick walks slowly', speed() > 1.5 && speed() < 4, speed().toFixed(1));
    stick(0.1, 0.1); frames(40); check('pad: dead zone holds still', Math.hypot(p.body.vel.x, p.body.vel.z) < 0.01);
    at(5); stick(0, -1); frames(20); check('pad: stick up moves away', pos.z < -0.5, pos.z.toFixed(1)); stick(0, 0);
    at(5); press(15); frames(30); check('pad: d-pad moves too', speed() > 5); press(); frames(30);
    at(5); press(0); frames(10); check('pad: A jumps', pos.y > 2, pos.y.toFixed(1)); press(); frames(60);
    at(5); beside(16.5); frames(3); tap(2); frames(20); check('pad: X punches a purse open', purse(16.5).open);
    at(5); stick(1, 0); press(2); frames(40); check('pad: and holding X does not run', speed() < 6, speed().toFixed(1)); press(); stick(0, 0); frames(30);
    at(5); beside(94.8, -1.6); frames(3); for (const n of [1, 3, 4, 6]) { tap(n); frames(20); } check('pad: B, Y, LB and LT are free: they do nothing in play', purse(94.8).left === 3 && p.body.grounded && g.mode === 'play', purse(94.8).left);
    tap(2); frames(20); check('pad: while X there does punch', purse(94.8).left === 2, purse(94.8).left);
    at(5); pos.set(58.4, 2.62, -2.5); frames(6); tap(2); frames(200);
    check('pad: X on the cushion hops into the pocket', g.inPocket);
    at(66); g.mending.offerAll(); const kit = g.mending.sites[0].kit.pos; pos.set(kit.x, 0.01, kit.z - 1.2); frames(6); tap(2);
    check('pad: X beside a knitting kit uses it', !!g.mending.sites[0].bridge);

    at(5); tap(9); check('pad: Start pauses', g.mode === 'paused' && focus() === 'btn-resume', focus());
    tap(13); check('pad: d-pad down moves the menu', focus() === 'btn-restart', focus());
    stick(0, -1); frames(2); stick(0, 0); frames(2); check('pad: stick up moves back', focus() === 'btn-resume', focus());
    for (let i = 0; i < 4; i++) tap(13);
    const q0 = document.activeElement.value; tap(15); const q1 = document.activeElement.value; tap(14);
    check('pad: right changes a setting', focus() === 'set-quality' && q1 !== q0 && document.activeElement.value === q0, `${focus()} ${q0} to ${q1}`);
    check('there is no steering setting', !document.querySelector('#set-controls') && !/steering/i.test(document.body.textContent));
    tap(1); check('pad: B closes the menu', g.mode === 'play');
    tap(9); tap(0); check('pad: A picks Resume', g.mode === 'play');
  }

  // --- level 2
  const all = () => g.entities.filter((e) => e.tipped !== undefined);
  const at = (x, y = 0) => all().find((e) => Math.abs(e.x - x) < 0.01 && Math.abs(e.y - y) < 0.01);
  /** Everything that falls together with the one at x. */
  const set = (x, y) => at(x, y).row ?? [at(x, y)];
  const still = (x, y) => set(x, y).every((e) => e.down);
  const place = (x, z, y = 0) => { pos.set(x, y + 0.01, z); p.body.vel.set(0, 0, 0); };
  const up = (x, z, y = 0) => { fresh(5); clear(); g.warp(x, z, y); run(0.1); g.oops.length = 0; };
  /** Topples whatever stands at x and waits until it lies still. */
  const topple = (x, y) => { at(x, y).punch(g, 1); return run(6, () => still(x, y)); };
  /** Walks and jumps to a spot, as a child would: jump when it is higher up. */
  const hop = (tx, tz, ty, sec = 4) => run(sec, () => Math.hypot(tx - pos.x, tz - pos.z) < 0.4 && p.body.grounded && Math.abs(pos.y - ty) < 0.7, () => {
    const dx = tx - pos.x, dz = tz - pos.z, l = Math.hypot(dx, dz) || 1, k = Math.min(1, l * 1.6);
    keys((dx / l) * k, (-dz / l) * k, ...((ty > pos.y + 0.4 && l < 2.4) || p.body.vel.y > 0 ? ['jump'] : []));
    if (p.body.grounded && Math.random() < 0.1) held.delete('jump');
  });
  const [CAKE, TIN, JAR] = [5, 5.2, 6.2];

  if (part === 'biscuits') {
    const solids = (fresh(5), g.world.solids.size);
    const walls = JSON.stringify([...g.world.solids].map((s) => [s.x0, s.y1]).sort());
    check('level 2 loads, with a mouse waiting', document.querySelector('#btn-play').textContent.includes('Picnic') && document.querySelectorAll('#levels button').length === 2 && document.querySelector('#levels [aria-current]').textContent === '2');
    sweep();
    const hang = [...g.world.solids].filter((s) => s.tag !== 'wall' && s.y0 > 0.01 && g.world.floorBelow((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, 0.1, s.y0 + 0.02) < s.y0 - 0.1);
    check('nothing solid floats in the air', !hang.length, hang.length);

    // --- one on its own
    for (const [from, x, to] of [['the left', 15.5 - 1.3, 1], ['the right', 15.5 + 0.8, -1]]) {
      fresh(x, -0.4); p.facing = to * Math.PI / 2; punch(); check(`punched from ${from}, a biscuit falls away from the hero`, run(2, () => still(15.5)) && at(15.5).dir === to);
    }
    run(3); const paid = g.buttons; check('and pays out two buttons', paid === 2, paid);
    punch(); punch(); run(3); check('once', g.buttons === 2 && at(15.5).down, g.buttons);
    fresh(15.2, -2.6); p.facing = 0; punch(); check('punched from behind the path it falls too', at(15.5).tipped);
    fresh(17.5, -0.4); keys(-1, 0); check('leaning on it is enough, from either side', run(2, () => at(15.5).tipped) && at(15.5).dir === -1); keys(0, 0);
    fresh(13); pos.set(15.2, 4, -0.4); check('so is landing on it', run(2, () => at(15.5).tipped)); run(1.5); check('and the hero ends up standing', p.body.grounded && p.mode === 'play' && pos.y < 1);
    for (const [x, z, y, pic] of [[8.6, 3, 0, 'topple'], [64.3, 2, 0, 'stack']]) { fresh(x, z); for (let i = 0; i < 20; i++) g.frame(1 / 60); check(`beside ${pic === 'stack' ? 'the cookies' : 'a biscuit'}, a picture shows which button to press`, g.bubble.sprite.visible && g.bubble.pic === pic, g.bubble.pic); }

    // --- the three rows
    for (const [name, x, y, far] of [['first', 41.3, 0, 51.5], ['cake', 83.8, CAKE, 100.8], ['tin', 139.2, TIN, 156.8]]) {
      up(x - 1.2, 2.4, y); const n = set(x, y).length, order = []; let t = 0; p.facing = Math.PI / 2; punch(0.05);
      run(8, () => still(x, y), () => { t += STEP; set(x, y).forEach((e, i) => { if (e.tipped && !order.includes(i)) order.push(i); }); });
      check(`${name} row: one punch topples all of it, in order`, still(x, y) && order.join() === [...Array(n).keys()].join(), `${n} biscuits in ${t.toFixed(1)}s`);
      check(`${name} row: quick enough to watch`, t > 0.8 && t < 4, `${t.toFixed(1)}s`);
      run(1); keys(1, 0); const ok = run(8, () => pos.x > far); keys(0, 0);
      check(`${name} row: is a bridge that can simply be walked over`, ok && !g.oops.length, `x ${pos.x.toFixed(1)}, y ${pos.y.toFixed(1)}, ${g.oops.length} falls`);
      const back = run(12, () => pos.x < x - 1, (t) => keys(-1, 0, ...(t % 1 < 0.4 ? ['jump'] : []))); keys(0, 0); check(`${name} row: and back over, with a hop`, back && !g.oops.length && still(x, y), `x ${pos.x.toFixed(1)}`);
      const mid = set(x, y)[1]; up(x - 1.2, 2.4, y); at(mid.x, y).punch(g, 1); run(6, () => set(x, y).at(-1).down);
      check(`${name} row: starting in the middle still builds the bridge`, set(x, y).at(-1).down && !at(x, y).tipped);
      at(x, y).punch(g, 1); check(`${name} row: and the rest can be pushed afterwards`, run(6, () => still(x, y)));
      up(5, 0); at(x, y).punch(g, -1); run(0.5); check(`${name} row: from the wrong side it only rocks`, !at(x, y).tipped);
    }

    // --- cookies
    for (const [name, x, y, z] of [['ground', 65.2, 0, 2.1], ['cake', 71.2, CAKE, -1.9]]) {
      for (const [from, dx, dir] of [['the left', -0.9, 1], ['the right', 2.5, -1]]) {
        up(x + dx, z, y); p.facing = dir * Math.PI / 2; punch(0.05); let t = 0;
        const ok = run(4, () => still(x, y), () => (t += STEP)); run(0.5);
        const high = [0, 1, 2].map((c) => g.world.floorBelow(x + (c + 0.5) * 1.6, z, 0.1, y + 4.5) - y);
        check(`${name} cookies: pushed from ${from}, they land as stairs going up`, ok && high.join() === '1,2,3', `${high} in ${t.toFixed(1)}s`);
        check(`${name} cookies: and the hero is not stuck in them`, p.mode === 'play' && p.body.grounded && !(() => { let n = 0; g.world.query(pos.x - 0.3, pos.x + 0.3, pos.y + 0.06, pos.y + 1, pos.z - 0.3, pos.z + 0.3, () => { n++; }); return n; })(), `${pos.x.toFixed(1)},${pos.y.toFixed(1)}`);
      }
      up(x - 1, z, y); keys(1, 0); check(`${name} cookies: leaning is enough`, run(2, () => at(x, y).tipped)); keys(0, 0);
      run(6); g.buttons = 0; up(x - 1, z, y); at(x, y).punch(g, 1); run(5); check(`${name} cookies: a button for each that fell`, g.buttons >= 5, g.buttons);
    }

    // --- ramps
    for (const [name, x, y, z, tx, ty] of [['mug', 23.8, 0, -6.8, 30, 4.9], ['honey', 164, JAR, -1.9, 170, JAR + 5]]) {
      for (const dir of [1, -1]) { up(5, 0); at(x, y).punch(g, dir); run(6, () => still(x, y)); check(`${name} ramp: falls against it, pushed from the ${dir > 0 ? 'left' : 'right'}`, still(x, y) && at(x, y).dir === 1 && Math.abs(at(x, y).angle - at(x, y).rest) < 0.02); }
      g.warp(x - 1.4, z, y); keys(1, 0); const ok = run(6, () => pos.x > tx); keys(0, 0);
      check(`${name} ramp: can be walked up, without a jump`, ok && pos.y > ty - 0.05, `x ${pos.x.toFixed(1)}, y ${pos.y.toFixed(1)}`);
    }

    // --- standing in the way of every one of them
    const bad = [];
    const over = all().map((e) => [e.x, e.y]);
    for (const [x, y] of over) {
      const lead = set(x, y)[0];
      for (const ahead of [0.45, 1.2, 2.4, 3.6]) for (const dz of [0, 1]) {
        up(5, 0);
        const e = at(x, y), sx = x + (e.cookies ? 1.6 : 0) + ahead, sz = Math.min(3.1, e.body.pos.z + dz);
        if (g.world.floorBelow(sx, sz, 0.3, y + 0.1) < y - 0.05) continue; // over the rip
        let taken = false; g.world.query(sx - 0.33, sx + 0.33, y + 0.05, y + 1.1, sz - 0.33, sz + 0.33, () => { taken = true; });
        if (taken) continue;
        place(sx, sz, y); at(lead.x, y).punch(g, 1); run(6, () => still(x, y)); run(0.8);
        let inside = 0; g.world.query(pos.x - 0.3, pos.x + 0.3, pos.y + 0.06, pos.y + 1, pos.z - 0.3, pos.z + 0.3, () => { inside++; });
        if (inside || !p.body.grounded || p.mode !== 'play' || g.oops.length || Math.abs(pos.z - sz) > 0.5 || Math.abs(pos.x - sx) > 1) bad.push(`${x}+${ahead}: ${inside} ${p.mode} ${pos.x.toFixed(1)},${pos.y.toFixed(1)}`);
      }
    }
    check('anybody underneath is lifted on top, not hurt or stuck', !bad.length, bad.slice(0, 5).join(' | '));

    // --- and it can all be put back
    fresh(5); for (const e of all()) e.punch(g, 1); run(9); check('everything in the level can be down at once', all().every((e) => e.down), all().length);
    g.newGame(); check('a new game stands it all up again', all().every((e) => !e.tipped) && g.world.solids.size === solids && JSON.stringify([...g.world.solids].map((s) => [s.x0, s.y1]).sort()) === walls, `${g.world.solids.size} of ${solids} solids`);
    check('nothing from the first level is left over', !g.entities.some((e) => e.out !== undefined) && !g.pocket.near && g.kitten.seam.isOpen);
  }

  if (part === 'climb') {
    // --- what cannot be done without building
    /** The furthest a jump over a rip gets, from any lane and any run-up. */
    const leap = (lip, y, run0, lanes, ...btn) => {
      let best = -99;
      for (const z of lanes) for (let off = 0; off < 1.4; off += 0.1) {
        fresh(5); clear(); for (const e of all()) if (!e.cookies && e.solid && e.x > lip - 8 && e.x < lip + 1) { g.world.remove(e.solid); e.solid = g.world.box(-50, -49, 0, 1, 0, 1, 'prop'); }
        g.warp(lip - run0, z, y); run(0.1); keys(1, 0, ...btn); run(3, () => pos.x > lip - 0.9 + off); keys(1, 0, ...btn, 'jump'); run(2.4, () => pos.y < y - 0.4 || (p.body.grounded && pos.x > lip + 0.5));
        if (pos.y >= y - 0.05 && pos.x > lip + 0.5) best = Math.max(best, pos.x);
      }
      keys(0, 0); return best;
    };
    check('rip 1: a running jump gets over, even without the bridge', leap(46, 0, 6, [-2, 2], 'run') > 51);
    const near = leap(46, 0, 6, [-2, 2]); check('rip 1: a walking jump does not quite', near < 51, near.toFixed(1));
    const c = leap(92, CAKE, 6, [-2, 0, 2], 'run'); check('rip 2: cannot be jumped, however hard', c === -99, c);
    const d = leap(148, TIN, 6, [-2, 0, 2], 'run'); check('rip 3: nor can this one', d === -99, d);
    check('rip 4: the hop to the jam jar is an easy one, at a walk', leap(159.4, TIN, 2.6, [-2, 0, 2]) > 161);
    /** The highest anybody gets by jumping at a wall. */
    const scale = (x0, x1, z, y) => { let top = 0; for (let k = 0; k < 12; k++) { up(x0, z, y); keys(1, 0, 'run'); run(3, () => pos.x > x1 - 3.4 + k * 0.28); keys(1, 0, 'run', 'jump'); run(1.2, () => p.body.grounded && pos.y > y + 0.3 && pos.x > x1, () => { if (p.body.grounded) top = Math.max(top, pos.y - y); }); } keys(0, 0); return top; };
    check('the cake is too tall to jump on to', scale(60, 70, -1.6, 0) < 1, scale(60, 70, -1.6, 0).toFixed(1));

    // --- the climbs, from the ground up, star by star
    up(21, -6.8); topple(23.8, 0); keys(1, 0); run(5, () => g.golds[0]); keys(0, 0); check('star 1: up the biscuit ramp to the mug', g.golds[0] && !g.oops.length, `y ${pos.y.toFixed(1)}`);
    up(63, 2); topple(65.2, 0); const steps = [[66, 1], [67.6, 2], [69.2, 3]].every(([x, y]) => hop(x, 2, y)); check('the cookie stairs lead on to the cake', steps && hop(71.4, 2, CAKE), `x ${pos.x.toFixed(1)}, y ${pos.y.toFixed(1)}`);
    topple(71.2, CAKE); hop(70.7, -1.9, CAKE); const tier = [[72, 1], [73.6, 2], [75.2, 3], [77, 5]].every(([x, y]) => hop(x, -1.9, CAKE + y)); hop(78, -1.9, CAKE * 2); keys(0, 0); run(0.3);
    check('star 2: up the second lot of cookies to the cherry', tier && g.golds[1], `x ${pos.x.toFixed(1)}, y ${pos.y.toFixed(1)}`);
    up(123.5, 1.5); check('teacups, sandwich, tin: three hops up', hop(127.6, 1.8, 2) && hop(132.4, 1.8, 3.7) && hop(136, 1.8, TIN), `x ${pos.x.toFixed(1)}, y ${pos.y.toFixed(1)}`);
    topple(139.2, TIN); keys(1, 0); run(9, () => pos.x > 158); check('over the last bridge on to the tray', pos.x > 158 && Math.abs(pos.y - TIN) < 0.7 && !g.oops.length, `y ${pos.y.toFixed(1)}`);
    keys(1, 0, 'jump'); run(1.5, () => p.body.grounded && pos.x > 161.7); keys(0, 0); check('and a jump on to the jam jar', Math.abs(pos.y - JAR) < 0.05, `x ${pos.x.toFixed(1)}, y ${pos.y.toFixed(1)}`);
    topple(164, JAR); hop(162.4, -1.9, JAR); keys(1, 0); run(5, () => g.golds[2]); keys(0, 0); check('star 3: up the last ramp to the honey pot', g.golds[2] && !g.oops.length, `x ${pos.x.toFixed(1)}, y ${pos.y.toFixed(1)}`);
    for (const [name, x, z, y] of [['the mug', 30.5, -6.8, 4.9], ['the cherry', 79, -1.9, CAKE * 2], ['the honey pot', 170.6, -1.9, JAR + 5]]) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      up(x, z, y); keys(a, b, 'run', 'jump'); run(1.2); keys(0, 0); run(5, () => p.mode === 'play' && p.body.grounded); run(1.5); run(2, () => p.body.grounded);
      if (!(p.mode === 'play' && p.body.grounded && pos.y > -0.05)) check(`jumping off ${name} is safe`, false, `${p.mode} ${pos.x.toFixed(1)},${pos.y.toFixed(1)}`);
    }
    check('jumping off the high places is safe, in every direction', !out.some((o) => o.name.startsWith('jumping off') && !o.ok));

    // --- three falls, and the knitting kit, at each rip
    g.mending.sites.forEach((_, i) => {
      const s = () => g.mending.sites[i];
      const lip = [0, CAKE, TIN, TIN][i], name = `rip ${i + 1}`;
      const fall = () => { const n = g.oops.length; place(s().x0 - 1.4, -2.6, lip); run(0.15); place((s().x0 + s().x1) / 2, -2.6, lip); run(4, () => g.oops.length > n); run(5, () => p.mode === 'play' && p.body.grounded); };
      up(s().x0 - 1.6, -2.6, lip); check(`${name}: the lip is where the hero walks`, s().lip === lip, s().lip);
      fall(); check(`${name}: the scarf brings the hero back up beside it`, pos.x < s().x0 && Math.abs(pos.y - lip) < 0.05, `x ${pos.x.toFixed(1)}, y ${pos.y.toFixed(1)}`);
      fall(); const early = !!s().kit; fall();
      check(`${name}: the third fall brings out the knitting kit, not before`, !early && !!s().kit && Math.abs(s().kit.pos.y - lip) < 0.05);
      const k = s().kit.pos; place(k.x - 1.2, k.z, lip); run(0.1); punch(); run(3);
      check(`${name}: which knits a bridge`, !!s().bridge); place(s().x0 - 1.2, -2.6, lip); run(0.1); g.oops.length = 0;
      keys(1, 0); run(5, () => pos.x > s().x1 - 0.5); if (i === 3) keys(1, 0, 'jump'); run(1.5, () => pos.x > s().x1 + 0.5); keys(0, 0); check(`${name}: that leads across`, pos.x > s().x1 + 0.4 && !g.oops.length, `x ${pos.x.toFixed(1)}`);
      if (i < 3) { const [x, y] = [[41.3, 0], [83.8, CAKE], [139.2, TIN]][i]; place(s().x0 - 5, -2.6, lip); check(`${name}: and that the biscuits can still fall on`, topple(x, y)); }
    });
    // The safe place can have a biscuit lying across it by the time the scarf brings the hero back.
    up(165.5, -1.9, JAR); topple(164, JAR); place(158, 1, TIN); p.safe.set(164.4, JAR, -1.9); g.rescue(); run(5, () => p.mode === 'play'); run(1);
    check('the scarf puts the hero on top of whatever has toppled there', Math.abs(pos.x - 164.4) < 0.6 && pos.y > JAR + 0.3, `x ${pos.x.toFixed(1)}, y ${pos.y.toFixed(1)}`);
    // From the far side the kit must not be inside the jar.
    up(163, 1, JAR); for (let i = 0; i < 3; i++) { place(163, 1, JAR); run(0.1); place(160.5, 1, JAR); run(4, () => p.mode === 'rescue'); run(5, () => p.mode === 'play' && p.body.grounded); }
    const far = g.mending.sites[3].kit; check('a kit offered on the jam jar stands on top of it', far && far.pos.y >= TIN - 0.01 && (far.pos.x < 161 || Math.abs(far.pos.y - JAR) < 0.05), far ? `${far.pos.x.toFixed(1)}, ${far.pos.y.toFixed(1)}` : 'none');

    // --- the main way needs jumps and building: the stick alone is not enough
    fresh(2.5); clear(); stick(1, 0); run(25); stick(0, 0); check('holding right alone stops at the first sandwich', pos.x > 30 && pos.x < 34.6 && g.mode === 'play', `x ${pos.x.toFixed(1)}`);

    // --- nowhere to get stuck: from anywhere at all, there is a way back to the path
    const stuck = [];
    for (const down of [false, true]) {
      fresh(5); clear(); if (down) { for (const e of all()) e.punch(g, 1); run(9); }
      const R = 0.33, G = 0.4, seen = new Map(), key = (i, k, y) => `${i},${k},${Math.round(y * 5)}`;
      const free = (x, y, z) => { let ok = true; g.world.query(x - R, x + R, y + 0.05, y + 1.1, z - R, z + R, () => { ok = false; return true; }); return ok; };
      // Every place to stand, and which of them can be reached from which.
      const spots = [];
      for (let i = -20; i * G < 184; i++) for (let k = -24; k <= 8; k++) {
        const x = i * G, z = k * G; let y = 30;
        for (let n = 0; n < 6; n++) { y = g.world.floorBelow(x, z, R, y); if (y < -1) break; if (free(x, y, z)) { const s = { i, k, x, y, z, ok: false }; spots.push(s); const id = `${i},${k}`; seen.set(id, [...(seen.get(id) ?? []), s]); } y -= 0.3; }
      }
      // Backwards from the start of the zip: a step or a jump of up to 3.6 up, or any drop.
      const goal = spots.filter((s) => s.x > 180 && s.y < 0.1); goal.forEach((s) => (s.ok = true)); const todo = [...goal];
      while (todo.length) { const t = todo.pop(); for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) for (const s of seen.get(`${t.i + a},${t.k + b}`) ?? []) if (!s.ok && t.y - s.y < 3.6) { s.ok = true; todo.push(s); } }
      if (down) stuck.push(...spots.filter((s) => !s.ok));
      else check('without building anything, there is no way through', !spots.some((s) => s.x < 148 && s.ok) && spots.some((s) => s.x > 156 && s.x < 159 && s.ok), spots.filter((s) => s.x < 148 && s.ok).length);
    }
    check('with everything down, every spot has a way on', !stuck.length, `${stuck.length}: ${stuck.slice(0, 4).map((s) => `${s.x.toFixed(1)},${s.y.toFixed(1)},${s.z.toFixed(1)}`).join(' | ')}`);
  }

  // --- full run, by a bot that only sees what is just ahead
  const bot = (route, deg = 45) => {
    fresh(2.5); angle(deg);
    g.warp(2.5, 0);
    let hold = 0, stuck = 0, best = pos.x, worst = 0, where = 0;
    g.oops.length = 0;
    let elapsed = 0;
    run(400, () => g.mode === 'win', () => {
      elapsed += STEP;
      if (p.mode === 'zip') return route === 'right' ? stick(1, 0) : keys(1, 0);
      if (p.mode !== 'play') return keys(0, 0);
      const b = p.body;
      const v = Math.max(2, b.vel.x);
      let wall = false, threat = false;
      g.world.query(pos.x + 0.3, pos.x + 0.55 + v * 0.16, pos.y + 0.35, pos.y + 1, pos.z - 0.3, pos.z + 0.3, () => { wall = true; });
      const gap = b.grounded && g.world.floorBelow(pos.x + 0.35 + v * 0.05, pos.z, 0.2, pos.y + 0.1) < -5;
      for (const e of g.enemies()) {
        const dx = e.body.pos.x - pos.x;
        if (!e.done && dx > -0.5 && dx < 1 + v * 0.26 && Math.abs(e.body.pos.z - pos.z) < 1.4 && Math.abs(e.body.pos.y - pos.y) < 1.5) threat = true;
      }
      if (b.grounded && hold <= 0 && (wall || gap || threat)) hold = threat && !wall && !gap ? 0.2 : 0.55;
      hold -= STEP;
      if (pos.x > best + 0.05) { best = pos.x; stuck = 0; } else stuck += STEP;
      if (stuck > worst) { worst = stuck; where = best; }
      const back = stuck > 1.4 && stuck % 2.2 > 1.5; // take a run-up
      if (route === 'right') return back ? keys(-1, 0) : stick(1, 0, ...(hold > 0 ? ['jump'] : []));
      const lane = Math.max(-1, Math.min(1, ((two ? 2 : 0) - pos.z) * 1.5));
      keys(back ? -1 : 1, -lane * 0.6, ...(route === 'run' ? ['run'] : []), ...(hold > 0 ? ['jump'] : []));
    });
    check(`bot finishes ${two ? 'level 2' : 'the level'} (${route === 'right' ? `holding right, ${deg}°` : route})`, g.mode === 'win', `x ${pos.x.toFixed(0)}, ${elapsed.toFixed(0)}s, longest stuck ${worst.toFixed(1)}s at ${where.toFixed(0)}, mishaps ${g.oops.map((d) => `${d.cause}@${d.x}`).join(' ') || 'none'}`);
    angle(45);
  };
  if (part === 'walk' || part === 'run') bot(part);
  if (part.startsWith('right')) bot('right', Number(part.slice(5)));

  // --- a small child: mostly holds right, wanders, mashes jump with no regard for timing.
  // The first one never finds the hand button; the others mash that too.
  const child = (seed, hand) => {
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
    fresh(2.5); g.oops.length = 0;
    let x = 1, y = 0, turn = 0, hold = 0, rest = 0.5, t = 0, slowest = 0, at = 0, best = 0, where = 0, grip = 0, trips = 0, inside = false;
    run(1500, () => g.mode === 'win', () => {
      t += STEP;
      if (pos.x > best + 1 && !g.inPocket) { if (t - at > slowest) { slowest = t - at; where = Math.round(best); } best = pos.x; at = t; }
      if ((turn -= STEP) <= 0) {
        turn = 0.4 + rnd() * 1.2;
        const q = rnd();
        x = q < 0.72 ? 1 : q < 0.87 ? 0 : -1;
        y = rnd() < 0.6 ? 0 : rnd() * 2 - 1;
      }
      if ((hold -= STEP) <= 0 && (rest -= STEP) <= 0) { hold = 0.08 + rnd() * 0.5; rest = 0.2 + rnd() * 1.3; }
      if (hand && (grip -= STEP) < -0.12) grip = 1 + rnd() * 5;
      if (g.inPocket && !inside) trips++;
      inside = g.inPocket;
      stick(x, y, ...(hold > 0 ? ['jump'] : []), ...(grip < 0 ? ['use'] : []));
    });
    const n = (c) => g.oops.filter((o) => o.cause === c).length;
    check(`clumsy small child finishes ${two ? 'level 2' : 'the level'} (${part}${hand ? '' : ', stick and jump only'})`, g.mode === 'win', `x ${pos.x.toFixed(0)}, ${(t / 60).toFixed(1)} min, ${n('fell')} falls, ${n('mope')} bumps, ${g.mending.sites.filter((q) => q.bridge).length} bridges knitted, ${two ? `${g.entities.filter((e) => e.tipped).length} of ${g.entities.filter((e) => e.tipped !== undefined).length} biscuits toppled` : `${g.entities.filter((e) => e.left === 0).length} purses opened`}, ${trips} trips into the pocket, longest stuck ${slowest.toFixed(0)}s at x ${where}, ${g.buttons} buttons`);
  };
  if (part.startsWith('child')) child(Number(part.slice(5)) * 7919, part !== 'child1');
  if (two || part === 'biscuits' || part === 'climb') check(`the hero never jumps about by itself (${two ? 2 : ''}${part})`, leapt.far < 0.4, `${leapt.far.toFixed(2)} in one step, ${leapt.at}`);
  return out;
}

// A few pages at a time: with all of them at once they mostly wait for each other.
// The first load goes alone, so the server has every module ready for the others.
const first = await browser.newPage();
await boot(first);
await first.close();
const todo = [...PARTS];
const results = [];
await Promise.all(Array.from({ length: 6 }, async () => {
  while (todo.length) results.push(...(await runPart(todo.shift())));
}));

let bad = 0;
for (const r of results) {
  if (!r.ok) bad++;
  console.log(`${r.ok ? 'pass' : 'FAIL'}  ${r.name}${r.note ? `  (${r.note})` : ''}`);
}
for (const e of errors) { bad++; console.log('page error:', e); }
console.log(`\n${results.length - results.filter((r) => !r.ok).length}/${results.length} checks passed`);
await browser.close();
await server.close();
process.exit(bad ? 1 : 0);
