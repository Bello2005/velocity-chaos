// Cambio de teclas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, ACTIONS, bind, blocked, compile, normalizeKeys, reset, keyName } from '../src/data/keys.js';
import { rng } from '../src/core/util.js';

test('sin nada guardado, las teclas son las de siempre', () => {
  assert.deepEqual(normalizeKeys(undefined), DEFAULTS); const m = compile(DEFAULTS);
  assert.deepEqual(m.solo.KeyW, [0, 'up']); assert.deepEqual(m.solo.ArrowUp, [0, 'up']); assert.deepEqual(m.solo.KeyP, [0, 'pause']); assert.deepEqual(m.duo.ArrowUp, [1, 'up']); assert.deepEqual(m.duo.KeyP, [1, 'transform']); assert.deepEqual(m.duo.Escape, [0, 'pause']);
});
test('una tecla ocupada se intercambia, también entre jugadores', () => {
  let r = bind(DEFAULTS, 'solo', 'power', 0, 'KeyQ'); assert.ok(r.ok); assert.equal(r.keys.solo.power[0], 'KeyQ'); assert.equal(r.keys.solo.ability[0], 'KeyE'); assert.match(r.msg, /Chaos/); assert.equal(DEFAULTS.solo.power[0], 'KeyE');
  r = bind(DEFAULTS, 'p1', 'power', 0, 'KeyO'); assert.equal(r.keys.p1.power[0], 'KeyO'); assert.equal(r.keys.p2.power[0], 'KeyE'); assert.match(r.msg, /jugador 2/); assert.deepEqual(r.keys.solo, DEFAULTS.solo);
});
test('no deja acciones sin tecla ni usa teclas peligrosas', () => {
  assert.equal(bind(DEFAULTS, 'solo', 'power', 1, 'KeyQ').ok, false); assert.equal(bind(DEFAULTS, 'solo', 'power', 1, 'ArrowUp').ok, true);
  for (const c of ['Escape', 'ControlLeft', 'AltRight', 'MetaLeft', 'F5', 'Tab', '', undefined, 'Unidentified', '__proto__']) assert.ok(blocked(c), String(c)); assert.equal(bind(DEFAULTS, 'solo', 'pause', 0, 'KeyM').ok, false);
});
test('mil cambios al azar: siempre completas, sin repetidas y se recuperan igual', () => {
  const R = rng(9), codes = ['KeyA', 'KeyB', 'KeyE', 'KeyQ', 'KeyO', 'KeyP', 'KeyW', 'KeyZ', 'ArrowUp', 'ArrowLeft', 'Space', 'Enter', 'ShiftRight', 'Numpad5', 'Semicolon']; let k = DEFAULTS;
  for (let i = 0; i < 1000; i++) { const sc = R.pick(['solo', 'p1', 'p2']), a = R.pick(Object.keys(k[sc])); k = bind(k, sc, a, Math.floor(R() * k[sc][a].length), R.pick(codes)).keys; for (const g of [['solo'], ['p1', 'p2']]) { const L = g.flatMap((s) => Object.values(k[s])); assert.ok(L.every((q) => q.some(Boolean))); const f = L.flat().filter(Boolean); assert.equal(new Set(f).size, f.length); } }
  assert.deepEqual(normalizeKeys(JSON.parse(JSON.stringify(k))), k); assert.deepEqual(reset(k, 'solo').solo, DEFAULTS.solo); assert.deepEqual(reset(k, 'p2').p1, DEFAULTS.p1);
});
test('lo guardado y dañado vuelve a lo de siempre sin tumbar el juego', () => {
  for (const x of [null, 5, 'x', {}, { solo: null }, { solo: { up: 7 } }, { solo: { ...DEFAULTS.solo, power: ['KeyQ', null] } }, { solo: { ...DEFAULTS.solo, power: ['ControlLeft', null] } }, { solo: { ...DEFAULTS.solo, up: [{}, []] } }]) assert.deepEqual(normalizeKeys(x).solo, DEFAULTS.solo);
  assert.equal(keyName('Semicolon', { Semicolon: 'ñ' }), 'Ñ'); assert.equal(keyName('KeyA'), 'A'); assert.equal(keyName('Digit3'), '3'); assert.equal(keyName('Space'), 'Espacio'); assert.equal(ACTIONS.length, 12);
});
