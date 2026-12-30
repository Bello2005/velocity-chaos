// Pista como listón sobre una curva cerrada.
// Toda la simulación ocurre en coordenadas de pista: s (avance), x (lateral), h (altura sobre el asfalto).
// Por eso un rizo o un tirabuzón son tan estables como una recta: "abajo" siempre es el asfalto.
import * as THREE from 'three';
import { clamp, lerp, smooth } from '../core/util.js';
import { placeFeatures } from './features.js';

const DS = 2; // metros entre muestras
export const SCALE = 1.3; // los puntos de worlds.js se estiran para vueltas de ~35 s
const Y = new THREE.Vector3(0, 1, 0);

function expandPoints(def) {
  const out = [];
  const flat = (e) => new THREE.Vector3(e[0] * SCALE, e[1], e[2] * SCALE);
  def.points.forEach((e, i) => {
    if (Array.isArray(e)) { out.push({ p: flat(e), up: Y, roll: e[3]?.roll ?? null, mark: e[3]?.mark }); return; }
    // Rizo vertical: un círculo que se corre de lado para que la salida no choque con la entrada.
    const a = flat(def.points[i - 1]), fwd = new THREE.Vector3(e.dir?.[0] ?? 0, 0, e.dir?.[1] ?? -1), side = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const p0 = a.clone().addScaledVector(fwd, 75), r = e.loop, N = 14;
    for (let k = 0; k <= N; k++) {
      const t = (k / N) * Math.PI * 2;
      const c = p0.clone().addScaledVector(side, e.shift * smooth(0, 1, k / N)).addScaledVector(Y, r);
      const up = Y.clone().multiplyScalar(Math.cos(t)).addScaledVector(fwd, -Math.sin(t));
      out.push({ p: c.addScaledVector(up, -r), up, roll: null, loop: true, mark: k === N / 2 ? e.mark : undefined });
    }
  });
  return out;
}

export class Track {
  constructor(def) {
    this.def = def;
    const nodes = expandPoints(def), n = nodes.length;
    const curve = new THREE.CatmullRomCurve3(nodes.map((q) => q.p), true, 'centripetal');
    curve.arcLengthDivisions = 6000;
    const N = Math.round(curve.getLength() / DS);
    this.N = N;
    this.length = curve.getLength();
    this.ds = this.length / N;
    // Distancia de cada punto de control del editor: ahí se anclan las piezas
    this.marks = []; if (def.custom) { const ln = curve.getLengths(); nodes.forEach((q, i) => { if (q.mark !== undefined) this.marks[q.mark] = ln[Math.round((i / n) * 6000)]; }); }
    const f3 = () => new Float32Array(N * 3), f1 = () => new Float32Array(N);
    this.pos = f3(); this.tan = f3(); this.up = f3(); this.right = f3();
    this.k = f1(); this.half = f1(); this.loop = new Uint8Array(N);
    this.wallL = new Uint8Array(N).fill(1); this.wallR = new Uint8Array(N).fill(1); this.gap = new Uint8Array(N); this.tunnel = new Uint8Array(N);

    const P = [], T = [], U = [], roll = f1(), manual = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const t = curve.getUtoTmapping(i / N);
      P.push(curve.getPoint(t)); T.push(curve.getTangent(t));
      const g = t * n, a = Math.floor(g) % n, b = (a + 1) % n, f = g - Math.floor(g);
      U.push(nodes[a].up.clone().lerp(nodes[b].up, f));
      this.loop[i] = nodes[a].loop && nodes[b].loop ? 1 : 0;
      if (nodes[a].roll !== null && nodes[b].roll !== null) { roll[i] = smooth(0, 1, lerp(nodes[a].roll, nodes[b].roll, f)) * Math.PI * 2; manual[i] = 1; }
    }
    this.twist = manual;
    // Peralte automático a partir de la curvatura horizontal suavizada
    const flatK = f1(), v = new THREE.Vector3(), r = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      v.copy(T[(i + 1) % N]).sub(T[(i + N - 1) % N]).divideScalar(2 * this.ds);
      r.crossVectors(T[i], U[i]).normalize();
      flatK[i] = this.loop[i] ? 0 : v.dot(r);
    }
    this._smooth(flatK, 14);
    const bank = f1();
    for (let i = 0; i < N; i++) bank[i] = manual[i] || this.loop[i] ? 0 : clamp(flatK[i] * 38, -.5, .5);
    this._smooth(bank, 14);
    for (let i = 0; i < N; i++) {
      const u = U[i].addScaledVector(T[i], -U[i].dot(T[i])).normalize();
      u.applyAxisAngle(T[i], roll[i] + bank[i]);
      r.crossVectors(T[i], u).normalize();
      P[i].toArray(this.pos, i * 3); T[i].toArray(this.tan, i * 3); u.toArray(this.up, i * 3); r.toArray(this.right, i * 3);
      this.half[i] = def.width;
    }
    for (let i = 0; i < N; i++) this.k[i] = manual[i] || this.loop[i] ? 0 : flatK[i]; // en rizo/tirabuzón la pista te sujeta
    this._smooth(this.k, 5);
    this._f = { i: 0, j: 0, t: 0 };
    placeFeatures(this);
  }

  _smooth(arr, rad) {
    const src = Float32Array.from(arr), N = arr.length;
    for (let i = 0; i < N; i++) {
      let s = 0, c = 0;
      for (let k = -rad; k <= rad; k++) { s += src[(i + k + N) % N]; c++; }
      arr[i] = s / c;
    }
  }

  wrap(s) { s %= this.length; return s < 0 ? s + this.length : s; }
  /** Diferencia con signo de b respecto de a, por el camino corto. */
  delta(a, b) { let d = (b - a) % this.length; if (d > this.length / 2) d -= this.length; if (d < -this.length / 2) d += this.length; return d; }
  idx(s) { return Math.floor(this.wrap(s) / this.ds) % this.N; }
  curvature(s) { const g = this.wrap(s) / this.ds, i = Math.floor(g) % this.N; return lerp(this.k[i], this.k[(i + 1) % this.N], g - Math.floor(g)); }

  /** Marco local interpolado. out = {p, t, u, r} (Vector3). */
  frame(s, out) {
    const g = this.wrap(s) / this.ds, i = Math.floor(g) % this.N, j = (i + 1) % this.N, f = g - Math.floor(g);
    for (const [key, arr] of [['p', this.pos], ['t', this.tan], ['u', this.up], ['r', this.right]]) {
      const a = i * 3, b = j * 3;
      out[key].set(lerp(arr[a], arr[b], f), lerp(arr[a + 1], arr[b + 1], f), lerp(arr[a + 2], arr[b + 2], f));
      if (key !== 'p') out[key].normalize();
    }
    return out;
  }

  /** Punto del mundo para (s, x, h). */
  point(s, x, h, out = new THREE.Vector3()) {
    const f = this.frame(s, TMP);
    return out.copy(f.p).addScaledVector(f.r, x).addScaledVector(f.u, h);
  }

  inGap(s) { return this.gap[this.idx(s)] === 1; }

  /** Altura del suelo por rampas; las rampas terminan en seco y por eso lanzan el carro. */
  ground(s, x) {
    let h = 0;
    for (const r of this.ramps) {
      const d = this.delta(r.s, s);
      if (d >= 0 && d < r.len && Math.abs(x - r.x) < r.half) h = Math.max(h, r.height * (d / r.len) ** 1.25);
    }
    return h;
  }

  /** Distancia horizontal mínima de un punto a la pista (para no plantar edificios encima). */
  clearance(x, z, step = 6) {
    let best = 1e9;
    for (let i = 0; i < this.N; i += step) { const dx = this.pos[i * 3] - x, dz = this.pos[i * 3 + 2] - z, d = dx * dx + dz * dz; if (d < best) best = d; }
    return Math.sqrt(best);
  }
}
export const newFrame = () => ({ p: new THREE.Vector3(), t: new THREE.Vector3(), u: new THREE.Vector3(), r: new THREE.Vector3() });
const TMP = newFrame();
