// Repeticiones guardadas: ida y vuelta exacta, y archivos ajenos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Track } from '../src/track/track.js';
import { Race } from '../src/race/race.js';
import { WORLDS } from '../src/data/worlds.js';
import { Recorder, ReplayPlayer, act } from '../src/race/replay.js';
import { pack, unpack, toFile, fromFile, digest, matches, cleanName } from '../src/data/tape.js';
import { randomDesign, toDef, sanitize } from '../src/data/maker.js';

function record(def, o = {}, secs = 40) {
  const track = new Track(def), opts = { track, vehicle: 'phantom', second: null, difficulty: 'intermedio', laps: 2, assist: .35, mode: 'race', events: 'caos', seed: 4321, crew: null, ...o }, race = new Race(opts), log = new Recorder(); race.on((t, d) => log.note(t, d));
  for (let k = 0; log.t < secs; k++) { const dt = [1 / 60, .0166999, 1 / 144][k % 3], n = Math.max(1, Math.ceil(dt * 90)), ins = race.players.map((p) => (k % 700 === 3 ? null : { throttle: k % 500 < 400 ? 1 : .37, brake: 0, steer: Math.max(-1, Math.min(1, -p.x * .12 - p.yaw * 1.6 + Math.sin(k * .013) * .21)), drift: k % 300 < 70, turbo: k % 200 < 60, trick: k % 300 < 70 })); if (k % 150 === 20) for (let i = 0; i < race.players.length; i++) for (const w of ['power', 'transform', 'ability']) { log.cmd(i, w); act(race, i, w); } if (k === 500) { log.cmd(0, 'assist', .6); act(race, 0, 'assist', .6); } log.frame(dt, n, ins); for (let i = 0; i < n; i++) race.update(dt / n, ins); }
  return { world: def.id, design: null, opts, looks: race.players.map(() => ({ paint: 'lava', glow: 'oro' })), res: { place: 2, time: race.time }, end: digest(race), log };
}
const replay = (t, def) => { const pl = new ReplayPlayer(t.log, () => new Race({ ...t.opts, track: new Track(def) })); while (!pl.done) pl.frame(); return digest(pl.race); };

for (const [name, def, o] of [['carrera', WORLDS[0], {}], ['dos jugadores', WORLDS[1], { second: 'rex' }], ['eliminación', WORLDS[3], { mode: 'elim' }], ['contrarreloj', WORLDS[2], { mode: 'trial' }]]) test(`${name}: del archivo sale la misma carrera`, async () => {
  const t = record(def, o), by = await pack(t), f = fromFile(toFile('Mi carrera', 1234, by)); assert.equal(f.name, 'Mi carrera'); assert.equal(f.at, 1234); const u = await unpack(f.bytes); assert.ok(u);
  assert.deepEqual(u.log.frames, t.log.frames); assert.deepEqual(u.log.cmds, t.log.cmds); assert.deepEqual(u.log.marks, t.log.marks); assert.deepEqual(u.looks, t.looks); assert.deepEqual(replay(u, def), t.end); assert.ok(matches(replay(u, def), u.end)); assert.ok(by.length < 150000, `${by.length} bytes`);
});
test('pista propia: el diseño viaja dentro', async () => { const d = sanitize(randomDesign(55, 'jungle')), t = { ...record(toDef(d), {}, 30), design: d }, u = await unpack(await pack(t)); assert.deepEqual(u.design, d); assert.ok(matches(replay(u, toDef(u.design)), t.end)); });
test('si la carrera sale distinta, se nota', async () => { const t = record(WORLDS[0], {}, 25), u = await unpack(await pack(t)); for (let i = 900; i < 960; i++) u.log.frames[i][2] = [0, 1, 1, 0]; assert.equal(matches(replay(u, WORLDS[0]), t.end), false); });
test('archivos dañados o tramposos se rechazan sin romper nada', async () => {
  const t = record(WORLDS[0], {}, 6), by = await pack(t); for (const x of ['', 'hola', '{}', '{"app":"velocity-chaos","kind":"repeticion","data":"@@"}', 'null']) assert.equal(fromFile(x), null);
  for (const x of [new Uint8Array(), new Uint8Array([1, 2, 3]), new Uint8Array([0, 9, 9, 9, 9, 9]), by.slice(0, 500), Uint8Array.from([0, ...by.slice(1)])]) assert.equal(await unpack(x), null);
  for (const f of [(q) => { q.opts.vehicle = 'nave'; }, (q) => { q.world = 'marte'; }, (q) => { q.opts.laps = 1e9; }, (q) => { q.opts.mode = '__proto__'; }, (q) => { q.log.frames[3][0] = 9; }, (q) => { q.log.frames[3][0] = NaN; }, (q) => { q.log.frames[3][2] = [1, 0, 50, 0]; }, (q) => { q.log.cmds = [{ at: 1, i: 0, what: 'borrar' }]; }, (q) => { q.end = 'x'; }, (q) => { q.opts.crew = [{ name: 'a' }]; }]) { const q = structuredClone({ ...t, opts: { ...t.opts, track: null } }); f(q); assert.equal(await unpack(await pack(q)), null, String(f)); }
  const q = structuredClone({ ...t, opts: { ...t.opts, track: null } }); q.looks = [{ paint: '<b>', x: 1 }]; assert.deepEqual((await unpack(await pack(q))).looks, [{}]); assert.equal(cleanName('  \u202e<b>\u0000 '), '<b>'); assert.equal(cleanName(''), 'Repetición');
});
