// Repeticiones. No se guardan imágenes ni posiciones: se guardan los controles y se vuelve a correr la misma carrera.
// Funciona porque la simulación solo depende de la semilla, los pasos de tiempo y lo que hicieron los jugadores.

/** Única puerta para las acciones puntuales, en vivo y en la repetición: así ambas hacen exactamente lo mismo. */
export function act(race, i, what, v) {
  if (what === 'assist') { for (const r of race.racers) r.assist = v; return true; }
  const p = race.players[i]; if (!p || p.finished || race.state !== 'racing') return false;
  if (what === 'power') return race.powers.use(p);
  if (what === 'ability') return race.powers.ability(p);
  if (what === 'transform') return p.transform();
  if (what === 'recover') { if (p.falling) return false; p.respawn(); return true; }
  return false;
}

const pack = (c) => (c ? [c.throttle, c.brake, c.steer, (c.drift ? 1 : 0) | (c.turbo ? 2 : 0) | (c.trick ? 4 : 0)] : null);
const unpack = (a) => (a ? { throttle: a[0], brake: a[1], steer: a[2], drift: !!(a[3] & 1), turbo: !!(a[3] & 2), trick: !!(a[3] & 4) } : null);
const NEAR = 3.5; // dos momentos más juntos que esto se vuelven uno

export class Recorder {
  constructor() { this.frames = []; this.cmds = []; this.marks = []; this.t = 0; }
  cmd(i, what, v) { this.cmds.push({ at: this.frames.length, i, what, v }); }
  frame(dt, n, inputs) { this.frames.push([dt, n, ...inputs.map(pack)]); this.t += dt; }
  /** Escucha la carrera y apunta lo que vale la pena volver a ver. */
  note(type, d) {
    const me = d.racer?.isPlayer, duo = d.racer?.race.players.length > 1, m = (w, label) => {
      const last = this.marks.at(-1); if (last && this.t - last.t < NEAR) { if (w > last.w) Object.assign(last, { w, label, t: this.t }); return; } this.marks.push({ t: this.t, w, label });
    };
    if (type === 'finish' && me) m(9, duo ? `Meta: ${d.racer.name}` : 'Meta');
    else if (type === 'moment' && me) m(8, d.racer.veh.abilityName);
    else if (type === 'bank' && me && d.chaos) m(7, `Chaos Combo x${d.mult}`);
    else if (type === 'hit' && d.src?.isPlayer && d.src !== d.racer) m(5, `Golpe a ${d.racer.name}`);
    else if (type === 'overtake' && me && d.place === 1) m(6, 'Toma la punta');
    else if (type === 'trickland' && me && d.count > 1) m(4, 'Acrobacia doble');
    else if (type === 'eliminated') m(4, `Fuera ${d.racer.name}`);
    else if (type === 'portal' && me) m(4, 'Atajo dimensional');
    else if ((type === 'crash' || type === 'fall') && me) m(3, type === 'fall' ? 'Caída' : 'Choque');
    else if (type === 'hit' && me && d.src) m(3, `Golpe de ${d.src.name}`);
  }
}

/** Reproduce una grabación. `make` crea una carrera idéntica a la original, en la parrilla. */
export class ReplayPlayer {
  constructor(rec, make) { this.rec = rec; this.make = make; this.restart(); }
  restart() { this.race = this.make(); this.k = 0; this.c = 0; this.t = 0; }
  get done() { return this.k >= this.rec.frames.length; }
  get length() { return this.rec.t; }
  get nextDt() { return this.done ? Infinity : this.rec.frames[this.k][0]; }
  frame() {
    if (this.done) return; const { frames, cmds } = this.rec;
    while (this.c < cmds.length && cmds[this.c].at <= this.k) { const q = cmds[this.c++]; act(this.race, q.i, q.what, q.v); }
    const f = frames[this.k++], ins = f.slice(2).map(unpack); for (let i = 0; i < f[1]; i++) this.race.update(f[0] / f[1], ins); this.t += f[0];
  }
}
