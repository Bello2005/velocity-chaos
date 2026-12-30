// Editor de pistas: formato, arreglo automático, piezas y carreras completas sobre pistas inventadas.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/data/maker.js';
import { Race } from '../src/race/race.js';
import { rng } from '../src/core/util.js';
import { Recorder, ReplayPlayer } from '../src/race/replay.js';

const DT = 1 / 60, ok = (d) => M.problems(M.build(d));
const race = (d, o = {}) => { const r = new Race({ track: M.build(d), laps: 1, seed: 5, spectator: true, events: 'normal', difficulty: 'intermedio', ...o }), ev = {}; r.on((t) => { ev[t] = (ev[t] || 0) + 1; }); while (r.state !== 'over' && r.time < 260) r.update(DT, null); return { r, ev }; };

test('40 pistas al azar: todas se pueden correr y son reproducibles', () => {
  for (let s = 1; s <= 40; s++) assert.deepEqual(ok(M.randomDesign(s * 977)), [], `semilla ${s}`); const f = (d) => JSON.stringify({ ...d, id: 0 }); assert.equal(f(M.randomDesign(9)), f(M.randomDesign(9)));
});
for (let k = 0; k < 4; k++) test(`carreras en pistas al azar, tanda ${k + 1}: los 6 terminan`, () => {
  for (let s = k * 4; s < k * 4 + 4; s++) { const d = { ...M.randomDesign(400 + s * 31), dare: s % 3, wide: [10.5, 12.5, 15][s % 3] }, f = M.fix(d); assert.ok(f.ok); const { r, ev } = race(f.d); assert.equal(r.results.length, 6, `${s}: ${r.results.length}, puntos ${JSON.stringify(f.d.p)}`); assert.ok((ev.fall || 0) < 45, `${s}: caídas ${ev.fall}`); }
});
test('trazos a mano alzada, incluso cruzados o temblorosos, quedan listos', () => {
  for (let s = 0; s < 30; s++) { const R = rng(s + 1), P = [], r = 60 + s * 8; for (let i = 0; i < 140; i++) { const t = (i / 140) * 6.283; P.push([Math.sin(t * (s % 2 ? 2 : 1) + (s % 5) * .3) * r + R.range(-6, 6), Math.cos(t) * r * .8 + Math.cos(t * 4 + s) * s]); } const f = M.fromStroke(M.oval(), P); assert.ok(f?.ok, `trazo ${s}`); }
  assert.equal(M.fromStroke(M.oval(), [[0, 0], [1, 1]]), null); assert.equal(M.fromStroke(M.oval(), Array(50).fill([3, 3])), null);
});
test('el arreglo rescata diseños rotos', () => {
  let good = 0; const N = 40; for (let s = 0; s < N; s++) { const R = rng(s + 50), p = Array.from({ length: 5 + Math.floor(R() * 14) }, () => [R.range(-330, 330), R.range(0, 90), R.range(-330, 330), R.pick(['', '', '', 'loop', 'twist'])]), f = M.fix({ ...M.oval(), p }); if (f.ok) { good++; assert.deepEqual(ok(f.d), []); } }
  console.log(`   puntos totalmente aleatorios: ${good} de ${N} rescatados`); assert.ok(good >= N * .85);
});
test('revisa y explica cada problema', () => {
  const o = M.oval(), kinds = (d) => ok(d).map((e) => e.k); assert.deepEqual(kinds(o), []); const c = (f) => { const d = M.clone(o); f(d.p); return kinds(d); };
  assert.ok(c((p) => p.forEach((q) => { q[0] *= .3; q[2] *= .3; })).includes('short')); assert.ok(c((p) => { p[5][1] = 90; }).includes('steep')); assert.ok(c((p) => { p[4][0] = -100; p[4][2] = 100; }).some((k) => ['tight', 'cross'].includes(k)));
  const eight = { ...o, p: Array.from({ length: 14 }, (_, i) => { const t = (i / 14) * 6.283; return [Math.sin(t) * 260, 0, Math.sin(2 * t) * 150, '']; }) }; assert.ok(kinds(eight).includes('cross')); const f = M.fix(eight); assert.ok(f.ok); assert.ok(Math.max(...f.d.p.map((q) => q[1])) > 8, 'el ocho debe volverse puente');
});
const full = () => { const d = M.clone(M.oval()); for (const q of d.p) { q[0] *= 1.35; q[2] *= 1.35; } return { ...d, q: M.toPieces(M.build(d)) }; };
test('las piezas automáticas se vuelven editables sin perderse', () => {
  const d = full(), a = M.build({ ...d, q: null }), b = M.build(d); assert.deepEqual([...b.bad.values()], []); for (const k of ['gaps', 'ramps', 'portals', 'tunnels', 'collapses', 'items', 'opens', 'pads']) assert.equal(b[k].length, a[k].length, k); assert.ok(Math.abs(b.gaps[0].s0 - a.gaps[0].s0) < 6); assert.equal(race(d).r.results.length, 6);
});
test('una pieza que no cabe avisa y no estorba', () => {
  const d = { ...M.oval(), q: [{ k: 'gap', i: 0, f: .3, x: 0 }, { k: 'gap', i: 5, f: .1, x: 0 }, { k: 'gap', i: 5, f: .2, x: 0 }, { k: 'items', i: 4, f: .5, x: 0 }] }, tr = M.build(d); assert.ok(tr.bad.has(0) && tr.bad.size >= 2); assert.equal(tr.items.length, 4); assert.equal(race(d).r.results.length, 6);
  const none = M.build({ ...M.oval(), q: [] }); assert.equal(none.gaps.length + none.items.length + none.obstacles.length, 0); assert.equal(race({ ...M.oval(), q: [] }).r.results.length, 6);
});
test('piezas al azar por montones: siempre se puede terminar', () => {
  for (let s = 0; s < 5; s++) { const R = rng(s + 3), base = M.randomDesign(60 + s), d = { ...base, q: Array.from({ length: 60 }, () => ({ k: R.pick(Object.keys(M.PIECES)), i: Math.floor(R() * base.p.length), f: R() * .99, x: R.range(-1, 1) })) }, { r, ev } = race(d); assert.equal(r.results.length, 6, `caso ${s}`); assert.ok((ev.fall || 0) < 60, `caso ${s}: ${ev.fall}`); }
});
test('mover la geometría no pierde las piezas', () => {
  const d = full(), n = d.p.length, pos = (d) => { const t = M.build(d), m = t.marks; return d.q.map((e) => { const l = t.wrap(m[(e.i + 1) % m.length] - m[e.i]), i = t.idx(m[e.i] + e.f * l) * 3; return M.toBoard(d, t.pos[i], t.pos[i + 2]); }); }, near = (a, b, tol) => a.forEach((p, i) => assert.ok(Math.hypot(p[0] - b[i][0], p[1] - b[i][1]) < tol, `pieza ${i} se corrió ${Math.hypot(p[0] - b[i][0], p[1] - b[i][1]).toFixed(0)}`));
  near(pos(d), pos(M.setStart(d, 3)), 3); near(pos(d), pos(M.reverse(d)), 3); const t = M.build(d), i = t.idx((t.marks[4] + t.marks[5]) / 2) * 3, [x, z] = M.toBoard(d, t.pos[i], t.pos[i + 2]); near(pos(d), pos(M.insertPoint(d, 4, .5, [x, 0, z, ''])), 8);
  const del = M.removePoint(d, 2); assert.equal(del.p.length, n - 1); assert.ok(del.q.every((e) => e.i >= 0 && e.i < n - 1 && e.f >= 0 && e.f < 1)); let m = d; for (let q = 0; q < 20; q++) m = M.removePoint(m, 0); assert.equal(m.p.length, 4);
});
test('el código va y vuelve; el basurero se rechaza', () => {
  const d = { ...full(), name: 'Curva ñandú 🐆' }, c = M.encode(d), e = M.decode(`mira esto:\n ${c.slice(0, 40)}\n${c.slice(40)}`); assert.ok(e); assert.equal(e.name, d.name); assert.equal(e.q.length, d.q.length); assert.notEqual(e.id, d.id); assert.equal(M.encode(e), c); assert.deepEqual(ok(e), []); console.log(`   código de ${c.length} letras`);
  for (const x of ['', 'VC1.', 'hola', 'VC1.' + 'A'.repeat(50), c.slice(0, -30), null, {}]) assert.equal(M.decode(x), null);
  const s = M.sanitize({ id: '../x', name: '<img onerror=1>\u202e' + 'a'.repeat(90), w: '__proto__', seed: 1e99, wide: 99, dare: 'x', p: Array(500).fill([1e9, -5, NaN, 'constructor']), q: [{ k: 'constructor' }, { k: 'gap', i: 9999, f: -3, x: 'z' }, null] }); assert.match(s.id, /^mia-/); assert.equal(s.w, 'tokyo'); assert.ok(s.name.length <= 24 && s.p.length === 40 && s.q.length === 1 && s.p.every((q) => Math.abs(q[0]) <= 330 && q[2] === 0)); assert.equal(M.sanitize({ p: [[0, 0, 0]] }), null);
});
test('la repetición también calza en una pista propia', () => {
  const o = { track: M.build(M.randomDesign(8)), seed: 3, laps: 1, events: 'caos' }, r = new Race(o), rec = new Recorder(), c = [{ throttle: 1, brake: 0, steer: 0, drift: false, turbo: false, trick: false }]; for (let i = 0; i < 1500; i++) { c[0].steer = Math.max(-1, Math.min(1, -r.player.x * .12 - r.player.yaw * 1.6)); rec.frame(DT, 2, c); r.update(DT / 2, c); r.update(DT / 2, c); }
  const p = new ReplayPlayer(rec, () => new Race(o)); while (!p.done) p.frame(); assert.deepEqual(p.race.racers.map((q) => [q.s, q.x, q.lap]), r.racers.map((q) => [q.s, q.x, q.lap]));
});
