import '@fontsource/chewy/400.css';
import '@fontsource-variable/fredoka/wght.css';
import './ui/style.css';
import { Game } from './game';
import type { Quality } from './render/stage';
import { LEVEL, LEVEL_COUNT, LEVEL_NO } from './level/current';
import { Hud } from './ui/hud';
import { logo } from './ui/logo';
import { Playtest } from './ui/playtest';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;

interface Settings { quality: 'auto' | Quality; music: number; sfx: number }
const defaults: Settings = { quality: 'auto', music: 0.6, sfx: 0.8 };
const load = (): Settings => {
  try {
    // Only what is still a setting: older saves also hold a steering choice.
    const { quality, music, sfx } = { ...defaults, ...JSON.parse(localStorage.getItem('stitchling') ?? '{}') };
    return { quality, music, sfx };
  } catch {
    return { ...defaults };
  }
};

/**
 * Fill the screen on phones. Browsers only allow this from a tap, and iPhones not at
 * all, so a refusal is ignored. Resuming also asks, for when a swipe has left it.
 */
const fillPhone = () => {
  const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
  if (!phone || document.fullscreenElement) return;
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
};

async function boot() {
  // Signs and toy blocks are painted to canvas, so the font has to be ready.
  await Promise.all([document.fonts.load('40px Chewy'), document.fonts.load('20px "Fredoka Variable"')]).catch(() => {});
  await new Promise((r) => setTimeout(r, 30)); // let the loading card paint

  $('h1').innerHTML = logo();
  const hud = new Hud();
  const game = new Game($<HTMLCanvasElement>('#view'), hud);
  const playtest = new Playtest(game);
  const settings = load();

  const apply = () => {
    game.audio.musicVol = settings.music;
    game.audio.sfxVol = settings.sfx;
    game.audio.applyVolumes();
    if (settings.quality !== 'auto' && settings.quality !== game.stage.quality) game.stage.setQuality(settings.quality);
    try {
      localStorage.setItem('stitchling', JSON.stringify(settings));
    } catch { /* private mode */ }
  };
  const q = $<HTMLSelectElement>('#set-quality');
  const m = $<HTMLInputElement>('#set-music');
  const s = $<HTMLInputElement>('#set-sfx');
  q.value = settings.quality;
  m.value = `${settings.music * 100}`;
  s.value = `${settings.sfx * 100}`;
  q.onchange = () => { settings.quality = q.value as Settings['quality']; apply(); };
  m.oninput = () => { settings.music = +m.value / 100; apply(); };
  s.oninput = () => { settings.sfx = +s.value / 100; apply(); game.audio.fx('coin'); };
  apply();

  const start = () => game.newGame();
  const title = () => {
    game.golds = [false, false, false];
    game.player.setForm(0);
    game.resetLevel();
    game.mode = 'title';
    game.openIris();
    game.updateMusic();
    hud.show('title');
  };
  hud.onConfirm = { title: start, pause: () => game.pause(false), win: start };
  const tap = (id: string, fn: () => void) => { $(id).onclick = () => { fillPhone(); fn(); }; };
  tap('#btn-play', start);
  tap('#btn-resume', () => game.pause(false));
  tap('#btn-restart', start);
  $('#btn-title').onclick = title;
  $('#btn-tools').onclick = () => { playtest.toggle(); game.pause(false); };
  tap('#btn-win-again', start);
  $('#btn-win-title').onclick = title;
  $('#btn-pause').onclick = () => game.pause(game.mode === 'play');
  game.input.onGesture = () => { game.audio.unlock(); game.audio.applyVolumes(); game.updateMusic(); };
  game.input.onDevice = (d) => game.setDevice(d);
  game.input.mountTouch($('#touch'));
  addEventListener('blur', () => { if (!game.input.script) game.pause(true); });

  // One patch per level. Another level is another page load.
  $('#btn-play').textContent = `Play ${LEVEL.name}`;
  $('#res-name').textContent = `${LEVEL.name} complete`;
  for (let n = 1; n <= LEVEL_COUNT; n++) {
    const b = document.createElement('button');
    b.textContent = `${n}`;
    b.setAttribute('aria-label', `Level ${n}`);
    if (n === LEVEL_NO) b.setAttribute('aria-current', 'true');
    b.onclick = () => { if (n !== LEVEL_NO) location.href = location.pathname + (n > 1 ? `?level=${n}` : ''); };
    $('#levels').append(b);
  }

  hud.sync(game);
  hud.show('title');
  document.body.classList.add('ready');

  // Auto quality: step down if the first seconds of play run slow.
  let slow = 0;
  let last = performance.now();
  const loop = (now: number) => {
    // The first timestamp can predate `last`: it marks when the frame began.
    const raw = Math.max(0, (now - last) / 1000);
    last = now;
    const dt = Math.min(raw, 0.05);
    if (game.input.take('debug')) playtest.toggle();
    game.frame(dt);
    playtest.update(raw);
    if (settings.quality === 'auto' && raw < 0.25 && !game.input.script) {
      slow = Math.max(0, slow + (raw > 0.0215 ? 1 : -1.2));
      if (slow > 100 && game.stage.quality !== 'low') {
        slow = 0;
        game.stage.setQuality(game.stage.quality === 'high' ? 'medium' : 'low');
      }
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  // Used by tools/playtest.mjs.
  Object.assign(window, { game });
}

boot().catch((e) => {
  console.error(e);
  $('#loading p').textContent = 'This game needs WebGL 2. Try an up-to-date desktop browser.';
});
