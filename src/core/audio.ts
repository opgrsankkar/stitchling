/**
 * All sound is synthesised. The palette is toy-box instruments: kalimba plucks,
 * a felt-muted bass, shaker, woodblock. The tunes are original.
 */
type Wave = OscillatorType;
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

interface Song {
  bpm: number;
  swing: number;
  /** One entry per eighth note; 0 = rest. */
  lead: number[];
  bass: number[];
  chords: number[][];
  shaker: boolean;
}

const _ = 0;
const DAY_SONG: Song = {
  bpm: 116,
  swing: 0.16,
  shaker: true,
  // prettier-ignore
  lead: [
    67, _, 69, 72, _, 76, 74, _,   72, _, 69, _, 67, _, _, 64,
    65, _, 69, 72, _, 77, 76, _,   74, _, 71, _, 67, _, _, _,
    67, _, 69, 72, _, 76, 79, _,   81, _, 79, 76, _, 72, _, _,
    77, 76, 74, _, 72, _, 69, _,   71, _, 74, _, 72, _, _, _,
    76, _, 76, 77, _, 76, 72, _,   69, _, 72, _, 76, _, _, 74,
    72, _, 69, 65, _, 69, 72, _,   74, _, 76, 74, _, 71, 67, _,
    76, _, 79, 76, _, 72, 74, _,   76, _, 72, _, 69, _, 67, _,
    65, 67, 69, _, 72, _, 74, _,   71, _, 67, _, 72, _, _, _,
  ],
  // prettier-ignore
  bass: [
    48, _, _, 55, _, _, 52, _,   45, _, _, 52, _, _, 48, _,
    41, _, _, 48, _, _, 45, _,   43, _, _, 50, _, 47, _, _,
    48, _, _, 55, _, _, 52, _,   45, _, _, 52, _, _, 48, _,
    41, _, _, 48, _, _, 45, _,   43, _, 47, _, 48, _, _, _,
    45, _, _, 52, _, _, 48, _,   45, _, _, 52, _, _, 48, _,
    41, _, _, 48, _, _, 45, _,   43, _, _, 50, _, _, 47, _,
    48, _, _, 55, _, _, 52, _,   45, _, _, 52, _, _, 48, _,
    41, _, _, 48, _, _, 45, _,   43, _, 47, _, 48, _, _, _,
  ],
  chords: [
    [60, 64, 67], [57, 60, 64], [57, 60, 65], [55, 59, 62], [60, 64, 67], [57, 60, 64], [57, 60, 65], [55, 59, 62],
    [57, 60, 64], [57, 60, 64], [57, 60, 65], [55, 59, 62], [60, 64, 67], [57, 60, 64], [57, 60, 65], [55, 59, 62],
  ],
};
const POCKET_SONG: Song = {
  bpm: 92,
  swing: 0.22,
  shaker: false,
  // prettier-ignore
  lead: [
    57, _, _, 64, _, 63, 60, _,   _, _, 57, _, 56, _, 57, _,
    57, _, _, 64, _, 67, 65, _,   _, 64, _, 60, _, _, _, _,
    62, _, _, 69, _, 68, 65, _,   _, _, 62, _, 61, _, 62, _,
    64, _, 63, _, 60, _, 59, _,   57, _, _, _, _, _, _, _,
  ],
  // prettier-ignore
  bass: [
    33, _, 45, _, _, 33, 45, _,   33, _, 45, _, _, 40, _, _,
    33, _, 45, _, _, 33, 45, _,   33, _, 45, _, _, 40, _, _,
    38, _, 50, _, _, 38, 50, _,   38, _, 50, _, _, 45, _, _,
    40, _, 52, _, _, 40, _, _,    33, _, 45, _, 33, _, _, _,
  ],
  chords: [],
};

export class Sound {
  private ctx?: AudioContext;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private noiseBuf!: AudioBuffer;
  private song: Song | null = null;
  private step = 0;
  private next = 0;
  private hurry = 1;
  muted = false;
  musicVol = 0.6;
  sfxVol = 0.8;

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
      return;
    }
    try {
      this.ctx = new AudioContext();
    } catch {
      return;
    }
    const c = this.ctx;
    this.master = c.createGain();
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    this.master.connect(comp).connect(c.destination);
    this.musicBus = c.createGain();
    this.sfxBus = c.createGain();
    // Everything sounds slightly wrapped in cloth.
    const warm = c.createBiquadFilter();
    warm.type = 'lowpass';
    warm.frequency.value = 4200;
    this.musicBus.connect(warm).connect(this.master);
    this.sfxBus.connect(this.master);
    this.noiseBuf = c.createBuffer(1, c.sampleRate * 0.6, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    this.next = c.currentTime + 0.1;
    setInterval(() => this.schedule(), 40);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void c.suspend();
      else void c.resume();
    });
  }

  applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.musicBus.gain.value = this.musicVol * 0.55;
    this.sfxBus.gain.value = this.sfxVol * 0.8;
  }
  toggleMute() {
    this.muted = !this.muted;
    this.applyVolumes();
  }

  play(which: 'day' | 'pocket' | 'none', hurry = 1) {
    const s = which === 'day' ? DAY_SONG : which === 'pocket' ? POCKET_SONG : null;
    this.hurry = hurry;
    if (s === this.song) return;
    this.song = s;
    this.step = 0;
    if (this.ctx) this.next = this.ctx.currentTime + 0.12;
  }

  private schedule() {
    const c = this.ctx!;
    if (c.state !== 'running') return;
    if (this.next < c.currentTime - 0.3) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.16) {
      const s = this.song;
      if (!s) {
        this.next = c.currentTime + 0.05;
        return;
      }
      const eighth = 60 / (s.bpm * this.hurry) / 2;
      const i = this.step % s.lead.length;
      const t = this.next + (i % 2 ? eighth * s.swing : 0);
      const l = s.lead[i];
      if (l) this.kalimba(l + 12, t, 0.26);
      const b = s.bass[i % s.bass.length];
      if (b) this.tone('triangle', midi(b), midi(b), t, 0.32, 0.34, this.musicBus);
      const ch = s.chords[Math.floor(i / 8)];
      if (ch && (i % 8 === 2 || i % 8 === 6)) ch.forEach((n, k) => this.kalimba(n, t + k * 0.012, 0.085));
      if (s.shaker) this.hiss(t, i % 2 ? 0.035 : 0.05, i % 4 === 2 ? 0.075 : 0.032, 6500, this.musicBus);
      if (i % 8 === 4) this.tone('sine', 820, 560, t, 0.05, 0.1, this.musicBus);
      this.next += eighth;
      this.step++;
    }
  }

  private kalimba(n: number, t: number, v: number) {
    const f = midi(n);
    this.tone('sine', f, f, t, 0.5, v, this.musicBus);
    this.tone('triangle', f * 3.01, f * 3, t, 0.07, v * 0.22, this.musicBus);
  }

  private tone(w: Wave, f0: number, f1: number, t: number, dur: number, vol: number, bus: AudioNode = this.sfxBus) {
    const c = this.ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = w;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private hiss(t: number, dur: number, vol: number, freq: number, bus: AudioNode = this.sfxBus, q = 0.8) {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(bus);
    s.start(t, Math.random() * 0.2);
    s.stop(t + dur);
  }

  private seq(notes: number[], gap: number, vol = 0.3, dur = 0.22, w: Wave = 'triangle') {
    const t = this.ctx!.currentTime;
    notes.forEach((n, i) => n && this.tone(w, midi(n), midi(n), t + i * gap, dur, vol));
  }

  fx(name: Sfx, k = 0) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    switch (name) {
      case 'jump': this.tone('sine', 250, 620, t, 0.17, 0.32); this.hiss(t, 0.07, 0.12, 1800); break;
      case 'land': this.hiss(t, 0.09, 0.2 + k * 0.25, 420); break;
      case 'step': this.hiss(t, 0.045, 0.07, 700 + Math.random() * 300); break;
      case 'coin': this.tone('sine', midi(84 + (k % 5)), midi(84 + (k % 5)), t, 0.1, 0.24); this.tone('sine', midi(91 + (k % 5)), midi(91 + (k % 5)), t + 0.07, 0.3, 0.24); break;
      case 'gold': this.seq([79, 83, 86, 91, 95], 0.075, 0.26, 0.4, 'sine'); break;
      case 'bump': this.tone('triangle', 170, 90, t, 0.11, 0.5); this.hiss(t, 0.05, 0.15, 500); break;
      case 'sprout': this.seq([60, 64, 67, 72, 76, 79], 0.055, 0.16, 0.14); break;
      case 'power': this.seq([67, 72, 76, 74, 79, 84], 0.07, 0.26, 0.22); break;
      case 'stomp': this.tone('sine', 420, 110, t, 0.14, 0.5); this.hiss(t, 0.1, 0.28, 800); break;
      case 'kick': this.tone('triangle', 330, 640, t, 0.08, 0.36); this.hiss(t, 0.06, 0.2, 1500); break;
      case 'whoosh': this.tone('sine', 700, 340, t, 0.1, 0.22); break;
      case 'treat': this.seq([76, 79, 88, 84, 86, 91], 0.085, 0.26, 0.25, 'sine'); break;
      // Sliding down into the pocket.
      case 'pocket': for (let i = 0; i < 4; i++) this.tone('sine', 380 - i * 65, 170 - i * 22, t + i * 0.12, 0.12, 0.32); this.hiss(t, 0.3, 0.22, 700); break;
      case 'punch': this.tone('sine', 210, 70, t, 0.11, 0.62); this.hiss(t, 0.06, 0.34, 640); break;
      // Wobbly and daft rather than sad: a tumble is a joke, not a punishment.
      case 'tumble': [330, 260, 350, 230].forEach((f, i) => this.tone('sine', f, f * 1.45, t + i * 0.085, 0.09, 0.3)); this.hiss(t, 0.14, 0.18, 700); break;
      // Cloth stretching tight, and creaking back. The spring at the end is 'boing'.
      case 'rescue': this.tone('sine', 520, 170, t, 0.2, 0.26); this.tone('triangle', 170, 420, t + 0.18, 0.3, 0.16); this.tone('sine', 420, 260, t + 0.48, 0.16, 0.18); this.seq([0, 0, 0, 0, 0, 0, 0, 0, 72, 76, 79], 0.17, 0.16, 0.2, 'sine'); break;
      case 'knit': this.tone('triangle', midi(67 + ((k * 2) % 12)), midi(67 + ((k * 2) % 12)), t, 0.12, 0.2); this.hiss(t, 0.03, 0.2, 3800); break;
      case 'check': this.seq([67, 74, 79, 83], 0.09, 0.24, 0.35, 'sine'); break;
      // The pin snapping shut: a hard metal tick, then a relieved little sigh upwards.
      case 'click': this.tone('square', 2900, 2500, t, 0.03, 0.3); this.tone('square', 1750, 1500, t + 0.045, 0.045, 0.34); this.hiss(t, 0.03, 0.5, 5200); this.hiss(t + 0.045, 0.04, 0.4, 3400); this.tone('sine', 420, 900, t + 0.13, 0.2, 0.26); break;
      case 'boing': this.tone('sine', 190, 520, t, 0.13, 0.4); this.tone('sine', 520, 330, t + 0.12, 0.1, 0.22); this.tone('sine', 330, 460, t + 0.21, 0.1, 0.12); break;
      // "Mrrp?"
      case 'mew': for (let i = 0; i < 4; i++) this.tone('triangle', 300 + i * 18, 320 + i * 18, t + i * 0.032, 0.03, 0.2); this.tone('triangle', 390, 720, t + 0.13, 0.15, 0.26); this.tone('sine', 720, 640, t + 0.27, 0.11, 0.2); break;
      case 'pop': this.tone('sine', 520, 90, t, 0.13, 0.7); this.hiss(t, 0.12, 0.6, 1500); for (let i = 0; i < 6; i++) this.tone('triangle', 900 - i * 90, 760 - i * 90, t + 0.06 + i * 0.035, 0.03, 0.22); break;
      // One zip tooth. k runs 0..1 along the zip, so the pitch climbs as it closes.
      case 'zip': this.tone('sawtooth', 240 + k * 520, 300 + k * 620, t, 0.035, 0.09); this.hiss(t, 0.035, 0.24, 2200 + k * 2200); break;
      // The same teeth, but ripped open in one go: rising, then a soft pop.
      case 'unzip': for (let i = 0; i < 9; i++) { this.tone('sawtooth', 260 + i * 62, 320 + i * 70, t + i * 0.017, 0.03, 0.09); this.hiss(t + i * 0.017, 0.025, 0.26, 2000 + i * 260); } this.tone('sine', 300, 90, t, 0.1, 0.5); this.tone('sine', 420, 820, t + 0.17, 0.12, 0.4); break;
      case 'pluck': this.tone('triangle', 260, 760, t, 0.08, 0.4); this.hiss(t, 0.05, 0.2, 1900); break;
      // A ribbon running out over the floor.
      case 'roll': this.hiss(t, 1.15, 0.3, 900, undefined, 0.5); for (let i = 0; i < 12; i++) this.tone('sine', 150 + (i % 2) * 36, 140 + (i % 2) * 36, t + i * 0.09, 0.07, 0.24); break;
      case 'zipped': this.tone('square', 1500, 1100, t, 0.05, 0.3); this.hiss(t, 0.09, 0.5, 2600); this.seq([72, 76, 79, 84], 0.07, 0.26, 0.4, 'sine'); break;
      // One biscuit tapping the next: up the scale as the row goes over.
      case 'clack': { const n = 72 + [0, 2, 4, 7, 9][k % 5] + 12 * Math.floor(k / 5); this.tone('triangle', midi(n), midi(n), t, 0.16, 0.34); this.tone('sine', 640, 300, t, 0.05, 0.3); this.hiss(t, 0.035, 0.3, 2400); break; }
      // A whole biscuit coming down flat. k = how big.
      case 'thud': this.tone('sine', 190 - k * 70, 46, t, 0.2 + k * 0.28, 0.6 + k * 0.25); this.hiss(t, 0.12 + k * 0.2, 0.4 + k * 0.2, 520 - k * 180); for (let i = 0; i < 3 + k * 5; i++) this.hiss(t + 0.08 + i * 0.045, 0.025, 0.16, 2600 + Math.random() * 1800); break;
      case 'hug': this.seq([64, 67, 72, 76], 0.05, 0.2, 1.1, 'sine'); this.seq([0, 0, 0, 0, 0, 0, 79, 84], 0.09, 0.16, 0.7, 'sine'); break;
      case 'win':
        this.seq([60, 64, 67, 72, 76, 79, 0, 76, 79, 84], 0.13, 0.28, 0.4);
        this.seq([48, 0, 0, 55, 0, 0, 0, 53, 55, 60], 0.13, 0.3, 0.5);
        break;
    }
  }
}
export type Sfx =
  | 'jump' | 'land' | 'step' | 'coin' | 'gold' | 'bump' | 'sprout' | 'power' | 'stomp' | 'kick' | 'whoosh'
  | 'treat' | 'pocket' | 'punch' | 'tumble' | 'rescue' | 'knit' | 'check' | 'click' | 'boing' | 'mew' | 'pop'
  | 'zip' | 'unzip' | 'zipped' | 'pluck' | 'roll' | 'hug' | 'clack' | 'thud' | 'win';
