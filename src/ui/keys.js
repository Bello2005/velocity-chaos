// Panel de controles: se toca una tecla, se pulsa la nueva y listo.
import { ACTIONS, bind, reset, keyName } from '../data/keys.js';
const $ = (id) => document.getElementById(id), el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; };
const SCOPES = [['solo', 'Un jugador'], ['p1', 'Jugador 1'], ['p2', 'Jugador 2']];

export class KeyPanel {
  /** cb: { get(): teclas, set(teclas), real: nombres del teclado, learn(code, letra) } */
  constructor(cb) {
    this.cb = cb; this.scope = 'solo'; this.wait = null;
    // En captura: mientras se espera una tecla, ni Esc ni Espacio deben hacer otra cosa
    addEventListener('keydown', (e) => { if (!this.wait) return; e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) this.press(e); }, true);
    addEventListener('keyup', (e) => { if (this.eat === e.code) { this.eat = null; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    addEventListener('pointerdown', (e) => { if (this.wait && !e.target.closest?.('.key')) this.stop(); }, true); addEventListener('blur', () => this.stop());
    $('k-reset').addEventListener('click', () => { this.stop(); cb.set(reset(cb.get(), this.scope)); this.paint(); this.say('Volvieron las teclas de siempre.'); });
  }
  say(t) { $('k-msg').textContent = t; }
  stop() { if (this.wait) { this.wait = null; this.paint(); this.say(''); } }
  press(e) {
    const [action, slot] = this.wait; this.eat = e.code; if (e.code === 'Escape') { this.stop(); return; }
    if (e.key?.length === 1) this.cb.learn(e.code, e.key); const r = bind(this.cb.get(), this.scope, action, slot, e.code); if (!r.ok) { this.say(r.msg); return; }
    this.wait = null; this.cb.set(r.keys); this.paint(); this.say(r.msg || 'Listo, guardada.'); this.btn(action, slot)?.focus({ preventScroll: true });
  }
  btn(a, i) { return $('keylist').querySelector(`[data-a="${a}"][data-i="${i}"]`); }
  open(scope) { if (scope) this.scope = scope; this.wait = null; this.say(''); this.paint(); }
  paint() {
    const K = this.cb.get()[this.scope]; $('k-scope').replaceChildren(...SCOPES.map(([v, t]) => { const b = el('button', { type: 'button', textContent: t }); b.setAttribute('aria-pressed', v === this.scope); b.addEventListener('click', () => this.open(v)); return b; }));
    $('keylist').replaceChildren(...ACTIONS.filter(([a]) => K[a]).map(([a, t]) => el('div', {}, el('span', { textContent: t }), el('span', { className: 'pair' }, ...K[a].map((c, i) => {
      const w = this.wait?.[0] === a && this.wait[1] === i, b = el('button', { type: 'button', className: 'key' + (w ? ' wait' : c ? '' : ' none'), textContent: w ? 'Pulsa una tecla' : c ? keyName(c, this.cb.real) : '+', disabled: c === 'Escape' }); b.dataset.a = a; b.dataset.i = i; b.setAttribute('aria-label', `${t}: ${c ? keyName(c, this.cb.real) : 'agregar otra tecla'}`);
      b.addEventListener('click', () => { this.wait = [a, i]; this.paint(); this.say('Pulsa la tecla nueva. Esc cancela.'); }); return b;
    })))));
  }
}
