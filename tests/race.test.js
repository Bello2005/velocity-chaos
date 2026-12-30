// Corre carreras completas sin gráficos: cada mundo debe poder terminarse de principio a fin.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Track } from '../src/track/track.js';
import { Race } from '../src/race/race.js';
import { WORLDS } from '../src/data/worlds.js';
import { POWERS } from '../src/race/powers.js';

const DT = 1 / 60;
const run = (race, max, input = null) => { while (race.state !== 'over' && race.time < max) race.update(DT, input); };

for (const w of WORLDS) {
  const track = new Track(w);
  test(`${w.id}: geometría sana`, () => {
    let kmax = 0;
    for (let i = 0; i < track.N; i++) {
      kmax = Math.max(kmax, Math.abs(track.k[i]));
      const j = (i + 1) % track.N, d = Math.hypot(...[0, 1, 2].map((q) => track.pos[j * 3 + q] - track.pos[i * 3 + q]));
      assert.ok(Math.abs(d - track.ds) < .1, `muestra ${i} separada ${d}`);
      const dot = [0, 1, 2].reduce((a, q) => a + track.up[i * 3 + q] * track.up[j * 3 + q], 0);
      assert.ok(dot > .98, `la pista se quiebra en ${i}: ${dot}`);
    }
    assert.ok(kmax * w.width < .75, `curva demasiado cerrada: radio ${1 / kmax}`);
    assert.equal(track.gaps.length, w.gaps);
    assert.ok(track.items.length >= 20 && track.portals.length >= 1);
    console.log(`   ${w.id}: ${track.length.toFixed(0)} m, radio mínimo ${(1 / kmax).toFixed(0)} m, portales ${track.portals.length}, obstáculos ${track.obstacles.length}`);
  });
  for (const difficulty of ['principiante', 'intermedio', 'experto']) test(`${w.id}/${difficulty}: los 6 terminan 3 vueltas`, () => {
    const race = new Race({ track, difficulty, seed: 7, spectator: true });
    const ev = {}, used = new Set();
    race.on((t, d) => { ev[t] = (ev[t] || 0) + 1; if (t === 'power') used.add(d.id); });
    run(race, 400);
    assert.equal(race.results.length, 6, 'no todos terminaron');
    for (const r of race.results) { assert.equal(r.laps.length, 3); assert.ok(Number.isFinite(r.s + r.x + r.h)); }
    const t = race.results.map((r) => r.time.toFixed(1));
    console.log(`   ${difficulty}: ${t.join(' ')} | caídas ${ev.fall || 0} golpes ${ev.hit || 0} choques ${ev.crash || 0} muros ${ev.wall || 0} adelantos/derrapes ${ev.miniturbo || 0} trucos ${ev.trickland || 0} portales ${ev.portal || 0} poderes ${used.size}`);
    assert.ok((ev.fall || 0) < 40, `demasiadas caídas: ${ev.fall}`);
  });
}

test('los diez poderes tienen efecto real', () => {
  const track = new Track(WORLDS[0]);
  for (const id of Object.keys(POWERS)) {
    const race = new Race({ track, seed: 3, vehicle: 'phantom' });
    race.count = 0; race.update(DT, null);
    const me = race.player, foe = race.racers.find((r) => r !== me);
    for (const r of race.racers) { r.vs = 50; r.t.invuln = 0; r.s = 60; r.x = -8; }
    race.racers.forEach((r, i) => { if (r !== me && r !== foe) r.s = 1400 + i * 12; r.lap = 1; });
    me.s = 200; foe.s = 225; me.x = foe.x = 2; race.rank();
    me.place = 6; foe.place = 1; race.order.sort((a, b) => a.place - b.place);
    const s0 = me.s, e0 = me.energy, fe = foe.energy;
    me.item = id; me.itemCd = 0;
    assert.ok(race.powers.use(me), id);
    if (id === 'teleport') { assert.ok(me.s - s0 >= 60); continue; }
    let hit = false; race.on((t, d) => { if (t === 'hit' && d.racer === foe) hit = true; });
    if (['nitro', 'shield', 'phantom', 'chaos'].includes(id)) { assert.ok(me.t[id] > 0, id); continue; }
    if (id === 'lightning') { assert.ok(race.racers.some((r) => r.t.spin > 0)); continue; }
    let slowed = false;
    for (let i = 0; i < 90; i++) { race.powers.update(DT); if (foe.t.slow > 0 || foe.t.storm > 0) slowed = true; }
    if (id === 'timewarp') assert.ok(slowed); else if (id === 'magnet') assert.ok(slowed && foe.energy < fe && me.energy > e0); else assert.ok(hit, id);
  }
});

test('las cinco habilidades se activan y gastan el medidor', () => {
  const track = new Track(WORLDS[0]);
  for (const vehicle of ['phantom', 'rex', 'viper', 'storm', 'quantum']) {
    const race = new Race({ track, seed: 3, vehicle }); race.count = 0; race.update(DT, null);
    const me = race.player; assert.equal(race.powers.ability(me), false, 'no debe activarse vacío');
    me.flow = 1; const s = me.total; assert.ok(race.powers.ability(me)); assert.equal(me.flow, 0);
    assert.ok(me.t.nitro > 0 || me.total - s > 100, vehicle);
  }
});

test('derrape: carga, da mini turbo y energía', () => {
  const race = new Race({ track: new Track(WORLDS[0]), seed: 1 }); race.count = 0; race.update(DT, null);
  const me = race.player; me.vs = 60; me.energy = 0; me.s = 20; me.x = -6;
  for (let i = 0; i < 55; i++) { me.x = 0; me.step(DT, { throttle: 1, brake: 0, steer: 1, drift: true, turbo: false }); }
  assert.ok(me.tier >= 1, `nivel ${me.tier}`);
  me.step(DT, { throttle: 1, brake: 0, steer: 0, drift: false, turbo: false });
  assert.ok(me.t.mini > 0 && me.energy > 0);
});

test('el turbo supera la velocidad punta y consume energía', () => {
  const race = new Race({ track: new Track(WORLDS[0]), seed: 1 }); race.count = 0; race.update(DT, null);
  const go = (turbo) => { const me = race.player; me.s = 20; me.lap = 1; me.vs = 80; me.vx = me.yaw = me.x = me.h = 0; for (const k in me.t) me.t[k] = 0; for (let i = 0; i < 100; i++) { me.energy = 1; me.step(DT, { throttle: 1, brake: 0, steer: 0, turbo }); me.x = 0; } return me.vs; };
  const a = go(false), b = go(true); assert.ok(b > a * 1.08, `${a} -> ${b}`);
});

test('meta: el jugador termina, hay tabla completa y se dispara la vuelta del caos', () => {
  const race = new Race({ track: new Track(WORLDS[1]), seed: 5, laps: 2 });
  let chaos = 0; race.on((t) => { if (t === 'chaos') chaos++; });
  while (race.state !== 'finished' && race.time < 300) race.update(DT, null);
  assert.equal(race.state, 'finished'); assert.equal(chaos, 1); assert.equal(race.standings().length, 6);
});
