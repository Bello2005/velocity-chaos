// Pistas hechas por el jugador: formato, revisión, arreglo automático y códigos para compartir. No toca el DOM.
// Un diseño guarda puntos de control [x, altura, z, tipo] en unidades de editor y piezas ancladas a esos puntos.
import { WORLDS } from './worlds.js';
import { Track, SCALE } from '../track/track.js';
import { rng, clamp } from '../core/util.js';

export const LIMIT = 330, MAXH = 90, MAXP = 40, MAXQ = 80;       // tamaño del tablero, altura y cantidades
const CENTER = { tokyo: [260, 28], volcano: [-182, 93], sky: [305, 88], jungle: [-18, 0], void: [185, 67] }; // donde cada mundo espera su pista
const BASE = { tokyo: 24, volcano: 16, sky: 60, jungle: 12, void: 0 };
export const KINDS = [['', 'Normal'], ['loop', 'Rizo'], ['twist', 'Tirabuzón']];
export const WIDTHS = [[10.5, 'Angosta'], [12.5, 'Normal'], [15, 'Ancha']];
export const DARES = [[0, 'Pocos'], [1, 'Normal'], [2, 'Muchos']];
export const PIECES = {
  gap: ['Vacío', '#22e0ff'], ramp: ['Rampa', '#ffe14d'], pad: ['Acelerador', '#ffb021'], items: ['Poderes', '#ff4fd0'], portal: ['Portal', '#24fff0'],
  crate: ['Cajas', '#d9a066'], slider: ['Muro móvil', '#ff7a3d'], laser: ['Láser', '#ff3f6e'], meteor: ['Meteoro', '#ff5a1f'], rotor: ['Rodillo', '#c86bff'],
  collapse: ['Derrumbe', '#ff9aa8'], tunnel: ['Túnel', '#8fa3ff'], open: ['Sin baranda', '#ffffff'],
};
const NAMES = ['La Marimba', 'Doble Atrato', 'El Borojó', 'Rayo de Quibdó', 'La Culebra', 'Manglar 3000', 'Vuelta al Baudó', 'Tambor y Trueno', 'El Garabato', 'Cola de Jaguar', 'Aguacero Turbo', 'La Ñapa'];
export const niceName = (R = Math.random) => NAMES[Math.floor(R() * NAMES.length)];
const newId = () => 'mia-' + Math.random().toString(36).slice(2, 9);
export const clone = (d) => JSON.parse(JSON.stringify(d));

/** Convierte cualquier dato (guardado viejo, código pegado) en un diseño seguro, o null si no se puede. */
export function sanitize(o) {
  if (!o || typeof o !== 'object' || !Array.isArray(o.p)) return null;
  const n = (v, a, b, f = 0) => (Number.isFinite(+v) ? clamp(+v, a, b) : f), r1 = (v) => Math.round(v * 10) / 10;
  const p = o.p.slice(0, MAXP).filter(Array.isArray).map((q) => [r1(n(q[0], -LIMIT, LIMIT)), r1(n(q[1], 0, MAXH)), r1(n(q[2], -LIMIT, LIMIT)), ['loop', 'twist'].includes(q[3]) ? q[3] : '']);
  if (p.length < 4) return null;
  const q = Array.isArray(o.q) ? o.q.slice(0, MAXQ).filter((e) => e && Object.hasOwn(PIECES, e.k)).map((e) => ({ k: e.k, i: Math.floor(n(e.i, 0, p.length - 1)), f: Math.round(n(e.f, 0, .999) * 1000) / 1000, x: Math.round(n(e.x, -1, 1) * 100) / 100 })) : null;
  return { id: /^mia-[a-z0-9]{1,12}$/.test(o.id) ? o.id : newId(), name: String(o.name ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, 24) || 'Mi pista', w: Object.hasOwn(BASE, o.w) ? o.w : 'tokyo', seed: Math.floor(n(o.seed, 1, 999999, 1)), wide: WIDTHS.some((v) => v[0] === +o.wide) ? +o.wide : 12.5, dare: DARES.some((v) => v[0] === +o.dare) ? +o.dare : 1, p, q };
}

// ---- códigos: el diseño entero cabe en un texto que se pega en un chat
const PRE = 'VC1.';
export function encode(d) {
  const ks = Object.keys(PIECES), a = [d.name, d.w, d.seed, d.wide, d.dare, d.p.map((q) => [Math.round(q[0]), Math.round(q[1]), Math.round(q[2]), KINDS.findIndex((k) => k[0] === q[3])]), d.q ? d.q.map((e) => [ks.indexOf(e.k), e.i, Math.round(e.f * 1000), Math.round(e.x * 100)]) : 0];
  const by = new TextEncoder().encode(JSON.stringify(a)); let s = ''; for (const b of by) s += String.fromCharCode(b); return PRE + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decode(text) {
  try {
    const m = String(text).replace(/\s+/g, '').match(/VC1\.([A-Za-z0-9_-]{20,12000})/); if (!m) return null;
    const s = atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), a = JSON.parse(new TextDecoder().decode(Uint8Array.from(s, (c) => c.charCodeAt(0)))), ks = Object.keys(PIECES);
    return sanitize({ name: a[0], w: a[1], seed: a[2], wide: a[3], dare: a[4], p: a[5].map((q) => [q[0], q[1], q[2], KINDS[q[3]]?.[0]]), q: a[6] ? a[6].map((e) => ({ k: ks[e[0]], i: e[1], f: e[2] / 1000, x: e[3] / 100 })) : null });
  } catch { return null; }
}

// ---- del diseño a la pista
const dirAt = (p, i) => { const n = p.length, a = p[(i + n - 1) % n], b = p[(i + 1) % n], x = b[0] - a[0], z = b[2] - a[2], l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
export function toDef(d) {
  const b = WORLDS.find((w) => w.id === d.w), [cx, cz] = CENTER[d.w], y0 = BASE[d.w], pts = [], D = d.dare, mul = [.5, 1, 1.7][D];
  d.p.forEach(([x, y, z, k], i) => {
    const X = x + cx, Y = y + y0, Z = z + cz, [dx, dz] = dirAt(d.p, i), put = (along, side, o = {}) => pts.push([X + dx * along - dz * side, Y, Z + dz * along + dx * side, o]);
    if (k === 'loop') { put(-62, -12); pts.push({ loop: 38, shift: 31, dir: [dx, dz], mark: i }); put(80, 12); } else if (k === 'twist') { put(-105, 0, { roll: 0 }); put(0, 0, { roll: .5, mark: i }); put(105, 0, { roll: 1 }); } else put(0, 0, { mark: i });
  });
  return { ...b, id: d.id, theme: d.w, name: d.name.toUpperCase(), short: d.name, tag: `Tu pista en ${b.short}`, seed: d.seed, width: d.wide, points: pts, custom: true, pieces: d.q,
    gaps: [1, 2, 3][D], gapLen: Math.min(b.gapLen, 42), open: b.open * [0, 1, 1.4][D], obstacles: Object.fromEntries(Object.entries(b.obstacles).map(([q, v]) => [q, Math.round(v * mul)])) };
}
export const build = (d) => new Track(toDef(d));
/** Pasa de metros de pista a unidades del editor. */
export const toBoard = (d, x, z) => [x / SCALE - CENTER[d.w][0], z / SCALE - CENTER[d.w][1]];

/** Punto de control más cercano a la distancia s. */
function markNear(tr, s) { let b = 0, m = 1e9; tr.marks.forEach((q, i) => { const v = Math.abs(tr.delta(q, s)); if (v < m) { m = v; b = i; } }); return b; }
/** Anclaje de una distancia s: tramo entre dos puntos y fracción. */
export function anchor(tr, s) {
  const M = tr.marks, n = M.length; for (let i = 0; i < n; i++) { const a = M[i], len = tr.wrap(M[(i + 1) % n] - a) || tr.length, o = tr.wrap(s - a); if (o < len) return { i, f: Math.min(.999, o / len) }; } return { i: 0, f: 0 };
}

/** Todo lo que impide correr una pista, de más a menos urgente. Lista vacía: lista para la carrera. */
export function problems(tr) {
  const out = [], { N, ds, def: { width: w } } = tr, L = tr.length, P = tr.pos, add = (k, s, text, o) => out.push({ k, s, i: markNear(tr, s), text, ...o });
  if (L < 1000) add('short', 0, `Muy corta: ${L.toFixed(0)} m. Necesita al menos 1.000 m.`); if (L > 6500) add('long', 0, `Muy larga: ${(L / 1000).toFixed(1)} km. El máximo es 6,5 km.`);
  let km = 0, ks = 0, sm = 0, ss = 0, dm = 1, dd = 0; const dot = (A, i, j) => A[i * 3] * A[j * 3] + A[i * 3 + 1] * A[j * 3 + 1] + A[i * 3 + 2] * A[j * 3 + 2];
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N, k = Math.abs(tr.k[i]), y = tr.loop[i] ? 0 : Math.abs(tr.tan[i * 3 + 1]), t = tr.loop[i] ? 1 : Math.min(dot(tr.tan, i, j) + .008, dot(tr.up, i, j)); if (k > km) { km = k; ks = i; } if (y > sm) { sm = y; ss = i; } if (t < dm) { dm = t; dd = i; }
  }
  if (km > .026 || km * w > .36) add('tight', ks * ds, 'Curva muy cerrada: separa estos puntos.'); if (dm < .978) add('tight', dd * ds, 'La pista se quiebra aquí: suaviza la curva.');
  if (sm > .36) add('steep', ss * ds, 'Subida muy empinada: baja este punto o aléjalo del vecino.');
  const near = 2 * w + 5, st = Math.max(1, Math.round(10 / ds)); let hit = null;
  for (let i = 0; i < N; i += st) for (let j = i + st; j < N; j += st) {
    const a = Math.min((j - i) * ds, L - (j - i) * ds); if (a < 95 || (a < 420 && (tr.loop[i] || tr.loop[j]))) continue;
    const y = Math.abs(P[i * 3 + 1] - P[j * 3 + 1]); if (y > 12) continue; const x = P[i * 3] - P[j * 3], z = P[i * 3 + 2] - P[j * 3 + 2], q = x * x + z * z; if (q < near * near && (!hit || q < hit.q)) hit = { q, a: i * ds, b: j * ds };
  }
  if (hit) add('cross', hit.a, 'La pista se choca consigo misma: sube uno de los dos tramos.', { s2: hit.b, j: markNear(tr, hit.b) });
  if (startBend(tr, 0) > .006) add('start', 0, 'La salida necesita una recta.');
  return out;
}
function startBend(tr, s0) { let m = 0; for (let s = -70; s <= 125; s += 6) { const i = tr.idx(s0 + s); m = Math.max(m, tr.loop[i] || tr.twist[i] ? 1 : Math.abs(tr.k[i])); } return m; }

// ---- operaciones sobre el diseño (todas devuelven uno nuevo y conservan las piezas en su sitio)
export function insertPoint(d, i, f, pt) {
  d = clone(d); d.p.splice(i + 1, 0, pt); if (d.q) for (const e of d.q) { if (e.i > i) e.i++; else if (e.i === i) { if (e.f < f) e.f = e.f / f; else { e.i++; e.f = (e.f - f) / (1 - f || 1); } e.f = Math.min(.999, e.f); } } return d;
}
export function removePoint(d, i) {
  if (d.p.length <= 4) return d; const n = d.p.length; d = clone(d); d.p.splice(i, 1); const prev = (i + n - 1) % n;
  if (d.q) for (const e of d.q) { if (e.i === i) { e.i = prev; e.f = .5 + e.f / 2; } else if (e.i === prev) e.f /= 2; if (e.i > i) e.i--; e.f = Math.min(.999, e.f); } return d;
}
export function setStart(d, k) { const n = d.p.length; d = clone(d); d.p = [...d.p.slice(k), ...d.p.slice(0, k)]; if (d.q) for (const e of d.q) e.i = (e.i - k + n) % n; return d; }
export function reverse(d) { const n = d.p.length; d = clone(d); d.p = [d.p[0], ...d.p.slice(1).reverse()]; if (d.q) for (const e of d.q) { e.i = n - 1 - e.i; e.f = Math.min(.999, 1 - e.f); e.x = -e.x; } return d; }

const bound = (d) => { let m = 0; for (const q of d.p) m = Math.max(m, Math.abs(q[0]), Math.abs(q[2])); if (m > LIMIT) for (const q of d.p) { q[0] *= LIMIT / m; q[2] *= LIMIT / m; } for (const q of d.p) q[1] = clamp(q[1], 0, MAXH); return d; };
function scale(d, k) { let x = 0, z = 0; for (const q of d.p) { x += q[0] / d.p.length; z += q[2] / d.p.length; } for (const q of d.p) { q[0] = x + (q[0] - x) * k; q[2] = z + (q[2] - z) * k; } const bb = [0, 2].map((a) => { const v = d.p.map((q) => q[a]); return (Math.min(...v) + Math.max(...v)) / 2; }); for (const q of d.p) { q[0] -= bb[0]; q[2] -= bb[1]; } }

/** Arregla un diseño con cambios pequeños repetidos hasta que se pueda correr. Devuelve { d, ok, steps }. */
export function fix(src, max = 110) {
  let d = bound(clone(src));
  for (let n = 0; n < max; n++) {
    const tr = build(d), e = problems(tr)[0]; if (!e) return { d: sanitize(d), ok: true, steps: n };
    const p = d.p, N = p.length, at = (i) => p[(i + N) % N], i = e.i, a = at(i - 1), b = at(i + 1), c = p[i], gap = (u, v) => Math.hypot(u[0] - v[0], u[2] - v[2]);
    if (e.k === 'short') scale(d, 1350 / tr.length); else if (e.k === 'long') scale(d, 6000 / tr.length);
    else if (e.k === 'tight') {
      const sp = [i, i - 1, i + 1].map((q) => (q + N) % N).find((q) => p[q][3]);
      if (sp !== undefined && n < 40) { // un rizo o tirabuzón pide recta: se alinean sus vecinos
        const [dx, dz] = dirAt(p, sp), o = p[sp], L = o[3] === 'loop' ? 165 : 185; for (const [q, s] of [[at(sp - 1), -1], [at(sp + 1), 1]]) { q[0] += (o[0] + dx * L * s - q[0]) * .4; q[2] += (o[2] + dz * L * s - q[2]) * .4; q[1] += (o[1] - q[1]) * .4; }
      } else if (sp !== undefined) p[sp][3] = '';
      else if (N > 5 && Math.min(gap(a, c), gap(c, b)) < 62) d = removePoint(d, i); else { for (const [q, l, r, k] of [[c, a, b, .3], [a, at(i - 2), c, .12], [b, c, at(i + 2), .12]]) for (const m of [0, 1, 2]) q[m] += ((l[m] + r[m]) / 2 - q[m]) * k; if (n % 12 === 11 && N > 5) d = removePoint(d, i); else if (n % 5 === 4 && tr.length < 2600) scale(d, 1.12); }
    } else if (e.k === 'steep') { c[1] += ((a[1] + b[1]) / 2 - c[1]) * .4; for (const q of [a, b]) q[1] += (c[1] - q[1]) * .3; }
    else if (e.k === 'cross') {
      const y = (s) => tr.pos[tr.idx(s) * 3 + 1], up = y(e.s) > y(e.s2) + .5 ? e.s : e.s2, dn = up === e.s ? e.s2 : e.s, seg = anchor(tr, up), lo = anchor(tr, dn), far = Math.abs(tr.delta(up, dn)) < 260;
      if (far) { const q = p[markNear(tr, up)], r = p[markNear(tr, dn)], l = gap(q, r) || 1; if (q === r || l < 30) d = N > 5 ? removePoint(d, markNear(tr, up)) : d; else { const k = 9 / l; const [ux, uz] = [(q[0] - r[0]) * k, (q[2] - r[2]) * k]; q[0] += ux; q[2] += uz; r[0] -= ux; r[2] -= uz; } } else {
        for (const q of [seg.i, seg.i + 1]) { const v = at(q); v[1] += v[1] > MAXH - 8 ? 0 : 6; } for (const q of [seg.i - 1, seg.i + 2]) at(q)[1] += 2; for (const q of [lo.i, lo.i + 1]) { const v = at(q); if (v !== at(seg.i) && v !== at(seg.i + 1)) v[1] = Math.max(0, v[1] - 4); }
      }
    } else if (e.k === 'start') {
      let best = 0, bm = 9; for (let s = 0; s < tr.length; s += 10) { const m = startBend(tr, s); if (m < bm) { bm = m; best = s; } }
      const M = markNear(tr, best), an = anchor(tr, best);
      if (bm < .0055) { if (Math.abs(tr.delta(tr.marks[M], best)) < 45 && startBend(tr, tr.marks[M]) < .0058) d = setStart(d, M); else if (N < MAXP) { const P = tr.pos, q = tr.idx(best), [x, z] = toBoard(d, P[q * 3], P[q * 3 + 2]); d = setStart(insertPoint(d, an.i, an.f, [x, P[q * 3 + 1] - BASE[d.w], z, '']), (an.i + 1) % (N + 1)); } else d = setStart(d, M); }
      else { // no hay ninguna recta: se estira la mejor candidata alineando sus vecinos
        const [dx, dz] = dirAt(d.p, M), o = d.p[M]; for (const [q, s] of [[at(M - 1), -1], [at(M + 1), 1]]) { q[0] += (o[0] + dx * 95 * s - q[0]) * .5; q[2] += (o[2] + dz * 95 * s - q[2]) * .5; } if (o[3]) o[3] = ''; if (n % 6 === 5 && tr.length < 3500) scale(d, 1.12);
      }
    }
    if (n > 70) { const s = d.p.find((q) => q[3]); if (s) s[3] = ''; } bound(d);
  }
  return { d: sanitize(d), ok: !problems(build(d)).length, steps: max };
}

/** Trazo libre [[x,z],...] cerrado y suavizado. Null si es solo un garabato diminuto. */
export function fromStroke(d, pts) {
  const res = (P, n) => { const L = [0]; for (let i = 1; i <= P.length; i++) { const a = P[i - 1], b = P[i % P.length]; L.push(L[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); } const T = L.at(-1), o = []; for (let k = 0, i = 0; k < n; k++) { const s = (k / n) * T; while (L[i + 1] < s) i++; const f = (s - L[i]) / (L[i + 1] - L[i] || 1), a = P[i], b = P[(i + 1) % P.length]; o.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); } return [o, T]; };
  if (pts.length < 8) return null; let [q, T] = res(pts, 160); if (T < 200) return null;
  for (let r = 0; r < 3; r++) q = q.map((_, i) => { let x = 0, z = 0; for (let k = -4; k <= 4; k++) { const v = q[(i + k + 160) % 160]; x += v[0] / 9; z += v[1] / 9; } return [x, z]; });
  const n = clamp(Math.round(Math.max(T, 1000) / 88), 7, 28); return fix({ ...clone(d), p: res(q, n)[0].map(([x, z]) => [x, 0, z, '']), q: null });
}

/** Circuito al azar que siempre se puede correr. */
export function randomDesign(seed = Math.floor(Math.random() * 999998) + 1, w) {
  for (let t = 0; t < 12; t++) {
    const R = rng(seed + t * 7919), n = 9 + Math.floor(R() * 5), h = R.range(0, 1) < .3 ? 0 : R.range(8, 34), ph = R() * 6, p = [];
    for (let i = 0; i < n; i++) { const a = ((i + R.range(-.2, .2)) / n) * Math.PI * 2, r = R.range(165, 318); p.push([Math.cos(a) * r, h * (1 + Math.sin(a * 2 + ph)) * .8, Math.sin(a) * r, '']); }
    if (R() < .55) p[2 + Math.floor(R() * (n - 3))][3] = R() < .6 ? 'loop' : 'twist';
    const r = fix({ id: newId(), name: niceName(R), w: w || R.pick(WORLDS).id, seed: (seed % 999999) + 1, wide: 12.5, dare: 1, p, q: null }, 80); if (r.ok) return r.d;
  }
  return oval(w);
}
export const oval = (w = 'tokyo') => ({ id: newId(), name: 'Mi pista', w, seed: 7, wide: 12.5, dare: 1, q: null, p: [[-230, 0, 60, ''], [-230, 0, -60, ''], [-150, 0, -190, ''], [0, 0, -220, ''], [150, 0, -190, ''], [230, 0, -60, ''], [230, 0, 60, ''], [150, 0, 190, ''], [0, 0, 220, ''], [-150, 0, 190, '']] });

/** Convierte lo que el juego ubicó solo en piezas editables. */
export function toPieces(tr) {
  const w = tr.def.width, out = [], add = (k, s, x = 0) => out.push({ k, ...anchor(tr, s), x: clamp(x / w, -1, 1) });
  for (const g of tr.gaps) add('gap', g.s0); for (const r of tr.ramps) if (!r.full) add('ramp', r.s, r.x); for (const p of tr.pads) if (!p.big) add('pad', p.s, p.x);
  const rows = []; for (const i of tr.items) if (!rows.some((s) => Math.abs(tr.delta(s, i.s)) < 2)) { rows.push(i.s); add('items', i.s); } for (const p of tr.portals) add('portal', p.s, p.x);
  const cr = []; for (const o of tr.obstacles) { if (o.kind !== 'crate') { add(o.kind, o.s, o.x); continue; } if (cr.some((s) => Math.abs(tr.delta(s, o.s)) < 5) || tr.portals.some((p) => Math.abs(tr.delta(o.s, p.s) - 9) < 2)) continue; cr.push(o.s); add('crate', o.s, o.x); }
  for (const c of tr.collapses) add('collapse', c.s, c.side * w * .5); for (const t of tr.tunnels) add('tunnel', t.s); for (const o of tr.opens) add('open', o.s); return out.slice(0, MAXQ);
}
