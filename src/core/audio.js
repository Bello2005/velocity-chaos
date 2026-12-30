// Todo el sonido se sintetiza con Web Audio: motores, derrapes, poderes y música. No hay archivos externos.
import { clamp, lerp } from './util.js';

const SONG = {
  menu: { bpm: 96, root: 45, scale: [0, 3, 5, 7, 10], prog: [0, -4, 3, -2], drive: .3 },
  tokyo: { bpm: 138, root: 40, scale: [0, 3, 5, 7, 10], prog: [0, 0, -4, -2], drive: 1 },
  volcano: { bpm: 146, root: 38, scale: [0, 1, 5, 7, 8], prog: [0, 0, 1, -2], drive: 1.2 },
  sky: { bpm: 132, root: 43, scale: [0, 2, 4, 7, 9], prog: [0, -5, -3, 2], drive: .8 },
  jungle: { bpm: 126, root: 41, scale: [0, 3, 5, 7, 10], prog: [0, 3, -2, 0], drive: .9, marimba: true },
  void: { bpm: 150, root: 37, scale: [0, 2, 3, 7, 8], prog: [0, -1, 3, 1], drive: 1.1 },
};
const hz = (n) => 440 * 2 ** ((n - 69) / 12);

export class Audio {
  constructor() { this.engs = []; this.ctx = null; this.vol = { master: .8, music: .55, sfx: .9 }; }

  /** Debe llamarse desde un clic: los navegadores no permiten sonido antes. */
  unlock() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    const c = this.ctx, g = (v, to) => { const n = c.createGain(); n.gain.value = v; n.connect(to); return n; };
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.connect(c.destination);
    this.master = g(this.vol.master, comp); this.music = g(this.vol.music, this.master); this.sfx = g(this.vol.sfx, this.master);
    const n = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noise = n;
    this.delay = c.createDelay(1); this.delay.delayTime.value = .28; const fb = g(.36, this.delay); this.delay.connect(fb); this.delay.connect(g(.4, this.music));
    if (this.pending) this.play(this.pending);
  }
  setVol(k, v) { this.vol[k] = v; const n = { master: this.master, music: this.music, sfx: this.sfx }[k]; if (n) n.gain.setTargetAtTime(v, this.ctx.currentTime, .05); }

  tone(f, dur, { type = 'sawtooth', to = f, vol = .2, at = 0, out = this.sfx, a = .005, cut = 0, q = 1 } = {}) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type;
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
    if (cut) { const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(cut, t); fl.frequency.exponentialRampToValueAtTime(Math.max(80, cut * .2), t + dur); fl.Q.value = q; o.connect(fl); fl.connect(g); } else o.connect(g);
    g.connect(out); o.start(t); o.stop(t + dur + .05);
  }
  hiss(dur, { f = 1000, to = f, q = 1, vol = .3, type = 'bandpass', at = 0, out = this.sfx, a = .005 } = {}) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true;
    fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t); fl.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(.0008, t + dur); s.connect(fl); fl.connect(g); g.connect(out); s.start(t, Math.random()); s.stop(t + dur + .05);
  }

  fx(id, k = 1) {
    if (!this.ctx) return; const T = (...a) => this.tone(...a), H = (...a) => this.hiss(...a);
    ({
      ui: () => T(880, .06, { type: 'square', vol: .05 }), ok: () => { T(520, .09, { type: 'square', vol: .07 }); T(1040, .16, { type: 'square', vol: .07, at: .07 }); }, back: () => T(420, .1, { type: 'square', to: 260, vol: .06 }),
      count: () => T(440, .22, { type: 'square', vol: .16, cut: 3000 }), go: () => { T(880, .6, { type: 'square', vol: .18, cut: 5000 }); T(1320, .6, { type: 'sawtooth', vol: .1, cut: 5000 }); H(.8, { f: 400, to: 4000, vol: .2 }); },
      pickup: () => [0, 4, 7, 12].forEach((n, i) => T(hz(76 + n), .12, { type: 'triangle', vol: .16, at: i * .045 })), orb: () => T(hz(84 + Math.random() * 5), .09, { type: 'sine', vol: .10, to: hz(96) }),
      wall: () => { H(.18, { f: 1800, to: 500, vol: .22 * k, q: .7 }); T(120, .16, { to: 50, vol: .25 * k, type: 'square', cut: 500 }); }, crash: () => { H(.5, { f: 900, to: 120, vol: .5, q: .5 }); T(95, .4, { to: 32, vol: .5, type: 'square', cut: 600 }); }, smash: () => { H(.28, { f: 3600, to: 900, vol: .3, q: .6 }); T(240, .15, { to: 80, vol: .2, type: 'square' }); },
      boost: () => { H(.9, { f: 300, to: 3400, vol: .32, q: .8, a: .03 }); T(90, .7, { to: 340, vol: .16, cut: 1800 }); }, mini: () => { H(.45, { f: 700, to: 3800, vol: .24 }); T(220, .3, { to: 660, vol: .1, type: 'square', cut: 2600 }); }, tier: () => T(hz(72 + k * 5), .14, { type: 'triangle', vol: .13, to: hz(79 + k * 5) }),
      jump: () => H(.5, { f: 500, to: 1600, vol: .12 }), land: () => { T(85, .22, { to: 38, vol: .4 * k, type: 'sine' }); H(.16, { f: 400, to: 150, vol: .25 * k }); }, trick: () => { T(hz(74), .1, { type: 'square', vol: .08 }); T(hz(81), .2, { type: 'square', vol: .08, at: .08 }); }, fall: () => T(700, 1, { to: 60, vol: .16, type: 'triangle' }),
      hit: () => { H(.5, { f: 1400, to: 160, vol: .42, q: .5 }); T(300, .5, { to: 45, vol: .25, cut: 1400 }); }, boom: () => { H(.9, { f: 700, to: 60, vol: .55, q: .4, type: 'lowpass' }); T(70, .7, { to: 26, vol: .5, type: 'sine' }); }, portal: () => { T(200, .7, { to: 1800, vol: .12, type: 'triangle' }); T(1800, .7, { to: 200, vol: .08, type: 'sine' }); H(.7, { f: 5000, to: 500, vol: .16 }); },
      pass: () => T(hz(79), .12, { type: 'triangle', vol: .13, to: hz(86) }), passed: () => T(hz(62), .16, { type: 'triangle', vol: .12, to: hz(55) }), lap: () => [0, 7, 12].forEach((n, i) => T(hz(72 + n), .22, { type: 'square', vol: .09, at: i * .09, cut: 4000 })), chaos: () => { T(55, 2.2, { to: 110, vol: .3, cut: 900, q: 8 }); H(2, { f: 200, to: 5000, vol: .22, a: .8 }); [0, 1, 6].forEach((n) => T(hz(57 + n), 1.6, { vol: .07, cut: 2000, at: .1 })); }, full: () => [0, 5, 12].forEach((n, i) => T(hz(74 + n), .2, { type: 'sine', vol: .14, at: i * .06 })),
      warn: () => { for (let i = 0; i < 3; i++) { T(620, .26, { to: 880, type: 'square', vol: .10, at: i * .42, cut: 2600 }); T(310, .26, { to: 440, type: 'sawtooth', vol: .08, at: i * .42, cut: 1400 }); } }, event: () => { T(62, 1.4, { to: 34, vol: .45, type: 'sine' }); H(1.2, { f: 240, to: 2400, vol: .2, a: .3 }); },
      moment: () => { H(.8, { f: 200, to: 7000, vol: .3, a: .5 }); T(60, .8, { to: 960, vol: .16, cut: 5000 }); T(44, 1.8, { to: 30, vol: .6, type: 'sine', at: .55 }); [0, 7, 12, 19].forEach((n) => T(hz(50 + n), 1.7, { vol: .07, cut: 4200, at: .6 })); }, momentend: () => { T(900, .7, { to: 120, vol: .1, type: 'triangle' }); H(.6, { f: 3000, to: 300, vol: .12 }); },
      wings: () => { T(180, .16, { to: 420, vol: .16, type: 'square', cut: 1500 }); H(.4, { f: 900, to: 3000, vol: .22, at: .08 }); T(700, .1, { to: 1000, vol: .1, type: 'square', at: .2, cut: 2600 }); }, hover: () => { T(110, .55, { to: 330, vol: .24, type: 'sine' }); T(113, .55, { to: 336, vol: .12, type: 'sawtooth', cut: 900 }); H(.4, { f: 300, to: 1500, vol: .16 }); }, unmorph: () => { T(420, .2, { to: 160, vol: .14, type: 'square', cut: 1400 }); H(.18, { f: 1500, to: 400, vol: .14 }); },
      combo: () => T(hz(70 + Math.min(k, 8) * 2), .1, { type: 'triangle', vol: .12, to: hz(77 + Math.min(k, 8) * 2) }), bank: () => [0, 4, 7, 11, 14].slice(0, 2 + Math.min(3, k)).forEach((n, i) => T(hz(72 + n), .24, { type: 'square', vol: .07, at: i * .06, cut: 5000 })), rumble: () => { H(1.8, { f: 160, to: 50, vol: .55, type: 'lowpass' }); T(40, 1.6, { to: 26, vol: .4, type: 'sine' }); }, near: () => H(.25, { f: 700, to: 3600, vol: .2 }), radio: () => { H(.08, { f: 2600, vol: .08 }); T(1200, .05, { type: 'square', vol: .04, at: .07 }); }, out: () => { T(400, .9, { to: 60, vol: .22, cut: 1800 }); H(.7, { f: 900, to: 100, vol: .35 }); }, buy: () => [0, 7, 12, 19].forEach((n, i) => T(hz(76 + n), .16, { type: 'triangle', vol: .13, at: i * .05 })),
      win: () => [0, 4, 7, 12, 16, 19].forEach((n, i) => T(hz(60 + n), .7, { type: 'sawtooth', vol: .10, at: i * .1, cut: 3200 })), lose: () => [7, 3, 0].forEach((n, i) => T(hz(57 + n), .5, { type: 'triangle', vol: .15, at: i * .16 })),
      nitro: () => this.fx('boost'), shield: () => { T(330, .5, { to: 990, type: 'sine', vol: .2 }); T(495, .5, { to: 1480, type: 'sine', vol: .1 }); }, missile: () => { H(.7, { f: 2600, to: 400, vol: .3 }); T(880, .5, { to: 180, vol: .14 }); }, gravity: () => { T(48, .9, { to: 180, vol: .5, type: 'sine' }); H(.6, { f: 200, to: 900, vol: .3 }); }, timewarp: () => { T(1200, 1, { to: 90, vol: .16, type: 'triangle' }); T(1190, 1.1, { to: 80, vol: .12, type: 'sine' }); }, teleport: () => this.fx('portal'), lightning: () => { H(.35, { f: 6000, to: 700, vol: .55, q: .3 }); H(1, { f: 300, to: 60, vol: .4, type: 'lowpass', at: .08 }); }, phantom: () => { [0, 3, 7].forEach((n) => T(hz(69 + n), 1, { type: 'sine', vol: .08, a: .2 })); H(.9, { f: 900, to: 4000, vol: .1, a: .3 }); }, magnet: () => T(70, 1.2, { to: 74, vol: .3, type: 'sawtooth', cut: 500, q: 14 }),
    })[id]?.();
    if (id === 'chaosboost') { this.fx('boost'); T(150, 1, { to: 1100, vol: .12, type: 'square', cut: 3000 }); }
  }

  startEngine(v, i = 0, pan = 0) {
    if (!this.ctx || this.engs[i]) return; const c = this.ctx, out = c.createStereoPanner(), g = c.createGain(), f = c.createBiquadFilter(); g.gain.value = 0; f.type = 'lowpass'; f.Q.value = 3; f.connect(g); g.connect(out); out.pan.value = pan; out.connect(this.sfx);
    const heavy = v.id === 'rex' ? .72 : v.id === 'storm' ? 1.12 : v.id === 'quantum' ? 1.3 : 1;
    const os = [['sawtooth', 1, .5], ['sawtooth', 1.006, .4], ['square', .5, .4], [v.id === 'quantum' || v.id === 'storm' ? 'sine' : 'triangle', 3, .25]].map(([t, m, a]) => { const o = c.createOscillator(), q = c.createGain(); o.type = t; q.gain.value = a; o.connect(q); q.connect(f); o.start(); return { o, m }; });
    const loop = (type, fr, q) => { const s = c.createBufferSource(), fl = c.createBiquadFilter(), n = c.createGain(); s.buffer = this.noise; s.loop = true; fl.type = type; fl.frequency.value = fr; fl.Q.value = q; n.gain.value = 0; s.connect(fl); fl.connect(n); n.connect(out); s.start(); return { s, fl, n }; };
    this.engs[i] = { out, g, f, os, heavy, skid: loop('bandpass', 1500, 3.5), wind: loop('bandpass', 500, .5), jet: loop('lowpass', 1200, .7), rpm: .2, gear: 0 };
  }
  engine(r, dt, i = 0) {
    const e = this.engs[i]; if (!e) return; const t = this.ctx.currentTime, S = (p, v, k = .04) => p.setTargetAtTime(v, t, k), v = Math.abs(r.vs);
    const G = [0, 18, 34, 52, 70, 90, 150]; let g = G.findIndex((q, i) => v < G[i + 1]); if (g < 0) g = 5; if (g !== e.gear) { e.gear = g; e.rpm *= .75; }
    const want = r.air ? 1 : v < 3 ? .16 + r.throttle * .55 : lerp(.42, 1, clamp((v - G[g]) / (G[g + 1] - G[g]), 0, 1)); e.rpm += (want - e.rpm) * Math.min(1, dt * 9);
    const b = r.boosting ? 1 : 0, f = lerp(42, 172, e.rpm) * e.heavy * (1 + b * .22); for (const { o, m } of e.os) S(o.frequency, f * m);
    S(e.f.frequency, 300 + e.rpm * 1500 + r.throttle * 900 + b * 1600); S(e.g.gain, .10 + r.throttle * .07 + b * .03);
    S(e.skid.n.gain, r.drift && !r.air ? .15 : r.braking && v > 15 ? .10 : 0); S(e.skid.fl.frequency, 1150 + v * 9 + Math.sin(t * 21) * 130); S(e.wind.n.gain, clamp(v / 110, 0, 1) ** 2 * .22); S(e.wind.fl.frequency, 350 + v * 9); S(e.jet.n.gain, b * .24, .08); S(e.jet.fl.frequency, 700 + b * 1500);
  }
  mute(on) { if (this.ctx) this.sfx.gain.setTargetAtTime(on ? 0 : this.vol.sfx, this.ctx.currentTime, .05); }
  stopEngine() { const L = this.engs; this.engs = []; for (const e of L) if (e) this._kill(e); }
  _kill(e) { [...e.os.map((q) => q.o), e.skid.s, e.wind.s, e.jet.s].forEach((n) => { try { n.stop(); } catch { /* ya detenido */ } }); e.out.disconnect(); }

  play(id) {
    this.pending = id; if (!this.ctx || this.song === id) return; this.song = id; clearInterval(this.timer); this.step = 0; this.next = this.ctx.currentTime + .1; this.hot = false;
    const seed = [...id].reduce((a, b) => a * 31 + b.charCodeAt(0), 7); this.pat = [...Array(32)].map((_, i) => (Math.sin(seed * (i + 1) * 12.9) * 43758.5) % 1).map(Math.abs);
    this.timer = setInterval(() => this._seq(), 60);
  }
  _seq() {
    const s = SONG[this.song], c = this.ctx; if (!s || c.state !== 'running') { this.next = c.currentTime + .1; return; } if (this.next < c.currentTime - .5) this.next = c.currentTime + .05;
    const spb = 60 / (s.bpm * (this.hot ? 1.07 : 1) * (this.moment ? 1.12 : 1)) / 4;
    while (this.next < c.currentTime + .2) {
      const at = this.next - c.currentTime, i = this.step % 16, bar = Math.floor(this.step / 16), root = s.root + s.prog[Math.floor(bar / 2) % 4] + (this.moment ? 5 : 0), out = this.music, dr = s.drive, sec = Math.floor(bar / 8) % 3;
      if (dr > .5) { if (i % 4 === 0) { this.tone(140, .16, { type: 'sine', to: 42, vol: .55, at, out }); } if (i % 8 === 4) { this.hiss(.16, { f: 1900, to: 1300, vol: .26, at, out, q: .6 }); this.tone(210, .09, { type: 'triangle', to: 120, vol: .16, at, out }); } if (i % 2 === 0 || this.hot) this.hiss(i % 4 === 2 ? .09 : .03, { f: 8500, vol: i % 4 === 2 ? .12 : .06, at, out, type: 'highpass' }); }
      const p = this.pat[i]; if (dr > .5 ? i % 4 !== 0 || sec === 2 : i % 4 === 0) this.tone(hz(root - 12 + (p > .72 ? 12 : 0)), spb * 1.7, { vol: .20 * Math.min(1, dr + .3), at, out, cut: 500 + 900 * (.5 + .5 * Math.sin(this.step * .05)), q: 7 });
      if (sec > 0 || dr < .5) if (this.pat[(i + 16) % 32] > .42) { const n = root + 24 + s.scale[Math.floor(this.pat[(i * 3 + bar) % 32] * 5)] + (p > .8 ? 12 : 0); this.tone(hz(n), s.marimba ? .28 : .16, { type: s.marimba ? 'sine' : 'square', vol: s.marimba ? .17 : .055, at, out, cut: s.marimba ? 0 : 2600 }); this.tone(hz(n), .12, { type: 'triangle', vol: .05, at, out: this.delay }); if (s.marimba) this.tone(hz(n + 24), .06, { type: 'sine', vol: .07, at, out }); }
      if (this.moment) { // capa épica: arpegio de sierra, caja doble y bajo a octavas
        const n = root + 24 + s.scale[(i * 2 + bar) % 5] + (i % 4 > 1 ? 12 : 0); this.tone(hz(n), .15, { vol: .06, at, out, cut: 5200, q: 3 }); this.tone(hz(n + 7), .15, { vol: .035, at, out, cut: 4200 }); this.tone(hz(root - 12 + (i % 2 ? 12 : 0)), spb * .9, { type: 'square', vol: .12, at, out, cut: 900 }); if (i % 4 === 2) this.hiss(.12, { f: 2600, to: 1500, vol: .2, at, out, q: .5 });
      }
      if (i === 0 && bar % 2 === 0) for (const q of [0, 2, 3]) this.tone(hz(root + 12 + s.scale[q]), spb * 30, { vol: .036, at, out, a: .4, cut: 1500 });
      this.next += spb; this.step++;
    }
  }
}
