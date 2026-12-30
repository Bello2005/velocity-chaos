import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, addRace, addCup, buy, owns, cupOpen, tally, CUPS, medalFor } from '../src/data/progress.js';
import { PILOTS } from '../src/data/rivals.js';
import { applyCustom, rivalLook, CATALOG } from '../src/data/custom.js';
import { VEHICLES, vehicleById } from '../src/data/vehicles.js';
import { WORLDS } from '../src/data/worlds.js';
import { GhostRec, GhostPlay } from '../src/race/ghost.js';

test('datos guardados dañados o viejos no rompen el progreso', () => {
  for (const bad of [null, undefined, 5, 'x', {}, { credits: 'mil', stats: null, own: 3 }, { stats: { wins: 'NaN' } }]) { const p = normalize(bad); assert.equal(typeof p.credits, 'number'); assert.equal(p.stats.wins, 0); assert.ok(Array.isArray(p.own)); }
  assert.equal(normalize({ credits: 900, stats: { wins: 4 } }).stats.wins, 4);
});
test('comprar descuenta una sola vez y nunca deja saldo negativo', () => {
  const p = normalize({ credits: 1000 }); assert.ok(buy(p, 'finish', 'holo')); assert.equal(p.credits, 100); assert.ok(buy(p, 'finish', 'holo')); assert.equal(p.credits, 100); assert.ok(!buy(p, 'finish', 'cromo')); assert.equal(p.credits, 100); assert.ok(owns(p, 'finish', 'holo') && !owns(p, 'finish', 'cromo') && owns(p, 'paint', 'lava'));
});
test('la personalización solo cambia lo visual', () => {
  const v = vehicleById('rex'), c = applyCustom(v, { paint: 'cobalto', finish: 'holo', rim: 'garra', spoiler: 'arco', glow: 'lima', thrust: 'azul' });
  for (const k of ['top', 'accel', 'handling', 'drift', 'mass', 'ability', 'id']) assert.equal(c[k], v[k]); assert.equal(c.paint, '#1238c8'); assert.equal(applyCustom(v, { paint: 'noexiste' }).paint, v.paint);
  for (const cat of Object.values(CATALOG)) assert.equal(new Set(cat.items.map((i) => i[0])).size, cat.items.length);
});
test('copas: 5 de 4 carreras, se abren con podio y la Copa Selva entrega el Jagua', () => {
  assert.equal(CUPS.length, 5); for (const c of CUPS) { assert.equal(c.races.length, 4); assert.ok(c.races.every((r) => WORLDS.some((w) => w.id === r))); }
  const p = normalize(null); assert.ok(cupOpen(p, 0) && !cupOpen(p, 1)); addCup(p, CUPS[0], 3); assert.ok(cupOpen(p, 1)); addCup(p, CUPS[0], 5); assert.equal(p.cups.neon, 3);
  assert.equal(addCup(p, CUPS[2], 2).car, null); assert.equal(addCup(p, CUPS[2], 1).car, 'jagua'); assert.equal(addCup(p, CUPS[2], 1).car, null); assert.ok(VEHICLES.find((v) => v.id === 'jagua').secret);
});
test('puntos, créditos y logros', () => {
  const st = (o) => o.map((name) => ({ r: { name } })), pts = {}; tally(pts, st(['A', 'TÚ', 'B'])); const t = tally(pts, st(['TÚ', 'B', 'A'])); assert.deepEqual(t[0], ['TÚ', 17]);
  const p = normalize(null), a = addRace(p, { mode: 'race', place: 1, bestCombo: 12000, score: 20000 }); assert.equal(a.credits, 140); assert.deepEqual(a.ach.map((q) => q[0]), ['win', 'combo8']); assert.equal(addRace(p, { mode: 'race', place: 1 }).ach.length, 0); assert.equal(medalFor(60000), 'Oro'); assert.equal(medalFor(100), null);
});
test('fantasma: reproduce la vuelta, cruza la meta y mide la diferencia', () => {
  const L = 1000, rec = new GhostRec(); for (let t = 0; t < 25; t += 1 / 60) rec.step({ s: (40 * t) % L, x: 2, h: 0 }, t); const g = new GhostPlay({ a: rec.take(), t: 25, car: 'rex' }, L);
  assert.ok(Math.abs(g.at(10).s - 400) < 2); assert.ok(Math.abs(g.at(10).v - 40) < 3); assert.ok(Math.abs(g.delta(400, 9)) - 1 < .15 && g.delta(400, 9) < 0); assert.ok(g.delta(400, 12) > 1.8);
});
test('todos los rivales tienen una configuración visual válida', () => {
  for (const { name } of PILOTS) { const l = rivalLook(name); for (const k of ['rim', 'spoiler', 'finish']) assert.ok(CATALOG[k].items.some((i) => i[0] === l[k]), `${name}: ${k}`); }
  assert.ok(new Set(PILOTS.map((q) => JSON.stringify(rivalLook(q.name)))).size >= 5);
});
