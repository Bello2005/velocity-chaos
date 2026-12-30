// Ubicación automática de rampas, vacíos, poderes, obstáculos y portales según la curvatura.
// Regla: nada que exija precisión cae en una curva cerrada, y todo vacío lleva impulso previo.
import { rng, clamp } from '../core/util.js';

export function placeFeatures(tr) {
  const { def, N, ds, length: L } = tr, R = rng(def.seed), w = def.width;
  const M = (m) => Math.round(m / ds);
  const busy = new Uint8Array(N);
  const mark = (s, len, pad = 0) => { for (let i = M(s - pad); i <= M(s + len + pad); i++) busy[((i % N) + N) % N] = 1; };
  const isFree = (s, len) => { for (let i = M(s); i <= M(s + len); i++) if (busy[((i % N) + N) % N]) return false; return true; };
  const bend = (s, len) => { let m = 0; for (let i = M(s); i <= M(s + len); i += 2) m = Math.max(m, Math.abs(tr.k[((i % N) + N) % N])); return m; };
  mark(-90, 200); // la parrilla y la primera recta quedan limpias
  for (let i = 0; i < N; i++) if (tr.loop[i] || tr.twist[i]) mark(i * ds, 0, 12);

  tr.ramps = []; tr.gaps = []; tr.pads = []; tr.items = []; tr.orbs = []; tr.obstacles = []; tr.portals = []; tr.rings = []; tr.tunnels = []; tr.collapses = []; tr.opens = []; tr.bridge = null; tr.bad = new Map();

  /** Devuelve los `count` tramos más rectos de largo `len`, separados entre sí. */
  const straightest = (len, count, sep) => {
    const c = [];
    for (let s = 0; s < L; s += 8) if (isFree(s, len)) c.push([bend(s, len) + R() * .0006, s]);
    c.sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const [, s] of c) if (out.length < count && out.every((o) => Math.abs(tr.delta(o, s)) > sep)) out.push(s);
    return out;
  };

  const RL = 20;
  /** Vacío que empieza en g0, con su recta de impulso, rampa y aterrizaje. */
  const addGap = (g0) => {
    const s0 = g0 - RL - 60, rs = s0 + 60;
    tr.pads.push({ s: tr.wrap(s0 + 6), x: 0, half: w, len: 12, big: true });
    tr.ramps.push({ s: tr.wrap(rs), x: 0, half: w + 2, len: RL, height: 3.6, full: true });
    const g1 = g0 + def.gapLen;
    tr.gaps.push({ s0: tr.wrap(g0), len: def.gapLen });
    for (let i = Math.ceil(g0 / ds); i <= Math.floor(g1 / ds); i++) tr.gap[((i % N) + N) % N] = 1;
    tr.rings.push({ s: tr.wrap(g0 + def.gapLen * .42), x: 0, h: 6.2, r: 5.5 });
    mark(s0, 60 + RL + def.gapLen + 45);
  };
  const addRamp = (s, x) => { tr.ramps.push({ s: tr.wrap(s), x, half: 3.4, len: 13, height: 2.5 }); tr.rings.push({ s: tr.wrap(s + 34), x, h: 4.6, r: 4 }); mark(s - 8, 60); };
  if (def.pieces) placePieces(tr, { R, mark, isFree, bend, addGap, addRamp }); else {
  // Vacíos: 60 m de lanzamiento con aceleradores + rampa + vacío + aterrizaje
  for (const s0 of straightest(60 + RL + def.gapLen + 45, def.gaps, L / (def.gaps + 2.2))) { if (def.custom && bend(s0, 60 + RL + def.gapLen + 30) > .012) continue; addGap(s0 + 60 + RL); }
  // Rampas laterales para acrobacias opcionales
  for (const s of straightest(60, 2, L / 4)) {
    if (def.custom && bend(s, 60) > .014) continue;
    addRamp(s + 8, R.sign() * w * .5);
  }
  // Portales: atajo que se salta una curva. Entrada en la orilla exterior, tapada por cajas en la mitad de los casos
  const curvy = [];
  for (let s = 0; s < L; s += 10) if (isFree(s, 30)) { let a = 0; for (let i = M(s + 20); i < M(s + 170); i++) a += Math.abs(tr.k[i % N]); curvy.push([-a, s]); }
  curvy.sort((a, b) => a[0] - b[0]);
  for (const [, s] of curvy) {
    if (tr.portals.length >= def.portals) break;
    if (tr.portals.some((p) => Math.abs(tr.delta(p.s, s)) < 420) || s + 210 > L - 30) continue;
    const ex = s + 190;
    if (!isFree(ex - 4, 20)) continue;
    const side = -Math.sign(tr.k[M(s + 60) % N] || 1), x = side * (w - 3.2);
    tr.portals.push({ s, x, r: 2.9, to: tr.wrap(ex) });
    if (tr.portals.length === 1) tr.obstacles.push({ kind: 'crate', s: tr.wrap(s - 9), x, r: 1.5, high: 2.4 });
    mark(s - 20, 34); mark(ex - 4, 20);
  }
  // Cajas de poder: filas de 4, repartidas por toda la vuelta
  const rows = Math.round(L / 330);
  for (let k = 0; k < rows; k++) {
    let s = ((k + .42) / rows) * L, tries = 0;
    while (!isFree(s - 4, 8) && tries++ < 40) s += 8;
    for (const x of [-.66, -.22, .22, .66]) tr.items.push({ s: tr.wrap(s), x: x * w });
    mark(s - 10, 22);
  }
  // Aceleradores a la salida de curvas
  for (let i = 0, last = -999; i < N; i++) {
    const s = i * ds, here = Math.abs(tr.k[i]), before = Math.abs(tr.k[(i - M(26) + N) % N]);
    if (before > .007 && here < .004 && s - last > 210 && isFree(s, 14)) {
      tr.pads.push({ s, x: Math.sign(tr.k[(i - M(26) + N) % N]) * w * .42, half: 2.6, len: 9 });
      mark(s, 14); last = s;
    }
  }
  // Obstáculos
  const O = def.obstacles;
  const spots = (n, len, maxK) => {
    const o = [];
    for (let t = 0; t < 900 && o.length < n; t++) { const s = R() * L; if (isFree(s - 6, len + 6) && bend(s - 25, len + 30) < maxK) { o.push(s); mark(s - 18, len + 36); } }
    return o;
  };
  for (const s of spots(O.meteor || 0, 6, .012)) tr.obstacles.push({ kind: 'meteor', s, x: R.range(-.6, .6) * w, r: 4.6, high: 5, period: R.range(4.2, 6), phase: R() * 6 });
  for (const s of spots(O.laser || 0, 4, .009)) tr.obstacles.push({ kind: 'laser', s, x: 0, side: R.sign(), half: w * .5, r: 0, high: 2.6, period: R.range(3, 4), phase: R() * 4 });
  for (const s of spots(O.slider || 0, 4, .010)) tr.obstacles.push({ kind: 'slider', s, x: 0, amp: w * .62, speed: R.range(.7, 1.1), phase: R() * 6, r: 1.9, high: 3.4 });
  for (const s of spots(O.crate || 0, 4, .014)) {
    const x0 = R.range(-.5, .5) * w, n = 2 + Math.floor(R() * 2);
    for (let q = 0; q < n; q++) tr.obstacles.push({ kind: 'crate', s: tr.wrap(s + R.range(-1, 1)), x: clamp(x0 + (q - (n - 1) / 2) * 3.2, -w + 2, w - 2), r: 1.5, high: 2.4 });
  }
  // Piezas del circuito que cambian durante la carrera (las activa race/events.js). Siempre dejan un carril libre
  for (const s of spots(2, 12, .008)) tr.obstacles.push({ kind: 'rotor', s, x: 0, r: w * .46, high: 1.5, phase: R() * 3 });
  for (const s of spots(2, 46, .009)) tr.collapses.push({ s: tr.wrap(s), len: 40, side: R.sign() });
  }
  if (tr.gaps.length) tr.bridge = { s: tr.gaps[0].s0, len: tr.gaps[0].len, amp: w * .55, half: 3.1 };
  tr.obstacles.forEach((o, i) => { o.id = i; o.x0 = o.x; });
  // Fragmentos de energía: hileras que dibujan una buena trazada por dentro de la curva
  for (let s = 130; s < L - 80; s += 118) {
    if (!isFree(s, 34)) continue;
    const side = clamp(tr.k[M(s + 18) % N] * 900, -1, 1);
    for (let q = 0; q < 6; q++) tr.orbs.push({ s: tr.wrap(s + q * 6), x: side * w * .5 + Math.sin(q * .9 + s) * 1.2 });
  }
  // Bordes abiertos: sin barandas, con riesgo de caer. Solo en tramos suaves
  let open = 0;
  if (!def.pieces) for (let t = 0; t < 400 && open < def.open * L; t++) {
    const s = 160 + R() * (L - 320), len = R.range(50, 100);
    if (bend(s - 10, len + 20) > .0085) continue;
    let ok = !tr.collapses.some((c) => { const d = tr.delta(s, c.s); return d > -60 && d < len + 20; });
    for (let i = M(s); i <= M(s + len); i++) if (tr.loop[i % N] || !tr.wallL[i % N]) ok = false;
    if (!ok) continue;
    for (let i = M(s); i <= M(s + len); i++) tr.wallL[i % N] = tr.wallR[i % N] = 0;
    open += len; tr.opens.push({ s, len });
  }
  for (let i = 0; i < N; i++) if (tr.gap[i]) tr.wallL[i] = tr.wallR[i] = 0;
  // Túneles
  if (!def.pieces) for (let t = 0; t < 600 && tr.tunnels.length < def.tunnels; t++) {
    const s = 180 + R() * (L - 420), len = R.range(90, 130);
    if (tr.tunnels.some((q) => Math.abs(tr.delta(q.s, s)) < 260)) continue;
    let ok = true;
    for (let i = M(s - 20); i <= M(s + len + 20); i++) { const j = ((i % N) + N) % N; if (tr.loop[j] || tr.twist[j] || tr.gap[j]) ok = false; }
    if (tr.rings.some((q) => { const d = tr.delta(s, q.s); return d > -60 && d < len + 30; })) ok = false;
    if (!ok) continue;
    tr.tunnels.push({ s, len });
    for (let i = M(s); i <= M(s + len); i++) { const j = i % N; tr.tunnel[j] = 1; tr.wallL[j] = tr.wallR[j] = 1; }
  }
}

/** Piezas puestas a mano. La que no cabe se ignora y queda anotada en tr.bad con su motivo: nunca rompe la carrera. */
function placePieces(tr, { R, mark, isFree, bend, addGap, addRamp }) {
  const { def, N, ds, marks, length: L } = tr, w = def.width, all = def.pieces.map((e, id) => { const a = marks[e.i], len = tr.wrap(marks[(e.i + 1) % marks.length] - a) || L; return { ...e, id, s: tr.wrap(a + e.f * len), X: e.x * (w - 2.4) }; });
  const some = (s, len, f) => { for (let i = Math.floor(s / ds); i <= Math.ceil((s + len) / ds); i++) if (f(((i % N) + N) % N)) return true; return false; }, air = (i) => tr.loop[i] || tr.twist[i], void0 = (i) => air(i) || tr.gap[i];
  const no = (e, why) => tr.bad.set(e.id, why), each = (k, f) => { for (const e of all) if (e.k === k) f(e); }, G = def.gapLen;
  each('gap', (e) => { const a = e.s - 80, n = 125 + G; if (!isFree(a, n)) no(e, 'Necesita 80 m libres antes y 45 después, lejos de la salida'); else if (bend(a, n - 15) > .012) no(e, 'Aquí hay curva: el vacío pide recta'); else addGap(e.s); });
  each('ramp', (e) => { if (!isFree(e.s - 8, 60)) no(e, 'No cabe: necesita 60 m libres'); else if (bend(e.s - 8, 60) > .016) no(e, 'Aquí hay curva: ponla en una recta'); else addRamp(e.s, clamp(e.X, -w + 3.6, w - 3.6)); });
  each('portal', (e) => {
    const x = clamp(e.X, -w + 3.2, w - 3.2), ex = e.s + 190; if (!isFree(e.s - 20, 34)) return no(e, 'No cabe: hay otra pieza o la salida'); if (some(ex - 6, 24, void0) || e.s + 210 > L - 30) return no(e, 'La llegada, 190 m adelante, cae en un vacío, un rizo o la meta');
    tr.portals.push({ s: e.s, x, r: 2.9, to: tr.wrap(ex) }); mark(e.s - 20, 34);
  });
  each('collapse', (e) => { if (!isFree(e.s, 46)) no(e, 'No cabe: necesita 46 m libres'); else { tr.collapses.push({ s: e.s, len: 40, side: e.x < 0 ? -1 : 1 }); mark(e.s - 8, 60); } });
  each('items', (e) => { if (some(e.s - 3, 6, void0) || tr.items.some((q) => Math.abs(tr.delta(q.s, e.s)) < 12)) no(e, 'Muy cerca de otros poderes, un vacío o un rizo'); else for (const x of [-.66, -.22, .22, .66]) tr.items.push({ s: e.s, x: x * w }); });
  each('pad', (e) => { if (some(e.s - 2, 14, void0)) no(e, 'No cabe en un vacío ni en un rizo'); else tr.pads.push({ s: e.s, x: clamp(e.X, -w + 2.6, w - 2.6), half: 2.6, len: 9 }); });
  const ob = (k, len, f) => each(k, (e) => { if (!isFree(e.s - 6, len + 6)) return no(e, 'Muy cerca de otra pieza, un rizo o la salida'); f(e); mark(e.s - 14, len + 28); }), O = (o) => tr.obstacles.push(o);
  ob('meteor', 6, (e) => O({ kind: 'meteor', s: e.s, x: clamp(e.X, -.6 * w, .6 * w), r: 4.6, high: 5, period: R.range(4.2, 6), phase: R() * 6 })); ob('laser', 4, (e) => O({ kind: 'laser', s: e.s, x: 0, side: e.x < 0 ? -1 : 1, half: w * .5, r: 0, high: 2.6, period: R.range(3, 4), phase: R() * 4 }));
  ob('slider', 4, (e) => O({ kind: 'slider', s: e.s, x: 0, amp: w * .62, speed: R.range(.7, 1.1), phase: R() * 6, r: 1.9, high: 3.4 })); ob('rotor', 12, (e) => O({ kind: 'rotor', s: e.s, x: 0, r: w * .46, high: 1.5, phase: R() * 3 }));
  ob('crate', 4, (e) => { for (let q = -1; q < 2; q++) O({ kind: 'crate', s: tr.wrap(e.s + R.range(-1, 1)), x: clamp(clamp(e.X, -w + 5.2, w - 5.2) + q * 3.2, -w + 2, w - 2), r: 1.5, high: 2.4 }); });
  each('tunnel', (e) => { if (some(e.s - 20, 150, void0) || tr.rings.some((q) => { const d = tr.delta(e.s, q.s); return d > -60 && d < 140; }) || tr.tunnels.some((q) => Math.abs(tr.delta(q.s, e.s)) < 140)) return no(e, 'Necesita 150 m sin vacíos, rizos ni aros'); tr.tunnels.push({ s: e.s, len: 110 }); for (let i = Math.round(e.s / ds); i <= Math.round((e.s + 110) / ds); i++) tr.tunnel[i % N] = 1; });
  each('open', (e) => { if (some(e.s, 75, (i) => void0(i) || tr.tunnel[i]) || some(e.s, 75, (i) => { const s = i * ds; return Math.abs(tr.delta(0, s)) < 100; }) || bend(e.s - 10, 95) > .0095) return no(e, 'Pide 75 m de recta, lejos de la salida y de túneles'); tr.opens.push({ s: e.s, len: 75 }); for (let i = Math.round(e.s / ds); i <= Math.round((e.s + 75) / ds); i++) tr.wallL[i % N] = tr.wallR[i % N] = 0; });
}
