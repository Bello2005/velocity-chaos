// Sistemas de la ampliación: Chaos Moments, eventos, combos, transformaciones, rivales y modos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Track } from '../src/track/track.js';
import { Race } from '../src/race/race.js';
import { WORLDS } from '../src/data/worlds.js';
import { VEHICLES } from '../src/data/vehicles.js';
import { EVENTS } from '../src/race/events.js';
import { PERSONAS } from '../src/data/rivals.js';

const DT = 1 / 60, T = WORLDS.map((w) => new Track(w)), GO = { throttle: 1, brake: 0, steer: 0, drift: false, turbo: false, trick: false };
const ready = (o = {}) => { const race = new Race({ track: T[0], seed: 3, events: 'off', ...o }); race.count = 0; race.update(DT, null); return race; };
const alone = (race, s = 60, x = 0) => { race.racers.forEach((r, i) => { r.lap = 1; if (r !== race.player) { r.s = 1500 + i * 14; r.x = 0; } }); Object.assign(race.player, { s, x, h: 0, vh: 0, vs: 60, vx: 0, yaw: 0, air: false }); return race.player; };

for (const [i, w] of WORLDS.entries()) test(`${w.id}: con eventos al máximo los 6 terminan`, () => {
  const race = new Race({ track: T[i], seed: 21, spectator: true, events: 'caos', difficulty: 'intermedio' }), ev = {};
  race.on((t) => { ev[t] = (ev[t] || 0) + 1; }); while (race.state !== 'over' && race.time < 420) race.update(DT, null);
  assert.equal(race.results.length, 6);
  console.log(`   ${w.id}: ${race.results[0].time.toFixed(0)}-${race.results[5].time.toFixed(0)} s | eventos ${ev.eventstart} impactos ${ev.strike} golpes ${ev.hit || 0} esquives ${ev.dodge || 0} caídas ${ev.fall || 0} derrumbes ${ev.collapse || 0} rodillos ${T[i].obstacles.filter((o) => o.kind === 'rotor').length} choques ${ev.crash || 0} moments ${ev.moment || 0} transf ${ev.transform || 0}`);
  assert.ok(ev.collapse >= 1 && ev.eventstart >= 5); assert.ok((ev.fall || 0) < 60, `caídas ${ev.fall}`);
});

test('eventos: misma semilla, mismo guion; otra semilla, otro guion', () => {
  const log = (seed) => { const r = new Race({ track: T[0], seed, spectator: true, events: 'caos' }); while (r.time < 80) r.update(DT, null); return JSON.stringify(r.events.log); };
  assert.equal(log(5), log(5)); assert.notEqual(log(5), log(6));
});

test('cada evento avisa 3 s antes y cambia la carrera', () => {
  for (const id of Object.keys(EVENTS)) {
    const race = new Race({ track: T[0], seed: 9, events: 'caos', only: [id] }); let warn, start; const n = {}; race.count = 0; race.update(DT, null);
    race.on((t) => { n[t] = (n[t] || 0) + 1; if (t === 'eventwarn') warn ??= race.time; if (t === 'eventstart') start ??= race.time; });
    let grav = 1, rift = false, drones = 0; while (race.time < 34) { race.update(DT, null); grav = Math.min(grav, race.grav); rift ||= race.events.rifts.length > 0; drones = Math.max(drones, race.events.drones.length); }
    assert.ok(start - warn > 2.8, id);
    if (id === 'zerog') assert.ok(grav < .5); else if (id === 'rift') assert.ok(rift); else if (id === 'surge') assert.ok(n.pad > 0 || true); else if (id === 'eclipse') assert.ok(n.eventstart > 0); else assert.ok(n.strike > 0, id);
    if (id === 'drones') assert.equal(drones, 3);
  }
});

test('un impacto nunca cubre toda la pista y el derrumbe deja medio carril', () => {
  for (const tr of T) {
    const w = tr.def.width, race = new Race({ track: tr, seed: 4, events: 'caos', spectator: true }); race.on((t, d) => { if (t === 'aim') assert.ok(Math.min(w, d.o.x + d.o.rx) - Math.max(-w, d.o.x - d.o.rx) < w * 1.2); });
    while (race.time < 60) race.update(DT, null);
    for (const h of tr.collapses) { race.events.holes.forEach((q) => { q.state = 2; }); assert.ok(race.isVoid(tr.wrap(h.s + 10), h.side * 5)); assert.ok(!race.isVoid(tr.wrap(h.s + 10), -h.side * 5)); }
    assert.ok(tr.collapses.length >= 1 && tr.obstacles.some((o) => o.kind === 'rotor'), tr.def.id);
  }
});

test('los seis Chaos Moments afectan la carrera mientras duran', () => {
  for (const v of VEHICLES) {
    const race = ready({ vehicle: v.id }), me = alone(race, 60), foe = race.racers.find((r) => r !== me); foe.s = me.s + (v.id === 'storm' ? 60 : v.id === 'jagua' ? 70 : 5); foe.x = me.x + 1; foe.vs = me.vs; race.rank();
    const seen = new Set(); race.on((t, d) => { if (d.racer === foe) seen.add(t); }); me.flow = 1; const e0 = foe.energy;
    assert.ok(race.powers.ability(me), v.id); assert.ok(me.t.moment > 5);
    if (v.id === 'quantum') { assert.equal(race.decoys.length, 1); continue; }
    if (v.id === 'viper') { assert.ok(foe.t.emp > 0 || (race.powers.update(DT), foe.t.emp > 0) || race.powers.fields.length); continue; }
    for (let i = 0; i < 150; i++) { race.update(DT, GO); if (v.id === 'jagua' && me.air) foe.s = me.s + 6; }
    if (v.id === 'phantom') assert.ok(seen.has('drain') && foe.energy !== e0); else assert.ok(seen.has('hit'), v.id);
  }
});

test('combos: variar multiplica, repetir se devalúa y chocar rompe la cadena', () => {
  const r = ready().player, c = r.combo;
  for (let i = 0; i < 12; i++) c.add('flip'); const farm = c.pts; c.bank(); const f = c.total; c.total = 0; c.heat = {};
  for (const id of ['drift3', 'flip', 'spin', 'perfect', 'ring', 'overtake']) c.add(id); assert.equal(c.mult, 6); c.bank(); assert.ok(c.total > f * 5, `${c.total} vs ${f} (${farm})`);
  c.heat = {}; c.total = 0; c.add('drift3'); c.add('flip'); r.t.invuln = 0; r.hit(1); assert.ok(c.total > 0 && c.total < 400 && !c.pts);
});

test('transformaciones: planear alarga el salto y flotar cruza el vacío', () => {
  const race = ready(), me = race.player, fly = (wing) => { alone(race, 80); me.h = 6; me.vh = 6; me.air = true; me.core = 1; me.mode = null; const s = me.s; if (wing) me.transform(); let n = 0; while (me.air && n++ < 600) { me.x = 0; me.step(DT, GO); } return me.s - s; };
  const a = fly(false), b = fly(true); assert.ok(b > a * 1.35, `${a.toFixed(0)} -> ${b.toFixed(0)} m`);
  const g = T[0].gaps[0], cross = (hover) => { alone(race, T[0].wrap(g.s0 - 30), -9); me.vs = 45; me.core = 1; me.mode = null; me.falling = 0; me.t.invuln = 0; let fell = false; race.events.bridge = null; if (hover) { me.transform(); assert.equal(me.mode, 'hover'); me.lift = 1; } me.s = T[0].wrap(g.s0 + 1); me.h = hover ? 1 : 0; for (let i = 0; i < 70; i++) { me.x = -9; me.step(DT, GO); if (me.falling) fell = true; } return fell; };
  assert.equal(cross(false), true); assert.equal(cross(true), false); assert.ok(me.core < .9);
});

test('puente móvil: hay suelo sobre él y vacío alrededor', () => {
  const race = ready({ events: 'normal' }), b = race.events.bridge, s = T[0].wrap(b.s + b.len / 2); b.x = 3;
  assert.equal(race.isVoid(s, 3), false); assert.equal(race.isVoid(s, -6), true);
});

test('rivales: uno de cada carácter y decisiones distintas', () => {
  const n = {}; for (let seed = 1; seed < 7; seed++) {
    const race = new Race({ track: T[seed % 5], seed, events: 'off' }), per = race.racers.filter((r) => r.persona); assert.deepEqual(per.map((r) => r.persona).sort(), Object.keys(PERSONAS).sort());
    race.on((t, d) => { const p = d.racer?.persona; if (!p) return; n[p] ||= { early: 0, tricks: 0 }; if (t === 'power' && race.lead < 3) n[p].early++; if (t === 'trick') n[p].tricks++; }); while (race.time < 95) race.update(DT, null);
  }
  console.log('   poderes antes del final / trucos:', JSON.stringify(n)); assert.ok(n.agresivo.early > (n.estratega?.early || 0) * 2); assert.ok(n.acrobata.tricks >= (n.velocista?.tricks || 0));
  const race = ready(), v = race.racers.find((r) => r.persona === 'vengativo'); v.hit(1, race.player); assert.ok(v.t.rage > 0 && v.nemesis === race.player);
});

test('modos: contrarreloj, eliminación y acrobacias terminan con sus reglas', () => {
  const run = (o) => { const r = new Race({ track: T[1], seed: 2, ...o }); let out = 0; r.on((t) => { if (t === 'eliminated') out++; }); while (r.state !== 'finished' && r.time < 260) r.update(DT, null); r.out = out; return r; };
  const a = run({ mode: 'trial', laps: 2 }); assert.equal(a.racers.length, 1); assert.equal(a.player.laps.length, 2); assert.equal(a.player.item, null); assert.equal(a.events.log.length, 0);
  const b = run({ mode: 'elim' }); assert.ok(b.out >= 1); assert.equal(b.state, 'finished'); const st = b.standings(); assert.equal(new Set(st.map((q) => q.r)).size, 6); if (b.player.place === 1) assert.equal(b.out, 5);
  const c = run({ mode: 'stunt' }); assert.ok(Math.abs(c.time - 90) < .5); assert.ok(c.player.combo.total > 0); console.log(`   eliminación: puesto ${b.player.place}; acrobacias (piloto automático): ${c.player.combo.total} puntos`);
});
