// Teclas: qué acción dispara cada una. Sin DOM: se prueba en Node.
export const ACTIONS = [['up', 'Acelerar'], ['down', 'Frenar y reversa'], ['left', 'Girar a la izquierda'], ['right', 'Girar a la derecha'], ['drift', 'Derrapar y acrobacias'], ['turbo', 'Turbo'], ['power', 'Usar poder'], ['ability', 'Chaos Moment'], ['transform', 'Transformar'], ['camera', 'Cambiar cámara'], ['recover', 'Recuperar vehículo'], ['pause', 'Pausa']];
export const HOLD = new Set(['up', 'down', 'left', 'right', 'drift', 'turbo']);
/** Quien juega solo tiene dos teclas por acción. Dos jugadores comparten teclado: una por acción. */
export const DEFAULTS = {
  solo: { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], drift: ['Space', null], turbo: ['ShiftLeft', 'ShiftRight'], power: ['KeyE', null], ability: ['KeyQ', null], transform: ['KeyF', null], camera: ['KeyC', null], recover: ['KeyR', null], pause: ['Escape', 'KeyP'] },
  p1: { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], drift: ['Space'], turbo: ['ShiftLeft'], power: ['KeyE'], ability: ['KeyQ'], transform: ['KeyF'], camera: ['KeyC'], recover: ['KeyR'] },
  p2: { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], drift: ['KeyK'], turbo: ['KeyL'], power: ['KeyO'], ability: ['KeyI'], transform: ['KeyP'], camera: ['KeyU'], recover: ['KeyJ'] },
};
const copy = (o) => JSON.parse(JSON.stringify(o)), label = (a) => ACTIONS.find((q) => q[0] === a)[1];
/** Ámbitos que comparten teclado: ahí una tecla no puede servir para dos cosas. */
const mates = (scope) => (scope === 'solo' ? ['solo'] : ['p1', 'p2']);

/** Por qué no se puede usar una tecla, o null si sirve. */
export function blocked(code) {
  if (typeof code !== 'string' || !/^[A-Z][A-Za-z0-9]{1,24}$/.test(code) || code === 'Unidentified') return 'Esa tecla no se reconoce. Prueba con otra.';
  if (code === 'Escape') return 'Esc siempre pausa.';
  if (/^(Control|Alt|Meta|OS)/.test(code)) return 'Ctrl, Alt y Windows activan atajos del navegador y podrían cerrar el juego. Prueba con otra.';
  if (/^(F\d+|Tab|CapsLock|NumLock|ScrollLock|ContextMenu|PrintScreen|Pause|Browser.*|Audio.*|Media.*|Launch.*)$/.test(code)) return 'Esa tecla la usa el navegador. Prueba con otra.';
  return null;
}

/** Recupera lo guardado. Un grupo dañado, repetido o incompleto vuelve a las teclas de siempre. */
export function normalizeKeys(o) {
  const out = copy(DEFAULTS); if (!o || typeof o !== 'object') return out;
  for (const group of [['solo'], ['p1', 'p2']]) {
    const seen = new Set(), g = {}; let ok = true;
    for (const sc of group) { g[sc] = {}; for (const a in DEFAULTS[sc]) { const src = o[sc]?.[a], L = g[sc][a] = DEFAULTS[sc][a].map((d, i) => (d === 'Escape' ? d : src?.[i] ?? null)); for (const c of L) if (c && c !== 'Escape') { if (blocked(c) || seen.has(c)) ok = false; seen.add(c); } if (!L.some(Boolean)) ok = false; } }
    if (ok) Object.assign(out, g);
  }
  return out;
}

/** Asigna una tecla. Si ya servía para otra cosa, las dos se intercambian: nunca queda una acción sin tecla. */
export function bind(keys, scope, action, slot, code) {
  const no = blocked(code); if (no) return { ok: false, keys, msg: no }; const n = copy(keys), old = n[scope][action][slot]; if (old === 'Escape') return { ok: false, keys, msg: 'Esc siempre pausa.' }; if (old === code) return { ok: true, keys, msg: '' };
  for (const sc of mates(scope)) for (const a in n[sc]) {
    const i = n[sc][a].indexOf(code); if (i < 0) continue; const mine = sc === scope && a === action, who = sc !== scope ? ` del jugador ${sc.slice(1)}` : '';
    if (!mine && !old && n[sc][a].filter(Boolean).length < 2) return { ok: false, keys, msg: `Esa tecla es la única de "${label(a)}"${who}. Cambia primero esa.` };
    n[sc][a][i] = old; n[scope][action][slot] = code; return { ok: true, keys: n, msg: mine ? '' : old ? `Se intercambió con "${label(a)}"${who}.` : `Ya no sirve para "${label(a)}"${who}.` };
  }
  n[scope][action][slot] = code; return { ok: true, keys: n, msg: '' };
}
export const reset = (keys, scope) => { const n = copy(keys); for (const s of mates(scope)) n[s] = copy(DEFAULTS[s]); return n; };

/** Tabla código → [jugador, acción] para cada forma de jugar. */
export function compile(keys) { const t = (L) => { const m = { Escape: [0, 'pause'] }; L.forEach(([sc, i]) => { for (const a in keys[sc]) for (const c of keys[sc][a]) if (c) m[c] = [i, a]; }); return m; }; return { solo: t([['solo', 0]]), duo: t([['p1', 0], ['p2', 1]]) }; }

const NAMES = { Space: 'Espacio', ShiftLeft: 'Shift', ShiftRight: 'Shift der.', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc', Enter: 'Enter', Backspace: 'Retroceso', Delete: 'Supr', Insert: 'Insert', Home: 'Inicio', End: 'Fin', PageUp: 'Re Pág', PageDown: 'Av Pág', Comma: ',', Period: '.', Semicolon: ';', Quote: "'", Slash: '/', Backslash: '\\', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backquote: '`', IntlBackslash: '<', NumpadEnter: 'Enter num.', NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .' };
/** Nombre legible. `real` trae lo que imprime el teclado de la persona (la Ñ, por ejemplo). */
export function keyName(code, real = {}) { if (!code) return ''; if (NAMES[code]?.length > 1 || /^(Arrow|Numpad)/.test(code)) return NAMES[code] || code.replace('Numpad', 'Num '); const r = real[code]; return typeof r === 'string' && r.trim().length === 1 ? r.toUpperCase() : NAMES[code] || code.replace(/^(Key|Digit)/, ''); }
