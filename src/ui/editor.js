// Editor de pistas: tablero visto desde arriba. Cada cambio reconstruye la pista real, así lo que se ve es lo que se corre.
import * as M from '../data/maker.js';
import { WORLDS } from '../data/worlds.js';
import { SCALE } from '../track/track.js';
import { clamp } from '../core/util.js';

const $ = (id) => document.getElementById(id), num = (v) => v.toLocaleString('es-CO');
const el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; };
// Dibujos de las piezas en una cuadrícula de 24
const GLYPH = { gap: 'M3 9h6M15 9h6M3 15h6M15 15h6', ramp: 'M3 18h18V6z', pad: 'M5 5l7 7-7 7M12 5l7 7-7 7', items: 'M12 3l9 9-9 9-9-9z', portal: 'M12 3a6 9 0 100 18 6 9 0 100-18', crate: 'M4 4h16v16H4zM4 4l16 16M20 4L4 20', slider: 'M8 6v12h8V6zM5 9l-3 3 3 3M19 9l3 3-3 3', laser: 'M3 6v12M21 6v12M3 12h18', meteor: 'M9 9a6 6 0 100 12A6 6 0 009 9M15 9l6-6M12 6l4-4M18 12l4-4', rotor: 'M4 4l16 16M20 4L4 20M12 9a3 3 0 100 6 3 3 0 100-6', collapse: 'M3 8l5 3 3-5 4 7 6-4M3 17l6-2 4 4 8-4', tunnel: 'M4 20v-8a8 8 0 0116 0v8', open: 'M7 3v4M7 10v4M7 17v4M17 3v4M17 10v4M17 17v4' };
const SHORT = { tokyo: 'Tokio', volcano: 'Volcán', sky: 'Cielo', jungle: 'Selva', void: 'Vacío' };
const TIP = { mover: 'Arrastra un punto para moverlo. Toca la pista para agregar uno.', dibujar: 'Dibuja el circuito con el dedo o el mouse, de una sola pasada.', piezas: 'Elige una pieza y toca la pista. Las puestas se arrastran.' };

export class Editor {
  /** cb: { change(design, track, errors), leave(), test(), view3d(track|null), hint(text) } */
  constructor(cb) {
    this.cb = cb; this.cv = $('ed-view'); this.c = this.cv.getContext('2d'); this.on = false; this.ptr = new Map(); this.paths = Object.fromEntries(Object.entries(GLYPH).map(([k, v]) => [k, new Path2D(v)]));
    const go = (id, f) => $(id).addEventListener('click', f);
    go('ed-undo', () => this.undo()); go('ed-redo', () => this.redo()); go('ed-3d', () => this.flip()); go('ed-test', () => { if (!this.errs.length) cb.test(); }); go('ed-fix', () => this.repair()); go('ed-back', () => cb.leave());
    $('ed-name').addEventListener('change', (e) => { const d = M.clone(this.d); d.name = e.target.value; this.commit(M.sanitize(d)); e.target.value = this.d.name; });
    this.cv.addEventListener('pointerdown', (e) => this.down(e)); this.cv.addEventListener('pointermove', (e) => this.move(e)); for (const t of ['pointerup', 'pointercancel']) this.cv.addEventListener(t, (e) => this.up(e, t !== 'pointerup'));
    this.cv.addEventListener('wheel', (e) => { this.zoom(e.offsetX, e.offsetY, Math.exp(-e.deltaY * .0012)); e.preventDefault(); }, { passive: false });
    addEventListener('resize', () => { if (this.on) { this.fit(); this.paint(); } });
    addEventListener('keydown', (e) => {
      if (!this.on || e.target.tagName === 'INPUT' && e.target.type === 'text' || document.querySelector('.sheet.show')) return; const z = (e.ctrlKey || e.metaKey) && e.code === 'KeyZ';
      if (z && !e.shiftKey) this.undo(); else if (z || (e.ctrlKey || e.metaKey) && e.code === 'KeyY') this.redo(); else if (['Delete', 'Backspace'].includes(e.code)) this.del(); else if (e.code === 'Escape') { if (this.sel || this.tool) { this.sel = this.tool = null; this.panel(); this.paint(); } else cb.leave(); } else return; e.preventDefault(); e.stopPropagation();
    });
  }

  open(d) { this.d = d; this.past = []; this.next = []; this.sel = this.tool = null; this.mode = 'mover'; this.is3d = false; this.on = true; $('editor').classList.remove('v3'); $('ed-3d').textContent = 'Ver en 3D'; $('ed-name').value = d.name; this.rebuild(); this.panel(); this.fit(); this.paint(); }
  close() { this.on = false; this.ptr.clear(); }

  // ---- estado
  rebuild() { this.tr = M.build(this.d); this.errs = M.problems(this.tr); }
  /** Guarda un cambio terminado. Todo lo que pasa por aquí se puede deshacer. */
  commit(d, from = this.d) { if (!d || JSON.stringify(d) === JSON.stringify(from)) { this.d = d || from; this.rebuild(); this.panel(); this.paint(); return; } this.past.push(from); if (this.past.length > 100) this.past.shift(); this.next = []; this.set(d); }
  set(d) { this.d = d; if (this.sel && !(this.sel.k === 'p' ? d.p : d.q || [])[this.sel.i]) this.sel = null; this.rebuild(); $('ed-name').value = d.name; this.panel(); this.paint(); this.cb.change(d, this.tr, this.errs); if (this.is3d) this.cb.view3d(this.tr); }
  undo() { if (this.past.length) { this.next.push(this.d); this.set(this.past.pop()); } }
  redo() { if (this.next.length) { this.past.push(this.d); this.set(this.next.pop()); } }
  del() { const s = this.sel; if (!s) return; if (s.k === 'p') { if (this.d.p.length <= 4) return this.say('Una pista necesita al menos 4 puntos.'); this.sel = null; this.commit(M.removePoint(this.d, s.i)); } else { const d = M.clone(this.d); d.q.splice(s.i, 1); this.sel = null; this.commit(d); } }
  repair() { const r = M.fix(this.d); if (r.ok) { this.sel = null; this.commit(r.d); this.fit(); this.paint(); this.say('Listo, ya se puede correr. Si no te gusta, deshaz.'); } else this.say('No encontré cómo arreglarla. Mueve un poco el punto rojo e intenta otra vez.'); }
  say(t) { this.msg = t; this.status(); clearTimeout(this.mt); this.mt = setTimeout(() => { this.msg = null; if (this.on) this.status(); }, 4500); }
  flip() { this.is3d = !this.is3d; $('editor').classList.toggle('v3', this.is3d); $('ed-3d').textContent = this.is3d ? 'Ver plano' : 'Ver en 3D'; this.cb.view3d(this.is3d ? this.tr : null); }

  // ---- panel lateral: solo lo que sirve para lo que está elegido
  status() {
    const e = this.errs[0], s = $('ed-status'); s.classList.toggle('bad', !!e && !this.msg); s.textContent = this.msg || (e ? e.text : this.tr.bad.size ? `${this.tr.bad.size === 1 ? 'Una pieza no cabe' : this.tr.bad.size + ' piezas no caben'} donde está. Toca la roja para ver por qué.` : TIP[this.mode]);
    $('ed-fix').hidden = !e; $('ed-test').disabled = !!e; $('ed-undo').disabled = !this.past.length; $('ed-redo').disabled = !this.next.length; $('ed-len').textContent = `${num(Math.round(this.tr.length / 10) / 100)} km`;
  }
  panel() {
    const box = $('ed-panel'), d = this.d, s = this.sel, kids = [], row = (t, ...k) => kids.push(el('div', { className: 'edrow' }, el('span', { textContent: t }), ...k));
    const seg = (opts, v, f) => el('div', { className: 'seg' }, ...opts.map(([k, t]) => { const b = el('button', { type: 'button', textContent: t }); b.setAttribute('aria-pressed', k === v); b.addEventListener('click', () => f(k)); return b; })), btn = (t, f, c = '') => { const b = el('button', { type: 'button', textContent: t, className: c }); b.addEventListener('click', f); return b; }, ch = (f) => { const n = M.clone(this.d); f(n); this.commit(n); };
    document.querySelectorAll('#ed-modes button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.m === this.mode));
    if (s?.k === 'p') {
      const p = d.p[s.i], r = el('input', { type: 'range', min: 0, max: M.MAXH, step: 1, value: p[1], id: 'ed-h' }), out = el('b', { textContent: `${Math.round(p[1])} m` }); r.setAttribute('aria-label', 'Altura del punto');
      let from = null; r.addEventListener('input', () => { from ??= this.d; const n = M.clone(this.d); n.p[s.i][1] = +r.value; this.d = n; out.textContent = r.value + ' m'; this.rebuild(); this.status(); this.paint(); if (this.is3d) this.cb.view3d(this.tr); }); r.addEventListener('change', () => { if (from) { const f = from; from = null; this.commit(this.d, f); } });
      kids.push(el('h3', { textContent: s.i ? `Punto ${s.i + 1}` : 'Salida' })); row('Altura', out, r); row('Truco', seg(M.KINDS, p[3], (k) => ch((n) => { n.p[s.i][3] = k; if (k) this.say(k === 'loop' ? 'Rizo puesto. Pide recta antes y después.' : 'Tirabuzón puesto. Pide recta antes y después.'); })));
      kids.push(el('div', { className: 'btns' }, ...(s.i ? [btn('Salida aquí', () => { this.sel = { k: 'p', i: 0 }; this.commit(M.setStart(this.d, s.i)); })] : []), btn('Quitar punto', () => this.del())));
    } else if (s?.k === 'q') {
      const e = d.q[s.i], why = this.tr.bad.get(s.i); kids.push(el('h3', { textContent: M.PIECES[e.k][0] })); if (why) kids.push(el('p', { className: 'why', textContent: why })); else kids.push(el('p', { textContent: 'Arrástrala para moverla.' })); kids.push(el('div', { className: 'btns' }, btn('Quitar pieza', () => this.del()), btn('Listo', () => { this.sel = null; this.panel(); this.paint(); })));
    } else if (this.mode === 'piezas') {
      const pal = el('div', { className: 'pal' }, ...Object.entries(M.PIECES).map(([k, [t, c]]) => { const b = el('button', { type: 'button' }); b.innerHTML = `<svg viewBox="0 0 24 24"><path d="${GLYPH[k]}"/></svg>`; b.append(el('span', { textContent: t })); b.style.setProperty('--c', c); b.dataset.k = k; b.setAttribute('aria-pressed', this.tool === k); b.addEventListener('click', () => { this.tool = this.tool === k ? null : k; this.panel(); }); return b; }));
      kids.push(pal); if (d.q) kids.push(el('div', { className: 'btns' }, btn('Que las ponga el juego', () => ch((n) => { n.q = null; })), btn('Quitar todas', () => ch((n) => { n.q = []; })))); else row('Retos', seg(M.DARES, d.dare, (v) => ch((n) => { n.dare = v; })));
    } else {
      row('Mundo', seg(WORLDS.map((w) => [w.id, SHORT[w.id]]), d.w, (v) => ch((n) => { n.w = v; }))); row('Ancho', seg(M.WIDTHS, d.wide, (v) => ch((n) => { n.wide = v; })));
      kids.push(el('div', { className: 'btns' }, btn('Sorpréndeme', () => { const r = M.randomDesign(undefined, d.w); this.commit({ ...r, id: d.id, name: d.name, wide: d.wide, dare: d.dare }); this.fit(); this.paint(); }), btn('Invertir sentido', () => this.commit(M.reverse(this.d)))));
    }
    box.replaceChildren(...kids); this.status();
  }
  setMode(m) { this.mode = m; this.sel = this.tool = null; if (this.is3d) this.flip(); this.panel(); this.paint(); }

  // ---- vista
  fit() {
    const b = this.cv.getBoundingClientRect(), r = Math.min(2, devicePixelRatio || 1); this.W = b.width || innerWidth; this.H = b.height || innerHeight; this.cv.width = this.W * r; this.cv.height = this.H * r; this.r = r;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of this.d.p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); }
    // La pista se encuadra en el espacio que dejan libre las barras y el panel
    const box = (q) => document.querySelector('#editor ' + q).getBoundingClientRect(), side = box('.edside'), tall = side.left < b.width * .3, top = box('header').bottom, right = tall ? this.W : side.left, bot = tall ? side.top : box('footer').top; this.ox = right / 2; this.oy = (top + bot) / 2;
    this.k = Math.min(right / (x1 - x0 + 90), (bot - top) / (z1 - z0 + 70)); this.cx = (x0 + x1) / 2; this.cz = (z0 + z1) / 2;
  }
  zoom(px, py, f) { const [x, z] = this.un(px, py); this.k = clamp(this.k * f, .35, 5); this.cx = x - (px - this.ox) / this.k; this.cz = z - (py - this.oy) / this.k; this.paint(); }
  xy(x, z) { return [(x - this.cx) * this.k + this.ox, (z - this.cz) * this.k + this.oy]; }
  un(px, py) { return [(px - this.ox) / this.k + this.cx, (py - this.oy) / this.k + this.cz]; }
  at(s, x = 0) { const p = this.tr.point(s, x, 0); return this.xy(...M.toBoard(this.d, p.x, p.z)); }
  qs(e) { const m = this.tr.marks, a = m[e.i], len = this.tr.wrap(m[(e.i + 1) % m.length] - a) || this.tr.length; return this.tr.wrap(a + e.f * len); }

  /** Muestra de pista más cercana a un punto de pantalla: { s, x (lateral), d (píxeles) }. */
  near(px, py) { const t = this.tr; let b = 0, m = 1e9; for (let i = 0; i < t.N; i += 2) { const [x, y] = this.xy(...M.toBoard(this.d, t.pos[i * 3], t.pos[i * 3 + 2])), q = (x - px) ** 2 + (y - py) ** 2 - t.pos[i * 3 + 1] * .02; if (q < m) { m = q; b = i; } } const s = b * t.ds, [x0, y0] = this.at(s), [x1, y1] = this.at(s, 1), l = Math.hypot(x1 - x0, y1 - y0) || 1; return { s, x: ((px - x0) * (x1 - x0) + (py - y0) * (y1 - y0)) / l / l, d: Math.sqrt(Math.max(0, m)) }; }
  hit(px, py, touch) {
    const R = touch ? 26 : 16, best = (L, f) => { let b = -1, m = R * R; L.forEach((e, i) => { const [x, y] = f(e), q = (x - px) ** 2 + (y - py) ** 2; if (q < m) { m = q; b = i; } }); return b; };
    if (this.mode === 'piezas') { const i = this.d.q ? best(this.d.q, (e) => this.at(this.qs(e), e.x * (this.tr.def.width - 2.4))) : -1; return i < 0 ? null : { k: 'q', i }; } const i = best(this.d.p, (p) => this.xy(p[0], p[2])); return i < 0 ? null : { k: 'p', i };
  }

  // ---- mouse y dedos: un dedo edita, dos dedos mueven y acercan
  down(e) {
    document.activeElement?.blur(); const x = e.offsetX, y = e.offsetY, touch = e.pointerType === 'touch'; try { this.cv.setPointerCapture(e.pointerId); } catch { /* sin captura */ } this.ptr.set(e.pointerId, [x, y]); this.msg = null;
    if (this.ptr.size > 1) { this.cancel(); this.g = { k: 'pinch', ...this.pinch() }; return; }
    const from = this.d, h = e.button ? null : this.hit(x, y, touch); this.g = { k: 'pan', x, y, from, moved: false };
    if (e.button) return; if (this.mode === 'dibujar') { this.g = { k: 'draw', from, pts: [this.un(x, y)] }; return; }
    if (h) { this.sel = h; this.tool = null; this.g = { k: 'drag', x, y, from, moved: false }; this.panel(); this.paint(); return; }
    const n = this.near(x, y), on = n.d < Math.max(touch ? 24 : 14, (this.tr.def.width / SCALE) * this.k); if (!on) return;
    if (this.mode === 'mover') {
      if (this.d.p.length >= M.MAXP) return this.say(`Llegaste al máximo de ${M.MAXP} puntos.`); const a = M.anchor(this.tr, n.s), i = this.tr.idx(n.s) * 3, [X, Z] = M.toBoard(this.d, this.tr.pos[i], this.tr.pos[i + 2]), p0 = this.d.p[a.i], p1 = this.d.p[(a.i + 1) % this.d.p.length];
      this.d = M.insertPoint(this.d, a.i, a.f, [X, p0[1] + (p1[1] - p0[1]) * a.f, Z, '']); this.sel = { k: 'p', i: a.i + 1 }; this.g = { k: 'drag', x, y, from, moved: true }; this.rebuild(); this.panel(); this.paint();
    } else {
      const d = M.clone(this.d); if (!d.q) { d.q = M.toPieces(this.tr); const bad = M.build(d).bad; d.q = d.q.filter((_, i) => !bad.has(i)); } if (!this.tool) { if (!this.d.q) { this.d = d; this.rebuild(); const q = this.hit(x, y, touch); this.d = from; this.rebuild(); if (q) { this.sel = q; this.commit(d); this.g = { k: 'drag', x, y, from: d, moved: false }; return; } } return this.say('Elige primero una pieza de la lista.'); }
      if (d.q.length >= M.MAXQ) return this.say(`Llegaste al máximo de ${M.MAXQ} piezas.`); d.q.push({ k: this.tool, ...M.anchor(this.tr, n.s), x: clamp(n.x / this.tr.def.width, -1, 1) }); this.d = d; this.sel = { k: 'q', i: d.q.length - 1 }; this.g = { k: 'drag', x, y, from, moved: true, put: this.tool }; this.rebuild(); this.paint();
    }
  }
  pinch() { const [a, b] = [...this.ptr.values()]; return { l: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; }
  cancel() { const g = this.g; if (g?.from && ['drag', 'draw'].includes(g.k)) { this.d = g.from; this.sel = null; this.rebuild(); this.panel(); this.paint(); } }
  move(e) {
    if (!this.ptr.has(e.pointerId)) return; const x = e.offsetX, y = e.offsetY, g = this.g; this.ptr.set(e.pointerId, [x, y]); if (!g) return;
    if (g.k === 'pinch') { if (this.ptr.size < 2) return; const q = this.pinch(); this.cx -= (q.x - g.x) / this.k; this.cz -= (q.y - g.y) / this.k; this.zoom(q.x, q.y, q.l / g.l); Object.assign(g, q); return; }
    if (g.k === 'draw') { const p = this.un(x, y), l = g.pts.at(-1); if (Math.hypot(p[0] - l[0], p[1] - l[1]) * this.k > 4) { g.pts.push([clamp(p[0], -M.LIMIT, M.LIMIT), clamp(p[1], -M.LIMIT, M.LIMIT)]); this.paint(); } return; }
    if (!g.moved && Math.hypot(x - g.x, y - g.y) < 5) return; g.moved = true;
    if (g.k === 'pan') { this.cx -= (x - g.x) / this.k; this.cz -= (y - g.y) / this.k; g.x = x; g.y = y; this.paint(); return; }
    const s = this.sel; if (g.k !== 'drag' || !s) return; const d = M.clone(this.d);
    if (s.k === 'p') { const [X, Z] = this.un(x, y); d.p[s.i][0] = Math.round(clamp(X, -M.LIMIT, M.LIMIT) * 10) / 10; d.p[s.i][2] = Math.round(clamp(Z, -M.LIMIT, M.LIMIT) * 10) / 10; } else { const n = this.near(x, y); Object.assign(d.q[s.i], M.anchor(this.tr, n.s), { x: clamp(n.x / this.tr.def.width, -1, 1) }); }
    this.d = d; this.rebuild(); this.status(); this.paint();
  }
  up(e, lost) {
    if (!this.ptr.delete(e.pointerId)) return; const g = this.g; if (this.ptr.size) return; this.g = null; if (!g || g.k === 'pinch') return; if (lost) { this.g = g; this.cancel(); this.g = null; return; }
    if (g.k === 'draw') { const r = M.fromStroke(this.d, g.pts); if (r?.ok) { this.mode = 'mover'; this.commit(r.d); this.fit(); this.paint(); this.say('¡Quedó! Ahora ajusta los puntos o corre de una.'); } else { this.paint(); this.say(r ? 'Ese trazo está muy enredado. Prueba con uno más sencillo.' : 'Muy corto: dibuja la vuelta completa.'); } return; }
    if (g.k === 'pan') { if (!g.moved && this.sel) { this.sel = null; this.panel(); this.paint(); } return; }
    if (g.moved) { const d = M.sanitize(this.d); this.d = g.from; if (g.put) this.tool = null; this.commit(d, g.from); }
  }

  // ---- dibujo
  paint() { if (this.pend) return; this.pend = true; requestAnimationFrame(() => { this.pend = false; if (this.on) this.draw(); }); }
  draw() {
    const { c, tr, d, r, W, H, k } = this, def = tr.def, hw = def.width / SCALE; c.setTransform(r, 0, 0, r, 0, 0); c.fillStyle = '#0b0817'; c.fillRect(0, 0, W, H); c.lineJoin = 'round'; c.lineCap = 'butt';
    const [bx, by] = this.xy(-M.LIMIT, -M.LIMIT), bs = M.LIMIT * 2 * k; c.fillStyle = '#110d22'; c.fillRect(bx, by, bs, bs); c.strokeStyle = 'rgba(255,255,255,.055)'; c.lineWidth = 1; c.beginPath(); for (let v = -M.LIMIT; v <= M.LIMIT; v += 55) { const [x, y] = this.xy(v, v); c.moveTo(x, by); c.lineTo(x, by + bs); c.moveTo(bx, y); c.lineTo(bx + bs, y); } c.stroke();
    // La cinta se pinta de abajo hacia arriba para que los puentes tapen lo que cruza por debajo
    const ch = [], st = 4, P = tr.pos; for (let i = 0; i < tr.N; i += st) ch.push([i, P[i * 3 + 1]]); const y0 = Math.min(...ch.map((q) => q[1])); ch.sort((a, b) => a[1] - b[1]); const pt = (i) => this.xy(...M.toBoard(d, P[(i % tr.N) * 3], P[(i % tr.N) * 3 + 2]));
    for (const [i, y] of ch) {
      if (tr.gap[i] || tr.gap[(i + st) % tr.N]) continue; const h = clamp((y - y0) / 75, 0, 1), open = !tr.wallL[i]; c.beginPath(); for (let q = -1; q <= st + 1; q++) { const [x, z] = pt(i + q + tr.N); q < 0 ? c.moveTo(x, z) : c.lineTo(x, z); }
      c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = hw * 2 * k + 9; c.stroke(); c.strokeStyle = open ? '#4a4562' : def.color; c.lineWidth = hw * 2 * k + 4; c.stroke(); c.strokeStyle = tr.tunnel[i] ? '#0c0a18' : `hsl(${250 + h * 60} ${28 + h * 30}% ${20 + h * 42}%)`; c.lineWidth = hw * 2 * k - 1; c.stroke();
    }
    // Sentido de la carrera y salida
    c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 2; for (let s = 90; s < tr.length - 40; s += 150) { if (tr.inGap(s)) continue; const [x, y] = this.at(s + 5), a = this.at(s - 4, 5), b = this.at(s - 4, -5); c.beginPath(); c.moveTo(...a); c.lineTo(x, y); c.lineTo(...b); c.stroke(); }
    const w = def.width; for (let n = 0; n < 8; n++) for (let m = 0; m < 2; m++) { c.beginPath(); for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) c.lineTo(...this.at((m + v) * 4 - 4, -w + ((n + u) / 8) * 2 * w)); c.fillStyle = (n + m) % 2 ? '#0b0817' : '#fff'; c.fill(); }
    this.pieces(c);
    if (this.mode === 'mover' || this.sel?.k === 'p') d.p.forEach((p, i) => { const [x, y] = this.xy(p[0], p[2]), s = this.sel?.k === 'p' && this.sel.i === i; c.beginPath(); c.arc(x, y, s ? 11 : 7.5, 0, 7); c.fillStyle = s ? '#ffe14d' : i ? '#fff' : '#5effa0'; c.fill(); c.lineWidth = 3; c.strokeStyle = '#0b0817'; c.stroke(); const t = [i ? '' : 'Salida', p[3] === 'loop' ? 'Rizo' : p[3] === 'twist' ? 'Tirabuzón' : '', p[1] >= 1 ? `+${Math.round(p[1])} m` : ''].filter(Boolean).join(', '); if (t) this.label(t, x, y - 17); });
    for (const e of this.errs) for (const s of [e.s, e.s2]) if (s !== undefined && !['short', 'long'].includes(e.k)) { const [x, y] = this.at(s); c.beginPath(); c.arc(x, y, Math.max(18, hw * k * 1.5), 0, 7); c.strokeStyle = '#ff3f5e'; c.lineWidth = 4; c.stroke(); }
    if (this.g?.k === 'draw') { c.beginPath(); this.g.pts.forEach((p) => c.lineTo(...this.xy(...p))); c.strokeStyle = '#ffe14d'; c.lineWidth = 6; c.lineCap = 'round'; c.stroke(); const [x, y] = this.xy(...this.g.pts[0]); c.beginPath(); c.arc(x, y, 10, 0, 7); c.fillStyle = '#5effa0'; c.fill(); } else if (this.mode === 'dibujar') { c.fillStyle = 'rgba(11,8,23,.55)'; c.fillRect(0, 0, W, H); }
  }
  label(t, x, y) { const c = this.c; c.font = '600 13px "Chakra Petch",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; const w = c.measureText(t).width + 12; c.fillStyle = 'rgba(8,5,18,.82)'; c.fillRect(x - w / 2, y - 9, w, 18); c.fillStyle = '#fff'; c.fillText(t, x, y + 1); }
  pieces(c) {
    const { d, tr } = this, edit = this.mode === 'piezas', list = d.q || (this.auto?.tr === tr ? this.auto : (this.auto = Object.assign(M.toPieces(tr), { tr }))); c.save(); c.globalAlpha = edit ? 1 : .55;
    list.forEach((e, i) => {
      const s = this.qs(e), [x, y] = this.at(s, e.x * (tr.def.width - 2.4)), sel = d.q && this.sel?.k === 'q' && this.sel.i === i, bad = d.q && tr.bad.has(i), R = sel ? 15 : edit ? 12 : 9;
      if (e.k === 'portal' && !bad && edit) { const q = this.at(s + 190); c.setLineDash([6, 6]); c.beginPath(); c.moveTo(x, y); c.lineTo(...q); c.strokeStyle = '#24fff0'; c.lineWidth = 2; c.stroke(); c.setLineDash([]); c.beginPath(); c.arc(...q, 6, 0, 7); c.stroke(); }
      c.beginPath(); c.arc(x, y, R, 0, 7); c.fillStyle = sel ? '#fff' : '#120d24'; c.fill(); c.lineWidth = bad ? 4 : 2; c.strokeStyle = bad ? '#ff3f5e' : M.PIECES[e.k][1]; c.stroke(); c.save(); c.translate(x, y); const z = R / 18; c.scale(z, z); c.translate(-12, -12); c.lineWidth = 2 / Math.max(.6, z); c.strokeStyle = sel ? '#120d24' : M.PIECES[e.k][1]; c.stroke(this.paths[e.k]); c.restore();
    }); c.restore();
  }
}
