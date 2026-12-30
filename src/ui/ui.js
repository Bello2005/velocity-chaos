// Interfaz: pantallas, HUD y minimapa. No conoce la simulación por dentro; recibe datos y los pinta.
import { ICONS } from './icons.js';
import { POWERS } from '../race/powers.js';
import { fmtTime, clamp } from '../core/util.js';
import { EVENTS, WARN } from '../race/events.js';
import { PERSONAS } from '../data/rivals.js';
import { DuoHud } from './duo.js';
import { CATALOG } from '../data/custom.js';
import { CUPS, ACHIEVEMENTS, cupOpen, owns, medalFor } from '../data/progress.js';

const num = (n) => Math.round(n).toLocaleString('es-CO');

export const $ = (id) => document.getElementById(id);
const el = (t, props = {}, ...kids) => { const e = Object.assign(document.createElement(t), props); e.append(...kids); return e; };

export class UI {
  constructor(audio) {
    this.audio = audio; this.cur = 'boot'; this.sheets = []; this.cache = {};
    document.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && !b.closest('#touch')) audio.fx(b.classList.contains('cta') ? 'ok' : b.classList.contains('back') ? 'back' : 'ui'); });
    document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => this.close()));
    this.map = $('h-map').getContext('2d');
  }
  show(id) { document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('show', s.id === id)); this.sheets = []; this.cur = id; $(id).querySelector('.cta')?.focus({ preventScroll: true }); if (matchMedia('(pointer: coarse)').matches) document.activeElement?.blur(); }
  open(id) { this.sheets.push(id); $(id).style.zIndex = 6 + this.sheets.length; // la última siempre arriba, sin importar el orden en el HTML
    $(id).classList.add('show'); $(id).querySelector('.cta')?.focus({ preventScroll: true }); }
  close() { const s = this.sheets.pop(); if (s) $(s).classList.remove('show'); this.onclose?.(s); }
  fade(on) { $('fade').classList.toggle('on', on); return new Promise((r) => setTimeout(r, 360)); }
  accent(a, b) { const s = document.documentElement.style; s.setProperty('--ac', a); if (b) s.setProperty('--ac2', b); }
  /** Grupo de opciones excluyentes. */
  seg(id, opts, value, on) { const box = $(id); box.replaceChildren(...opts.map(([v, label]) => { const b = el('button', { textContent: label, type: 'button' }); b.setAttribute('aria-pressed', v === value); b.addEventListener('click', () => { box.querySelectorAll('button').forEach((q) => q.setAttribute('aria-pressed', q === b)); on(v); }); return b; })); }
  text(id, v) { if (this.cache[id] !== v) { this.cache[id] = v; $(id).textContent = v; } }
  cls(id, c, on) { const k = id + c; if (this.cache[k] !== on) { this.cache[k] = on; $(id).classList.toggle(c, on); } }

  // ---- menús
  car(v, i, n) {
    this.accent(v.color); $('car-name').textContent = v.name; $('car-tag').textContent = v.tag; $('car-abil').textContent = v.abilityName; $('car-abiltext').textContent = v.abilityText;
    $('car-bars').replaceChildren(...['Velocidad', 'Aceleración', 'Manejo', 'Resistencia'].flatMap((t, k) => { const d = el('dd', {}, ...Array.from({ length: 10 }, (_, q) => el('i', { className: q < v.bars[k] ? 'on' : '' }))); d.setAttribute('aria-label', `${v.bars[k]} de 10`); return [el('dt', { textContent: t }), d]; }));
    $('car-dots').replaceChildren(...Array.from({ length: n }, (_, q) => el('i', { className: q === i ? 'on' : '' })));
  }
  track(w, tr, best) {
    this.accent(w.color, w.color2); $('tr-name').textContent = w.name; $('tr-tag').textContent = w.tag; this.facts('tr-facts', [['Longitud', (tr.length / 1000).toFixed(2).replace('.', ',') + ' km'], ['Saltos', tr.gaps.length], ['Atajos', tr.portals.length], ['Mejor vuelta', best ? fmtTime(best) : 'Sin marca']]);
  }
  facts(id, list) { $(id).replaceChildren(...list.map(([a, b]) => el('div', {}, el('dt', { textContent: a }), el('dd', { textContent: b })))); }
  cards(worlds, tracks, sel, on) {
    $('tr-cards').classList.toggle('many', worlds.length > 5); $('tr-cards').replaceChildren(...worlds.map((w) => { const c = el('canvas', { width: 168, height: 168 }), b = el('button', { type: 'button' }, c, el('span', { textContent: w.short })); b.style.setProperty('--c', w.color); b.setAttribute('aria-pressed', w.id === sel); this.outline(c.getContext('2d'), tracks[w.id], 168, w.id === sel ? '#0a0714' : w.color, 7); b.addEventListener('click', () => on(w.id)); return b; })); $('tr-cards').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  /** Mis pistas. `list`: [{ d, tr, ok }]. */
  mine(list, on) {
    $('mk-empty').hidden = list.length > 0;
    $('mk-list').replaceChildren(...list.map(({ d, tr, ok }) => {
      const c = el('canvas', { width: 220, height: 220 }), b = (t, f, cls = '') => { const q = el('button', { type: 'button', textContent: t, className: cls }); q.addEventListener('click', () => f(d, q)); return q; }, go = b(ok ? 'Correr' : 'Arreglar', ok ? on.race : on.edit, 'go'); this.outline(c.getContext('2d'), tr, 220, tr.def.color, 8);
      const e = el('article', {}, c, el('strong', { textContent: d.name }), el('span', { textContent: ok ? `${(tr.length / 1000).toFixed(2).replace('.', ',')} km, ${tr.def.tag.replace('Tu pista en ', '')}` : 'Todavía no se puede correr' }), el('div', { className: 'btns' }, go, b('Editar', on.edit), b('Compartir', on.share), b('Duplicar', on.copy), b('Borrar', on.del))); e.style.setProperty('--c', tr.def.color); return e;
    }));
  }
  /** Repeticiones guardadas. `list`: [{ m: ficha, tr, place, info }]. */
  tapes(list, on) {
    $('tp-empty').hidden = list.length > 0;
    $('tp-list').replaceChildren(...list.map(({ m, tr, info }) => {
      const c = el('canvas', { width: 220, height: 220 }), b = (t, f, cls = '') => { const q = el('button', { type: 'button', textContent: t, className: cls }); q.addEventListener('click', () => f(m, q)); return q; }, n = el('input', { type: 'text', value: m.name, maxLength: 32, autocomplete: 'off' }); n.setAttribute('aria-label', 'Nombre de la repetición'); n.addEventListener('change', () => { n.value = on.name(m, n.value); n.blur(); }); this.outline(c.getContext('2d'), tr, 220, tr.def.color, 8);
      const e = el('article', {}, c, n, el('span', { textContent: info }), el('div', { className: 'btns' }, b('Ver', on.play, 'go'), b('Descargar', on.file), b('Borrar', on.del))); e.style.setProperty('--c', tr.def.color); return e;
    }));
  }
  fit(tr, size, pad) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < tr.N; i++) { const x = tr.pos[i * 3], z = tr.pos[i * 3 + 2]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } const k = (size - pad * 2) / Math.max(x1 - x0, z1 - z0); return (x, z) => [size / 2 + (x - (x0 + x1) / 2) * k, size / 2 + (z - (z0 + z1) / 2) * k]; }
  outline(c, tr, size, color, w) { const f = this.fit(tr, size, 16); c.beginPath(); for (let i = 0; i <= tr.N; i += 4) { const j = i % tr.N, p = f(tr.pos[j * 3], tr.pos[j * 3 + 2]); i ? c.lineTo(...p) : c.moveTo(...p); } c.closePath(); c.lineJoin = 'round'; c.lineWidth = w; c.strokeStyle = color; c.stroke(); return f; }

  /** Garaje: categorías y opciones. `sel` es lo que se está probando; puede no estar comprado. */
  garage(v, cat, sel, prog, on) {
    this.accent(v.color); $('g-name').textContent = v.name; $('g-credits').textContent = num(prog.credits);
    this.seg('g-cats', Object.entries(CATALOG).map(([k, c]) => [k, c.label]), cat, on.cat);
    $('g-items').replaceChildren(...CATALOG[cat].items.map(([id, label, cost, hex]) => { const own = owns(prog, cat, id), b = el('button', { type: 'button' }, el('i'), el('span', { textContent: label }), el('small', { textContent: own ? '' : num(cost) })); if (hex !== undefined) b.firstChild.style.background = hex || { paint: v.paint, glow: v.glow, thrust: v.thrust }[cat]; else b.firstChild.remove(); b.setAttribute('aria-pressed', (sel || 'serie') === id); b.addEventListener('click', () => on.pick(id)); return b; }));
    const it = CATALOG[cat].items.find((i) => i[0] === (sel || 'serie')), own = owns(prog, cat, it[0]), can = prog.credits >= it[2]; $('g-buy').hidden = own; $('g-buy').disabled = !can; $('g-buy').textContent = `Comprar por ${num(it[2])}`; $('g-note').textContent = own ? 'Puesto' : can ? 'Estás probándolo' : `Te faltan ${num(it[2] - prog.credits)}`;
  }
  cups(prog, worlds, cur, on) {
    $('c-credits').textContent = num(prog.credits);
    $('cup-list').replaceChildren(...CUPS.map((c, i) => { const open = cupOpen(prog, i), best = prog.cups[c.id], b = el('button', { type: 'button', disabled: !open }, el('strong', { textContent: c.name }), el('span', { textContent: open ? c.text : `Haz podio en la ${CUPS[i - 1].name}` }), el('small', { textContent: c.races.map((r) => worlds.find((w) => w.id === r).short).join(', ') }), el('em', { textContent: cur?.id === c.id ? `Sigue en la carrera ${cur.i + 1} de 4` : best ? (best === 1 ? 'Ganada' : `Mejor puesto: ${best}.º`) : open ? `Premio: ${num(c.prize)}` : 'Cerrada' })); b.style.setProperty('--c', worlds.find((w) => w.id === c.races[0]).color); b.addEventListener('click', () => on(c)); return b; }));
  }
  profile(prog) {
    const s = prog.stats; this.facts('pf-stats', [['Carreras', num(s.races)], ['Victorias', num(s.wins)], ['Podios', num(s.podiums)], ['Mejor combo', num(s.bestCombo)], ['Derrape', (s.drift / 1000).toFixed(1) + ' km'], ['Acrobacias', num(s.tricks)], ['Chaos Moments', num(s.moments)], ['Copas', num(s.cups)]]);
    $('pf-ach').replaceChildren(...ACHIEVEMENTS.map(([id, n, t]) => el('li', { className: prog.ach.includes(id) ? 'on' : '' }, el('b', { textContent: n }), el('span', { textContent: t }))));
  }

  // ---- carrera
  startHud(race) {
    this.cache = {}; this.race = race; const p = race.player, v = p.veh;
    this.accent(v.color, race.track.def.color2);
    this.base = document.createElement('canvas'); this.base.width = this.base.height = 360; const c = this.base.getContext('2d'); this.outline(c, race.track, 360, 'rgba(5,3,14,.6)', 20); this.mf = this.outline(c, race.track, 360, 'rgba(255,255,255,.85)', 9);
    c.fillStyle = '#ffe14d'; for (const q of race.track.portals) { const [x, y] = this.mf(race.track.pos[race.track.idx(q.s) * 3], race.track.pos[race.track.idx(q.s) * 3 + 2]); c.beginPath(); c.arc(x, y, 7, 0, 7); c.fill(); }
    this.text('h-abil', v.abilityName); this.text('h-total', String(race.racers.length)); for (const c of ['h-combo', 'h-radio', 'h-event']) $(c).classList.remove('on'); $('h-pos').style.display = $('h-rank').style.display = race.racers.length > 1 ? '' : 'none'; $('h-item').style.display = race.mode === 'trial' ? 'none' : ''; this.item(null); $('h-toast').replaceChildren(); $('h-big').replaceChildren(); $('h-card').classList.remove('on'); $('h-best').textContent = '';
    this.rankRows = race.racers.map((r) => { const li = el('li', { textContent: r.name, className: r.isPlayer ? 'me' : '' }); li.style.setProperty('--c', r.veh.color); return li; }); this.rankKey = '';
  }
  /** Pantalla dividida: `who` dice a qué jugador va cada mensaje (-1: a los dos). */
  startDuo(race, layout, pads) { const b = document.body.classList; b.remove('duo', 'duo-h', 'duo-v'); this.duo = null; this.who = -1; if (race.players.length < 2) { $('duo').replaceChildren(); return; } b.add('duo', 'duo-' + layout); this.duo = new DuoHud(race, pads); }
  item(id) { if (this.cache.item === id) return; this.cache.item = id; const b = $('h-item'), p = POWERS[id]; b.classList.remove('has'); void b.offsetWidth; $('h-icon').innerHTML = `<path d="${ICONS[id || 'nitro']}"/>`; $('h-icon').style.visibility = p ? 'visible' : 'hidden'; $('h-iname').textContent = p ? p.name : ''; if (p) { b.style.setProperty('--ic', p.color); b.classList.add('has'); } }
  /** Combo activo: última maniobra, puntos y multiplicador. */
  combo(d) { if (this.duo) return this.duo.combo(this.who, d); $('h-move').textContent = `${d.label} +${num(d.v)}`; $('h-pts').textContent = num(d.pts); $('h-mult').textContent = d.mult > 1 ? `x${d.mult}` : ''; const c = $('h-combo'); c.classList.remove('hit', 'done', 'lost'); void c.offsetWidth; c.classList.add('on', 'hit'); clearTimeout(this.cbt); }
  bank(d) { if (this.duo) return this.duo.bank(this.who, d); const c = $('h-combo'); $('h-move').textContent = d.clean ? (d.chaos ? '¡CHAOS COMBO!' : 'Combo cerrado') : 'Combo roto'; $('h-pts').textContent = num(d.score); $('h-mult').textContent = ''; c.classList.remove('hit'); c.classList.add(d.clean ? 'done' : 'lost'); clearTimeout(this.cbt); this.cbt = setTimeout(() => c.classList.remove('on', 'done', 'lost'), 1500); }
  radio(from, text) { $('h-rname').textContent = `${from.name}, ${PERSONAS[from.persona].label.toLowerCase()}`; $('h-rtext').textContent = text; const r = $('h-radio'); r.style.setProperty('--c', from.veh.color); r.classList.add('on'); clearTimeout(this.rt); this.rt = setTimeout(() => r.classList.remove('on'), 3200); }
  eventBar(E) {
    const c = E.cur; this.cls('h-event', 'on', !!c); if (!c) return; const e = EVENTS[c.id]; if (this.cache.ev !== c.id) { this.cache.ev = c.id; $('h-event').style.setProperty('--c', e.color); }
    this.cls('h-event', 'warn', !c.on); this.text('h-evname', c.on ? e.name : `${e.name} en ${Math.max(1, Math.ceil(WARN - c.t))}`); this.text('h-evtext', e.text); $('g-event').style.transform = `scaleX(${c.on ? 1 - c.t / e.dur : c.t / WARN})`;
  }
  toast(t, color = '#fff') { if (this.duo) return this.duo.to(this.who, (p) => p.toast(t, color)); const box = $('h-toast'), d = el('div', { textContent: t }); d.style.color = color; box.append(d); while (box.children.length > 2) box.firstChild.remove(); setTimeout(() => d.remove(), 1300); }
  hideCard() { $('h-card').classList.remove('on'); }
  big(t, color = '#fff') { if (this.duo && this.who >= 0) return this.duo.to(this.who, (p) => p.big(t, color)); const s = el('span', { textContent: t }); s.style.color = color; $('h-big').replaceChildren(s); setTimeout(() => s.remove(), 860); }
  card(a, b, color, ms = 2600, low = false) { if (this.duo && this.who >= 0) return this.duo.to(this.who, (p) => p.card(a, b, color, ms)); const c = $('h-card'); c.classList.toggle('low', low); c.children[0].textContent = a; c.children[1].textContent = b; c.style.setProperty('--cc', color); c.classList.add('on'); clearTimeout(this.ct); this.ct = setTimeout(() => c.classList.remove('on'), ms); }
  place(up) { if (this.duo) return this.duo.to(this.who, (p) => p.pop(up)); const p = $('h-pos'); p.classList.remove('up', 'dn'); void p.offsetWidth; p.classList.add(up ? 'up' : 'dn'); setTimeout(() => p.classList.remove('up', 'dn'), 500); }

  // ---- repetición
  startReplay(rec, on) {
    const bar = $('rp-seek'); bar.max = rec.t; $('rp-marks').replaceChildren(...rec.marks.map((m) => { const b = el('button', { type: 'button', title: m.label }); b.setAttribute('aria-label', `Ir a: ${m.label}`); b.style.left = (m.t / rec.t) * 100 + '%'; b.addEventListener('click', () => on.mark(m)); return b; }));
    this.seg('rp-speed', [[.25, '¼'], [.5, '½'], [1, '1x'], [2, '2x']], 1, on.speed); this.cache = {};
  }
  replay(t, len, name, label, st) { if (!this.dragging) $('rp-seek').value = t; this.text('rp-time', `${fmtTime(this.dragging ? +$('rp-seek').value : t).slice(0, -2)} de ${fmtTime(len).slice(0, -2)}`); this.text('rp-car', name); this.text('rp-label', label); this.text('rp-play', st.paused ? 'Seguir' : 'Pausar'); this.text('rp-cam', st.cam); if (this.cache.sum !== st.sum) { this.cache.sum = st.sum; $('rp-sum').setAttribute('aria-pressed', st.sum); } }

  hud(race, t) {
    const p = race.player, tr = race.track; if (this.duo) { this.duo.update(race); this.eventBar(race.events); this.minimap(race, t); return; }
    this.text('h-place', String(p.place)); const m = race.mode;
    this.text('h-lapn', m === 'elim' ? `cae el último en ${Math.max(0, Math.ceil(race.elimT))}` : m === 'stunt' ? `${num(p.combo.total)} puntos` : `${clamp(p.lap, 1, race.laps)}/${race.laps}`); this.cls('h-lap', 'nolap', m === 'elim' || m === 'stunt'); this.cls('h-lap', 'hurry', (m === 'elim' && race.elimT < 5 && race.state === 'racing') || (m === 'stunt' && race.timeLeft < 10)); this.text('h-time', m === 'stunt' ? fmtTime(Math.max(0, race.timeLeft)) : fmtTime(race.state === 'countdown' ? 0 : p.time));
    if (p.combo.t > 0) $('g-combo').style.transform = `scaleX(${p.air || p.drift ? 1 : p.combo.t / 3.4})`; $('g-core').style.transform = `scaleX(${p.core})`; this.cls('h-flow', 'low', p.core < .25); this.cls('h-flow', 'morph', !!p.mode); this.cls('h-flow', 'live', p.t.moment > 0); this.eventBar(race.events); this.text('h-kmh', String(Math.round(p.speed * 4.1)));
    $('g-speed').style.strokeDasharray = `${clamp(p.speed / 125, 0, 1) * 100} 100`; $('g-turbo').style.strokeDasharray = `${p.energy * 100} 100`; $('g-flow').style.transform = `scaleX(${p.t.moment > 0 ? p.t.moment / 5.5 : p.flow})`;
    this.cls('h-speed', 'boost', p.boosting); this.cls('h-flow', 'full', p.flow >= 1); this.item(p.item); this.cls('h-drift', 'on', !!p.drift);
    if (p.drift) { const T = [0, .55, 1.3, 2.3]; [...$('h-drift').children].forEach((e, i) => e.style.setProperty('--f', clamp((p.charge - T[i]) / (T[i + 1] - T[i]), 0, 1) * 100 + '%')); }
    // Indicador de curva: avisa antes de las cerradas
    let k = 0; for (let q = 45; q < 125; q += 20) { const c = tr.curvature(p.s + q); if (Math.abs(c) > Math.abs(k)) k = c; } const on = Math.abs(k) > .0062 && Math.abs(tr.curvature(p.s)) < .005 && race.state === 'racing'; this.cls('h-turn', 'ev', !!race.events.cur); $('h-turn').style.opacity = on ? .55 + .45 * Math.sin(t * 14) : 0; if (on) this.cls('h-turn', 'l', k < 0);
    const key = race.order.map((r) => r.name).join(); if (key !== this.rankKey) { this.rankKey = key; $('h-rank').replaceChildren(...race.order.map((r) => this.rankRows[race.racers.indexOf(r)])); }
    this.minimap(race, t);
  }
  minimap(race, t) {
    if (!(t - (this.mt || 0) > .05 || t < this.mt)) return; this.mt = t; const c = this.map; c.clearRect(0, 0, 360, 360); c.drawImage(this.base, 0, 0); for (const r of [...race.order].reverse()) if (!r.isPlayer) this.dot(c, r, 9, r.veh.color);
    race.players.forEach((r, i) => { this.dot(c, r, this.duo ? 19 : 14, '#fff', '#0a0714'); if (!this.duo) return; const k = r.track.idx(r.s) * 3, [x, y] = this.mf(r.track.pos[k], r.track.pos[k + 2]); c.fillStyle = '#0a0714'; c.font = '700 28px "Chakra Petch"'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(i + 1, x, y + 1); });
  }
  dot(c, r, s, f, st = '#0a0714') { const i = r.track.idx(r.s) * 3, [x, y] = this.mf(r.track.pos[i], r.track.pos[i + 2]); c.beginPath(); c.arc(x, y, s, 0, 7); c.fillStyle = f; c.fill(); c.lineWidth = 4; c.strokeStyle = st; c.stroke(); }

  results(race, best, info = {}) {
    const st = race.standings(), p = race.player, pos = st.findIndex((q) => q.r === p) + 1;
    $('r-title').textContent = pos === 1 ? '¡Victoria!' : pos <= 3 ? `¡Podio! ${pos}.º` : `${pos}.º lugar`; $('r-sub').textContent = race.track.def.short + (best ? ': nueva mejor vuelta' : '');
    if (race.mode === 'trial') $('r-title').textContent = fmtTime(Math.min(...p.laps)); if (race.mode === 'stunt') { const md = medalFor(p.combo.total); $('r-title').textContent = md ? `¡${md}!` : 'Casi'; $('r-sub').textContent = `${num(p.combo.total)} puntos. Bronce 15.000, plata 35.000, oro 60.000`; } if (race.mode === 'elim') $('r-title').textContent = pos === 1 ? '¡Último en pie!' : `Eliminado: ${pos}.º`;
    if (info.cup) { $('r-sub').textContent = info.cup.done ? `${info.cup.name}: final` : `${info.cup.name}: carrera ${info.cup.i} de 4`; if (info.cup.done) $('r-title').textContent = info.cup.place === 1 ? '¡Copa ganada!' : `${info.cup.place}.º en la copa`; }
    $('r-list').style.display = race.racers.length > 1 ? '' : 'none'; if (info.cup) $('r-list').replaceChildren(...info.cup.table.map(([n, pt], i) => el('li', { className: n === 'TÚ' ? 'me' : '' }, el('b', { textContent: i + 1 }), el('span', { textContent: n }), el('time', { textContent: `${pt} puntos` })))); else $('r-list').replaceChildren(...st.map((q, i) => { const li = el('li', { className: q.r.isPlayer ? 'me' : '' }, el('b', { textContent: i + 1 }), el('span', {}, q.r.name, el('small', { textContent: q.r.veh.name })), el('time', { textContent: (q.est ? '~' : '') + fmtTime(q.time) })); li.style.animationDelay = i * .07 + 's'; return li; }));
    this.facts('r-stats', [['Mejor vuelta', p.laps.length ? fmtTime(Math.min(...p.laps)) : 'Sin vuelta'], ['Mejor combo', num(p.combo.best)], ['Derrape', Math.round(p.stats.drift) + ' m'], ['Acrobacias', p.stats.tricks], ['Velocidad máxima', Math.round(p.stats.top * 4.1) + ' km/h']]);
    $('r-pay').textContent = `Ganaste ${num(info.credits || 0)} créditos. Semilla ${race.seed}.` + (info.ach?.length ? ` Logro nuevo: ${info.ach.map((a) => a[1]).join(', ')}.` : '') + (info.car ? ' ¡Desbloqueaste el AURUM JAGUA!' : ''); $('r-again').textContent = info.cup ? (info.cup.done ? 'Ver copas' : 'Siguiente carrera') : 'Otra vez'; $('r-next').hidden = !!info.cup;
    if (race.players.length > 1) {
      const [a, b] = st.filter((q) => q.r.isPlayer), pl = race.players, row = (t, f) => [t, pl.map(f).join(' / ')]; $('r-title').textContent = `¡Gana ${a.r.name}!`; $('r-sub').textContent = `${race.track.def.short}: ${a.r.name} ${st.indexOf(a) + 1}.º, ${b.r.name} ${st.indexOf(b) + 1}.º`;
      this.facts('r-stats', [row('Mejor combo', (q) => num(q.combo.best)), row('Mejor vuelta', (q) => (q.laps.length ? fmtTime(Math.min(...q.laps)) : 'Sin vuelta')), row('Velocidad máxima', (q) => Math.round(q.stats.top * 4.1) + ' km/h'), row('Golpes recibidos', (q) => q.stats.hits)]);
      $('r-pay').textContent = `Carrera entre amigos: no suma créditos ni récords. Semilla ${race.seed}.`; $('r-again').textContent = 'Revancha';
    }
    this.show('results'); return pos;
  }
}
