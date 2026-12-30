// Repetición guardada: lo necesario para volver a correr la misma carrera. Sin DOM.
// Los números viajan exactos (64 bits): redondear un solo control cambiaría la carrera.
import { Recorder } from '../race/replay.js';
import { VEHICLES } from './vehicles.js';
import { WORLDS } from './worlds.js';
import { PERSONAS } from './rivals.js';
import { DIFFICULTY } from '../race/ai.js';
import { CATALOG } from './custom.js';
import { sanitize } from './maker.js';

const MAXF = 400000, MAXRAW = 60e6, MAXSECS = 3600;
/** Foto del final de la carrera. Al abrir una repetición se compara para saber si salió igual. */
export const digest = (race) => [race.time, ...race.racers.flatMap((r) => [r.s, r.x, r.h, r.place])];
export const matches = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < .05);

async function pipe(bytes, stream, max = Infinity) {
  const rd = new Blob([bytes]).stream().pipeThrough(stream).getReader(), L = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > max) { rd.cancel(); throw new Error('demasiado grande'); } L.push(value); }
  const out = new Uint8Array(n); let o = 0; for (const c of L) { out.set(c, o); o += c.length; } return out;
}

/** tape: { world, design, opts, looks, res, end, log } → bytes. */
export async function pack(t) {
  const { frames: F, cmds, marks } = t.log, P = t.opts.second ? 2 : 1, N = F.length, { track, ...opts } = t.opts;
  const head = new TextEncoder().encode(JSON.stringify({ v: 1, world: t.world, design: t.design || null, opts, looks: t.looks, res: t.res, end: t.end, cmds: cmds.map((c) => [c.at, c.i, c.what, c.v ?? null]), marks: marks.map((m) => [m.t, m.w, m.label]), n: N, p: P }));
  // Por columnas: así lo que se repite queda junto y comprime mucho mejor
  const raw = new Uint8Array(4 + head.length + N * (9 + P * 25)), dv = new DataView(raw.buffer); dv.setUint32(0, head.length); raw.set(head, 4); let o = 4 + head.length;
  for (let i = 0; i < N; i++, o += 8) dv.setFloat64(o, F[i][0]); for (let i = 0; i < N; i++) raw[o++] = F[i][1];
  for (let p = 0; p < P; p++) { for (let i = 0; i < N; i++) raw[o++] = F[i][2 + p] ? F[i][2 + p][3] : 255; for (let k = 0; k < 3; k++) for (let i = 0; i < N; i++, o += 8) dv.setFloat64(o, F[i][2 + p]?.[k] ?? 0); }
  const z = typeof CompressionStream === 'function', body = z ? await pipe(raw, new CompressionStream('gzip')) : raw, out = new Uint8Array(body.length + 1); out[0] = z ? 1 : 0; out.set(body, 1); return out;
}

/** Lee y revisa. Un archivo ajeno puede traer cualquier cosa: lo que no cuadra devuelve null. */
export async function unpack(bytes) {
  try {
    const raw = bytes[0] === 1 ? await pipe(bytes.subarray(1), new DecompressionStream('gzip'), MAXRAW) : bytes[0] === 0 ? bytes.slice(1) : null; if (!raw) return null;
    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), hl = dv.getUint32(0), h = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + hl))), N = h.n, P = h.p, num = (v, a, b) => { if (typeof v !== 'number' || !(v >= a && v <= b)) throw new Error('fuera de rango'); return v; }, one = (v, L) => { if (!L.includes(v)) throw new Error('valor desconocido'); return v; };
    if (h.v !== 1 || !Number.isInteger(N) || N < 1 || N > MAXF || ![1, 2].includes(P) || raw.length !== 4 + hl + N * (9 + P * 25)) return null;
    const cars = VEHICLES.map((v) => v.id), q = h.opts, design = h.design ? sanitize(h.design) : null; if (h.design && !design) return null; if (!design) one(h.world, WORLDS.map((w) => w.id));
    const opts = { vehicle: one(q.vehicle, cars), second: P === 2 ? one(q.second, cars) : null, difficulty: one(q.difficulty, Object.keys(DIFFICULTY)), laps: num(q.laps, 1, 99), assist: num(q.assist, 0, 1), mode: one(q.mode, ['race', 'trial', 'elim', 'stunt']), events: one(q.events, ['off', 'normal', 'caos']), seed: num(q.seed, 0, 1e12), crew: null };
    if (q.crew) { if (!Array.isArray(q.crew) || q.crew.length !== 5) return null; opts.crew = q.crew.map((c) => ({ name: String(c.name).slice(0, 24), persona: one(c.persona, Object.keys(PERSONAS)), veh: one(c.veh, cars) })); }
    const looks = Array.from({ length: P }, (_, i) => { const l = {}; for (const k in CATALOG) if (CATALOG[k].items.some((it) => it[0] === h.looks?.[i]?.[k])) l[k] = h.looks[i][k]; return l; });
    const log = new Recorder(); let o = 4 + hl; const col = () => { const s = o; o += N * 8; return (i) => dv.getFloat64(s + i * 8); }, by = () => { const s = o; o += N; return (i) => raw[s + i]; }, dt = col(), sub = by(), ps = Array.from({ length: P }, () => ({ b: by(), c: [col(), col(), col()] }));
    for (let i = 0; i < N; i++) { const f = [num(dt(i), 0, .2), num(sub(i), 1, 40)]; for (const p of ps) { const b = p.b(i); f.push(b === 255 ? null : [num(p.c[0](i), 0, 1), num(p.c[1](i), 0, 1), num(p.c[2](i), -1, 1), num(b, 0, 7)]); } log.frames.push(f); log.t += f[0]; }
    if (log.t > MAXSECS || !Array.isArray(h.end) || h.end.length > 60) return null;
    log.cmds = h.cmds.slice(0, 50000).map(([at, i, what, v]) => ({ at: num(at, 0, N), i: num(i, 0, 1), what: one(what, ['assist', 'power', 'ability', 'transform', 'recover']), v: v === null ? undefined : num(v, 0, 1) }));
    log.marks = h.marks.slice(0, 400).map(([t, w, l]) => ({ t: num(t, 0, log.t + 1), w: num(w, 0, 20), label: String(l).slice(0, 48) }));
    return { world: design ? design.id : h.world, design, opts, looks, res: { place: num(h.res.place, 0, 6), time: num(h.res.time, 0, 1e5) }, end: h.end.map((v) => num(v, -1e7, 1e7)), log };
  } catch { return null; }
}

// ---- archivo para compartir: JSON, porque es lo que se deja descargar en todas partes
const MAXFILE = 12e6;
export function toFile(name, at, bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return JSON.stringify({ app: 'velocity-chaos', kind: 'repeticion', name, at, data: btoa(s) }); }
export function fromFile(text) {
  try { if (text.length > MAXFILE) return null; const o = JSON.parse(text); if (o.app !== 'velocity-chaos' || o.kind !== 'repeticion' || typeof o.data !== 'string') return null; return { name: cleanName(o.name), at: Number.isFinite(o.at) && Math.abs(o.at) < 8e15 ? o.at : Date.now(), bytes: Uint8Array.from(atob(o.data), (c) => c.charCodeAt(0)) }; } catch { return null; }
}
export const cleanName = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, 32) || 'Repetición';
