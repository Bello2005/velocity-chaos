// Física arcade de un vehículo en coordenadas de pista. No conoce Three.js ni el DOM:
// así las pruebas pueden correr carreras completas en Node.
import { clamp, lerp, damp } from '../core/util.js';
import { Combo } from './combo.js';

export const G = 31;            // gravedad: alta para que los saltos sean grandes pero no flotados
const DRIFT_TIERS = [.55, 1.3, 2.3];
const HALF_W = 1.15;

export class Racer {
  constructor(race, veh, opts) {
    Object.assign(this, { race, veh, track: race.track, name: opts.name, isPlayer: !!opts.isPlayer, livery: opts.livery || 0 });
    this.radius = 1.9;
    this.skill = opts.skill || 1; // multiplicador de velocidad punta de la IA
    this.assist = opts.assist ?? .5;
    this.s = 0; this.x = 0; this.h = 0; this.vh = 0;
    this.vs = 0; this.vx = 0;     // velocidad: a lo largo y a lo ancho de la pista
    this.yaw = 0;                 // rumbo del morro respecto de la tangente (+ = derecha)
    this.steer = 0; this.lap = 0;
    this.energy = .35; this.flow = 0;
    this.item = null; this.itemCd = 0;
    this.drift = 0; this.charge = 0; this.tier = 0;
    this.air = false; this.airTime = 0; this.trick = null; this.tricks = 0;
    this.t = { nitro: 0, pad: 0, mini: 0, shield: 0, spin: 0, slow: 0, phantom: 0, chaos: 0, emp: 0, storm: 0, invuln: 0, warp: 0, start: 0, moment: 0, rage: 0, rift: 0 };
    this.core = 1; this.mode = null; this.lift = 0;   // transformación: 'hover' (antigravedad) o 'glide' (planeo)
    this.combo = new Combo(this); this.damage = 0; this.gone = false; this.nemesis = null; this.persona = opts.persona || null;
    this.turbo = false; this.falling = 0; this.braking = false; this.throttle = 0; this.slip = 0;
    this.finished = false; this.time = 0; this.lapStart = 0; this.laps = []; this.place = 1;
    this.stats = { drift: 0, tricks: 0, hits: 0, top: 0 };
    this.stuck = 0;
  }

  get speed() { return Math.hypot(this.vs, this.vx); }
  get total() { return (this.lap - 1) * this.track.length + this.s; }
  get boosting() { return this.turbo || this.t.nitro > 0 || this.t.pad > 0 || this.t.mini > 0 || this.t.chaos > 0 || this.t.start > 0 || this.t.moment > 0; }
  emit(type, data) { this.race.emit(type, { racer: this, ...data }); }
  addEnergy(e) { this.energy = clamp(this.energy + e, 0, 1); }
  addFlow(f) { if (this.flow < 1) { this.flow = clamp(this.flow + f, 0, 1); if (this.flow >= 1) this.emit('flowfull'); } }

  /** Recibe un ataque. Devuelve true si hizo efecto. */
  hit(spin = 1, src = null, kind = 'hit') {
    if (this.t.invuln > 0 || this.t.phantom > 0 || this.falling || this.finished || this.gone || (this.t.moment > 0 && this.veh.id === 'rex')) return false;
    if (this.t.shield > 0) { this.t.shield = 0; this.t.invuln = .6; this.emit('shieldbreak'); return false; }
    this.t.spin = spin; this.t.invuln = spin + 1.3;
    this.vs *= .45; this.vx *= .4; this.endDrift(false); this.turbo = false;
    this.stats.hits++; this.damage = Math.min(1, this.damage + .28); this.mode = null;
    if (src && src !== this) { this.nemesis = src; if (this.persona === 'vengativo') this.t.rage = 9; src.combo.add('attack'); }
    if (src && src !== this) src.addFlow(.18);
    this.emit('hit', { src, kind });
    return true;
  }

  endDrift(reward = true) {
    if (!this.drift) return;
    if (reward && this.tier > 0) {
      this.t.mini = [0, .55, 1.0, 1.7][this.tier];
      this.addEnergy([0, .10, .20, .34][this.tier]);
      this.addFlow([0, .05, .10, .18][this.tier]);
      this.emit('miniturbo', { tier: this.tier });
    }
    this.drift = 0; this.charge = 0; this.tier = 0;
  }

  /** Alterna la transformación según dónde esté: en el aire despliega alas; en el suelo, flota. */
  transform() {
    if (this.mode) { this._untransform(); return true; }
    if (this.core < .25 || this.falling || this.t.spin > 0 || this.t.emp > 0) return false;
    this.mode = this.air && this.h > .9 ? 'glide' : 'hover'; this.endDrift(true); this.glideT = 0;
    if (this.mode === 'glide') { this.vh = Math.max(this.vh, 1.5); this.trick = null; }
    this.emit('transform', { mode: this.mode }); return true;
  }
  _untransform() { if (!this.mode) return; if (this.mode === 'glide' && this.glideT > .9) this.emit('glided'); this.emit('transformend', { mode: this.mode }); this.mode = null; }

  respawn() {
    const tr = this.track;
    let s = this.s;
    for (const g of tr.gaps) { const d = tr.delta(g.s0, s); if (d > -4 && d < g.len + 4) { this._advance(g.len + 10 - d); s = this.s; } }
    this.x = this.race.events?.safeX(this.s) || 0; this.mode = null; this.lift = 0; this.h = 1.6; this.vh = 0; this.yaw = 0; this.vs = 30; this.vx = 0; this.falling = 0; this.air = true;
    this.endDrift(false); this.trick = null; this.stuck = 0;
    this.t.invuln = 1.6; this.t.spin = 0;
    this.emit('respawn');
  }

  /** Avanza `ds` metros y lleva la cuenta de vueltas al cruzar la meta. */
  _advance(ds) {
    const L = this.track.length;
    this.s += ds;
    if (this.s >= L) { this.s -= L; this.lap++; this.race.onLap(this); } else if (this.s < 0) { this.s += L; this.lap--; }
  }

  teleport(dist) {
    const tr = this.track;
    let end = this.s + dist;
    for (const g of tr.gaps) { const d = tr.delta(g.s0, tr.wrap(end)); if (d > -24 && d < g.len + 4) end += g.len + 8 - d; } // nunca aterriza en un vacío
    this.emit('warpout');
    this._advance(end - this.s);
    this.x *= .4; this.yaw = 0; this.h = Math.max(this.h, tr.ground(this.s, this.x)); this.vh = 0;
    const v = this.speed; this.vs = Math.max(v, 45); this.vx = 0; this.t.warp = .5;
    this.emit('warpin');
  }

  step(dtReal, c) {
    const tr = this.track, v = this.veh, T = this.t;
    for (const k in T) if (T[k] > 0) T[k] = Math.max(0, T[k] - dtReal);
    this.itemCd = Math.max(0, this.itemCd - dtReal);
    const dt = T.slow > 0 ? dtReal * .6 : dtReal;

    if (this.falling) {
      this.falling += dt; this.vh -= G * dt; this.h += this.vh * dt;
      this._advance(this.vs * dt * .6); this.vs *= 1 - .8 * dt; this.x += this.vx * dt;
      if (this.falling > 1.1) this.respawn();
      return;
    }
    this.combo.update(dtReal); this.damage = Math.max(0, this.damage - dtReal * .012);
    // Núcleo de transformación: se gasta transformado y se recarga rodando
    const glide = this.mode === 'glide', hover = this.mode === 'hover';
    if (this.mode) { this.core -= dt * (glide ? .30 : .19); this.glideT += dt; if (this.core <= 0) { this.core = 0; this._untransform(); } } else this.core = Math.min(1, this.core + dt * .085);
    this.lift = damp(this.lift, this.mode === 'hover' ? 1.05 : 0, 7, dt);
    const moment = T.moment > 0, viper = moment && this.veh.id === 'viper';
    const spin = T.spin > 0;
    const throttle = spin ? 0 : c.throttle, brake = spin ? 0 : c.brake;
    this.throttle = throttle; this.braking = brake > 0 && this.vs > 2;
    this.steer = damp(this.steer, spin ? 0 : c.steer, 9, dt);

    // Velocidad en el marco del carro
    let cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    let fwd = this.vs * cy + this.vx * sy, lat = -this.vs * sy + this.vx * cy;

    // Impulsos: gana el mayor y los demás suman una fracción, para que acumular sirva sin romper la carrera
    this.turbo = !!c.turbo && this.energy > (this.turbo ? 0 : .06) && !spin && T.emp <= 0;
    if (this.turbo) this.addEnergy(-dt * .27);
    const chaosMul = T.chaos > 0 ? .30 + .22 * Math.sin(this.time * 9 + this.livery) : 0;
    const bs = [this.turbo ? .27 : 0, T.nitro > 0 ? .42 : 0, T.pad > 0 ? .28 : 0, T.mini > 0 ? .20 : 0, T.start > 0 ? .25 : 0, chaosMul, T.phantom > 0 ? .10 : 0, moment ? .22 + .02 * (this.place - 1) : 0, hover ? .08 : 0, T.rage > 0 ? .03 : 0];
    const mx = Math.max(...bs), boost = mx + (bs.reduce((a, b) => a + b, 0) - mx) * .25;
    let top = v.top * this.skill * (1 + boost) * (1 + this.slip * .07) * (this.race.chaos ? 1.05 : 1);
    if (T.storm > 0) top *= .8;
    if (T.emp > 0) top *= .86;

    if (!this.air) {
      if (throttle > 0) {
        const a = v.accel * (1 + boost * 2.6);
        fwd += fwd < top ? a * throttle * (1 - Math.pow(clamp(fwd / top, 0, 1), 2.2)) * dt + (fwd < 12 ? 10 * dt : 0) : -(fwd - top) * 1.1 * dt;
      } else fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), (spin ? 26 : 9) * dt);
      if (brake > 0) fwd = fwd > 0 ? Math.max(fwd - 52 * dt * brake, 0) : Math.max(fwd - 18 * dt * brake, -16);
    } else if (boost > 0 && fwd < top) fwd += v.accel * boost * dt;
    if (glide && fwd < v.top * .95) fwd += 9 * dt;

    // Derrape
    const canDrift = !this.air && fwd > 20 && !spin && !hover;
    if (!this.drift && c.drift && canDrift && Math.abs(c.steer) > .25) { this.drift = Math.sign(c.steer); this.charge = 0; this.tier = 0; this.emit('driftstart'); }
    if (this.drift && (!c.drift || fwd < 15 || spin)) this.endDrift(!spin && fwd >= 15);
    const sp = clamp(Math.abs(fwd) / 13, 0, 1) * Math.sign(fwd || 1);
    let yr = this.steer * v.handling * lerp(1.95, 1.02, clamp(Math.abs(fwd) / 85, 0, 1)) * sp;
    let grip = 8.5;
    if (this.drift) {
      const into = this.steer * this.drift; // -1 contravolante, +1 cerrando
      yr = this.drift * (.60 + .52 * into) * v.handling * lerp(1.35, 1, clamp(fwd / 85, 0, 1));
      grip = 2.5 / v.drift;
      if (!this.air) {
        const angle = Math.abs(Math.atan2(lat, Math.max(fwd, 1)));
        this.charge += dt * (.45 + angle * 1.7) * v.drift * (viper ? 2.6 : 1);
        this.stats.drift += fwd * dt; this.addFlow(dt * .035);
        const tier = DRIFT_TIERS.filter((q) => this.charge > q).length;
        if (tier > this.tier) { this.tier = tier; this.emit('drifttier', { tier }); }
      }
    }
    if (hover) grip = 4.2; // flotando desliza más
    if (this.air) { yr *= glide ? .95 : .4; grip = glide ? 3.4 : .4; }
    if (spin) { yr = 0; grip = 3; }
    // El morro gira primero; la velocidad conserva su dirección y por eso el carro desliza
    const wx = fwd * cy - lat * sy, wy = fwd * sy + lat * cy;
    this.yaw += yr * dt;
    cy = Math.cos(this.yaw); sy = Math.sin(this.yaw);
    fwd = wx * cy + wy * sy; lat = -wx * sy + wy * cy;

    // Agarre lateral: la velocidad gira hacia el morro conservando casi todo el impulso
    const before = Math.hypot(fwd, lat);
    lat *= Math.exp(-grip * dt);
    const after = Math.hypot(fwd, lat);
    if (after > 1 && fwd > 0) fwd *= lerp(1, before / after, this.drift ? .93 : .8);
    this.vs = fwd * cy - lat * sy; this.vx = fwd * sy + lat * cy;

    if (T.chaos > 0) this.vx += Math.sin(this.time * 5.3 + this.livery * 2) * 14 * dt;

    // Avance: por dentro de la curva se recorre menos
    const k = tr.curvature(this.s);
    const ds = this.vs * dt / Math.max(.35, 1 - k * this.x);
    const oldG = tr.ground(this.s, this.x);
    this._advance(ds);
    this.x += this.vx * dt;
    const rot = k * ds * (this.air ? .25 : 1 - this.assist); // la ayuda de dirección absorbe parte de la curva
    this.yaw -= rot;
    const c0 = Math.cos(rot), s0 = Math.sin(rot), vs = this.vs;
    this.vs = vs * c0 + this.vx * s0; this.vx = this.vx * c0 - vs * s0;
    if (!this.drift) this.yaw = clamp(this.yaw, -1.25, 1.25);

    this._vertical(dt, oldG + this.lift, c);
    if (this.falling) return;
    this._edges(dt);

    // Si queda bloqueado, se recoloca solo
    if (this.race.state === 'racing' && !spin && throttle > 0 && this.vs < 4) { this.stuck += dt; if (this.stuck > 2.4) this.respawn(); } else this.stuck = 0;
    this.stats.top = Math.max(this.stats.top, this.speed);
  }

  _vertical(dt, oldG, c) {
    const tr = this.track, hover = this.mode === 'hover', glide = this.mode === 'glide', gap = !hover && this.race.isVoid(this.s, this.x), g = gap ? -1e3 : tr.ground(this.s, this.x) + this.lift;
    const wasAir = this.air;
    this.vh -= G * this.race.grav * (glide && this.vh < 2 ? .22 : 1) * dt;
    if (glide) this.vh = Math.max(this.vh, -6.5);
    this.h += this.vh * dt;
    if (!gap && this.h <= g && this.h > -1.4) {
      const impact = -this.vh;
      this.h = g; this.vh = Math.max(0, Math.min(26, (g - oldG) / dt)); this.air = false;
      if (wasAir) {
        const failed = !!this.trick, air = this.airTime; if (glide) this._untransform();
        if (this.trick) { this.t.mini = 0; this.vs *= .72; this.emit('trickfail'); this.trick = null; } else if (this.tricks) {
          this.addEnergy(.16 * this.tricks); this.addFlow(.14 * this.tricks); this.t.mini = Math.max(this.t.mini, .5 + .35 * this.tricks);
          this.emit('trickland', { count: this.tricks });
        }
        if (this.airTime > .25) this.emit('land', { impact, air, failed });
        this.tricks = 0; this.airTime = 0;
      }
    } else if (this.h > Math.max(g, -1e2) + .12 || gap) {
      if (!this.air) { this.air = true; this.airTime = 0; if (this.drift) this.endDrift(true); if (this.vh > 4) this.emit('jump'); }
    }
    if (this.air) {
      this.airTime += dt;
      if (this.trick) {
        this.trick.t += dt / .58;
        if (this.trick.t >= 1) { const axis = this.trick.axis; this.trick = null; this.tricks++; this.stats.tricks++; this.emit('trick', { count: this.tricks, axis }); }
      } else if (c.trick && !glide && this.h - Math.max(g, 0) > .7 && this.t.spin <= 0) {
        this.trick = { t: 0, axis: c.brake > .3 ? 'spin' : Math.abs(c.steer) > .3 ? 'roll' : 'flip', dir: Math.sign(c.steer) || 1 };
        this.emit('trickstart');
      }
    }
    if (this.h < -1.4) this._fall();
  }

  _fall() { this.falling = .001; this.mode = null; this.lift = 0; this.endDrift(false); this.trick = null; this.tricks = 0; this.emit('fall'); }

  _edges(dt) {
    const tr = this.track, i = tr.idx(this.s), right = this.x > 0, lim = tr.half[i] - HALF_W;
    const over = Math.abs(this.x) - lim;
    if (over <= 0) return;
    if (tr.gap[i] || (right ? tr.wallR[i] : tr.wallL[i])) {
      const sgn = right ? 1 : -1, out = this.vx * sgn;
      this.x = sgn * lim;
      if (out > 0) {
        this.vx = -sgn * Math.min(out * .35, 9);
        this.vs *= 1 - clamp(out * .011, 0, .3);
        if (this.yaw * sgn > 0) this.yaw *= .35;
        if (this.drift && out > 9) this.endDrift(false);
        if (!tr.gap[i]) { this.damage = Math.min(1, this.damage + clamp(out - 8, 0, 20) * .012); this.emit('wall', { impact: out, side: sgn }); }
      } else this.vs *= 1 - .15 * dt;
    } else if (over > HALF_W + 1.1 && !this.air) this._fall();
  }
}
