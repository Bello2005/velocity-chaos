// Punto de entrada: une simulación, gráficos, sonido e interfaz, y lleva el flujo de pantallas.
import * as THREE from 'three';
import { Renderer, QUALITY, disposeTree } from './core/renderer.js';
import { Input } from './core/input.js';
import { Audio } from './core/audio.js';
import { UI, $ } from './ui/ui.js';
import { Track } from './track/track.js';
import { TrackView } from './track/trackview.js';
import { Race } from './race/race.js';
import { DIFFICULTY } from './race/ai.js';
import { POWERS } from './race/powers.js';
import { CarView, loadModels } from './race/carview.js';
import { ChaseCamera } from './race/camera.js';
import { Effects } from './fx/effects.js';
import { G } from './fx/glsl.js';
import { Garage } from './world/garage.js';
import { THEMES, buildWorld } from './world/worlds.js';
import { VEHICLES, vehicleById } from './data/vehicles.js';
import { WORLDS, CUSTOM, worldById } from './data/worlds.js';
import * as Maker from './data/maker.js';
import { Editor } from './ui/editor.js';
import { damp, clamp, fmtTime } from './core/util.js';
import { EVENTS } from './race/events.js';
import { GhostRec, GhostPlay } from './race/ghost.js';
import { Recorder, ReplayPlayer, act } from './race/replay.js';
import { DUO_KEYS } from './ui/duo.js';
import { KeyPanel } from './ui/keys.js';
import { normalizeKeys, keyName } from './data/keys.js';
import * as Tape from './data/tape.js';
import { store, listTapes, putTape, getTape, delTape, saveFile } from './core/store.js';
import { trackMatrix } from './track/trackview.js';
import { applyCustom, rivalLook } from './data/custom.js';
import { CUPS, normalize, owns, buy, addRace, addCup, tally } from './data/progress.js';

// ---------------------------------------------------------------- preferencias
const KEY = 'velocity-chaos-v1';
const coarse = matchMedia('(pointer: coarse)').matches;
const prefs = { quality: coarse ? 'baja' : 'alta', assist: .35, motion: matchMedia('(prefers-reduced-motion: reduce)').matches ? .25 : 1, difficulty: 'intermedio', laps: 3, car: 'phantom', world: 'tokyo', vol: { master: .8, music: .5, sfx: .9 }, best: {}, mode: 'race', events: 'normal', seed: '', custom: {}, prog: null, cup: null, car2: 'rex', split: 'h', keys: null, keyNames: {} };
try { Object.assign(prefs, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* sin almacenamiento: se juega igual */ }
prefs.prog = normalize(prefs.prog); if (!prefs.custom || typeof prefs.custom !== 'object') prefs.custom = {};
prefs.keys = normalizeKeys(prefs.keys); if (!prefs.keyNames || typeof prefs.keyNames !== 'object') prefs.keyNames = {};
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* idem */ } };

// ---------------------------------------------------------------- pistas propias
const tracks = {}, TKEY = 'velocity-chaos-tracks', MAXT = 30; let mine = [], editor, trying = false; // trying: prueba lanzada desde el editor
try { const L = JSON.parse(localStorage.getItem(TKEY) || '[]'); if (Array.isArray(L)) mine = L.map(Maker.sanitize).filter(Boolean).slice(0, MAXT); } catch { /* dato dañado: se empieza de cero */ }
const saveMine = () => { try { localStorage.setItem(TKEY, JSON.stringify(mine)); return true; } catch { return false; } };
/** Construye la pista de un diseño y la publica en la lista de circuitos si se puede correr. */
function enlist(d, tr = Maker.build(d), errs = Maker.problems(tr)) { const i = CUSTOM.findIndex((w) => w.id === d.id); tracks[d.id] = tr; if (errs.length) { if (i >= 0) CUSTOM.splice(i, 1); } else if (i >= 0) CUSTOM[i] = tr.def; else CUSTOM.push(tr.def); return { d, tr, ok: !errs.length }; }
const circuits = () => [...WORLDS, ...mine.map((d) => CUSTOM.find((w) => w.id === d.id)).filter(Boolean)];
/** Una marca solo vale para el trazado en que se hizo. */
function forget(id) { delete prefs.best[id]; try { localStorage.removeItem(GK(id)); } catch { /* idem */ } save(); }

const MODES = [['race', 'Carrera', 'Seis pilotos, poderes y eventos. Gana quien cruce primero.'], ['trial', 'Contrarreloj', 'Tú contra tu mejor vuelta. Corre con tu propio fantasma.'], ['elim', 'Eliminación', 'Cada 17 segundos cae el último. Sobrevive.'], ['stunt', 'Acrobacias', '90 segundos para sumar puntos. Varía las maniobras.']];
/** Vehículos disponibles: el secreto aparece al desbloquearlo. */
const fleet = () => VEHICLES.filter((v) => !v.secret || prefs.prog.cars.includes(v.id));
const dressed = (id, extra) => applyCustom(vehicleById(id), { ...prefs.custom[id], ...extra });
if (!fleet().some((v) => v.id === prefs.car)) prefs.car = 'phantom';
if (!fleet().some((v) => v.id === prefs.car2)) prefs.car2 = 'rex';
let duo = false, turn = 0; // dos jugadores: turn es quién está eligiendo carro
const slot = () => (duo && turn ? 'car2' : 'car');

const audio = new Audio(); Object.assign(audio.vol, prefs.vol);
const ui = new UI(audio), input = new Input();
input.bindTouch($('touch')); document.body.classList.toggle('touch', input.isTouch);

let R, garage, chase, chase2, mode = 'boot', S = null; // S: sesión de carrera activa
const trackOf = (id) => (tracks[id] ||= new Track(worldById(id)));
const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

// ---------------------------------------------------------------- arranque
async function boot() {
  try { R = new Renderer($('view'), QUALITY[prefs.quality] ? prefs.quality : 'alta'); } catch (e) { $('bootmsg').textContent = 'Tu navegador no tiene WebGL 2 activo. Actívalo o prueba con Chrome, Edge o Firefox recientes.'; console.error(e); return; }
  const pm = new THREE.PMREMGenerator(R.r); R.pmrem = (scene, o = {}) => pm.fromScene(scene, 0, .1, 4200, o).texture;
  $('view').addEventListener('webglcontextlost', (e) => { e.preventDefault(); mode = 'lost'; $('bootmsg').textContent = 'Se perdió la conexión con la tarjeta gráfica. Recarga la página para seguir.'; ui.show('boot'); });
  await Promise.all([loadModels((k) => { $('bootbar').style.width = k * 80 + '%'; }), document.fonts?.load('italic 700 40px "Chakra Petch"').catch(() => {})]);
  garage = new Garage(R); chase = new ChaseCamera(R.camera); chase2 = new ChaseCamera(R.camera2); chase.motion = chase2.motion = prefs.motion;
  garage.setCar(dressed(prefs.car)); $('bootbar').style.width = '100%';
  for (const d of mine) enlist(d); if (!worldById(prefs.world)) prefs.world = 'tokyo';
  wire(); toMenu('home'); requestAnimationFrame(loop);
}

function toMenu(screen) {
  mode = 'menu'; input.active = false; R.setSplit(null); R.setScene(garage.scene); if (['home', 'cups', 'garage', 'profile', 'tapes'].includes(screen)) { duo = false; turn = 0; } trying = false; if (screen !== 'editor') editor.close(); look({ bloom: [.34, 1.0], tint: [1, 1, 1], lift: [0, 0, 0], exposure: 1.05 });
  garage.mode = screen === 'editor' ? 'track' : screen; if (screen === 'mine') ui.mine(mine.map((d) => ({ d, tr: tracks[d.id], ok: CUSTOM.some((w) => w.id === d.id) })), MINE); if (screen === 'tapes') paintTapes(); if (screen === 'car') { const c = prefs[slot()]; ui.car(vehicleById(c), fleet().findIndex((v) => v.id === c), fleet().length); $('car-h').textContent = duo ? `Jugador ${turn + 1}: elige tu vehículo` : 'Elige tu vehículo'; $('car-ok').textContent = duo && !turn ? 'Sigue el jugador 2' : 'Elegir circuito'; $('car-custom').hidden = duo; } if (screen === 'garage') { shop.sel = {}; garage.zoom = 1; paintShop(); } if (screen === 'cups') ui.cups(prefs.prog, WORLDS, prefs.cup, pickCup); if (screen === 'profile') ui.profile(prefs.prog); if (screen === 'home') garage.morph = null; if (screen === 'track') { paintModes(); pickTrack(prefs.world); } else if (screen === 'editor') garage.setTrack(tracks[editing]); else garage.setCar(dressed(prefs[slot()]));
  if (screen === 'home') { garage.tcol.set(vehicleById(prefs.car).color); ui.accent(vehicleById(prefs.car).color); }
  audio.play('menu'); ui.show(screen);
}
function look(t) { const u = R.u; R.bloom.strength = t.bloom[0]; R.bloom.threshold = t.bloom[1]; u.uTint.value.setRGB(...t.tint); u.uShadow.value.setRGB(...t.lift); u.uExposure.value = t.exposure; u.uBoost.value = u.uGhost.value = u.uFlash.value.w = u.uShock.value.w = 0; }

function pickCar(d) { const F = fleet(), k = slot(), i = (F.findIndex((v) => v.id === prefs[k]) + d + F.length) % F.length; prefs[k] = F[i].id; garage.setCar(dressed(prefs[k])); if (mode === 'menu' && garage.mode === 'garage') { shop.sel = {}; paintShop(); } else ui.car(F[i], i, F.length); save(); }

// ---------------------------------------------------------------- garaje: se prueba gratis, se compra si gusta
const shop = { cat: 'paint', sel: {} };
function paintShop() {
  const c = prefs.custom[prefs.car] || {}, k = shop.cat; garage.setCar(dressed(prefs.car, shop.sel));
  ui.garage(vehicleById(prefs.car), k, shop.sel[k] ?? c[k], prefs.prog, { cat: (v) => { shop.cat = v; shop.sel = {}; paintShop(); }, pick: (id) => { shop.sel = { [k]: id }; if (owns(prefs.prog, k, id)) wear(k, id); paintShop(); } });
}
function wear(k, id) { (prefs.custom[prefs.car] ||= {})[k] = id; save(); }

// ---------------------------------------------------------------- campeonato
function pickCup(c) { if (prefs.cup?.id !== c.id) prefs.cup = { id: c.id, i: 0, points: {}, crew: null, seed: Math.floor(Math.random() * 1e6) }; save(); start(); }
const cupDef = () => (prefs.cup ? CUPS.find((c) => c.id === prefs.cup.id) : null);
let racingCup = false;
function pickTrack(id) { prefs.world = id; const L = circuits(), w = worldById(id); L.forEach((q) => trackOf(q.id)); ui.cards(L, tracks, id, pickTrack); ui.track(w, trackOf(id), prefs.best[id]); garage.setTrack(trackOf(id)); save(); }
const nextTrack = (d) => { const L = circuits(); return L[(L.findIndex((w) => w.id === prefs.world) + d + L.length) % L.length].id; };

let fresh = null, editing = null, mineBack = 'home';
const openMine = (from = mineBack) => { mineBack = from; toMenu('mine'); };
function edit(d, m = 'mover') { editing = d.id; toMenu('editor'); editor.open(d); if (m !== 'mover') editor.setMode(m); ui.accent(tracks[d.id].def.color, tracks[d.id].def.color2); }
function addTrack(d, m) { if (mine.length >= MAXT) { $('mk-empty').hidden = false; $('mk-empty').textContent = `Llegaste a ${MAXT} pistas. Borra una para hacer otra.`; return; } mine.unshift(d); enlist(d); saveMine(); edit(d, m); fresh = m === 'dibujar' ? d.id : null; }
function drop(d) { mine = mine.filter((q) => q.id !== d.id); const i = CUSTOM.findIndex((w) => w.id === d.id); if (i >= 0) CUSTOM.splice(i, 1); delete tracks[d.id]; if (prefs.world === d.id) prefs.world = 'tokyo'; forget(d.id); saveMine(); }
const MINE = {
  race: (d) => { prefs.world = d.id; toMenu(duo ? 'track' : 'car'); save(); }, edit: (d) => edit(d), share: (d) => codeSheet(d), copy: (d) => { if (mine.length < MAXT) { const c = Maker.sanitize({ ...Maker.clone(d), id: '', name: `${d.name.slice(0, 18)} copia` }); mine.splice(mine.indexOf(d) + 1, 0, c); enlist(c); saveMine(); } openMine(); },
  // Borrar pide un segundo toque: no hay papelera
  del: (d, b) => sure(b, () => { drop(d); openMine(); }),
};
/** Con pista: muestra su código. Sin pista: recibe uno. */
function codeSheet(d) {
  const box = $('cd-box'); $('cd-title').textContent = d ? 'Comparte tu pista' : 'Usa un código'; $('cd-text').textContent = d ? `Quien pegue este código en su juego corre en ${d.name}.` : 'Pega aquí el código que te pasaron.'; $('cd-ok').textContent = d ? 'Copiar' : 'Agregar'; $('cd-msg').textContent = ''; box.readOnly = !!d; box.value = d ? Maker.encode(d) : ''; ui.open('code'); if (d) box.select(); else box.focus();
  $('cd-ok').onclick = async () => {
    if (d) { let ok = false; try { await navigator.clipboard.writeText(box.value); ok = true; } catch { box.focus(); box.select(); try { ok = document.execCommand('copy'); } catch { /* queda seleccionado */ } } $('cd-msg').textContent = ok ? 'Copiado. Pégalo donde quieras.' : 'Quedó seleccionado: cópialo con Ctrl+C.'; return; }
    const n = Maker.decode(box.value); if (!n) { $('cd-msg').textContent = 'Ese código no se entiende. Revisa que esté completo.'; return; } ui.close(); addTrack(n);
  };
}
function wireMaker() {
  const on = (id, f) => $(id).addEventListener('click', f);
  editor = new Editor({
    change: (d, tr, errs) => { const i = mine.findIndex((q) => q.id === d.id), old = mine[i], sig = (q) => JSON.stringify([q.w, q.wide, q.dare, q.p, q.q]); if (i < 0) return; if (sig(old) !== sig(d)) forget(d.id); mine[i] = d; enlist(d, tr, errs); if (old.w !== d.w) ui.accent(tr.def.color, tr.def.color2); if (!saveMine()) editor.say('No se pudo guardar: el navegador no tiene espacio.'); },
    leave: () => { if (fresh === editor.d.id && !editor.past.length && !editor.next.length) drop(editor.d); fresh = null; openMine(); }, // un borrador sin tocar no se guarda
    view3d: (tr) => { if (tr) garage.setTrack(tr); }, test: () => { prefs.world = editor.d.id; trying = true; fresh = null; start(); },
  });
  document.querySelectorAll('#ed-modes button').forEach((b) => b.addEventListener('click', () => editor.setMode(b.dataset.m)));
  on('b-mine', () => openMine('home')); on('tr-mine', () => openMine('track')); on('mk-draw', () => addTrack(Maker.oval(), 'dibujar')); on('mk-rand', () => addTrack(Maker.randomDesign())); on('mk-code', () => codeSheet());
}

// ---------------------------------------------------------------- teclas
/** Tecla de una acción, lista para mostrar. Sin jugador: la de quien juega solo. */
const keyOf = (a, i) => { const L = prefs.keys[i === undefined ? 'solo' : 'p' + (i + 1)][a]; return keyName(L[0] || L[1], prefs.keyNames); };
function paintKeys() {
  input.setKeys(prefs.keys); document.querySelectorAll('[data-key]').forEach((e) => { e.textContent = keyOf(e.dataset.key); });
  DUO_KEYS.forEach((L, i) => L.splice(0, L.length, ['Conducir', ['up', 'left', 'down', 'right'].map((a) => keyOf(a, i)).join(' ')], ...[['Derrape', 'drift'], ['Turbo', 'turbo'], ['Poder', 'power'], ['Chaos', 'ability'], ['Transformar', 'transform'], ['Cámara', 'camera'], ['Recuperar', 'recover']].map(([t, a]) => [t, keyOf(a, i)])));
}
let keyPanel;
function wireKeys() {
  keyPanel = new KeyPanel({ get: () => prefs.keys, set: (k) => { prefs.keys = k; paintKeys(); save(); }, get real() { return prefs.keyNames; }, learn: (code, ch) => { prefs.keyNames[code] = ch; } }); $('k-scope').hidden = coarse; if (coarse) $('k-hint').textContent = 'Aquí juegas con los botones de pantalla. Si conectas un teclado, estas son sus teclas.'; paintKeys();
  // Chrome y Edge saben qué letra imprime cada tecla (la Ñ, por ejemplo); en los demás se aprende al asignarla
  try { navigator.keyboard?.getLayoutMap?.().then((m) => { m.forEach((v, k) => { prefs.keyNames[k] = v; }); paintKeys(); }).catch(() => {}); } catch { /* marco sin permiso */ }
}
const openControls = () => { keyPanel.open(S?.split ? 'p1' : 'solo'); ui.open('controls'); };

// ---------------------------------------------------------------- repeticiones guardadas
const MAXTAPES = 40, WHERE = { race: 'carrera', trial: 'contrarreloj', elim: 'eliminación', stunt: 'acrobacias' };
const tapeSay = (t) => { $('tp-msg').textContent = t; };
const tapeDef = (t) => (t.design ? Maker.toDef(t.design) : worldById(t.world));
const sheetOf = (t, name, at) => ({ id: crypto.randomUUID?.() || `r${Date.now()}${Math.floor(Math.random() * 1e6)}`, name: Tape.cleanName(name), at, saved: Date.now(), world: t.world, design: t.design, mode: t.opts.mode, duo: !!t.opts.second, place: t.res.place, time: t.res.time, secs: t.log.t });
async function paintTapes() {
  const L = await listTapes().catch(() => []), when = (d) => new Date(d).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); if (ui.cur !== 'tapes') return;
  ui.tapes(L.map((m) => { const tr = m.design ? Maker.build(m.design) : trackOf(m.world); return { m, tr, info: `${tr.def.short}, ${WHERE[m.mode]}${m.duo ? ' de dos' : m.mode === 'race' || m.mode === 'elim' ? `, ${m.place}.º lugar` : ''}. ${fmtTime(m.secs).slice(0, -4)} min, ${when(m.at)}` }; }), TAPES);
  if (!store.lasting && L.length) tapeSay('Este navegador no deja guardar: descarga las que quieras conservar.');
}
/** Guarda la carrera que acaba de terminar. */
async function saveTape() {
  const s = S; if (!s?.saved || s.tape || s.kept) return; const B = [$('r-save'), $('rp-save')], say = (t, off) => B.forEach((b) => { b.textContent = t; b.disabled = !!off; }); s.kept = true; say('Guardando', true);
  try {
    if ((await listTapes()).length >= MAXTAPES) { s.kept = false; say('Lista llena: borra una'); return; }
    const t = { world: s.world0, design: s.design, opts: s.opts, looks: s.looks, res: s.res, end: s.end, log: s.log }; await putTape(sheetOf(t, s.track.def.short, Date.now()), await Tape.pack(t)); if (S === s) say(store.lasting ? 'Guardada' : 'Guardada por ahora', true);
  } catch (e) { console.warn(e); s.kept = false; if (S === s) say('No hay espacio'); }
}
const sure = (b, f) => { if (b.dataset.sure) { f(); return; } b.dataset.sure = 1; b.textContent = '¿Seguro?'; b.classList.add('sure'); setTimeout(() => { delete b.dataset.sure; b.textContent = 'Borrar'; b.classList.remove('sure'); }, 3000); };
const TAPES = {
  play: async (m) => { tapeSay(''); const by = await getTape(m.id).catch(() => null), t = by && await Tape.unpack(by); if (!t) { tapeSay(`"${m.name}" está dañada y no se puede abrir.`); return; } start(false, t); },
  file: async (m, b) => { const by = await getTape(m.id).catch(() => null); if (!by) { tapeSay(`"${m.name}" está dañada.`); return; } b.disabled = true; const slug = m.name.normalize('NFD').replace(/[^\w ]/g, '').trim().replace(/ +/g, '-').toLowerCase() || 'repeticion', no = await saveFile(`velocity-chaos-${slug}.json`, new Blob([Tape.toFile(m.name, m.at, by)], { type: 'application/json' })); b.disabled = false; tapeSay(no || 'Archivo listo. Se abre con "Abrir archivo".'); },
  name: (m, v) => { m.name = Tape.cleanName(v); putTape(m).catch(() => tapeSay('No se pudo guardar el nombre.')); return m.name; },
  del: (m, b) => sure(b, async () => { await delTape(m.id).catch(() => {}); tapeSay(''); paintTapes(); }),
};
async function importTape(f) {
  if (!f) return; if (ui.cur !== 'tapes') toMenu('tapes'); const x = f.size < 12e6 ? Tape.fromFile(await f.text()) : null, t = x && await Tape.unpack(x.bytes); if (!t) { tapeSay('Ese archivo no es una repetición de Velocity Chaos, o está incompleto.'); return; }
  try { if ((await listTapes()).length >= MAXTAPES) { tapeSay(`Llegaste a ${MAXTAPES}. Borra una para agregar otra.`); return; } await putTape(sheetOf(t, x.name, x.at), x.bytes); await paintTapes(); tapeSay(`"${x.name}" quedó en tu lista.`); } catch { tapeSay('No hay espacio para guardarla.'); }
}
function wireTapes() {
  const on = (id, f) => $(id).addEventListener('click', f); on('b-tapes', () => { tapeSay(''); toMenu('tapes'); }); on('r-save', saveTape); on('rp-save', saveTape); on('tp-open', () => $('tp-file').click()); $('tp-file').addEventListener('change', (e) => { importTape(e.target.files[0]); e.target.value = ''; });
  // También se puede soltar el archivo encima del juego, en cualquier menú
  addEventListener('dragover', (e) => e.preventDefault()); addEventListener('drop', (e) => { e.preventDefault(); if (mode === 'menu') importTape(e.dataTransfer?.files[0]); });
}

function wire() {
  const on = (id, f) => $(id).addEventListener('click', f); addEventListener('pointerdown', () => audio.unlock(), { passive: true }); addEventListener('keydown', () => audio.unlock());
  on('b-play', () => toMenu('car')); on('b-duo', () => { duo = true; turn = 0; toMenu('car'); }); on('b-cup', () => toMenu('cups')); on('b-garage', () => toMenu('garage')); on('b-profile', () => toMenu('profile')); on('car-custom', () => toMenu('garage')); on('g-prev', () => pickCar(-1)); on('g-next', () => pickCar(1));
  on('g-buy', () => { const k = shop.cat, id = shop.sel[k]; if (id && buy(prefs.prog, k, id)) { audio.fx('buy'); wear(k, id); garage.flash = .8; } paintShop(); });
  document.querySelectorAll('[data-morph]').forEach((b) => b.addEventListener('click', () => { const id = b.dataset.morph; garage.morph = { id, t: 3.2 }; audio.fx({ glide: 'wings', hover: 'hover', chaos: 'moment' }[id]); }));
  on('p-photo', photoOn); on('ph-back', () => ui.close()); on('ph-save', photoSave);
  on('b-quick', () => { duo = false; prefs.world = WORLDS[Math.floor(Math.random() * WORLDS.length)].id; prefs.mode = 'race'; pickMode('race'); start(); }); on('b-controls', () => openControls()); on('b-settings', () => ui.open('settings'));
  document.querySelectorAll('.back[data-to]').forEach((b) => b.addEventListener('click', () => toMenu(b.closest('#mine') ? mineBack : b.dataset.to))); wireMaker(); wireTapes(); wireKeys();
  on('car-prev', () => pickCar(-1)); on('car-next', () => pickCar(1)); on('car-ok', () => { if (duo && !turn) { turn = 1; toMenu('car'); } else toMenu('track'); }); on('car-back', carBack); on('tr-ok', () => start());
  on('p-go', () => pause(false)); on('p-restart', () => start(racingCup)); on('p-quit', () => quit()); on('p-controls', openControls); on('p-settings', () => ui.open('settings'));
  on('r-again', () => { if (!racingCup) start(); else if (prefs.cup) start(true); else ui.fade(true).then(() => { endSession(); toMenu('cups'); ui.fade(false); }); }); on('r-menu', () => quit()); on('r-next', () => { prefs.world = nextTrack(1); start(); });
  addEventListener('keydown', (e) => {
    if (input.active || e.defaultPrevented) return; // si la tecla ya la usó la carrera (Esc abre la pausa), no se procesa dos veces
    if (e.code === 'Escape') { if (ui.sheets.length && !(ui.sheets.length === 1 && ui.sheets[0] === 'pause')) ui.close(); else if (S?.paused) pause(false); else if (ui.cur === 'replay') closeReplay(); else if (mode === 'menu' && ui.cur === 'car') carBack(); else if (mode === 'menu' && ['garage', 'cups', 'profile', 'tapes'].includes(ui.cur)) toMenu('home'); else if (mode === 'menu' && ui.cur === 'mine') toMenu(mineBack); else if (mode === 'menu' && ui.cur === 'track') toMenu('car'); return; }
    if (ui.cur === 'replay') { replayKey(e); return; }
    const d = { ArrowLeft: -1, ArrowRight: 1, KeyA: -1, KeyD: 1 }[e.code]; if (!d || ui.sheets.length || mode !== 'menu') return;
    if (ui.cur === 'car' || ui.cur === 'garage') { pickCar(d); audio.fx('ui'); } else if (ui.cur === 'track') { pickTrack(nextTrack(d)); audio.fx('ui'); }
  });
  ui.seg('o-diff', Object.entries(DIFFICULTY).map(([k, v]) => [k, v.label]), prefs.difficulty, (v) => { prefs.difficulty = v; save(); });
  ui.seg('o-laps', [1, 2, 3, 5].map((n) => [n, n === 1 ? '1 vuelta' : String(n)]), prefs.laps, (v) => { prefs.laps = v; save(); });
  paintModes(); ui.seg('o-split', [['h', 'Arriba y abajo'], ['v', 'Lado a lado']], prefs.split, (v) => { prefs.split = v; save(); }); $('b-duo').hidden = coarse;
  wireReplay(); ui.seg('o-events', [['off', 'Sin eventos'], ['normal', 'Eventos'], ['caos', 'Caos total']], prefs.events, (v) => { prefs.events = v; save(); });
  $('s-seed').value = prefs.seed; $('s-seed').addEventListener('input', (e) => { e.target.value = prefs.seed = e.target.value.replace(/\D/g, ''); save(); });
  ui.seg('s-quality', Object.entries(QUALITY).map(([k, v]) => [k, v.label]), prefs.quality, (v) => { prefs.quality = v; R.setQuality(v); save(); });
  ui.seg('s-assist', [[.6, 'Alta'], [.35, 'Media'], [0, 'Sin ayuda']], prefs.assist, (v) => { prefs.assist = v; if (S && !S.rp) order(0, 'assist', v); save(); });
  ui.seg('s-motion', [[1, 'Completo'], [.25, 'Suave']], prefs.motion, (v) => { prefs.motion = v; chase.motion = chase2.motion = v; save(); });
  for (const k of ['master', 'music', 'sfx']) { const r = $('v-' + k); r.value = prefs.vol[k]; r.addEventListener('input', () => { prefs.vol[k] = +r.value; audio.setVol(k, +r.value); save(); }); }
  ui.onclose = (s) => { if (s === 'photo') photoOff(); if (s === 'controls') keyPanel.stop(); if (s === 'pause' && S?.paused) pause(false); };
  input.on('pause', () => pause(true)); input.on('blur', () => { if (S && S.race.state !== 'finished') pause(true); });
  input.on('camera', (i) => { const e = S?.eyes[i]; if (e) { ui.who = i; ui.toast('Cámara: ' + e.chase.next()); } });
  input.on('recover', (i) => { const e = S?.eyes[i]; if (e && !(e.recover > 0) && order(i, 'recover')) e.recover = 3; });
  input.on('power', (i) => order(i, 'power')); input.on('ability', (i) => order(i, 'ability'));
  input.on('transform', (i) => { const p = S?.race.players[i]; if (p && S.race.state === 'racing' && !p.finished && !order(i, 'transform')) { ui.who = i; ui.toast('Núcleo sin carga', '#7fe4ff'); } });
}

/** Ejecuta una acción puntual de un jugador y la apunta para la repetición. */
function order(i, what, v) { const s = S; if (!s || s.rp) return false; if (s.log && !s.saved) s.log.cmd(i, what, v); return act(s.race, i, what, v); }
function carBack() { if (duo && turn) { turn = 0; toMenu('car'); } else toMenu('home'); }
/** Con dos jugadores solo hay modos donde ambos corren a la vez. */
function paintModes() { const L = duo ? MODES.filter((m) => ['race', 'elim'].includes(m[0])) : MODES, v = L.some((m) => m[0] === prefs.mode) ? prefs.mode : 'race'; ui.seg('o-mode', L, v, pickMode); $('o-split').hidden = !duo; $('track').classList.toggle('two', duo); pickMode(v); }
function pickMode(v) { const m = MODES.find((q) => q[0] === v) || MODES[0]; prefs.mode = m[0]; $('tr-mode').textContent = m[2]; $('o-laps').hidden = v === 'elim' || v === 'stunt'; $('o-diff').hidden = v === 'trial' || v === 'stunt'; $('o-events').hidden = v === 'trial'; save(); }

// ---------------------------------------------------------------- modo foto
const shot = { yaw: .6, pitch: .25, dist: 7 };
function photoOn() { if (!S?.paused || duo) return; Object.assign(shot, { yaw: .6, pitch: .22, dist: 7 }); S.photo = true; $('ph-msg').textContent = 'Arrastra para girar, rueda para acercar'; document.body.classList.add('photo'); ui.open('photo'); }
function photoOff() { document.body.classList.remove('photo'); if (S) { S.photo = false; chase.update(.001, clock, S.race.player); } }
function photoSave() {
  R.render(clock); $('view').toBlob(async (b) => { if (b) $('ph-msg').textContent = await saveFile('velocity-chaos.png', b) || 'Foto guardada'; }, 'image/png');
}
addEventListener('pointermove', (e) => { if ((S?.photo || freeCam(e)) && e.buttons) { shot.yaw -= e.movementX * .006; shot.pitch = clamp(shot.pitch + e.movementY * .005, .03, 1.4); } });
addEventListener('wheel', (e) => { if (S?.photo || freeCam(e)) shot.dist = clamp(shot.dist * (1 + Math.sign(e.deltaY) * .09), 3.2, 30); }, { passive: true });
const freeCam = (e) => S?.rp?.cam === 2 && ui.cur === 'replay' && e.target?.id !== 'rp-seek';
function photoCam(p = S.race.player) { const tr = S.track, d = shot.dist, c = Math.cos(shot.pitch) * d, cam = R.camera; tr.point(p.s, p.x, p.h + .6, it); tr.point(p.s - Math.cos(shot.yaw) * c, p.x + Math.sin(shot.yaw) * c, p.h + .5 + Math.sin(shot.pitch) * d, iv); cam.position.copy(iv); cam.up.copy(tr.frame(p.s, chase.g).u); cam.lookAt(it); if (cam.fov !== 45) { cam.fov = 45; cam.updateProjectionMatrix(); } R.u.uSpeed.value = R.u.uBoost.value = 0; }

// ---------------------------------------------------------------- carrera
const TIPS = ['Suelta el derrape cuando las chispas sean magenta: es el impulso más largo.', 'Los portales se saltan una curva entera. Búscalos en la orilla exterior.', 'Pegarte detrás de un rival te da rebufo.', 'En la última vuelta el mundo cambia. Guarda turbo.', 'Si vas de primero, el escudo vale más que un misil.', 'Romper cajas recarga energía.', 'Pulsa {transform} en el aire para abrir las alas; en el suelo, para flotar.', 'Repetir la misma maniobra vale cada vez menos. Mezcla.', 'Un círculo en el suelo se cierra justo cuando cae el golpe.', 'Las cámaras no mienten: si la pista se ilumina en rojo, cámbiate de carril.', 'Derrape, giro y aterrizaje perfecto en cadena: eso es un Chaos Combo.'];

/** Arranca una carrera. Con `tape`, arma la misma escena para ver una repetición guardada. */
async function start(resume, tape = null) {
  if (mode === 'loading') return; mode = 'loading'; input.active = false;
  // En copa mandan las reglas de la copa; fuera de ella, lo elegido en el menú
  if (tape) trying = false; const cup = !tape && !trying && (resume === true || ui.cur === 'cups') ? cupDef() : null, run = prefs.cup; racingCup = !!cup; if (cup || trying || tape) duo = false; editor.close();
  const w = tape ? tapeDef(tape) : worldById(cup ? cup.races[run.i] : prefs.world), gm = tape ? tape.opts.mode : trying ? 'trial' : cup ? 'race' : duo && prefs.mode !== 'elim' ? 'race' : prefs.mode, seed = cup ? run.seed + run.i * 977 : prefs.seed ? +prefs.seed : Math.floor(Math.random() * 1e6); save();
  ui.accent(w.color, w.color2); $('ld-name').textContent = w.name; $('ld-tag').textContent = w.tag; $('ld-tip').textContent = tape ? 'Volviendo a correr la carrera para comprobar que sale idéntica.' : TIPS[Math.floor(Math.random() * TIPS.length)].replace(/{(\w+)}/, (_, a) => keyOf(a)); $('ldbar').style.width = '5%'; ui.show('loading');
  audio.stopEngine(); await new Promise((r) => setTimeout(r, 300)); endSession();
  const bar = async (p) => { $('ldbar').style.width = p + '%'; await frame(); };
  try {
    if (tape) { // la física puede variar entre versiones o navegadores: mejor avisar que mostrar una carrera que no pasó
      const tk = new Track(w), pl = new ReplayPlayer(tape.log, () => new Race({ ...tape.opts, track: tk })); while (!pl.done) { const t0 = performance.now(); while (!pl.done && performance.now() - t0 < 60) pl.frame(); await bar(5 + pl.t / pl.length * 8); }
      if (!Tape.matches(Tape.digest(pl.race), tape.end)) { mode = 'menu'; toMenu('tapes'); tapeSay('Se grabó con otra versión del juego o en otro navegador, y aquí la carrera saldría distinta.'); return; }
    }
    const track = new Track(w); if (!tape) tracks[w.id] = track; const th = THEMES[w.theme || w.id], scene = new THREE.Scene(); await bar(15);
    scene.fog = new THREE.FogExp2(th.fog, th.fogD);
    const hemi = new THREE.HemisphereLight(...th.hemi), sun = new THREE.DirectionalLight(...th.sun); scene.add(hemi, sun, sun.target);
    sun.castShadow = R.q.shadows; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 70 }); sun.shadow.bias = -.002; sun.shadow.normalBias = .04;
    const lamp = new THREE.PointLight(0xffffff, 0, 26, 1.6); scene.add(lamp); scene.environment = garage.scene.environment; // con las mismas luces y entorno, los shaders se compilan una sola vez
    const world = buildWorld(track, R.q); scene.add(world.group); await bar(45);
    G.uChaos.value = 0; world.update(0, 0, new THREE.Vector3(), new THREE.Vector3());
    scene.environment = R.pmrem(scene, { position: track.point(world.envPos[0], 0, world.envPos[1]) }); scene.environmentIntensity = th.env; await bar(60);
    const view = new TrackView(track, th); scene.add(view.group); await bar(75);
    const opts = tape ? { ...tape.opts, track } : { track, vehicle: prefs.car, second: duo ? prefs.car2 : null, difficulty: cup ? cup.diff : prefs.difficulty, laps: trying ? 1 : cup ? cup.laps : prefs.laps, assist: prefs.assist, mode: gm, events: trying ? 'off' : cup ? cup.events : prefs.events, seed, crew: cup ? run.crew : null }, race = new Race(opts);
    if (cup && !run.crew) { run.crew = race.racers.filter((r) => !r.isPlayer).map((r) => ({ name: r.name, persona: r.persona, veh: r.veh.id })); save(); }
    // Tu carro lleva lo del garaje; cada rival, una configuración propia y estable
    const looks = tape ? tape.looks : race.players.map((p) => ({ ...prefs.custom[p.veh.id] })); race.players.forEach((p, i) => { p.veh = applyCustom(vehicleById(p.veh.id), looks[i]); }); for (const r of race.racers) if (!r.isPlayer) { r.veh = applyCustom(r.veh, rivalLook(r.name)); }
    const views = new Map(); for (const r of race.racers) { const v = new CarView(r.veh, { livery: r.livery, shadows: R.q.shadows }); views.set(r, v); scene.add(v.root); }
    const fx = new Effects(scene, race, views, R.q); lamp.color.set(race.player.veh.thrust);
    const log = tape ? tape.log : new Recorder(), split = duo ? (innerWidth < innerHeight ? 'h' : prefs.split) : null; if (!tape) race.on((t, d) => log.note(t, d));
    const eyes = race.players.map((p, i) => newEye(p, i)); R.setSplit(split); R.before = (i) => aim(S, S.eyes[i], true); R.grade = (i) => grade(S, S.eyes[i]);
    const own = tape ? null : mine.find((d) => d.id === w.id); S = { tape, looks, design: own ? Maker.clone(own) : null, opts, log, eyes, split, race, track, scene, world, view, views, fx, sun, lamp, th, time: 0, intro: 3.4, paused: false, slow: 0, chaos: 0, ended: 0, demo: false, world0: w.id, moments: 0, morphs: 0, dodges: 0, chaosCombos: 0, trying, song: w.theme || w.id };
    $('p-quit').textContent = trying ? 'Volver al editor' : 'Salir al menú'; $('r-menu').textContent = trying ? 'Volver al editor' : 'Menú';
    $('rp-save').hidden = !!tape; if (gm === 'trial' && !trying && !tape) { S.rec = new GhostRec(); loadGhost(S); }
    race.on(onEvent); chase.mode = chase2.mode = 0; for (const e of eyes) e.chase.reset(); R.camera.clearViewOffset(); R.resize(); view.setLamps(4);
    R.setScene(scene); look(th); for (const r of race.racers) views.get(r).sync(r, .016, 0);
    for (const e of eyes) e.chase.update(.016, 0, e.r); await bar(88); await R.r.compileAsync(scene, R.camera).catch(() => {}); await bar(100);
    if (tape) { S.saved = true; S.intro = 0; S.introDone = true; view.setLamps(0); mode = 'race'; openReplay(); return; }
    input.duo = duo; ui.startHud(race); ui.startDuo(race, split, [!!input.padOf(0), !!input.padOf(1)]); $('p-photo').hidden = duo; audio.play(S.song); audio.hot = false; mode = 'race'; ui.show('hud'); input.clear(); input.active = true; ui.card(w.name, trying ? 'Vuelta de prueba: no cuenta para marcas' : cup ? `${cup.name}, carrera ${run.i + 1} de 4` : gm === 'race' ? w.tag : MODES.find((m) => m[0] === gm)[2], w.color, 2900);
  } catch (e) { console.error(e); mode = 'menu'; endSession(); toMenu('home'); $('home').querySelector('.lead').textContent = 'No se pudo cargar el circuito. Prueba con calidad Baja en Ajustes.'; }
}

const GK = (id) => 'velocity-chaos-ghost-' + id;
/** Carga el fantasma guardado de este circuito, si existe y es válido. */
function loadGhost(s) {
  let g = null; try { g = JSON.parse(localStorage.getItem(GK(s.world0))); } catch { /* dato dañado: se ignora */ }
  if (!g?.a?.length || g.a.length < 90 || !VEHICLES.some((v) => v.id === g.car)) return;
  s.ghost = new GhostPlay(g, s.track.length); if (!s.gv) { s.gv = new CarView(vehicleById(g.car), { shadows: false }); s.gv.setGhost(true); s.gv.shadow.visible = false; s.scene.add(s.gv.root); }
}
function runGhost(s, dt) {
  const p = s.race.player, lt = p.lap >= 1 ? s.race.time - p.lapStart : 0; if (p.lap >= 1 && !p.finished) s.rec.step(p, lt);
  if (!s.ghost) return; const g = s.ghost.at(lt, s.gp ||= {}); trackMatrix(s.track, g.s, g.x, g.h, M); s.gv.root.position.setFromMatrixPosition(M); s.gv.root.quaternion.setFromRotationMatrix(M); s.gv.root.visible = p.lap >= 1 && lt < s.ghost.time; s.gv.animate(dt, clock, { v: g.v, throttle: 1 });
  if (p.lap >= 1 && !p.finished) { const d = s.ghost.delta(p.s, lt); ui.text('h-best', `Fantasma ${d <= 0 ? '−' : '+'}${Math.abs(d).toFixed(1)} s`); }
}
const M = new THREE.Matrix4();

function endSession() { if (!S) return; R.setSplit(null); input.duo = false; ui.startDuo({ players: [] }); const s = S; S = null; document.body.classList.remove('photo'); audio.moment = false; s.gv?.dispose(); for (const d of s.fx.ev.decoys) { d.v.root.removeFromParent(); d.v.dispose(); } R.setScene(garage.scene); s.views.forEach((v) => v.dispose()); s.world.group.removeFromParent(); s.scene.environment?.dispose(); // los modelos GLB se comparten: solo se liberan pista, mundo y efectos
  for (const g of [s.world.group, s.view.group, s.fx.group]) disposeTree(g); s.sun.shadow.map?.dispose(); }
function quit() { audio.stopEngine(); const back = S?.trying && mine.find((q) => q.id === S.world0); ui.fade(true).then(() => { endSession(); if (back) { const { past, next } = editor; edit(back); Object.assign(editor, { past, next }); editor.panel(); } else toMenu('home'); ui.fade(false); }); }
function pause(on) { if (!S || S.paused === on || mode !== 'race' || (on && ui.cur !== 'hud')) return; S.paused = on; input.active = !on; input.clear(); audio.mute(on); if (on) ui.open('pause'); else { while (ui.sheets.length) $(ui.sheets.pop()).classList.remove('show'); document.activeElement?.blur(); } }

function onEvent(type, d) {
  const s = S; if (!s || s.seeking) return; const { race, fx } = s; fx.event(type, d); if (s.rp) { replayEvent(type, d); return; }
  const r = d.racer, pi = race.players.indexOf(r), me = pi >= 0, E = me ? [s.eyes[pi] || s.eyes[0]] : s.eyes, chase = { kick: (k) => E.forEach((e) => e.chase.kick(k)), moment: () => E[0].chase.moment() }; ui.who = pi;
  const dist = r && !me ? Math.min(...race.players.map((p) => Math.abs(s.track.delta(p.s, r.s)))) : 0, near = Math.max(0, 1 - dist / 90), flash = (c, a) => { for (const e of E) { e.flash = a; e.fc.set(c); } }, shock = () => { for (const e of E) e.shock = 0; };
  const pd = (q) => Math.min(...race.players.map((p) => Math.abs(s.track.delta(p.s, q)))), src = d.src?.isPlayer ? race.players.indexOf(d.src) : -1, say = (i, t, c) => { ui.who = i; ui.toast(t, c); };
  /** Sacudón según qué tan cerca está cada jugador; devuelve la cercanía del que más lo siente. */
  const quake = (at, range, k) => { let m = 0; for (const e of s.eyes) { const q = Math.max(0, 1 - Math.abs(s.track.delta(e.r.s, at)) / range); if (q > 0) e.chase.kick(q * k); m = Math.max(m, q); } return m; };
  switch (type) {
    case 'count': ui.big(d.n); audio.fx('count'); s.view.setLamps(d.n); break;
    case 'go': ui.big('¡YA!', '#ffe14d'); audio.fx('go'); s.view.setLamps(0); chase.kick(.5); break;
    case 'overtake': ui.place(true); audio.fx('pass'); break; case 'overtaken': ui.place(false); audio.fx('passed'); break;
    case 'meteor': if (quake(d.o.s, 130, .9) > 0) audio.fx('boom'); break;
    case 'boom': if (quake(d.s, 90, .7) > 0) audio.fx('boom'); break;
    case 'chaos': s.chaosOn = true; ui.card(s.track.def.chaos, s.track.def.chaosText, s.track.def.color, 3200); audio.fx('chaos'); audio.hot = true; flash(s.track.def.color, .8); shock(); chase.kick(1); break;
    case 'eventwarn': audio.fx('warn'); break;
    case 'eventstart': { const e = EVENTS[d.id]; audio.fx(d.id === 'surge' ? 'boost' : 'event'); flash(e.color, .55); shock(); chase.kick(.6); break; }
    case 'strike': { const q = quake(d.o.s, 110, d.o.kind === 'beast' ? 1.2 : .6); if (q > 0) { audio.fx(d.o.kind === 'bolt' ? 'lightning' : 'boom'); if (d.o.kind === 'bolt') flash('#fff6c0', .3 * q); } break; }
    case 'mutate': if (pd(d.s) < 500) { ui.toast(d.kind === 'rotor' ? 'Se activaron los rodillos' : 'La pista empieza a ceder', '#ff9a4d'); audio.fx('rumble'); } break;
    case 'collapse': { if (quake(d.h.s, 260, 1) > 0) { audio.fx('rumble'); ui.toast('¡Derrumbe!', '#ff7a3d'); } break; }
    case 'radio': ui.radio(d.from, d.text); audio.fx('radio'); break;
    case 'eliminated': audio.fx('out'); if (!me || s.split) say(-1, `${r.name} queda fuera. Quedan ${d.left}`, '#ff9aa8'); break;
    case 'moment': if (me) { s.moments++; audio.fx('moment'); audio.moment = true; ui.card(r.veh.abilityName, r.veh.abilityText, r.veh.color, 2100, true); flash(r.veh.glow, .28); shock(); chase.kick(.7); chase.moment(); if (prefs.motion >= 1 && !s.split) s.slow = 1; } else if (near > .1) { audio.fx('gravity'); ui.toast(`${r.name}: ${r.veh.abilityName}`, r.veh.color); } break;
    case 'drain': if (me) { audio.fx('hit'); ui.toast(`${d.src.name} te robó energía`, '#7fa8ff'); } else if (d.src.isPlayer) { audio.fx('tier', 3); say(src, 'Energía robada', d.src.veh.color); } break;
    case 'pounceland': if (me || near > .2) { audio.fx('boom'); chase.kick(me ? 1.2 : near); if (me) { shock(); flash('#ffc23d', .6); } } break;
    case 'bolt': if (me || near > .3) { audio.fx('lightning'); flash('#cfd8ff', .5); } break;
    case 'power': if (me) { audio.fx(d.id === 'chaos' ? 'chaosboost' : d.id); ui.toast(POWERS[d.id].name, POWERS[d.id].color); chase.kick(.35); shock(); } else if (near > .2 && d.id !== 'nitro') audio.fx(d.id === 'chaos' ? 'boost' : d.id); break;
    case 'ability': if (me) { audio.fx({ ghost: 'phantom', inferno: 'boom', emp: 'gravity', tempest: 'lightning', leap: 'portal', pounce: 'jump' }[d.id]); chase.kick(.5); shock(); } break;
    case 'hit': case 'shieldbreak': if (me) { chase.kick(1); audio.fx('hit'); flash(type === 'hit' ? '#ff2040' : '#3fd8ff', .45); ui.toast(type === 'hit' ? (d.src ? `Te alcanzó ${d.src.name}` : 'Impacto') : 'Escudo destruido', type === 'hit' ? '#ff6b83' : '#7fe4ff'); } if (src >= 0 && d.src !== r && type === 'hit') { say(src, `Alcanzaste a ${r.name}`, '#ffe14d'); audio.fx('tier', 2); } break;
    default: if (me) playerEvent(type, d, flash, chase, shock, E[0]);
  }
}
function playerEvent(type, d, flash, chase, shock, eye) {
  const s = S, r = d.racer;
  switch (type) {
    case 'wall': if (d.impact > 2.5) { audio.fx('wall', Math.min(1, d.impact / 18)); chase.kick(Math.min(.9, d.impact * .035)); } break;
    case 'bump': audio.fx('wall', .6); chase.kick(.3); break; case 'crash': audio.fx('crash'); chase.kick(1.1); break; case 'smash': audio.fx('smash'); chase.kick(.3); break;
    case 'pickup': audio.fx('pickup'); break; case 'orb': audio.fx('orb'); break; case 'pad': audio.fx('boost'); chase.kick(.3); break; case 'ring': audio.fx('mini'); break;
    case 'combo': if (s.race.state === 'racing') { ui.combo(d); audio.fx('combo', d.mult); } break;
    case 'bank': if (d.clean && d.score < 300 && d.mult < 2) { ui.bank(d); break; } ui.bank(d); if (d.clean) audio.fx('bank', d.mult); if (d.chaos) { s.chaosCombos++; ui.card(`CHAOS COMBO x${d.mult}`, d.chain.join(' + '), '#ff7ade', 1700, true); flash('#ff5fd2', .5); shock(); } break;
    case 'transform': s.morphs++; audio.fx(d.mode === 'glide' ? 'wings' : 'hover'); ui.toast(d.mode === 'glide' ? 'Alas desplegadas' : 'Antigravedad', '#7fe4ff'); break; case 'transformend': audio.fx('unmorph'); break;
    case 'dodge': s.dodges++; ui.toast('¡Esquivado!', '#7dffcf'); audio.fx('near'); break; case 'near': audio.fx('near'); break;
    case 'miniturbo': audio.fx('mini'); chase.kick(.15 * d.tier); break; case 'drifttier': audio.fx('tier', d.tier); break;
    case 'jump': audio.fx('jump'); break; case 'land': audio.fx('land', Math.min(1, d.impact / 18)); chase.kick(Math.min(.9, d.impact * .035)); break; case 'trick': audio.fx('trick'); break;
    case 'trickland': audio.fx('mini'); break; case 'trickfail': ui.toast('Aterrizaje forzoso', '#ff9a8a'); audio.fx('crash'); chase.kick(.7); break;
    case 'fall': audio.fx('fall'); break; case 'respawn': flash('#ffffff', .6); eye.chase.reset(); break; case 'portal': audio.fx('portal'); flash(s.track.def.color, 1); eye.chase.reset(); shock(); ui.toast(r.t.rift > 6 ? '¡Cruzaste a otra realidad!' : '¡Atajo dimensional!', s.track.def.color2); break; case 'warpin': flash('#6ffff0', r.t.moment > 0 ? .12 : .5); eye.chase.back = 6; break;
    case 'flowfull': audio.fx('full'); ui.toast(input.isTouch ? '¡CHAOS listo!' : `¡CHAOS listo! Pulsa ${input.padOf(s.eyes.indexOf(eye)) ? 'Y' : keyOf('ability', s.split ? s.eyes.indexOf(eye) : undefined)}`, '#ffe14d'); break; case 'perfectstart': ui.toast('¡Salida perfecta!', '#ffe14d'); audio.fx('boost'); break;
    case 'lap': { audio.fx('lap'); const best = !s.split && record(d.time); if (s.rec) { const a = s.rec.take(); if (best || !s.ghost) { try { localStorage.setItem(GK(s.world0), JSON.stringify({ a, t: d.time, car: prefs.car })); } catch { /* sin espacio: se corre sin fantasma */ } loadGhost(s); } } $('h-best').textContent = `Vuelta: ${fmtTime(d.time)}${best ? ' (récord)' : ''}`; if (!s.race.chaos || d.lap !== s.race.laps) ui.toast(`Vuelta ${d.lap}`); break; }
    case 'finish': { const lapT = r.laps.at(-1); if (lapT && !s.split && s.race.mode !== 'elim' && s.race.mode !== 'stunt') { const rec = record(lapT); if (s.rec && (rec || !s.ghost)) { try { localStorage.setItem(GK(s.world0), JSON.stringify({ a: s.rec.take(), t: lapT, car: prefs.car })); } catch { /* idem */ } } } audio.moment = false; const win = r.place === 1; ui.big(win ? '1.º' : 'META', '#ffe14d'); audio.fx(win ? 'win' : 'go'); flash('#ffffff', .8); if (s.race.players.every((q) => q.finished)) { s.slow = 1.1; s.ended = 3.2; input.active = false; input.clear(); } break; }
  }
}
function record(t) { if (S?.trying) return false; const id = S ? S.world0 : prefs.world; if (!prefs.best[id] || t < prefs.best[id]) { prefs.best[id] = t; if (S) S.newBest = true; save(); return true; } return false; }

// ---------------------------------------------------------------- bucle principal
let last = 0, clock = 0; const camV = new THREE.Vector3();
function loop(now) {
  requestAnimationFrame(loop); const raw = Math.min(.1, (now - last) / 1000 || .016); last = now;
  if (document.hidden || mode === 'loading' || mode === 'lost') return;
  tick(raw); R.render(clock); if (now > 4000) R.adapt(raw);
}

/** Un ojo es lo que ve un jugador: su carro, su cámara y los efectos de su media pantalla. */
function newEye(r, i = 0) { const c = i ? chase2 : chase; return { r, chase: c, cam: c.cam, boost: 0, flash: 0, fc: new THREE.Color(1, 1, 1), shock: 1, hue: 0, ghost: 0, recover: 0, prev: new THREE.Vector3(), vel: new THREE.Vector3() }; }

/** Sol, lámpara y clima siguen al ojo que se está dibujando; la luz cae según el "abajo" de su pista. */
function aim(s, e, again) {
  const g = e.chase.g, root = s.views.get(e.r).root.position, up = s.track.frame(e.r.s, g).u; s.sun.target.position.copy(root); s.sun.position.copy(root).addScaledVector(up, 34).addScaledVector(g.r, 12).addScaledVector(g.t, -8);
  s.lamp.position.copy(root).addScaledVector(up, 1.1).addScaledVector(g.t, -3.4); s.lamp.intensity = e.boost * 70;
  if (again) { s.lamp.color.set(e.r.veh.thrust); s.world.update(clock, 0, e.cam.position, e.vel); s.fx.ev.placeSun(e.r, e.cam.position); }
}
/** Pase final con los efectos de este ojo. */
function grade(s, e) {
  const u = R.u, p = e.r, v = s.fx.ev, T = s.th.tint, calm = s.intro > 0 || p.finished && !s.rp || e.still;
  u.uSpeed.value = Math.min(1.2, p.speed / 92) * (calm ? 0 : .8) * prefs.motion; u.uBoost.value = calm ? 0 : e.boost * Math.max(.3, prefs.motion); u.uLine.value.set(p.veh.thrust); u.uGhost.value = e.ghost; u.uHue.value = e.hue;
  u.uTint.value.setRGB(T[0] * v.tint.r, T[1] * v.tint.g, T[2] * v.tint.b); u.uExposure.value = s.th.exposure * v.gain * (p.t.moment > 0 ? 1.04 : 1);
  u.uFlash.value.set(e.fc.r, e.fc.g, e.fc.b, e.flash * (prefs.motion < 1 ? .4 : 1)); u.uShock.value.set(.5, .42, e.shock * 1.3, e.shock < 1 ? 1 - e.shock : 0);
}

function tick(raw) {
  const s = S;
  if (mode !== 'race' || !s) { clock += raw; G.uTime.value = clock; garage.update(raw, clock, R.camera); return; }
  if (s.rp) { tickReplay(s, raw); return; }
  if (s.paused) { if (s.photo) photoCam(); return; }
  s.slow = Math.max(0, s.slow - raw); const dt = raw * (s.slow > 0 ? .3 : 1); clock += dt; G.uTime.value = clock; s.time += dt; for (const e of s.eyes) e.recover -= dt;
  const { race } = s, p = race.player, ctl = s.demo ? race.players.map(() => null) : input.read();
  if (s.intro > 0) { s.intro -= dt; if (s.intro < 3 && ctl.some((c) => c?.throttle || c?.drift) && !input.isTouch) s.intro = Math.min(s.intro, .5); if (s.intro <= 0) race.players.forEach((q, i) => audio.startEngine(q.veh, i, s.split ? (i ? .55 : -.55) : 0)); } else {
    const n = Math.max(1, Math.ceil(dt * 90)); if (!s.saved) s.log.frame(dt, n, ctl); for (let i = 0; i < n; i++) race.update(dt / n, ctl);
  }
  present(s, dt);
  if (!s.introDone && s.intro <= .5) { s.introDone = true; ui.hideCard(); for (const e of s.eyes) { e.chase.reset(); e.chase.update(.016, clock, e.r); } }
  if (s.rec) runGhost(s, dt); if (audio.moment && !race.players.some((q) => q.t.moment > 0)) { audio.moment = false; audio.fx('momentend'); }
  race.players.forEach((q, i) => audio.engine(q, dt, i)); if (s.split ? s.ended <= 0 && !s.saved : !p.finished) ui.hud(race, clock);
  if (s.ended > 0) { s.ended -= raw; if (s.ended <= 0) { s.saved = true; s.end = Tape.digest(race); s.res = { place: race.standings().findIndex((q) => q.r === p) + 1, time: p.time }; for (const b of ['r-save', 'rp-save']) { $(b).disabled = false; $(b).textContent = b === 'r-save' ? 'Guardar repetición' : 'Guardar'; } audio.stopEngine(); if (s.split) { R.setSplit(null); s.eyes = [newEye(race.order.find((q) => q.isPlayer))]; chase.reset(); } const pos = finishRace(s); audio.fx(pos <= 3 ? 'win' : 'lose'); audio.play('menu'); } }
}

/** Pinta el estado actual de la carrera: carros, cámaras, mundo, efectos y luz. */
function present(s, dt, look) {
  const { race } = s; for (const r of race.racers) s.views.get(r).sync(r, dt, clock);
  for (const e of s.eyes) {
    const p = e.r, m = p.t.moment > 0 ? 1 : 0; if (look) look(e); else if (s.intro > .5) introCam(s, e); else e.chase.update(dt, clock, p, { cinematic: p.finished });
    camV.copy(e.cam.position).sub(e.prev).divideScalar(Math.max(dt, .001)); if (camV.length() > 260) camV.setScalar(0); e.vel.lerp(camV, .2); e.prev.copy(e.cam.position);
    e.boost = damp(e.boost, p.boosting ? 1 : 0, p.boosting ? 7 : 3.5, dt); e.ghost = damp(e.ghost, p.t.phantom > 0 ? (m ? .3 : 1) : 0, 6, dt); e.hue = damp(e.hue, p.t.rift > 0 && !p.finished ? 1 : 0, 3, dt); e.flash = damp(e.flash, 0, 5, dt); e.shock += dt * 1.6;
  }
  const [a, b] = s.eyes, cam = a.cam.position; s.world.update(clock, dt, cam, a.vel); s.view.update(clock, race); s.fx.update(dt, clock, cam, b?.cam.position); if (s.world.crater) s.fx.erupt(s.world.crater, dt, race.chaos);
  s.chaos = damp(s.chaos, race.chaos ? 1 : 0, 1.1, dt); s.chaosLit = damp(s.chaosLit || 0, s.eyes.some((e) => e.r.t.moment > 0) ? 1 : 0, 4, dt); G.uChaos.value = Math.max(s.chaos, s.chaosLit);
  R.bloom.strength = s.th.bloom[0] * (1 + Math.max(...s.eyes.map((e) => e.boost)) * .25 + s.chaos * .2);
  if (!R.split) { aim(s, a); grade(s, a); }
}

// ---------------------------------------------------------------- repetición
const CAMNAMES = ['Director', 'Persecución', 'Libre', 'Capó'], LEAD = 2.2, TAIL = 2.4;
function openReplay() {
  const s = S; if (!s?.saved || !s.log.frames.length) return; const veh = s.race.racers.map((r) => r.veh);
  s.rp ||= { pl: new ReplayPlayer(s.log, () => { const race = new Race(s.opts); race.racers.forEach((r, i) => { r.veh = veh[i]; }); race.on(onEvent); return race; }), pose: [] };
  Object.assign(s.rp, { rate: 1, paused: false, cam: 0, who: s.race.racers.indexOf(s.race.player), sum: false, bg: false, goal: null, acc: 0 }); s.rec = null; if (s.gv) s.gv.root.visible = false; s.slow = 0; s.intro = 0;
  ui.startDuo({ players: [] }); R.setSplit(null);
  ui.startReplay(s.log, { mark: (m) => { s.rp.sum = false; seek(m.t - LEAD); }, speed: (v) => { s.rp.rate = v; } }); rewind(s); ui.show('replay'); audio.play(s.song); $('rp-play').blur();
}
/** Vuelve a la parrilla y conecta carros y efectos a la carrera nueva. */
function rewind(s) {
  s.rp.pl.restart(); const old = s.race, race = s.race = s.rp.pl.race; s.views = new Map(race.racers.map((r, i) => [r, s.views.get(old.racers[i])])); s.fx.rebind(race, s.views); s.rp.acc = 0; s.rp.pose = []; s.chaos = 0; audio.hot = false; audio.moment = false; watch(s, s.rp.who);
}
function watch(s, i) { const n = s.race.racers.length; s.rp.who = (i + n) % n; const r = s.race.racers[s.rp.who]; s.eyes = [newEye(r)]; chase.reset(); chase.up.copy(s.track.frame(r.s, chase.g).u); s.lamp.color.set(r.veh.thrust); audio.stopEngine(); }
/** Ir a un instante. Hacia atrás se vuelve a simular desde el inicio; se hace por partes para no congelar la pantalla. */
function seek(t) { const s = S, q = s?.rp; if (!q) return; t = clamp(t, 0, q.pl.length - .05); if (t < q.pl.t) rewind(s); q.goal = t; }
function skip() { const q = S.rp, L = S.log.marks; if (!q.sum) return; const m = L[q.at]; if (!m) { q.sum = false; q.paused = true; return; } const from = Math.max(0, m.t - LEAD); if (from > q.pl.t || from < q.pl.t - LEAD - TAIL) seek(from); }
function closeReplay() { const s = S; if (!s?.rp) return; if (s.tape) { if (mode === 'loading') return; mode = 'loading'; audio.stopEngine(); ui.fade(true).then(() => { endSession(); toMenu('tapes'); ui.fade(false); }); return; } Object.assign(s.rp, { bg: true, paused: false, rate: 1, cam: 0, sum: false }); chase.mode = 0; audio.stopEngine(); audio.moment = false; ui.show('results'); audio.play('menu'); }
function replayKey(e) {
  const q = S?.rp; if (!q) return; const go = { Space: () => $('rp-play').click(), ArrowLeft: () => { q.sum = false; seek(q.pl.t - 5); }, ArrowRight: () => { q.sum = false; seek(q.pl.t + 5); }, KeyC: () => $('rp-cam').click(), KeyA: () => watch(S, q.who - 1), KeyD: () => watch(S, q.who + 1) }[e.code]; if (go) { e.preventDefault(); go(); }
}
function wireReplay() {
  const on = (id, f) => $(id).addEventListener('click', () => { if (S?.rp) f(S.rp); }), bar = $('rp-seek'); $('r-replay').addEventListener('click', openReplay);
  on('rp-play', (q) => { if (q.pl.done) { q.paused = false; seek(0); } else q.paused = !q.paused; if (q.paused) audio.stopEngine(); }); on('rp-exit', closeReplay); on('rp-prev', (q) => watch(S, q.who - 1)); on('rp-next', (q) => watch(S, q.who + 1));
  on('rp-cam', (q) => { q.cam = (q.cam + 1) % CAMNAMES.length; chase.mode = q.cam === 3 ? 2 : 0; chase.reset(); Object.assign(shot, { yaw: .6, pitch: .22, dist: 8 }); });
  on('rp-sum', (q) => { q.sum = !q.sum && S.log.marks.length > 0; q.at = 0; q.paused = false; skip(); });
  bar.addEventListener('input', () => { ui.dragging = true; }); bar.addEventListener('change', () => { ui.dragging = false; if (S?.rp) { S.rp.sum = false; seek(+bar.value); } bar.blur(); });
}
/** En la repetición no hay avisos ni récords: solo imagen y sonido. */
function replayEvent(type, d) {
  const s = S, e = s.eyes[0], me = d.racer === e.r; if (s.rp.bg) return;
  const at = { strike: d.o?.s, meteor: d.o?.s, boom: d.s, collapse: d.h?.s }[type]; if (at !== undefined) { const q = 1 - Math.abs(s.track.delta(e.r.s, at)) / 110; if (q > 0) { audio.fx('boom'); e.chase.kick(q * .6); } }
  if (type === 'go') audio.fx('go'); if (type === 'chaos') audio.hot = true; if (!me) return;
  const f = { wall: 'wall', crash: 'crash', smash: 'smash', pad: 'boost', jump: 'jump', trick: 'trick', portal: 'portal', miniturbo: 'mini', land: 'land', transform: 'wings', hit: 'hit', moment: 'moment', finish: 'win', fall: 'fall' }[type]; if (f && (type !== 'wall' || d.impact > 2.5)) audio.fx(f, type === 'wall' || type === 'land' ? Math.min(1, d.impact / 18) : undefined);
  if (type === 'portal' || type === 'respawn') e.chase.reset(); if (type === 'moment') { e.flash = .28; e.fc.set(e.r.veh.glow); e.shock = 0; } if (type === 'crash' || type === 'hit') e.chase.kick(.6);
}
const POSE = ['s', 'x', 'h', 'yaw'];
function tickReplay(s, raw) {
  const q = s.rp, pl = q.pl;
  if (q.goal !== null) {
    const t0 = performance.now(); s.seeking = true; while (pl.t < q.goal && !pl.done && performance.now() - t0 < 40) pl.frame(); s.seeking = false;
    if (pl.t < q.goal && !pl.done) { ui.replay(pl.t, pl.length, s.eyes[0].r.name, 'Buscando el momento', { paused: q.paused, cam: CAMNAMES[q.cam], sum: q.sum }); return; }
    q.goal = null; q.acc = 0; q.pose = []; s.fx.clear(); watch(s, q.who); s.chaos = s.race.chaos ? 1 : 0; audio.hot = s.race.chaos;
  }
  const dt = q.paused || pl.done ? 0 : raw * q.rate, { race } = s; clock += dt; G.uTime.value = clock; q.acc += dt;
  while (!pl.done && q.acc >= pl.nextDt) { q.acc -= pl.nextDt; q.pose = race.racers.map((r) => POSE.map((k) => r[k]).concat(r.trick, r.trick?.t)); pl.frame(); }
  // Entre dos pasos grabados se interpola: así la cámara lenta sale fluida
  const k = pl.done ? 1 : clamp(q.acc / pl.nextDt, 0, 1), now = race.racers.map((r) => POSE.map((n) => r[n]).concat(r.trick?.t));
  race.racers.forEach((r, i) => { const a = q.pose[i]; if (!a) return; const ds = s.track.delta(a[0], r.s); if (Math.abs(ds) > 8 || r.falling) return; r.s = s.track.wrap(a[0] + ds * k); for (let j = 1; j < 4; j++) r[POSE[j]] = a[j] + (r[POSE[j]] - a[j]) * k; if (r.trick && r.trick === a[4]) r.trick.t = a[5] + (r.trick.t - a[5]) * k; });
  const e = s.eyes[0], cam = q.bg ? 0 : q.cam; e.still = cam === 0 || cam === 2 || q.paused; present(s, dt, () => { if (cam === 2) photoCam(e.r); else chase.update(dt, clock, e.r, { cinematic: cam === 0 }); });
  race.racers.forEach((r, i) => { POSE.forEach((n, j) => { r[n] = now[i][j]; }); if (r.trick) r.trick.t = now[i][4]; });
  if (q.bg) { if (pl.done) rewind(s); return; }
  if (dt > 0) { audio.startEngine(e.r.veh); audio.engine(e.r, dt); } audio.moment = !q.paused && e.r.t.moment > 0;
  const L = s.log.marks, m = L.find((x) => pl.t > x.t - LEAD && pl.t < x.t + TAIL); if (q.sum && L[q.at] && pl.t > L[q.at].t + TAIL) { q.at++; skip(); }
  if (pl.done && !q.paused) { q.paused = true; q.sum = false; audio.stopEngine(); }
  ui.replay(pl.t, pl.length, e.r.name, m?.label || '', { paused: q.paused, cam: CAMNAMES[q.cam], sum: q.sum });
}

/** Cobra la carrera: créditos, logros y, si hay copa, la tabla. */
function finishRace(s) {
  const { race } = s, p = race.player, g = prefs.prog, st = race.standings(), place = st.findIndex((q) => q.r === p) + 1, rivals = race.racers.length > 1;
  if (race.players.length > 1) return ui.results(race, false, {});
  if (s.trying) { ui.results(race, false, {}); $('r-sub').textContent = 'Vuelta de prueba'; $('r-pay').textContent = 'Las pruebas no suman créditos ni marcas.'; $('r-next').hidden = true; return 1; }
  const info = addRace(g, { scale: s.track.def.custom ? Math.min(1, (p.total || 0) / 2700) : undefined, mode: race.mode, place: rivals ? place : 0, drift: p.stats.drift, tricks: p.stats.tricks, moments: s.moments, dodges: s.dodges, morphs: s.morphs, bestCombo: p.combo.best, chaosCombos: s.chaosCombos, score: p.combo.total, record: s.newBest });
  if (racingCup && prefs.cup) {
    const c = cupDef(), run = prefs.cup, table = tally(run.points, st); run.i++; const done = run.i >= c.races.length, cp = table.findIndex(([n]) => n === 'TÚ') + 1;
    info.cup = { name: c.name, i: run.i, done, table, place: cp }; if (done) { const e = addCup(g, c, cp); info.credits += e.credits; info.car = e.car; info.ach.push(...e.ach); prefs.cup = null; }
  }
  save(); const pos = ui.results(race, s.newBest, info); return info.cup?.done ? info.cup.place : pos;
}

const iv = new THREE.Vector3(), it = new THREE.Vector3();
function introCam(s, eye) { const k = 1 - (s.intro - .5) / 2.9, e = k * k * (3 - 2 * k), tr = s.track, cam = eye.cam; tr.point(120 - 122 * e, 9 * Math.cos(e * 3), 26 - 21.5 * e, iv); tr.point(20 - 45 * e, 0, 2, it); cam.position.copy(iv); cam.up.copy(tr.frame(0, chase.g).u); cam.lookAt(it); const fv = cam.aspect > 2.5 ? 40 : 58; if (cam.fov !== fv) { cam.fov = fv; cam.updateProjectionMatrix(); } }

// Gancho para las pruebas automáticas (tests/browser.mjs)
window.VC = { prefs, start, tick, get S() { return S; }, get R() { return R; }, get mode() { return mode; }, get garage() { return garage; }, toMenu, get chase() { return chase; }, THREE, render: () => R.render(clock), seek, get editor() { return editor; }, get mine() { return mine; }, Maker, Tape, listTapes, getTape, putTape, importTape };
boot();
