import { DEFAULTS, HOLD, compile } from '../data/keys.js';
// Teclado, mando y pantalla táctil producen el mismo objeto de control, uno por jugador.
const blank = () => ({ throttle: 0, brake: 0, steer: 0, drift: false, turbo: false, trick: false });

export class Input {
  constructor() {
    this.ks = [{}, {}]; this.touch = {}; this.handlers = {}; this.active = false; this.duo = false; this.pads = [{}, {}]; this.isTouch = matchMedia('(pointer: coarse)').matches;
    this.cs = [blank(), blank()];
    this.setKeys(DEFAULTS);
    addEventListener('keydown', (e) => {
      if (!this.active) return; const h = this.keyOf(e.code); if (!h) return;
      if (HOLD.has(h[1])) this.ks[h[0]][h[1]] = true; else if (!e.repeat) this.fire(h[1], h[0]); e.preventDefault();
    });
    addEventListener('keyup', (e) => { const h = this.keyOf(e.code); if (h) this.ks[h[0]][h[1]] = false; });
    addEventListener('blur', () => { this.clear(); if (this.active) this.fire('blur'); });
  }
  setKeys(keys) { this.maps = compile(keys); this.clear(); }
  keyOf(code) { return this.maps[this.duo ? 'duo' : 'solo'][code]; }
  on(name, fn) { this.handlers[name] = fn; }
  fire(name, i = 0) { this.handlers[name]?.(i); }
  clear() { this.ks = [{}, {}]; this.touch = {}; }

  /** Conecta los botones táctiles. Acelerar es automático: en pantalla solo se decide. */
  bindTouch(root) {
    root.querySelectorAll('[data-hold]').forEach((b) => { const n = b.dataset.hold, set = (v) => (e) => { e.preventDefault(); this.touch[n] = v; b.classList.toggle('on', v); }; b.addEventListener('pointerdown', (e) => { try { b.setPointerCapture(e.pointerId); } catch { /* sin captura */ } set(true)(e); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, set(false)); });
    root.querySelectorAll('[data-tap]').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.fire(b.dataset.tap); }));
  }

  gamepads() { return [...(navigator.getGamepads?.() || [])].filter((q) => q?.connected); }
  /** Con dos mandos hay uno para cada quien; con uno solo, es del jugador 2 y el 1 usa el teclado. */
  padOf(i) { const g = this.gamepads(); return !this.duo ? (i ? null : g[0]) : g.length > 1 ? g[i] : i ? g[0] : null; }

  /** Controles de cada jugador en este cuadro. */
  read() { return this.duo ? [this._one(0), this._one(1)] : [this._one(0)]; }
  _one(i) {
    const k = this.ks[i], t = this.duo ? {} : this.touch, c = this.cs[i], was = this.pads[i], auto = this.isTouch && !this.duo; let gx = 0, gt = 0, gb = 0, gd = false, gn = false;
    const p = this.padOf(i);
    if (p) {
      const b = (n) => p.buttons[n]?.value || 0; gx = Math.abs(p.axes[0]) > .14 ? p.axes[0] : b(15) - b(14); gt = b(7); gb = b(6); gd = b(0) > .5 || b(5) > .5; gn = b(1) > .5 || b(4) > .5;
      for (const [n, a] of [[2, 'power'], [3, 'ability'], [12, 'transform'], [11, 'transform'], [8, 'camera'], [9, 'pause']]) { const on = b(n) > .5; if (on && !was[n]) this.fire(a, i); was[n] = on; }
    }
    c.steer = Math.max(-1, Math.min(1, (k.right || t.right ? 1 : 0) - (k.left || t.left ? 1 : 0) + gx));
    c.brake = k.down || t.brake ? 1 : gb; c.throttle = k.up || (auto && !t.brake) ? 1 : gt;
    c.drift = !!(k.drift || t.drift || gd); c.turbo = !!(k.turbo || t.turbo || gn); c.trick = c.drift;
    return c;
  }
}
