// Director de carrera: parrilla, cuenta regresiva, vueltas, posiciones, colisiones y objetos.
import { rng, clamp } from '../core/util.js';
import { Racer } from './racer.js';
import { AIDriver, DIFFICULTY } from './ai.js';
import { PowerSystem } from './powers.js';
import { EventDirector } from './events.js';
import { VEHICLES, vehicleById } from '../data/vehicles.js';
import { PERSONAS, PILOTS, RADIO } from '../data/rivals.js';

export const STUNT_TIME = 90, ELIM = { first: 28, next: 17 };
const ORB_RESPAWN = 7, BOX_RESPAWN = 2.6, CRATE_RESPAWN = 9;

export class Race {
  constructor({ track, vehicle = 'phantom', difficulty = 'intermedio', laps = 3, rivals = 5, assist = .35, seed = Date.now(), spectator = false, mode = 'race', events = 'normal', only = null, crew: cast = null, second = null }) {
    if (mode === 'trial' || mode === 'stunt') rivals = 0;
    if (second) rivals = Math.min(rivals, 4); // dos personas y cuatro rivales
    if (mode === 'elim' || mode === 'stunt') laps = 99;
    this.track = track; this.mode = mode; this.seed = seed; this.grav = 1; this.lead = 1; this.laps = laps; this.difficulty = difficulty; this.R = rng(seed);
    this.time = 0; this.count = 3.6; this.state = 'countdown'; this.chaos = false;
    this.listeners = [];
    this.racers = []; this.players = []; this.ai = new Map();
    // Un piloto de cada carácter por carrera: siempre hay agresivo, estratega, velocista, acróbata y vengativo
    const mix = (l) => l.map((v) => [this.R(), v]).sort((a, b) => a[0] - b[0]).map((q) => q[1]);
    const crew = mix(Object.keys(PERSONAS).map((p) => this.R.pick(PILOTS.filter((q) => q.persona === p)))), names = cast || crew.concat(mix(PILOTS.filter((q) => !crew.includes(q))));
    const pool = VEHICLES.filter((v) => v.id !== vehicle && v.id !== second && !v.secret);
    const n = rivals + (second ? 2 : 1), slot = spectator ? -1 : Math.min(n - 1, 4); // sales atrás: hay a quién adelantar
    for (let i = 0, k = 0; i < n; i++) {
      const two = !!second && i === slot + 1, me = i === slot || two, veh = me ? vehicleById(two ? second : vehicle) : names[k].veh ? vehicleById(names[k].veh) : k < pool.length ? pool[k] : vehicleById(vehicle);
      const r = new Racer(this, veh, { name: me ? (second ? (two ? 'Jugador 2' : 'Jugador 1') : 'TÚ') : names[k].name, persona: me ? null : names[k].persona, isPlayer: me, assist, livery: me ? (two && second === vehicle ? 7 : 0) : i + 1 });
      if (!me) k++;
      r.s = track.wrap(-9 - i * 7.5); r.x = (i % 2 ? 1 : -1) * 4.2;
      this.racers.push(r);
      if (me) this.players.push(r);
      this.ai.set(r, new AIDriver(r, difficulty, this.R));
    }
    this.player = this.players[0];
    this.powers = new PowerSystem(this); this.radioAt = 0; this.decoys = []; this.elimT = ELIM.first; this.timeLeft = STUNT_TIME;
    this.order = this.racers.slice();
    for (const list of [track.items, track.orbs, track.obstacles]) for (const o of list) { o.off = 0; if (o.phase !== undefined) o.phase = o.phase0 ??= o.phase; o.c = undefined; if (o.kind === 'laser') o.on = false; if (o.x0 !== undefined) o.x = o.x0; if (o.kind === 'rotor') { o.up = 0; o.on = false; } }
    this.events = new EventDirector(this, { level: mode === 'trial' ? 'off' : events, seed, only });
    this.results = [];
    this.rank();
  }

  on(fn) { this.listeners.push(fn); }
  emit(type, data = {}) {
    data.racer?.combo?.on(type, data); this._radio(type, data);
    for (const f of this.listeners) f(type, data);
  }
  isVoid(s, x) { return this.events.void(s, x); }

  /** Los rivales comentan lo que te hacen o les haces. Con pausa larga entre frases para no aturdir. */
  _radio(type, d) {
    if (this.players.length !== 1 || this.time < this.radioAt || this.state !== 'racing') return;
    let who = null, key = null;
    if (type === 'hit' && d.racer === this.player && d.src?.persona) { who = d.src; key = 'hitYou'; } else if (type === 'hit' && d.src === this.player && d.racer.persona) { who = d.racer; key = 'gotHit'; } else if (type === 'overtaken') { who = this.order[this.player.place - 1]; key = 'passYou'; } else if (type === 'moment' && d.racer.persona && Math.abs(this.track.delta(this.player.s, d.racer.s)) < 160) { who = d.racer; key = 'moment'; }
    if (!who?.persona || who === this.player) return;
    const l = RADIO[key][who.persona]; this.radioAt = this.time + 9; this.radioN = (this.radioN || 0) + 1;
    for (const f of this.listeners) f('radio', { from: who, text: l[this.radioN % l.length] });
  }

  /** Avanza la carrera. `input` son los controles del jugador, una lista si hay dos (null: conduce la IA). */
  update(dt, input) {
    const ins = Array.isArray(input) ? input : [input], of = (r) => (r.isPlayer ? ins[this.players.indexOf(r)] : null);
    if (this.state === 'countdown') {
      const a = Math.ceil(this.count);
      this.count -= dt;
      const b = Math.ceil(this.count);
      if (b !== a && b <= 3 && b > 0) this.emit('count', { n: b });
      for (const p of this.players) { // salida perfecta: acelerar justo antes del YA
        const c = of(p); if (!c) continue;
        if (c.throttle > 0 && !p.revving) { p.revving = true; p.revAt = this.count; }
        if (!c.throttle) p.revving = false;
        p.throttle = c.throttle;
      }
      if (this.count > 0) return;
      this.state = 'racing';
      this.emit('go');
      for (const p of this.players) if (p.revving && p.revAt < .75) { p.t.start = 1.6; p.vs = 26; this.emit('perfectstart', { racer: p }); }
      for (const r of this.racers) if (!r.isPlayer && this.R() < DIFFICULTY[this.difficulty].turbo * .5) r.t.start = .8;
    }
    this.time += dt;
    this.lead = Math.max(...this.racers.map((r) => r.lap)); this.events.update(dt); this._obstacles(dt);
    for (const r of this.racers) {
      if (r.gone) continue;
      if (!r.finished) r.time = this.time;
      const own = r.finished ? null : of(r), c = own || this.ai.get(r).update(dt, this);
      if (r.finished) { c.turbo = false; r.skill = .7; }
      const s0 = r.s;
      r.step(dt, c);
      this._pickups(r, s0);
    }
    this._contacts(dt);
    this.powers.update(dt);
    this.rank(); this._mode(dt);
    if (this.state === 'racing' && (this.racers.every((r) => r.finished))) this.state = 'over';
  }

  /** Reglas propias de eliminación y acrobacias. */
  _mode(dt) {
    if (this.state !== 'racing') { if (this.mode === 'elim') this._elim(dt); return; }
    if (this.mode === 'stunt') {
      this.timeLeft -= dt; if (this.timeLeft < 30 && !this.chaos) { this.chaos = true; this.emit('chaos', { racer: this.player }); }
      if (this.timeLeft <= 0) { const p = this.player || this.racers[0]; p.combo.bank(true); this._finish(p); }
    } else if (this.mode === 'elim') this._elim(dt);
  }
  _elim(dt) {
    const alive = this.order.filter((r) => !r.finished); if (alive.length < 2) return;
    this.elimT -= dt; if (this.elimT > 0) return; this.elimT = ELIM.next;
    const out = alive.at(-1); this.emit('eliminated', { racer: out, left: alive.length - 1 }); this._finish(out); if (!out.isPlayer) out.gone = true;
    if (alive.length === 3 && !this.chaos) { this.chaos = true; this.emit('chaos', { racer: alive[0] }); }
    if (alive.length === 2) this._finish(alive[0]);
  }
  _finish(r) { r.finished = true; r.time = this.time; this.results.push(r); this.rank(); this.emit('finish', { racer: r }); if (r.isPlayer && this.players.every((p) => p.finished)) this.state = 'finished'; }

  rank() {
    if (this.mode === 'elim') this.order.sort((a, b) => (a.finished && b.finished ? this.results.indexOf(b) - this.results.indexOf(a) : a.finished ? 1 : b.finished ? -1 : b.total - a.total));
    else this.order.sort((a, b) => (a.finished && b.finished ? a.time - b.time : a.finished ? -1 : b.finished ? 1 : b.total - a.total));
    this.order.forEach((r, i) => {
      if (this.state === 'racing' && r.isPlayer && !r.finished && r.place !== i + 1 && this.time > 2) this.emit(i + 1 < r.place ? 'overtake' : 'overtaken', { racer: r, place: i + 1 });
      r.place = i + 1;
    });
  }

  onLap(r) {
    if (r.finished || r.lap < 2) { if (r.lap === 1 && !r.laps.length) r.lapStart = this.time; return; }
    if (r.lap - 1 <= r.laps.length) return; // volvió a cruzar tras retroceder: no cuenta dos veces
    r.laps.push(this.time - r.lapStart); r.lapStart = this.time;
    if (r.lap > this.laps) {
      this._finish(r);
    } else {
      this.emit('lap', { racer: r, lap: r.lap, time: r.laps[r.laps.length - 1] });
      if (r.lap === this.laps && !this.chaos && this.laps > 1) { this.chaos = true; this.emit('chaos', { racer: r }); }
    }
  }

  /** Clasificación completa: a quienes no han llegado se les estima el tiempo por su ritmo. */
  standings() {
    if (this.mode === 'elim') return this.order.map((r) => ({ r, time: r.finished ? r.time : this.time, est: false }));
    const goal = this.laps * this.track.length;
    return this.order.map((r) => ({ r, time: r.finished ? r.time : this.time + Math.max(.5, (goal - r.total) / Math.max(30, r.total / Math.max(this.time, 1))), est: !r.finished })).sort((a, b) => a.time - b.time);
  }

  _obstacles(dt) {
    const t = this.time, k = this.chaos ? 1.35 : 1;
    for (const o of this.track.obstacles) {
      if (o.off > 0) o.off -= dt;
      if (o.kind === 'slider') { o.phase += dt * o.speed * k; o.x = Math.sin(o.phase) * o.amp; } else if (o.kind === 'rotor') { /* lo gira el director de eventos */ } else if (o.kind === 'laser') {
        o.phase += dt * k; const c = (o.phase / o.period) % 2; const on = c % 1 > .28;
        o.side = c < 1 ? 1 : -1; o.on = on; o.x = o.side * o.half; // cambia de carril, siempre con aviso
      } else if (o.kind === 'meteor') {
        o.phase += dt * k; const c = (o.phase % o.period) / o.period; const was = o.c ?? 0; o.c = c;
        if (was < .62 && c >= .62) {
          this.emit('meteor', { o });
          for (const r of this.racers) if (Math.abs(this.track.delta(o.s, r.s)) < o.r + 1 && Math.abs(r.x - o.x) < o.r && r.h < 5) r.hit(1, null, 'fire');
        }
      }
    }
    for (const list of [this.track.items, this.track.orbs]) for (const o of list) if (o.off > 0) o.off -= dt;
    void t;
  }

  _pickups(r, s0) {
    const tr = this.track;
    if (r.falling) return;
    const moved = clamp(tr.delta(s0, r.s), 0, 12), crossed = (s, m = 1.6) => { const d = tr.delta(s, r.s); return d > -m && d < moved + m; };
    for (const p of tr.pads) { const d = tr.delta(p.s, r.s); if (d > 0 && d < p.len && Math.abs(r.x - p.x) < p.half + .8 && !r.air && r.mode !== 'hover') {
      r.damage = Math.max(0, r.damage - .08); if (r.t.pad < .5) this.emit('pad', { racer: r }); r.t.pad = p.big ? 1.5 : 1.0; if (r.vs < 58) r.vs += 1.6; } }
    for (const o of tr.items) if (!(o.off > 0) && crossed(o.s) && Math.abs(o.x - r.x) < 2.1 && r.h < 3.2) {
      o.off = BOX_RESPAWN;
      if (!r.item && this.mode !== 'trial') { r.item = this.powers.roll(r); r.itemCd = .55; }
      r.addEnergy(.05); this.emit('pickup', { racer: r, o, id: r.item });
    }
    for (const o of tr.orbs) if (!(o.off > 0) && crossed(o.s, 1.2) && Math.abs(o.x - r.x) < 1.9 && r.h < 2.6) { o.off = ORB_RESPAWN; const k = this.events.active === 'eclipse' ? 3 : 1; r.addEnergy(.045 * k); r.addFlow(.012 * k); this.emit('orb', { racer: r, o }); }
    for (const g of tr.rings) if (crossed(g.s) && Math.hypot(r.x - g.x, (r.h + .6 - g.h) * .8) < g.r && r.air) { if (r.t.pad < .8) { this.emit('ring', { racer: r, g }); r.addEnergy(.12); r.addFlow(.08); } r.t.pad = 1.2; }
    for (const p of this.events.rifts.length ? tr.portals.concat(this.events.rifts) : tr.portals) if (crossed(p.s, .6) && Math.abs(r.x - p.x) < p.r && r.h < 4 && r.t.warp <= 0) {
      this.emit('portal', { racer: r, p });
      const d = tr.delta(r.s, p.to); r._advance(d); r.x = 0; r.yaw = 0; r.vs = Math.max(r.speed, 60); r.vx = 0; r.h = 0; r.t.warp = 1; r.t.pad = 1.2; r.addFlow(.1); if (p.life) r.t.rift = 7;
      return;
    }
    if (r.t.phantom > 0) return;
    const ram = r.t.moment > 0 && r.veh.id === 'rex';
    for (const o of tr.obstacles) {
      if (o.kind === 'rotor') { // barra que gira a ras del suelo: se rodea por los lados o se salta
        const d = tr.delta(o.s, r.s); if (o.up < .8 || r.h > o.high || Math.abs(d) > o.r + 2 || r.t.invuln > 0 || ram) continue;
        const ca = Math.cos(o.phase), sa = Math.sin(o.phase), along = clamp(d * ca + r.x * sa, -o.r, o.r), e = Math.hypot(d - along * ca, r.x - along * sa);
        if (e < 1.35) { r.vs *= .5; r.vx = Math.sign(r.x || 1) * 14; r.t.invuln = .9; r.damage = Math.min(1, r.damage + .2); r.endDrift(false); this.emit('crash', { racer: r, o }); }
        continue;
      }
      if (o.off > 0 || o.kind === 'meteor' || r.h > o.high || !crossed(o.s, o.kind === 'laser' ? .3 : o.r + .9)) continue;
      if (o.kind === 'laser') { if (o.on && Math.abs(r.x - o.x) < o.half) r.hit(.8, null, 'laser'); continue; }
      const dx = r.x - o.x;
      if (Math.abs(dx) > o.r + 1) { if (Math.abs(dx) < o.r + 2.1 && r.speed > 45 && o.kind !== 'crate' && r.time - (r.nearAt || 0) > 1) { r.nearAt = r.time; r.emit('near'); } continue; }
      if (ram && o.kind !== 'crate') continue;
      if (o.kind === 'crate') { o.off = CRATE_RESPAWN; r.vs *= r.boosting ? .98 : .88; r.addEnergy(.06); r.addFlow(.03); this.emit('smash', { racer: r, o }); } else if (r.t.invuln <= 0) {
        if (r.boosting && r.veh.id === 'rex') { r.vs *= .85; r.vx += Math.sign(dx || 1) * 8; } else { r.vs *= .42; r.vx = Math.sign(dx || 1) * 13; }
        r.t.invuln = .8; r.damage = Math.min(1, r.damage + .25); r.endDrift(false); this.emit('crash', { racer: r, o });
      }
    }
  }

  _contacts(dt) {
    const L = this.racers, tr = this.track;
    for (const r of L) r._slip = 0;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j]; if (a.gone || b.gone) continue; const d = tr.delta(a.s, b.s), dx = b.x - a.x;
      // Rebufo: ir pegado detrás de otro da velocidad
      const [lead, tail, gap] = d > 0 ? [b, a, d] : [a, b, -d];
      if (gap > 5 && gap < 26 && Math.abs(dx) < 2.4 && lead.speed > 40) tail._slip = 1;
      if (Math.abs(d) > 4.5 || Math.abs(dx) > 2.15 || Math.abs(a.h - b.h) > 1.5 || a.falling || b.falling || a.t.phantom > 0 || b.t.phantom > 0) continue;
      const ox = 2.15 - Math.abs(dx), os = 4.5 - Math.abs(d), ma = a.veh.mass, mb = b.veh.mass, fa = mb / (ma + mb), fb = 1 - fa;
      const sx = Math.sign(dx || (i % 2 ? 1 : -1)), ss = Math.sign(d || 1);
      let rel;
      if (ox < os * .7) {
        a.x -= sx * ox * fa; b.x += sx * ox * fb; rel = (a.vx - b.vx) * sx;
        if (rel > 0) { a.vx -= sx * rel * 1.5 * fa; b.vx += sx * rel * 1.5 * fb; }
      } else {
        a.s = tr.wrap(a.s); const push = Math.min(os, 6 * dt * 10) * .5;
        a.x -= sx * push * fa * .4; b.x += sx * push * fb * .4; rel = (a.vs - b.vs) * ss;
        if (rel > 0) { a.vs -= ss * rel * 1.25 * fa; b.vs += ss * rel * 1.25 * fb; }
      }
      if (rel > 2.5) this.emit('bump', { racer: a, other: b, impact: rel });
    }
    for (const r of L) { const q = r.slip; r.slip = clamp(r.slip + (r._slip ? dt * 1.4 : -dt * 2), 0, 1); if (r.slip >= 1 && q < 1) r.emit('slipfull'); }
  }
}
