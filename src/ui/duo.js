// HUD de pantalla dividida: un panel por jugador y, en el centro, lo compartido (mapa y eventos).
import { ICONS } from './icons.js';
import { POWERS } from '../race/powers.js';
import { fmtTime, clamp } from '../core/util.js';

const num = (n) => Math.round(n).toLocaleString('es-CO');
/** Resumen de teclas de cada jugador; lo llena main.js con las teclas elegidas. */
export const DUO_KEYS = [[], []];
const HTML = `<div class="d-pos"><b></b><span></span></div><div class="d-lap"><span></span><time></time></div>
  <div class="d-toast"></div><div class="d-big"></div><div class="d-card"><strong></strong><span></span></div>
  <div class="d-combo"><span></span><b></b></div>
  <div class="d-item"><svg viewBox="0 0 24 24"><path/></svg><kbd></kbd></div>
  <div class="d-bars"><span></span><div class="fb flow"><i></i></div><kbd></kbd><div class="fb core"><i></i></div><kbd></kbd></div>
  <div class="d-speed"><b></b><span>km/h</span><div class="fb"><i></i></div></div><dl class="d-keys"></dl>`;

class Pane {
  constructor(i, r, pad) {
    const e = this.el = document.createElement('div'); e.className = `pane p${i}`; e.innerHTML = HTML; e.style.setProperty('--ac', r.veh.color); this.r = r; this.c = {}; const q = (s) => e.querySelector(s), k = DUO_KEYS[i];
    this.pos = q('.d-pos'); this.place = q('.d-pos b'); this.of = q('.d-pos span'); this.lap = q('.d-lap span'); this.time = q('.d-lap time'); this.toasts = q('.d-toast'); this.bigs = q('.d-big'); this.crd = q('.d-card'); this.cmb = q('.d-combo'); this.item = q('.d-item'); this.path = q('path'); this.flow = q('.flow i'); this.core = q('.core i'); this.bars = q('.d-bars'); this.kmh = q('.d-speed b'); this.sp = q('.d-speed'); this.en = q('.d-speed i'); this.keys = q('.d-keys');
    q('.d-bars span').textContent = r.veh.abilityName; const kb = e.querySelectorAll('kbd'); [3, 4, 5].forEach((n, j) => { kb[j].textContent = pad ? ['X', 'Y', '↑'][j] : k[n][1]; });
    this.keys.append(...(pad ? [['Mando', r.name], ['Derrape', 'A'], ['Turbo', 'B'], ['Poder', 'X'], ['Chaos', 'Y'], ['Transformar', '↑']] : k.slice(0, 6)).map(([a, b]) => { const d = document.createElement('div'), t = document.createElement('dt'), v = document.createElement('dd'); t.textContent = a; v.textContent = b; d.append(t, v); return d; }));
  }
  t(n, v) { if (this.c[n] !== v) { this.c[n] = v; this[n].textContent = v; } }
  toast(t, color) { const d = document.createElement('div'); d.textContent = t; d.style.color = color; this.toasts.append(d); while (this.toasts.children.length > 2) this.toasts.firstChild.remove(); setTimeout(() => d.remove(), 1300); }
  big(t, color) { const s = document.createElement('span'); s.textContent = t; s.style.color = color; this.bigs.replaceChildren(s); setTimeout(() => s.remove(), 860); }
  card(a, b, color, ms) { const c = this.crd; c.children[0].textContent = a; c.children[1].textContent = b; c.style.setProperty('--cc', color); c.classList.add('on'); clearTimeout(this.ct); this.ct = setTimeout(() => c.classList.remove('on'), ms); }
  combo(label, score, cls, ms) { const c = this.cmb; c.children[0].textContent = label; c.children[1].textContent = score; c.className = 'd-combo on ' + cls; clearTimeout(this.cbt); this.cbt = setTimeout(() => c.classList.remove('on'), ms); }
  pop(up) { this.pos.classList.remove('up', 'dn'); void this.pos.offsetWidth; this.pos.classList.add(up ? 'up' : 'dn'); }
  update(race) {
    const r = this.r; this.t('place', String(r.place)); this.t('of', `de ${race.racers.length}`);
    this.t('lap', r.finished ? 'Terminaste' : race.mode === 'elim' ? `Cae el último en ${Math.max(0, Math.ceil(race.elimT))}` : `Vuelta ${clamp(r.lap, 1, race.laps)}/${race.laps}`); this.t('time', fmtTime(race.state === 'countdown' ? 0 : r.time)); this.t('kmh', String(Math.round(r.speed * 4.1)));
    this.flow.style.transform = `scaleX(${r.t.moment > 0 ? r.t.moment / 5.5 : r.flow})`; this.core.style.transform = `scaleX(${r.core})`; this.en.style.transform = `scaleX(${r.energy})`;
    this.bars.classList.toggle('full', r.flow >= 1); this.sp.classList.toggle('boost', r.boosting); this.keys.classList.toggle('off', race.time > 3.5);
    if (this.c.it !== r.item) { this.c.it = r.item; const p = POWERS[r.item]; this.item.classList.toggle('has', !!p); this.path.setAttribute('d', p ? ICONS[r.item] : ''); if (p) this.item.style.setProperty('--ic', p.color); }
  }
}

export class DuoHud {
  constructor(race, pads) { this.panes = race.players.map((r, i) => new Pane(i, r, pads[i])); document.getElementById('duo').replaceChildren(...this.panes.map((p) => p.el)); }
  /** Jugador -1: el mensaje es para los dos. */
  to(who, f) { this.panes.forEach((p, i) => { if (who < 0 || who === i) f(p); }); }
  bank(who, d) { this.to(who, (p) => p.combo(d.clean ? (d.chaos ? '¡CHAOS COMBO!' : 'Combo cerrado') : 'Combo roto', num(d.score), d.clean ? 'done' : 'lost', 1500)); }
  combo(who, d) { this.to(who, (p) => p.combo(`${d.label} +${num(d.v)}`, num(d.pts) + (d.mult > 1 ? ` x${d.mult}` : ''), '', 3400)); }
  update(race) { for (const p of this.panes) p.update(race); }
}
