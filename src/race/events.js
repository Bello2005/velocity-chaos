// Director de eventos: decide qué pasa, lo avisa y garantiza que siempre haya por dónde pasar.
// Tiene su propio generador con semilla: misma semilla, mismo guion.
import { rng, clamp } from '../core/util.js';

export const EVENTS = {
  storm: { name: 'Tormenta eléctrica', text: 'Los círculos marcan dónde caerá el rayo', color: '#ffe95e', dur: 9 },
  zerog: { name: 'Gravedad cero', text: 'Todo flota: salta lejos', color: '#9a7bff', dur: 7.5 },
  meteors: { name: 'Lluvia de meteoritos', text: 'Sal de los círculos', color: '#ff6a1e', dur: 9 },
  surge: { name: 'Sobrecarga', text: 'Turbo gratis para todos', color: '#35ffb0', dur: 5 },
  drones: { name: 'Invasión de drones', text: 'Bombardean adelante de ti', color: '#ff3f6e', dur: 10 },
  rift: { name: 'Ruptura dimensional', text: 'Crúzala: sales más adelante, en otra realidad', color: '#24fff0', dur: 13 },
  eclipse: { name: 'Eclipse', text: 'La energía vale el triple en la oscuridad', color: '#ff9ad5', dur: 11 },
  beast: { name: 'El coloso', text: 'Mira la sombra: caerá de ese lado', color: '#ff4fd0', dur: 13 },
};
const GAP = { normal: [13, 21], caos: [4, 8] };
export const WARN = 3;

export class EventDirector {
  constructor(race, { level = 'normal', seed = 1, only = null } = {}) {
    this.race = race; this.level = level; this.seed = seed; this.R = rng((seed ^ 0x5bd1e995) >>> 0); this.ids = only || Object.keys(EVENTS);
    this.bag = []; this.cur = null; this.log = [];
    this.next = level === 'off' ? Infinity : this.R.range(9, 13) * (level === 'caos' ? .5 : 1);
    this.strikes = []; this.drones = []; this.rifts = []; this.hazards = []; this.tick = 0; this.count = 0;
    this.holes = race.track.collapses.map((c) => ({ ...c, state: 0, t: 0 })); // 0 firme, 1 tiembla, 2 caído
    this.bridge = race.track.bridge ? { ...race.track.bridge, x: 0, ph: 0 } : null;
  }
  get active() { return this.cur?.on ? this.cur.id : null; }

  /** Un tramo sirve para un ataque si no hay vacío, rizo ni medio derrumbe: nunca se cierra el paso. */
  clear(s, pad = 24) { const tr = this.race.track; for (let d = -pad; d <= pad; d += 6) { const i = tr.idx(s + d); if (tr.gap[i] || tr.loop[i] || tr.twist[i]) return false; } return !this.holes.some((h) => { const d = tr.delta(h.s, tr.wrap(s)); return d > -pad && d < h.len + pad; }); }
  strike(o) { if (!this.clear(o.s)) return false; this.strikes.push({ T: o.delay, t: o.delay, ...o, s: this.race.track.wrap(o.s) }); this.race.emit('aim', { o }); return true; }

  start(id) { this.cur = { id, t: 0, on: false }; this.tick = 0; this.count = 0; this.log.push([+this.race.time.toFixed(2), id]); this.race.emit('eventwarn', { id }); }

  _begin(id) {
    const race = this.race, R = this.R, tr = race.track, w = tr.def.width;
    if (id === 'zerog') for (const r of race.racers) if (!r.air && !r.falling && !r.gone) { r.vh = 8; r.h += .15; }
    if (id === 'surge') for (const r of race.racers) { r.addEnergy(1); r.t.pad = 1.4; }
    if (id === 'drones') { const p = this.focus(); this.drones = [-.6, 0, .6].map((x, i) => ({ s: tr.wrap(p.s + 160 + i * 9), x: x * w, x0: x * w, h: 7, ph: i * 2, cd: .4 + i * .5 })); }
    if (id === 'rift') {
      const p = this.focus();
      for (let d = 190; d < 620; d += 14) { const s = tr.wrap(p.s + d), to = tr.wrap(s + 230); if (s + 270 < tr.length && this.clear(s) && this.clear(to, 40)) { this.rifts = [{ s, x: R.sign() * w * .45, r: 3.3, to, life: EVENTS.rift.dur }]; break; } }
      race.emit('riftopen', { p: this.rifts[0] });
    }
    race.emit('eventstart', { id });
  }
  focus() { return this.race.order.find((r) => r.isPlayer && !r.finished) || this.race.order[0]; }

  _run(id, dt) {
    const race = this.race, R = this.R, w = race.track.def.width; this.tick -= dt;
    if (id === 'surge') for (const r of race.racers) r.addEnergy(dt * .45);
    if (id === 'storm' && this.tick <= 0) { this.tick = .5; const alive = race.racers.filter((r) => !r.finished), r = this.count++ % 2 ? this.focus() : alive[Math.floor(R() * alive.length)]; if (r) this.strike({ kind: 'bolt', s: r.s + r.speed * 1.35 + R.range(-6, 16), x: R.range(-.72, .72) * w, rx: 2.7, rs: 3, delay: 1.35 }); }
    if (id === 'meteors' && this.tick <= 0) { this.tick = .62; const r = this.focus(); this.strike({ kind: 'rock', s: r.s + r.speed * 1.7 + R.range(-10, 60), x: R.range(-.7, .7) * w, rx: 3.9, rs: 4.2, delay: 1.7 }); }
    if (id === 'beast' && this.tick <= 0 && this.count < 4) { this.tick = 3; this.count++; const r = this.focus(), side = R.sign(); if (!this.strike({ kind: 'beast', side, s: r.s + Math.max(38, r.speed) * 2.3, x: side * w * .5, rx: w * .5, rs: 5.5, delay: 2.3 })) { this.tick = .3; this.count--; } }
    if (id === 'drones') for (const q of this.drones) if ((q.cd -= dt) <= 0) { q.cd = 1.5; this.strike({ kind: 'bomb', s: q.s, x: q.x, rx: 2.4, rs: 2.8, delay: .95 }); }
  }

  update(dt) {
    const race = this.race, tr = race.track; if (race.state === 'countdown') return;
    // Guion
    if (!this.cur) { if (race.state === 'racing' && (this.next -= dt) <= 0) { if (!this.bag.length) this.bag = this.ids.slice().map((v) => [this.R(), v]).sort((a, b) => a[0] - b[0]).map((q) => q[1]); this.start(this.bag.pop()); } } else {
      const c = this.cur; c.t += dt;
      if (!c.on && c.t >= WARN) { c.on = true; c.t = 0; this._begin(c.id); } else if (c.on) {
        this._run(c.id, dt);
        if (c.t >= EVENTS[c.id].dur) { this.drones = []; race.emit('eventend', { id: c.id }); this.cur = null; const [a, b] = GAP[this.level] || GAP.normal; this.next = this.R.range(a, b); }
      }
    }
    race.grav = this.active === 'zerog' ? .36 : 1;
    for (const q of this.drones) { const p = this.focus(); q.ph += dt; q.s = tr.wrap(q.s + (p.speed + clamp((62 - tr.delta(p.s, q.s)) * 1.1, -60, 60)) * dt); q.x = q.x0 + Math.sin(q.ph * 1.3) * 3.2; q.h = 6.6 + Math.sin(q.ph * 2.1) * .5; }
    for (const q of this.rifts) q.life -= dt; this.rifts = this.rifts.filter((q) => q.life > 0);
    // Impactos anunciados
    for (const o of this.strikes) {
      o.t -= dt; if (o.t > 0 || o.done) continue; o.done = true; race.emit('strike', { o });
      for (const r of race.racers) {
        if (r.falling || r.gone) continue; const ds = Math.abs(tr.delta(o.s, r.s)), dx = Math.abs(r.x - o.x);
        if (ds < o.rs + 1 && dx < o.rx + .7 && r.h < 6) r.hit(.9, null, o.kind === 'bolt' ? 'lightning' : 'fire'); else if (ds < o.rs + 9 && dx < o.rx + 5) r.emit('dodge');
      }
    }
    this.strikes = this.strikes.filter((o) => o.t > -.9);
    for (const f of this.hazards) { f.life -= dt; for (const r of race.racers) if (r !== f.src && !r.gone && r.h < 1.6 && r.t.phantom <= 0 && Math.abs(tr.delta(f.s, r.s)) < f.r && Math.abs(r.x - f.x) < f.r) r.hit(.6, f.src, 'fire'); }
    this.hazards = this.hazards.filter((f) => f.life > 0);
    // El circuito se transforma: rodillos giratorios desde la vuelta 2, derrumbes escalonados y puente móvil
    const lap = race.lead, late = race.laps === 1 ? race.time > 14 : lap >= 2;
    if (this.level !== 'off') {
      for (const o of tr.obstacles) if (o.kind === 'rotor') { if (late && !o.on && !this.busy(o.s, 14)) { o.on = true; race.emit('mutate', { kind: 'rotor', s: o.s }); } if (o.on) { o.up = Math.min(1, o.up + dt * .6); o.phase += dt * 1.25; } }
      this.holes.forEach((h, i) => {
        if (h.state === 0 && (race.laps === 1 ? race.time > 18 + i * 14 : lap >= 2 + i || race.time > 95 + i * 30)) { h.state = 1; h.t = 0; race.emit('mutate', { kind: 'collapse', s: h.s, h }); }
        if (h.state === 1) { h.t += dt; if (h.t > 2.6 && !this.busy(h.s, 26, h.len)) { h.state = 2; h.t = 0; race.emit('collapse', { h }); } } else if (h.state === 2) h.t += dt;
      });
    }
    if (this.bridge) { this.bridge.ph += dt * .55; this.bridge.x = Math.sin(this.bridge.ph) * this.bridge.amp; }
  }
  busy(s, pad, len = 0) { const tr = this.race.track; return this.race.racers.some((r) => { const d = tr.delta(s, r.s); return !r.gone && d > -pad - r.speed * .8 && d < len + 8; }); }

  /** ¿No hay suelo en este punto? Suma derrumbes y descuenta el puente móvil. */
  void(s, x) {
    const tr = this.race.track;
    if (tr.inGap(s)) { const b = this.bridge; if (b) { const d = tr.delta(b.s, s); if (d >= -1 && d <= b.len + 1 && Math.abs(x - b.x) < b.half) return false; } return true; }
    for (const h of this.holes) if (h.state === 2) { const d = tr.delta(h.s, s); if (d > 0 && d < h.len && x * h.side > .4) return true; }
    return false;
  }
  /** Lado seguro para reaparecer. */
  safeX(s) { const tr = this.race.track; for (const h of this.holes) if (h.state) { const d = tr.delta(h.s, s); if (d > -40 && d < h.len + 4) return -h.side * tr.def.width * .5; } return 0; }
}
