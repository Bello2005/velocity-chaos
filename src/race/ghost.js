// Fantasma de contrarreloj: guarda la mejor vuelta como muestras compactas y la reproduce.
const DT = .1;
export class GhostRec {
  constructor() { this.a = []; this.t = 0; }
  /** Llamar en cada paso con el corredor; `lapTime` arranca en cero en la línea de meta. */
  step(r, lapTime) { if (lapTime < this.t - DT) { this.a = []; this.t = 0; } while (lapTime >= this.t) { this.a.push(Math.round(r.s * 10), Math.round(r.x * 20), Math.round(r.h * 20)); this.t += DT; } }
  take() { const a = this.a; this.a = []; this.t = 0; return a; }
}
export class GhostPlay {
  constructor(data, length) { this.a = data.a; this.time = data.t; this.car = data.car; this.n = this.a.length / 3; this.L = length; }
  at(t, out = {}) {
    const k = Math.min(this.n - 1.001, Math.max(0, t / DT)), i = Math.floor(k), f = k - i, g = (j, c) => this.a[Math.min(this.n - 1, j) * 3 + c];
    let s0 = g(i, 0) / 10, s1 = g(i + 1, 0) / 10; if (s1 < s0 - this.L / 2) s1 += this.L; else if (s1 > s0 + this.L / 2) s0 += this.L;
    out.s = (s0 + (s1 - s0) * f) % this.L; out.x = (g(i, 1) + (g(i + 1, 1) - g(i, 1)) * f) / 20; out.h = (g(i, 2) + (g(i + 1, 2) - g(i, 2)) * f) / 20; out.v = (s1 - s0) / DT; return out;
  }
  /** Diferencia en segundos frente al fantasma en este punto de la vuelta (negativa: vas ganando). */
  delta(s, t) { let lo = 0, hi = this.n - 1; const at = (i) => { const q = this.a[i * 3] / 10; return i < 8 && q > this.L * .8 ? q - this.L : i > this.n - 8 && q < this.L * .2 ? q + this.L : q; }; while (lo < hi) { const m = (lo + hi) >> 1; if (at(m) < s) lo = m + 1; else hi = m; } return t - lo * DT; }
}
