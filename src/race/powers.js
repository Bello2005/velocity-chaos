// Los diez poderes y las cinco habilidades. Cada uno cambia de verdad el estado de la carrera.
import { clamp } from '../core/util.js';

export const POWERS = {
  nitro: { name: 'Mega Nitro', color: '#ffb52e', dur: 2.6, text: 'Aceleración brutal' },
  shield: { name: 'Energy Shield', color: '#3fd8ff', dur: 9, text: 'Absorbe un ataque' },
  missile: { name: 'Plasma Missile', color: '#ff4fd0', dur: 0, text: 'Persigue al rival de adelante' },
  gravity: { name: 'Gravity Pulse', color: '#8f6bff', dur: 0, text: 'Lanza por el aire a los cercanos' },
  timewarp: { name: 'Time Warp', color: '#5effc3', dur: 3.6, text: 'Ralentiza a los rivales próximos' },
  teleport: { name: 'Teleport Dash', color: '#24fff0', dur: 0, text: 'Salto de 60 metros' },
  lightning: { name: 'Lightning Strike', color: '#ffe95e', dur: 0, text: 'Rayo directo al líder' },
  phantom: { name: 'Phantom Mode', color: '#a9c4ff', dur: 5, text: 'Atraviesas carros y obstáculos' },
  chaos: { name: 'Chaos Boost', color: '#ff3f6e', dur: 4, text: 'Velocidad salvaje e impredecible' },
  magnet: { name: 'Magnetic Storm', color: '#ff7a3d', dur: 5, text: 'Frena y roba energía alrededor' },
};
const IDS = Object.keys(POWERS);
// Peso por posición: adelante predomina la defensa; atrás, lo que ayuda a remontar
const FRONT = [1, 4, 1, 2, 0, 1, 0, 3, 1, 3], BACK = [4, 1, 4, 1, 3, 3, 3, 1, 4, 1];

export const MOMENT_TIME = 5.5; // segundos que dura un Chaos Moment

export class PowerSystem {
  constructor(race) { this.race = race; this.shots = []; this.fields = []; }

  roll(r) {
    const t = this.race.racers.length > 1 ? (r.place - 1) / (this.race.racers.length - 1) : 0;
    const w = IDS.map((_, i) => FRONT[i] * (1 - t) + BACK[i] * t), sum = w.reduce((a, b) => a + b, 0);
    let q = this.race.R() * sum;
    for (let i = 0; i < w.length; i++) if ((q -= w[i]) <= 0) return IDS[i];
    return 'nitro';
  }

  ahead(r, range = 1e9) { let b = null, bd = range; for (const q of this.race.racers) { if (q === r || q.finished) continue; const d = this.race.track.delta(r.s, q.s); if (d > 0 && d < bd) { bd = d; b = q; } } return b; }
  near(r, range) { return this.race.racers.filter((q) => q !== r && !q.finished && Math.abs(this.race.track.delta(r.s, q.s)) < range); }

  use(r) {
    const id = r.item;
    if (!id || r.itemCd > 0 || r.falling || r.t.spin > 0 || r.t.emp > 0) return false;
    r.item = null; r.itemCd = .8;
    this.race.emit('power', { racer: r, id });
    this[id](r);
    return true;
  }

  nitro(r) { r.t.nitro = POWERS.nitro.dur; }
  shield(r) { r.t.shield = POWERS.shield.dur; }
  phantom(r) { r.t.phantom = POWERS.phantom.dur; }
  chaos(r) { r.t.chaos = POWERS.chaos.dur; }
  teleport(r) { r.teleport(60); }
  missile(r) { this.shots.push({ s: r.s, x: r.x, h: r.h + .8, v: Math.max(r.vs, 40) + 55, src: r, target: this.ahead(r, 420), life: 4.5 }); }
  gravity(r) {
    this.fields.push({ kind: 'gravity', src: r, r: 0, max: 48, speed: 75, life: .7, hit: new Set([r]) });
  }
  timewarp(r) { this.fields.push({ kind: 'timewarp', src: r, r: 120, life: POWERS.timewarp.dur }); }
  magnet(r) { this.fields.push({ kind: 'magnet', src: r, r: 55, life: POWERS.magnet.dur }); }
  lightning(r) {
    const lead = this.race.order.find((q) => q !== r && !q.finished && q.place < r.place) || this.ahead(r, 200);
    if (!lead) { r.addEnergy(.3); return; } // si vas de primero, el rayo te recarga
    this.race.emit('bolt', { from: null, racer: lead });
    if (lead.hit(1.0, r, 'lightning')) lead.addEnergy(-.3);
  }

  ability(r) {
    if (r.flow < 1 || r.falling || r.t.spin > 0) return false;
    r.flow = 0;
    const id = r.veh.ability;
    r.t.moment = MOMENT_TIME; r.mt = 0; r.drained = new Set();
    this.race.emit('ability', { racer: r, id }); this.race.emit('moment', { racer: r, id });
    if (id === 'ghost') { r.t.phantom = 3.5; r.t.nitro = Math.max(r.t.nitro, 1.4); } else if (id === 'inferno') {
      this.fields.push({ kind: 'inferno', src: r, r: 0, max: 42, speed: 90, life: .5, hit: new Set([r]) }); r.t.nitro = Math.max(r.t.nitro, 1.2);
    } else if (id === 'emp') {
      this.fields.push({ kind: 'emp', src: r, r: 0, max: 170, speed: 260, life: .7, hit: new Set([r]) }); r.t.nitro = Math.max(r.t.nitro, .8);
    } else if (id === 'tempest') {
      let from = r;
      for (const q of this.race.order.filter((o) => o !== r && !o.finished).map((o) => [this.race.track.delta(r.s, o.s), o]).filter((o) => o[0] > 0 && o[0] < 320).sort((a, b) => a[0] - b[0]).slice(0, 3)) {
        this.race.emit('bolt', { from, racer: q[1] }); q[1].hit(.9, r, 'lightning'); from = q[1];
      }
      r.t.nitro = Math.max(r.t.nitro, .8);
    } else if (id === 'leap') {
      // La réplica sigue por la trazada, atrae misiles y confunde a quien venga detrás
      this.race.decoys.push({ s: r.s, x: r.x, h: r.h, v: Math.max(r.vs, 55), src: r, life: MOMENT_TIME });
      r.teleport(110); r.t.nitro = Math.max(r.t.nitro, 1.4);
    } else if (id === 'pounce') { r.vh = 15; r.h += .3; r.air = true; r.airTime = 0; r.vs = Math.min(r.vs + 26, 130); r.pounce = true; r.t.nitro = Math.max(r.t.nitro, 1.2); }
    r.flow = 0; // los golpes de la propia habilidad no la recargan
    return true;
  }

  /** Lo que hace cada Chaos Moment mientras dura. */
  _moment(r, dt) {
    const race = this.race, tr = race.track, id = r.veh.id; r.mt -= dt;
    if (id === 'phantom') { // atraviesa rivales y les roba impulso
      r.t.phantom = Math.max(r.t.phantom, .12);
      for (const q of race.racers) if (q !== r && !q.finished && !r.drained.has(q) && Math.abs(tr.delta(r.s, q.s)) < 5 && Math.abs(q.x - r.x) < 2.6) { r.drained.add(q); q.vs *= .72; q.addEnergy(-.4); r.addEnergy(.4); r.combo.add('attack'); race.emit('drain', { racer: q, src: r }); }
    } else if (id === 'rex') { // embiste y deja un rastro de fuego
      for (const q of race.racers) if (q !== r) { const d = tr.delta(r.s, q.s); if (d > -3 && d < 8 && Math.abs(q.x - r.x) < 3) q.hit(1.1, r, 'fire'); }
      if (r.mt <= 0 && !r.air) { r.mt = .16; race.events.hazards.push({ s: tr.wrap(r.s - 5), x: r.x, r: 1.9, life: 3.2, src: r }); }
    } else if (id === 'viper') r.addEnergy(dt * .14); // derrape hipercargado: ver racer.js
    else if (id === 'storm') { // una descarga por segundo a quien vaya delante
      if (r.mt <= 0) { r.mt = 1.05; const q = this.ahead(r, 420); if (q && q.t.invuln <= 0) { race.emit('bolt', { from: r, racer: q }); q.hit(.75, r, 'lightning'); } }
    } else if (id === 'jagua' && r.pounce && !r.air) { r.pounce = false; race.emit('pounceland', { racer: r }); this.fields.push({ kind: 'gravity', src: r, r: 0, max: 46, speed: 95, life: .6, hit: new Set([r]) }); }
  }

  update(dt) {
    const tr = this.race.track;
    for (const r of this.race.racers) if (r.t.moment > 0 && !r.finished && !r.falling) this._moment(r, dt);
    for (const d of this.race.decoys) { d.life -= dt; d.s = tr.wrap(d.s + d.v * dt); d.x += clamp(clamp(tr.curvature(d.s + 40) * 1000, -1, 1) * tr.def.width * .4 - d.x, -5 * dt, 5 * dt); d.h = tr.inGap(d.s) ? d.h : tr.ground(d.s, d.x); for (const q of this.race.racers) if (q !== d.src && !q.finished) { const e = tr.delta(q.s, d.s); if (e > 0 && e < 34) q.t.storm = Math.max(q.t.storm, .1); } }
    this.race.decoys = this.race.decoys.filter((d) => d.life > 0);
    for (const m of this.shots) {
      m.life -= dt;
      m.s = tr.wrap(m.s + m.v * dt);
      let tg = m.target; const lure = this.race.decoys.find((d) => d.src === tg); if (lure) tg = lure;
      if (tg && !tg.finished) {
        const d = tr.delta(m.s, tg.s);
        if (d < 90) m.x += clamp(tg.x - m.x, -26 * dt, 26 * dt);
        m.h += clamp(tg.h + .8 - m.h, -12 * dt, 12 * dt);
      }
      for (const q of this.race.racers) {
        if (q === m.src || m.life <= 0 || q.t.phantom > 0) continue;
        if (Math.abs(tr.delta(m.s, q.s)) < 3.4 && Math.abs(q.x - m.x) < 2.3 && Math.abs(q.h + .8 - m.h) < 3) { q.hit(1.15, m.src, 'missile'); this.race.emit('boom', { s: q.s, x: q.x, h: q.h + .6, color: '#ff4fd0' }); m.life = 0; }
      }
      if (m.life <= 0) m.dead = true;
    }
    this.shots = this.shots.filter((m) => !m.dead);

    for (const f of this.fields) {
      f.life -= dt;
      const r = f.src;
      if (f.max) {
        f.r = Math.min(f.max, f.r + f.speed * dt);
        for (const q of this.race.racers) {
          if (f.hit.has(q)) continue;
          const d = tr.delta(r.s, q.s);
          if (Math.abs(d) > f.r || (f.kind === 'emp' && d < -10)) continue;
          f.hit.add(q);
          if (q.t.phantom > 0 || q.finished) continue;
          if (f.kind === 'inferno') q.hit(1.1, r, 'fire');
          else if (q.t.shield > 0) { q.t.shield = 0; q.emit('shieldbreak'); } else if (f.kind === 'gravity') {
            if (!q.air) { q.vh = 13; q.h += .2; } q.vx += Math.sign(q.x - r.x || 1) * 11; q.vs *= .72; q.emit('hit', { src: r, kind: 'gravity' }); r.addFlow(.1);
          } else { q.t.emp = 3; q.item = null; q.turbo = false; q.emit('hit', { src: r, kind: 'emp' }); r.addFlow(.05); }
        }
      } else for (const q of this.near(r, f.r)) {
        if (q.t.shield > 0 || q.t.phantom > 0) continue;
        if (f.kind === 'timewarp') q.t.slow = Math.max(q.t.slow, .12);
        else { q.t.storm = Math.max(q.t.storm, .12); const e = Math.min(q.energy, dt * .12); q.addEnergy(-e); r.addEnergy(e); q.vx += clamp(r.x - q.x, -1, 1) * 5 * dt; }
      }
    }
    this.fields = this.fields.filter((f) => f.life > 0);
  }
}
