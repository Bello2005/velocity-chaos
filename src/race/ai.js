// Piloto automático de los rivales: usa exactamente los mismos controles y la misma física que el jugador.
import { clamp, lerp, damp } from '../core/util.js';
import { PERSONAS } from '../data/rivals.js';

const NEUTRAL = { react: 1, ram: 0, hold: 0, turbo: 0, stunt: .5, straight: 0 };

export const DIFFICULTY = {
  principiante: { label: 'Principiante', skill: .865, wobble: 1.6, react: 1.5, turbo: .45, drift: .3, band: .055 },
  intermedio: { label: 'Intermedio', skill: .925, wobble: 1.0, react: .9, turbo: .75, drift: .7, band: .06 },
  experto: { label: 'Experto', skill: .985, wobble: .5, react: .45, turbo: 1, drift: 1, band: .05 },
};

export class AIDriver {
  constructor(racer, diff, R) {
    this.r = racer; this.d = DIFFICULTY[diff]; this.R = R;
    this.base = this.d.skill * R.range(.985, 1.015);  // cada piloto tiene su nivel
    this.aggr = R.range(.3, 1); this.lane = R.range(-.5, .5);
    this.p = racer.persona ? PERSONAS[racer.persona].k : NEUTRAL; if (this.p.stunt >= 1) this.aggr = 1;
    this.phase = R() * 50; this.tx = racer.x; this.useAt = 0; this.mistake = 0; this.nextMistake = R.range(8, 25);
    this.c = { throttle: 1, brake: 0, steer: 0, drift: false, turbo: false, trick: false, transform: false };
  }

  update(dt, race) {
    const r = this.r, tr = r.track, c = this.c, w = tr.half[0], t = race.time + this.phase, d = this.d, p = this.p, E = race.events, last = race.chaos || race.lead >= race.laps;
    // Banda elástica suave: acerca la carrera sin regalarla
    const ref = race.player && race.player !== r ? race.player : race.order[0];
    r.skill = this.base * (1 + clamp((ref.total - r.total) / 260, -1, 1) * d.band) * (1 + (Math.abs(tr.curvature(r.s + 30)) < .003 ? p.straight : -p.straight * .6)) * (p.hold ? (last ? 1.02 : .992) : 1);

    // Trazada: por dentro de la próxima curva + ondulación propia
    const look = 22 + r.speed * .55;
    let k = 0;
    for (let q = 1; q <= 5; q++) k += tr.curvature(r.s + look * q * .45) / 5;
    let want = clamp(k * 1000, -1, 1) * w * .52 + this.lane * w * (1 - clamp(Math.abs(k) * 140, 0, .8)) + Math.sin(t * .45) * d.wobble;

    // Oportunidades: cajas, aceleradores, portales
    const seek = (list, max, weight) => {
      let best = null, bs = 1e9;
      for (const o of list) { if (o.off > 0) continue; const ds = tr.delta(r.s, o.s); if (ds > 6 && ds < max) { const q = ds + Math.abs(o.x - r.x) * weight; if (q < bs && Math.abs(o.x - r.x) < ds * .3) { bs = q; best = o; } } }
      return best;
    };
    const pad = seek(tr.pads, 90, 3);
    if (pad && !pad.big) want = pad.x;
    if (!r.item) { const box = seek(tr.items, 80, 4); if (box) want = box.x; }
    if (p.stunt > .8) { const ring = seek(tr.rings, 110, 2); if (ring) want = ring.x; } // el acróbata busca las rampas
    const po = (this.aggr > .8 && seek(tr.portals, 80, 2)) || (E.rifts.length && this.aggr > .5 && seek(E.rifts, 130, 1));
    // El agresivo cierra; el vengativo persigue a quien lo golpeó
    const prey = r.t.rage > 0 ? r.nemesis : p.ram >= 1 ? race.racers.find((q) => q !== r && Math.abs(tr.delta(r.s, q.s)) < 14) : null;
    if (prey && !prey.finished && Math.abs(tr.delta(r.s, prey.s)) < 26) want = lerp(want, prey.x, .7);
    if (po) want = po.x;

    // Esquivar obstáculos y carros
    const dodge = (s, x, rad, range) => {
      const ds = tr.delta(r.s, s);
      if (ds < 0 || ds > range) return;
      const gap = want - x, need = rad + 1.9;
      if (Math.abs(gap) < need) { let side = Math.sign(gap || r.x - x || 1); if (Math.abs(x + side * need) > w - 1.4) side = -side; want = x + side * need; }
    };
    const see = 30 + r.speed * .75;
    for (const o of tr.obstacles) {
      if (o.off > 0 || (po && o.kind === 'crate') || (o.kind === 'rotor' && !o.on)) continue;
      if (o.kind === 'laser') { const ds = tr.delta(r.s, o.s); if (ds > 0 && ds < see) want = -o.side * w * .5; } else dodge(o.s, o.x, o.r, see);
    }
    for (const q of race.racers) if (q !== r && q !== prey && !q.gone && q.speed < r.speed + 1) dodge(q.s, q.x, 1.1, 26);

    // Error humano ocasional: se abre un instante
    this.nextMistake -= dt;
    if (this.nextMistake < 0) { this.mistake = .5 * d.wobble; this.nextMistake = this.R.range(9, 26); this.off = this.R.sign() * w * .5; }
    if (this.mistake > 0) { this.mistake -= dt; want += this.off; }

    // Lo que anuncia el director de eventos: impactos, fuego y derrumbes
    for (const o of E.strikes) { const ds = tr.delta(r.s, o.s), eta = ds / Math.max(r.speed, 20); if (!o.done && ds > -4 && eta < o.t + 1 && eta > o.t - 1.2) dodge(o.s, o.x, o.rx, 200); }
    for (const f of E.hazards) if (f.src !== r) dodge(f.s, f.x, f.r, see);
    let safe = 0; for (const h of E.holes) if (h.state) { const ds = tr.delta(r.s, h.s); if (ds < 95 && ds > -h.len - 4) safe = -h.side; }

    // En bordes abiertos se cuida más
    const open = !tr.wallL[tr.idx(r.s + 18)];
    const lim = open ? w - 3.4 : w - 1.7;
    want = clamp(want, -lim, lim); if (safe) want = safe * clamp(want * safe, 3.4, lim);
    this.tx = damp(this.tx, want, 4.5, dt);

    // Volante: anticipa la curvatura y corrige el rumbo hacia el objetivo
    const v = Math.max(r.speed, 10), kk = tr.curvature(r.s + v * .12);
    const aim = clamp(Math.atan2(this.tx - r.x, 10 + v * .42), -.5, .5);
    const velAng = Math.atan2(r.vx, Math.max(r.vs, 1));
    const yrMax = r.veh.handling * lerp(1.95, 1.02, clamp(v / 85, 0, 1));
    const need = kk * v * (1 - r.assist) + (aim - lerp(r.yaw, velAng, .5)) * 3.4;
    c.steer = clamp(need / yrMax, -1, 1);

    // Velocidad: frena solo si la curva no se puede tomar
    let vmax = 200;
    for (let q = 10; q < 120; q += 14) { const kq = Math.abs(tr.curvature(r.s + q)); if (kq > .002) vmax = Math.min(vmax, .86 / (kq * (1 - r.assist)) + q * .28); }
    c.brake = r.speed > vmax + 8 ? .7 : 0;
    c.throttle = r.speed > vmax + 3 ? 0 : 1;

    // Derrape en curvas largas
    const hereK = Math.abs(tr.curvature(r.s + 14));
    if (!r.drift) c.drift = hereK > .0085 && d.drift > .5 && Math.abs(c.steer) > .3 && Math.sign(c.steer) === Math.sign(kk) && Math.abs(r.x) < w * .6;
    else { c.drift = hereK > .005 && Math.abs(r.x) < w - 2.4 && Math.abs(r.yaw) < .75; c.steer = clamp(((kk * v * (1 - r.assist) + (aim - velAng) * 2.2) * r.drift / (r.veh.handling * 1.1) - .60) / .52, -1, 1) * r.drift; }

    c.turbo = r.energy > clamp(r.turbo ? .03 : 1.05 - d.turbo * .5 + (p.hold && !last ? p.turbo : Math.min(p.turbo, 0)), .03, 1) && Math.abs(k) < .006;
    c.trick = r.air && r.vh > 6 && r.h > 1.2 && this.aggr > .45 && !r.trick && r.tricks < (p.stunt > .8 ? 2 : 1);
    // Alas para no caer corto en un vacío; el acróbata planea por gusto
    const wantWing = r.air && !r.trick && !r.mode && r.core > .5 && r.vh < -3 && ((r.h < 3.2 && race.isVoid(r.s + r.vs * .3, r.x)) || (p.stunt > .8 && r.h > 3)); if (wantWing) r.transform();

    // Poderes: decide con contexto y tiempo de reacción
    if (r.item && r.itemCd <= 0) { if (!this.useAt) this.useAt = race.time + this.R.range(.6, 2.6) * d.react * p.react + .4; if (race.time > this.useAt && this.worth(race)) { race.powers.use(r); this.useAt = 0; } } else this.useAt = 0;
    if (r.flow >= 1 && (!p.hold || last || r.place > 4) && this.R() < dt * .6 / (d.react * p.react)) race.powers.ability(r);
    return c;
  }

  worth(race) {
    const r = this.r, last = race.chaos || race.lead >= race.laps;
    if (this.p.hold && !last && race.laps > 1 && !race.powers.shots.some((m) => m.target === r)) return false; // el estratega espera, salvo que venga un misil
    if (r.t.rage > 0 && r.nemesis && r.item === 'missile') return r.nemesis.place < r.place;
    const near = race.racers.filter((q) => q !== r && Math.abs(r.track.delta(r.s, q.s)) < 45).length, ahead = r.place > 1;
    switch (r.item) {
      case 'missile': case 'lightning': case 'timewarp': return ahead;
      case 'gravity': case 'magnet': return near > 0;
      case 'shield': case 'phantom': return near > 0 || this.R() < .02;
      default: return Math.abs(r.track.curvature(r.s + 50)) < .008;
    }
  }
}
