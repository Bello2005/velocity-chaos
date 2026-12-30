// Cámara dinámica en coordenadas de pista: nunca atraviesa el asfalto, ni siquiera en un rizo.
import * as THREE from 'three';
import { damp, clamp, lerp } from '../core/util.js';
import { newFrame } from '../track/track.js';

const MO = .62, P = new THREE.Vector3(), Q = new THREE.Vector3();
export const CAMS = ['Persecución', 'Cercana', 'Capó', 'Cinematográfica'];
const SET = [{ d: 7.6, h: 2.75, look: 13, fov: 66, k: 9 }, { d: 5.3, h: 1.75, look: 11, fov: 74, k: 12 }, { d: -.55, h: 1.18, look: 18, fov: 82, k: 40 }];

export class ChaseCamera {
  constructor(cam) { this.cam = cam; this.mode = 0; this.shake = 0; this.motion = 1; this.f = newFrame(); this.g = newFrame(); this.pos = new THREE.Vector3(); this.tgt = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0); this.reset(); }
  reset() { this.x = null; this.fov = 66; this.back = 0; this.h = 0; this.roll = 0; this.cut = 0; this.shot = 0; this.mo = 0; }
  /** Plano corto de cine al activar un Chaos Moment: gira del frente a la cola y devuelve el control visual. */
  moment() { if (this.motion >= 1 && this.mode !== 3) { this.mo = MO; this.side = Math.random() < .5 ? -1 : 1; } }
  next() { this.mode = (this.mode + 1) % CAMS.length; this.cut = 0; return CAMS[this.mode]; }
  kick(k) { this.shake = Math.min(1.4, this.shake + k * this.motion); }

  update(dt, t, r, { cinematic = false, intro = 0 } = {}) {
    const tr = r.track, cam = this.cam, boost = r.boosting ? 1 : 0;
    if (this.x === null) { this.x = r.x; this.h = r.h; this.s = r.s; }
    this.shake = damp(this.shake, 0, 5, dt);
    if (cinematic || this.mode === 3) return this._cinema(dt, t, r);
    const c = SET[this.mode], sp = clamp(r.speed / 95, 0, 1.4);
    // Aceleración fuerte: el carro se despega de la cámara un instante
    this.back = damp(this.back, (boost * 1.5 + sp * .7) * (this.mode === 2 ? 0 : 1), boost ? 2.6 : 3.5, dt);
    this.x = damp(this.x, r.x, c.k * .8, dt);
    const g = r.falling ? 0 : Math.max(0, r.h); this.h = damp(this.h, g, this.mode === 2 ? 40 : r.air ? 5 : 9, dt);
    const ang = r.t.spin > 0 ? 0 : r.yaw, off = this.mode === 2 ? 0 : clamp(ang * 2.3, -2.3, 2.3);
    this.off = damp(this.off || 0, off, 4, dt);
    const sway = intro * 1;
    const s = r.s - c.d - this.back;
    const f = tr.frame(s, this.f), rx = this.mode === 2 ? r.x : clamp(this.x * .93 - this.off, -tr.def.width + .8, tr.def.width - .8);
    const j = this.shake * .16, q = this.motion * (sp > .8 ? (sp - .8) * .035 : 0) + boost * .012 * this.motion;
    const jx = (Math.sin(t * 61) + Math.sin(t * 47.3)) * (j + q), jy = (Math.sin(t * 53) + Math.cos(t * 67)) * (j + q);
    this.pos.copy(f.p).addScaledVector(f.r, rx + jx + sway * Math.sin(t * .7) * 5).addScaledVector(f.u, c.h + this.h + jy + sway * 1.6);
    const l = tr.frame(r.s + c.look, this.g), k = tr.curvature(r.s + 30);
    this.tgt.copy(l.p).addScaledVector(l.r, lerp(this.x, r.x, .5) * .8 + ang * (this.mode === 2 ? 9 : 3.2) + clamp(k * 260, -2, 2)).addScaledVector(l.u, .9 + this.h * .72);
    this.roll = damp(this.roll, clamp(r.steer * sp * .035 + r.drift * .055, -.1, .1) * this.motion, 4, dt);
    const u = tr.frame(r.s - 1, this.g).u; this.up.lerp(u, 1 - Math.exp(-9 * dt)).normalize();
    if (this.up.dot(u) < .3) this.up.copy(u);
    if (this.mo > 0) { // no usa el tiempo del juego: la cámara lenta la hace durar más en pantalla
      this.mo -= dt; const k = clamp(1 - this.mo / MO, 0, 1), e = k * k * (3 - 2 * k), a = (1 - e) * 2.75 * this.side, R = lerp(5.2, c.d + this.back, e);
      tr.point(r.s - Math.cos(a) * R, clamp(r.x + Math.sin(a) * R, -tr.def.width + .6, tr.def.width - .6), r.h + lerp(1, c.h, e), P); tr.point(r.s, r.x, r.h + .7, Q);
      const b = clamp(e * 1.5 - .5, 0, 1); this.pos.lerpVectors(P, this.pos, b); this.tgt.lerpVectors(Q, this.tgt, b);
    }
    cam.position.copy(this.pos); cam.up.copy(this.up); cam.lookAt(this.tgt); cam.rotateZ(-this.roll);
    this._fov(c.fov + sp * 9 + boost * 13 * this.motion, dt, boost ? 5 : 2.6);
  }

  _fov(v, dt, k) { const portrait = this.cam.aspect < 1 ? 14 : 0; this.fov = damp(this.fov, v + portrait, k, dt); const a = this.cam.aspect, w = a > 2.5 ? Math.atan(Math.tan(this.fov * .00872665) * 2.5 / a) / .00872665 : this.fov; if (Math.abs(this.cam.fov - w) > .01) { this.cam.fov = w; this.cam.updateProjectionMatrix(); } }

  /** Planos de transmisión: cámaras fijas al borde, dron y rueda, con cortes automáticos. */
  _cinema(dt, t, r) {
    const tr = r.track, cam = this.cam; this.cut -= dt;
    const ahead = this.anchor !== undefined ? tr.delta(r.s, this.anchor) : -99;
    if (this.cut <= 0 || (this.kind === 0 && ahead < -55)) { this.kind = (this.shot++) % 4; this.cut = 4.2; this.anchor = tr.wrap(r.s + 95); this.side = this.shot % 2 ? 1 : -1; this.fov = this.cam.fov = 50; }
    tr.point(r.s, r.x, r.h + .8, this.tgt);
    const w = tr.def.width;
    if (this.kind === 0) tr.point(this.anchor, this.side * (w - 1.4), 1.6, this.pos);
    else if (this.kind === 1) tr.point(r.s + 7, clamp(r.x + this.side * 3.4, -w + 1, w - 1), r.h + 1.1, this.pos);
    else if (this.kind === 2) tr.point(r.s - 17, r.x * .5 + Math.sin(t * .8) * 5, r.h + 7.5, this.pos);
    else tr.point(r.s + Math.cos(t * .8) * 8, clamp(r.x + Math.sin(t * .8) * 6, -w + 1, w - 1), r.h + 2.2, this.pos);
    const u = tr.frame(r.s, this.g).u; this.up.lerp(u, 1 - Math.exp(-7 * dt)).normalize();
    cam.position.copy(this.pos); cam.up.copy(this.up); cam.lookAt(this.tgt);
    this._fov(this.kind === 0 ? clamp(1500 / (Math.abs(ahead) + 16), 18, 58) : 54, dt, 6);
  }
}
