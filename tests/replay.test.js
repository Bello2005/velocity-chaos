// Repeticiones y dos jugadores.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Track } from '../src/track/track.js';
import { Race } from '../src/race/race.js';
import { WORLDS } from '../src/data/worlds.js';
import { Recorder, ReplayPlayer, act } from '../src/race/replay.js';

const snap = (r) => JSON.stringify([r.time, r.state, r.order.map((q) => q.name), r.racers.map((q) => [q.s, q.x, q.h, q.vs, q.vx, q.yaw, q.lap, q.energy, q.flow, q.item, q.combo.total, q.core]), r.events.log, r.powers.shots.length]);
/** Conduce con la IA prestada, pero entregando controles como si fueran de una persona, con pasos irregulares. */
function drive(w, o = {}, secs = 60) {
  const track = new Track(WORLDS[w]), opts = { track, seed: 77 + w, laps: 2, events: 'caos', difficulty: 'intermedio', ...o }, race = new Race(opts), rec = new Recorder(), seen = [];
  race.on((t, d) => rec.note(t, d)); let k = 0;
  while (rec.t < secs) {
    const dt = [1 / 60, 1 / 48, .0083, .3 / 60][k % 4], n = Math.max(1, Math.ceil(dt * 90)), ins = race.players.map((p, i) => { return { throttle: 1, brake: 0, steer: Math.max(-1, Math.min(1, -p.x * .12 - p.yaw * 1.6 + Math.sin(k * .01 + i) * .2)), drift: k % 400 < 90, turbo: k % 300 < 100, trick: k % 400 < 90 }; });
    race.players.forEach((p, i) => { if (k % 97 === 5 * i) { rec.cmd(i, 'power'); act(race, i, 'power'); } if (k % 211 === 9) { rec.cmd(i, 'transform'); act(race, i, 'transform'); } if (k === 1500) { rec.cmd(i, 'recover'); act(race, i, 'recover'); } });
    if (k === 900) { rec.cmd(0, 'assist', .6); act(race, 0, 'assist', .6); }
    rec.frame(dt, n, ins); for (let q = 0; q < n; q++) race.update(dt / n, ins); if (k++ % 500 === 0) seen.push([rec.frames.length, snap(race)]);
  }
  return { race, rec, seen, opts };
}

for (const [i, w] of WORLDS.entries()) test(`${w.id}: la repetición es idéntica a la carrera`, () => {
  const { race, rec, seen, opts } = drive(i, {}, 45), pl = new ReplayPlayer(rec, () => new Race(opts));
  for (const [k, s] of seen) { while (pl.k < k) pl.frame(); assert.equal(snap(pl.race), s, `se separa en el cuadro ${k}`); }
  while (!pl.done) pl.frame(); assert.equal(snap(pl.race), snap(race));
  pl.restart(); while (!pl.done) pl.frame(); assert.equal(snap(pl.race), snap(race), 'volver al inicio da lo mismo');
});
test('dos jugadores: seis carros, controles separados y repetición idéntica', () => {
  const { race, rec, opts } = drive(0, { vehicle: 'rex', second: 'rex' }, 40);
  assert.equal(race.racers.length, 6); assert.deepEqual(race.players.map((p) => p.name), ['Jugador 1', 'Jugador 2']); assert.notEqual(race.players[0].livery, race.players[1].livery); assert.equal(race.racers.filter((r) => r.isPlayer).length, 2);
  const pl = new ReplayPlayer(rec, () => new Race(opts)); while (!pl.done) pl.frame(); assert.equal(snap(pl.race), snap(race));
  const r = new Race({ track: opts.track, seed: 4, second: 'storm', events: 'off' }); r.count = 0; const go = { throttle: 1, brake: 0, steer: 0, drift: false, turbo: false, trick: false }; for (let i = 0; i < 200; i++) r.update(1 / 60, [go, { ...go, throttle: 0 }]);
  assert.ok(r.players[0].vs > 30 && r.players[1].vs < 5);
});
for (const mode of ['race', 'elim']) test(`dos jugadores en ${mode}: acaba solo cuando ambos terminan`, () => {
  const r = new Race({ track: new Track(WORLDS[0]), seed: 8, laps: 1, mode, second: 'viper', events: 'normal' }); let first = null, end = null; r.on((t, d) => { if (t === 'finish' && d.racer.isPlayer) { if (first === null) first = r.time; else end = r.time; } });
  while (r.state !== 'finished' && r.state !== 'over' && r.time < 300) { r.update(1 / 60, null); if (first !== null && end === null) assert.equal(r.state, 'racing'); }
  assert.ok(first !== null && end >= first); assert.equal(r.standings().length, 6);
});
test('apunta los momentos que vale la pena ver', () => {
  const { rec } = drive(0, {}, 60); assert.ok(rec.marks.length > 1); for (let i = 1; i < rec.marks.length; i++) assert.ok(rec.marks[i].t > rec.marks[i - 1].t); assert.ok(rec.marks.every((m) => m.label && m.t <= rec.t));
});
