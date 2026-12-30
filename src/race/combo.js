// Acrobacias y combos. Cada acción suma a una cadena; variar multiplica, repetir se devalúa.
import { clamp } from '../core/util.js';

const WINDOW = 3.4, MAX_MULT = 8;
export const MOVES = {
  drift1: ['Derrape', 80], drift2: ['Buen derrape', 180], drift3: ['Derrape perfecto', 340],
  roll: ['Tonel', 260], flip: ['Mortal', 300], spin: ['Giro 360°', 300],
  air: ['Gran salto', 160], perfect: ['Aterrizaje perfecto', 220], glide: ['Planeo', 150],
  overtake: ['Adelantamiento', 200], near: ['Por un pelo', 140], dodge: ['Esquive', 240], attack: ['Golpe certero', 220],
  ring: ['Anillo', 130], portal: ['Atajo dimensional', 240], smash: ['Demolición', 50], slip: ['Rebufo', 90], moment: ['Chaos Moment', 400],
};
const kindOf = (id) => id.replace(/\d$/, '');

export class Combo {
  constructor(r) { this.r = r; this.total = 0; this.best = 0; this.heat = {}; this.reset(); }
  reset() { this.pts = 0; this.t = 0; this.kinds = new Set(); this.chain = []; }
  get mult() { return clamp(this.kinds.size, 1, MAX_MULT); }

  add(id) {
    const [label, base] = MOVES[id], k = kindOf(id), h = this.heat[k] || 0;
    const v = Math.round(base * .5 ** h / 10) * 10; // repetir la misma acción vale la mitad cada vez
    this.heat[k] = Math.min(6, h + 1);
    if (v < 10) return;
    this.pts += v; if (h < 1.5) this.kinds.add(k); this.t = WINDOW; if (!this.chain.includes(label)) this.chain.push(label); if (this.chain.length > 6) this.chain.shift();
    this.r.emit('combo', { label, v, pts: this.pts, mult: this.mult });
  }

  /** Cierra la cadena. Si terminó en accidente se cobra solo la base, sin multiplicador, y a la mitad. */
  bank(clean = true) {
    if (!this.pts) return;
    const mult = clean ? this.mult : 1, score = Math.round(clean ? this.pts * mult : this.pts * .5), chain = this.chain.slice(), kinds = new Set(this.kinds);
    this.reset(); this.total += score; this.best = Math.max(this.best, score);
    if (clean) { this.r.addEnergy(Math.min(.35, score / 7000)); this.r.addFlow(Math.min(.22, score / 9000)); }
    const chaos = kinds.has('drift') && (kinds.has('roll') || kinds.has('flip') || kinds.has('spin')) && kinds.has('perfect');
    this.r.emit('bank', { score, mult, clean, chain, chaos: clean && chaos });
  }

  update(dt) {
    for (const k in this.heat) this.heat[k] = Math.max(0, this.heat[k] - dt * .085); // ~12 s para recuperar una acción gastada
    if (this.t > 0 && !this.r.air && !this.r.drift) { this.t -= dt; if (this.t <= 0) this.bank(true); }
  }

  on(type, d) {
    const r = this.r;
    switch (type) {
      case 'miniturbo': this.add('drift' + d.tier); break;
      case 'trick': this.add(d.axis); break;
      case 'land': if (d.air > 1.05) this.add('air'); if (d.air > .8 && Math.abs(r.yaw) < .16 && !d.failed) this.add('perfect'); break;
      case 'overtake': this.add('overtake'); break;
      case 'ring': case 'portal': case 'smash': this.add(type); break;
      case 'near': this.add('near'); break; case 'dodge': this.add('dodge'); break;
      case 'moment': this.add('moment'); break; case 'glided': this.add('glide'); break; case 'slipfull': this.add('slip'); break;
      case 'hit': case 'crash': case 'fall': case 'trickfail': this.bank(false); break;
    }
  }
}
