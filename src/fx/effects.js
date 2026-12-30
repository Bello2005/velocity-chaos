// Traduce lo que pasa en la carrera a partículas, estelas, rayos y ondas.
import * as THREE from 'three';
import { Particles } from './particles.js';
import { G } from './glsl.js';
import { newFrame } from '../track/track.js';
import { POWERS } from '../race/powers.js';
import { EventFx } from './eventfx.js';

const TIER = ['#cfd6e6', '#39b8ff', '#ffb021', '#ff3fd0'].map((c) => new THREE.Color(c));
const rnd = (a) => (Math.random() - .5) * 2 * a;
const TRAIL = 34;

class Trail {
  constructor(color) {
    this.n = 0; this.pts = []; this.k = 0;
    const g = this.g = new THREE.BufferGeometry(), v = TRAIL * 4;
    this.p = new Float32Array(v * 3); this.a = new Float32Array(v);
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('a', new THREE.BufferAttribute(this.a, 1).setUsage(THREE.DynamicDrawUsage));
    const idx = []; for (const o of [0, TRAIL * 2]) for (let i = 0; i < TRAIL - 1; i++) { const q = o + i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(color) } }, vertexShader: 'attribute float a; varying float k; void main(){ k=a; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform vec3 c; varying float k; void main(){ gl_FragColor=vec4(c*k*k*1.9,1.); }' }));
    this.mesh.frustumCulled = false;
  }
  push(l, r, up, w, power) {
    this.pts.unshift({ l: l.clone(), r: r.clone(), u: up.clone().multiplyScalar(w), k: power }); if (this.pts.length > TRAIL) this.pts.pop();
    let i = 0;
    for (const key of ['l', 'r']) for (let q = 0; q < TRAIL; q++) { const o = this.pts[Math.min(q, this.pts.length - 1)], f = (1 - q / (TRAIL - 1)) * o.k; for (const s of [-1, 1]) { this.p[i * 3] = o[key].x + o.u.x * s; this.p[i * 3 + 1] = o[key].y + o.u.y * s; this.p[i * 3 + 2] = o[key].z + o.u.z * s; this.a[i++] = f; } }
    this.g.attributes.position.needsUpdate = this.g.attributes.a.needsUpdate = true;
  }
  clear() { this.pts.length = 0; }
}

export class Effects {
  constructor(scene, race, views, q) {
    this.race = race; this.views = views; this.q = q; this.tr = race.track; this.acc = 0;
    this.group = new THREE.Group(); scene.add(this.group);
    this.fire = new Particles(Math.round(2600 * q.fx) + 200, true); this.smoke = new Particles(Math.round(700 * q.fx) + 100, false);
    this.group.add(this.fire.mesh, this.smoke.mesh);
    this.trails = new Map(); for (const r of race.racers) { const t = new Trail(r.veh.thrust); this.trails.set(r, t); this.group.add(t.mesh); }
    // Ondas expansivas (reutilizables)
    const sg = new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2);
    this.waves = [...Array(8)].map(() => { const m = new THREE.Mesh(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...G, c: { value: new THREE.Color() }, k: { value: 0 } }, vertexShader: 'varying vec3 n,v; varying float y; void main(){ y=position.y; vec4 m=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); v=normalize(-m.xyz); gl_Position=projectionMatrix*m; }', fragmentShader: 'uniform vec3 c; uniform float k,uTime; varying vec3 n,v; varying float y; void main(){ float f=pow(max(0.,1.-abs(dot(n,v))),2.5); float r=smoothstep(.16,.0,y); gl_FragColor=vec4(c*(f*.9+r*1.8)*k*(.8+.2*sin(y*60.-uTime*20.)),1.); }' })); m.visible = false; m.frustumCulled = false; this.group.add(m); return { m, t: 1 }; });
    // Misiles y campos persistentes
    this.shotPool = [...Array(8)].map(() => { const m = new THREE.Mesh(new THREE.OctahedronGeometry(.45).scale(.7, .7, 2.2), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff7be0').multiplyScalar(3) })); m.visible = false; this.group.add(m); return m; });
    this.fieldPool = [...Array(4)].map(() => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...G, c: { value: new THREE.Color() }, k: { value: 1 } }, vertexShader: 'varying vec3 n,v,o; void main(){ o=position; vec4 m=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); v=normalize(-m.xyz); gl_Position=projectionMatrix*m; }', fragmentShader: 'uniform vec3 c; uniform float uTime,k; varying vec3 n,v,o; void main(){ float f=pow(max(0.,1.-abs(dot(n,v))),3.); float a=atan(o.z,o.x); float l=pow(.5+.5*sin(a*9.+o.y*14.-uTime*5.),24.); gl_FragColor=vec4(c*(f*.5+l*.30)*k,1.); }' })); m.visible = false; this.group.add(m); return m; });
    // Rayos
    this.bolts = [...Array(6)].map(() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(26 * 2 * 3), 3)); const idx = []; for (let i = 0; i < 25; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(idx); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.6, 7), side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); m.visible = false; m.frustumCulled = false; this.group.add(m); return { m, t: 0 }; });
    this.f = newFrame(); this.v1 = new THREE.Vector3(); this.v2 = new THREE.Vector3(); this.col = new THREE.Color(); this.ev = new EventFx(this);
  }

  /** Conecta los efectos a otra carrera con los mismos carros (repeticiones) y borra lo que quedó en el aire. */
  rebind(race, views) {
    const old = this.race.racers; this.trails = new Map(race.racers.map((r, i) => [r, this.trails.get(old[i])])); for (const d of this.ev.decoys) d.r = race.racers[old.indexOf(d.r)];
    this.race = this.ev.race = race; this.views = views; this.clear();
  }
  clear() { this.trails.forEach((t) => t.clear()); for (const w of this.waves) w.t = 1; for (const b of this.bolts) b.t = 0; this.fire.clear(); this.smoke.clear(); }

  at(r, x = 0, y = .5, z = 0, out = this.v1) { return out.set(x, y, z).applyMatrix4(this.views.get(r).tilt.matrixWorld); }
  burst(p, n, color, speed, life, size, o = {}) { const c = this.col.set(color); for (let i = 0; i < n * this.q.fx; i++) { const a = Math.random() * 6.28, z = rnd(1), s = speed * (.3 + Math.random()), h = Math.sqrt(1 - z * z); this.fire.spawn(p.x, p.y, p.z, Math.cos(a) * h * s + (o.vx || 0), Math.abs(z) * s + (o.up || 0), Math.sin(a) * h * s + (o.vz || 0), life * (.5 + Math.random()), c, size * (.5 + Math.random()), 0, { stretch: .03, drag: 1.6, gain: 2, grav: 14, ...o }); } }
  wave(r, color, radius, dur = .6) { const w = this.waves.reduce((a, b) => (b.t > a.t ? b : a)); w.t = 0; w.r = r; w.max = radius; w.dur = dur; w.m.material.uniforms.c.value.set(color); }
  bolt(a, b, t = .35) { const q = this.bolts.reduce((x, y) => (y.t < x.t ? y : x)); q.t = t; q.a = a.clone(); q.b = b; }

  event(type, d) {
    const r = d.racer, me = r?.isPlayer; this.ev.event(type, d);
    switch (type) {
      case 'wall': { if (d.impact < 2) break; const p = this.at(r, d.side * 1.1, .5, 0), n = Math.min(26, 4 + d.impact * 1.4); const f = this.tr.frame(r.s, this.f); for (let i = 0; i < n * this.q.fx; i++) this.fire.spawn(p.x, p.y, p.z, f.t.x * r.vs * .55 + rnd(9) - f.r.x * d.side * 6, f.t.y * r.vs * .55 + 3 + Math.random() * 8, f.t.z * r.vs * .55 + rnd(9) - f.r.z * d.side * 6, .3 + Math.random() * .5, this.col.set('#ffb35a'), .07, .02, { stretch: .022, grav: 24, gain: 3 }); break; }
      case 'bump': this.burst(this.at(r, 0, .6, 0), 16, '#ffd9a0', 11, .4, .08); break;
      case 'crash': this.burst(this.at(r, 0, .8, -2), 44, '#ff9a3d', 18, .7, .14); this.views.get(r).bump(3); break;
      case 'smash': { const p = this.tr.point(d.o.s, d.o.x, 1.2, this.v2), f = this.tr.frame(r.s, this.f); this.burst(p, 42, this.tr.def.color, 13, .8, .2, { vx: f.t.x * r.vs * .6, vz: f.t.z * r.vs * .6 }); this.burst(p, 14, '#ffffff', 9, .5, .1); break; }
      case 'pickup': this.burst(this.tr.point(d.o.s, d.o.x, 1.4, this.v2), 26, POWERS[d.id]?.color || '#fff', 9, .55, .13, { grav: 0 }); break;
      case 'orb': if (me) this.burst(this.tr.point(d.o.s, d.o.x, 1, this.v2), 7, this.tr.def.color2, 6, .35, .1, { grav: 0 }); break;
      case 'pad': case 'ring': this.burst(this.at(r, 0, .4, 1.5), 22, this.tr.def.color2, 12, .5, .1); break;
      case 'miniturbo': this.burst(this.at(r, 0, .3, 2.2), 14 + d.tier * 12, '#' + TIER[d.tier].getHexString(), 12, .5, .13); break;
      case 'perfectstart': this.wave(r, r.veh.glow, 9, .5); break;
      case 'land': this.views.get(r).bump(Math.min(3.4, d.impact * .16)); if (d.impact > 7) this.dust(r, 12); break;
      case 'trickland': this.wave(r, r.veh.glow, 7 + d.count * 3, .5); break;
      case 'hit': if (d.kind === 'fire') this.boom(this.at(r, 0, .6, 0), '#ff7a1e'); else this.burst(this.at(r, 0, .8, 0), 34, d.kind === 'lightning' ? '#ffe95e' : d.kind === 'emp' ? '#5dff7a' : '#ff6ad5', 14, .6, .13); break;
      case 'shieldbreak': this.wave(r, '#3fd8ff', 7, .45); this.burst(this.at(r, 0, .7, 0), 40, '#6fe4ff', 15, .7, .12, { grav: 6 }); break;
      case 'boom': this.boom(this.tr.point(d.s, d.x, d.h, this.v2), d.color); break;
      case 'meteor': this.boom(this.tr.point(d.o.s, d.o.x, .5, this.v2), '#ff6a1a', 1.5); break;
      case 'bolt': { const b = d.racer; if (d.from) this.bolt(this.at(d.from, 0, 1, -1).clone(), b); else for (let i = 0; i < 2; i++) this.bolt(this.at(b, rnd(6), 60, rnd(6)).clone(), b, .45); break; }
      case 'warpout': case 'warpin': case 'portal': this.burst(this.at(r, 0, .7, 0), 44, type === 'portal' ? this.tr.def.color : '#6ffff0', 16, .55, .12, { grav: 0 }); if (type !== 'portal') this.wave(r, '#4ffff0', 8, .4); break;
      case 'power': { const c = POWERS[d.id].color; this.wave(r, c, d.id === 'gravity' ? 48 : d.id === 'missile' ? 5 : 9, d.id === 'gravity' ? .7 : .45); this.burst(this.at(r, 0, .7, 0), 26, c, 12, .55, .12, { grav: 0 }); break; }
      case 'ability': { const c = r.veh.glow; this.wave(r, c, { inferno: 42, emp: 60 }[d.id] || 13, .65); this.burst(this.at(r, 0, .7, 0), 70, c, 20, .8, .17); if (d.id === 'inferno') for (let i = 0; i < 3; i++) this.boom(this.at(r, rnd(3), .4, rnd(4)).clone(), '#ff6a1a', 1.2); break; }
      case 'moment': { const c = r.veh.glow; this.wave(r, this.col.set(c).multiplyScalar(.3), 34, .9); this.burst(this.at(r, 0, .8, 0), 90, c, 26, 1.1, .2, { grav: 2 }); for (let i = 0; i < 14; i++) { const q = this.tr.point(r.s + i * 7 - 8, (i % 2 ? 1 : -1) * (this.tr.def.width - .4), .8, this.v2); this.burst(q, 7, c, 9, .9, .16, { up: 9 }); } if (d.id === 'phantom') break; break; }
      case 'transform': this.wave(r, d.mode === 'glide' ? r.veh.glow : '#7fe4ff', 7, .45); this.burst(this.at(r, 0, .5, 0), 26, r.veh.glow, 11, .5, .1, { grav: 0 }); break;
      case 'drain': { const p = this.at(r, 0, .7, 0); this.burst(p, 34, d.src.veh.glow, 14, .6, .14, { grav: 0 }); this.bolt(this.at(d.src, 0, .7, 0, this.v2).clone(), r, .25); break; }
      case 'pounceland': this.wave(r, '#ffc23d', 46, .8); for (let i = 0; i < 3; i++) this.boom(this.at(r, rnd(3), .3, rnd(4)).clone(), '#ffc23d', 1.1); break;
      case 'bank': if (d.clean && d.mult >= 3) this.wave(r, d.chaos ? '#ff5fd2' : '#ffe14d', d.chaos ? 16 : 8, .5); break;
      case 'eliminated': this.boom(this.at(r, 0, .6, 0).clone(), r.veh.color, 1.8); break;
      case 'finish': if (me) for (let i = 0; i < 10; i++) setTimeout(() => this.confetti(r), i * 220); break;
    }
  }
  boom(p, color, k = 1) {
    this.burst(p, 60 * k, color, 20 * k, .75, .3 * k); this.burst(p, 20, '#fff2c0', 9 * k, .3, .55 * k, { grav: 0 });
    for (let i = 0; i < 12 * this.q.fx; i++) this.smoke.spawn(p.x + rnd(1), p.y + .5, p.z + rnd(1), rnd(6), 3 + Math.random() * 6, rnd(6), 1 + Math.random(), this.col.setRGB(.09, .07, .07), .8, 3.6 * k, { drag: 1.5 });
  }
  puff(p, n, k) { for (let i = 0; i < n * this.q.fx; i++) this.smoke.spawn(p.x + rnd(2), p.y + rnd(1), p.z + rnd(2), rnd(4), 2 + Math.random() * 4, rnd(4), 1 + Math.random(), this.col.setRGB(.14, .12, .13), .8, k, { drag: 1.2 }); }
  dust(r, n) { const p = this.at(r, 0, .1, 0); for (let i = 0; i < n * this.q.fx; i++) this.smoke.spawn(p.x + rnd(1.2), p.y, p.z + rnd(1.2), rnd(7), 1 + Math.random() * 2, rnd(7), .5 + Math.random() * .5, this.col.setRGB(.5, .5, .55), .4, 2, { drag: 2 }); }
  confetti(r) { for (let i = 0; i < 40 * this.q.fx; i++) { const p = this.tr.point(8 + Math.random() * 40, rnd(this.tr.def.width), 12 + Math.random() * 5, this.v2); this.fire.spawn(p.x, p.y, p.z, rnd(5), 2 + Math.random() * 5, rnd(5), 2.4, this.col.setHSL(Math.random(), .9, .55), .16, .1, { grav: 5, drag: .8, gain: 1.6 }); } void r; }

  update(dt, t, cam, cam2 = cam) {
    this.acc += dt; const tick = this.acc >= 1 / 60; if (tick) this.acc %= 1 / 60;
    for (const r of this.race.racers) {
      const view = this.views.get(r), p0 = view.root.position, far = Math.min(p0.distanceToSquared(cam), p0.distanceToSquared(cam2)) > 170 * 170, tr = this.trails.get(r);
      view.tilt.updateWorldMatrix(true, false);
      tr.mesh.visible = !r.gone; if (r.gone) continue;
      if (r.t.warp > .4 || r.falling) tr.clear();
      const f = this.tr.frame(r.s, this.f), boost = r.boosting && !r.falling;
      if (tick) { this.at(r, -.82, .55, 2.15, this.v1); this.at(r, .82, .55, 2.15, this.v2); tr.push(this.v1, this.v2, f.u, r.t.moment > 0 ? .15 : boost ? .12 : .035, boost ? 1 : r.speed > 30 ? .5 : .1); }
      tr.mesh.material.uniforms.c.value.set(r.t.chaos > 0 ? '#fff' : r.boosting ? r.veh.thrust : '#ff2030'); if (r.t.chaos > 0) tr.mesh.material.uniforms.c.value.setHSL((t * 1.4) % 1, 1, .55);
      if (far || !tick) continue;
      const bx = f.t.x * r.vs, by = f.t.y * r.vs, bz = f.t.z * r.vs, n = this.q.fx;
      if (r.drift && !r.air) {
        const c = TIER[r.tier];
        for (const s of [-1, 1]) {
          const p = this.at(r, s * .95, .08, 1.45);
          if (Math.random() < n) this.smoke.spawn(p.x, p.y + .1, p.z, bx * .25 + rnd(2), by * .25 + 1.2, bz * .25 + rnd(2), .55 + Math.random() * .4, this.col.setRGB(.55, .56, .62), .3, 1.9, { drag: 1.5 });
          for (let i = 0; i < (r.tier ? 2 : 1); i++) if (Math.random() < n) this.fire.spawn(p.x, p.y + .05, p.z, bx * .5 + rnd(5), by * .5 + 2 + Math.random() * 5, bz * .5 + rnd(5), .2 + Math.random() * .3, c, .05 + r.tier * .018, .01, { stretch: .02, grav: 16, gain: 2.6 });
        }
      }
      if (boost && Math.random() < n) { const p = this.at(r, rnd(.5), .5, 2.5); this.fire.spawn(p.x, p.y, p.z, bx * .72 + rnd(2), by * .72 + rnd(1.5), bz * .72 + rnd(2), .22 + Math.random() * .2, this.col.set(r.veh.thrust), .16, .02, { stretch: .008, gain: 1.8 }); }
      if (r.veh.id === 'rex' && r.throttle && Math.random() < .5 * n) for (const s of [-1, 1]) { const p = this.at(r, s * .74, 1.56, 1.12); this.fire.spawn(p.x, p.y, p.z, bx * .85, by * .85 + 3, bz * .85, .22, this.col.set('#ff6a14'), boost ? .3 : .15, .02, { gain: 1.8 }); }
      if (r.t.emp > 0 || r.t.storm > 0 || r.t.slow > 0) if (Math.random() < .5) { const p = this.at(r, rnd(1), .4 + Math.random(), rnd(2)); this.fire.spawn(p.x, p.y, p.z, bx * .95 + rnd(3), by + 2, bz * .95 + rnd(3), .3, this.col.set(r.t.emp > 0 ? '#5dff7a' : r.t.slow > 0 ? '#5effc3' : '#ff7a3d'), .1, .02, { gain: 2.5, stretch: .01 }); }
      if (r.damage > .55 && Math.random() < (r.damage - .4) * n) { const p = this.at(r, rnd(.4), .8, 1.2); this.smoke.spawn(p.x, p.y, p.z, bx * .55 + rnd(1), 2.4, bz * .55 + rnd(1), .8, this.col.setRGB(.1, .09, .1), .35, 1.7); }
      if (r.mode === 'hover') for (const s of [-1, 1]) if (Math.random() < .6 * n) { const p = this.at(r, s * .95, .05, Math.random() < .5 ? -1.4 : 1.4); this.fire.spawn(p.x, p.y, p.z, bx * .9 + rnd(3), by * .9 - 1, bz * .9 + rnd(3), .22, this.col.set(r.veh.glow), .12, .02, { gain: 1.8 }); }
      if (r.mode === 'glide' && Math.random() < n) for (const s of [-1, 1]) { const p = this.at(r, s * 3.1, .8, .8); this.fire.spawn(p.x, p.y, p.z, bx * .7, by * .7, bz * .7, .4, this.col.set(r.veh.glow), .1, .01, { gain: 1.8, stretch: .012 }); }
      if (r.t.spin > 0 && Math.random() < n) { const p = this.at(r, 0, .8, 0); this.smoke.spawn(p.x, p.y, p.z, rnd(2), 3, rnd(2), .8, this.col.setRGB(.12, .11, .12), .4, 1.8); }
    }
    for (const w of this.waves) { if (w.t >= 1) { w.m.visible = false; continue; } w.t += dt / w.dur; const v = this.views.get(w.r); w.m.visible = true; w.m.position.copy(v.root.position); w.m.quaternion.copy(v.root.quaternion); const k = 1 - (1 - Math.min(1, w.t)) ** 2.4; w.m.scale.set(w.max * k + .1, w.max * k * .45 + .1, w.max * k + .1); w.m.material.uniforms.k.value = Math.max(0, 1 - w.t); }
    this.shotPool.forEach((m, i) => { const s = this.race.powers.shots[i]; m.visible = !!s; if (!s) return; this.tr.point(s.s, s.x, s.h, m.position); this.tr.point(s.s + 4, s.x, s.h, this.v1); m.lookAt(this.v1); m.rotateZ(t * 9); if (tick) for (let q = 0; q < 2; q++) this.fire.spawn(m.position.x, m.position.y, m.position.z, rnd(3), rnd(3), rnd(3), .4, this.col.set('#ff4fd0'), .32, .02, { gain: 2 }); });
    const pf = this.race.powers.fields.filter((q) => !q.max);
    this.fieldPool.forEach((m, i) => { const q = pf[i]; m.visible = !!q; if (!q) return; const v = this.views.get(q.src); m.position.copy(v.root.position); m.quaternion.copy(v.root.quaternion); const R = Math.min(q.r, 60) * (.95 + .05 * Math.sin(t * 6)); m.scale.set(Math.min(R, 26), Math.min(R, 20) * .7, R); m.material.uniforms.c.value.set(POWERS[q.kind].color); m.material.uniforms.k.value = Math.min(1, q.life * 2); });
    for (const b of this.bolts) { b.t -= dt; b.m.visible = b.t > 0; if (b.t <= 0) continue; const e = b.b.isVector3 ? this.v2.copy(b.b) : this.at(b.b, 0, .8, 0, this.v2), A = b.m.geometry.attributes.position, L = b.a.distanceTo(e), side = this.f.r; for (let i = 0; i < 26; i++) { const k = i / 25, j = Math.sin(k * Math.PI) * L * .05, x = b.a.x + (e.x - b.a.x) * k + rnd(j), y = b.a.y + (e.y - b.a.y) * k + rnd(j), z = b.a.z + (e.z - b.a.z) * k + rnd(j), w = .22; A.setXYZ(i * 2, x - side.x * w, y - side.y * w, z - side.z * w); A.setXYZ(i * 2 + 1, x + side.x * w, y + side.y * w, z + side.z * w); } A.needsUpdate = true; }
    this.ev.update(dt, t, cam); this.fire.flush(); this.smoke.flush();
  }

  /** Erupción de fondo del mundo volcánico. */
  erupt(p, dt, chaos) { if (Math.random() < dt * (chaos ? 60 : 16) * this.q.fx) for (let i = 0; i < 2; i++) this.fire.spawn(p[0] + rnd(5), p[1], p[2] + rnd(5), rnd(chaos ? 42 : 24), 45 + Math.random() * (chaos ? 60 : 32), rnd(chaos ? 42 : 24), 4 + Math.random() * 2, this.col.set('#ff5a10'), 2.6, 1, { grav: 22, gain: 2.4, stretch: .05 }); }
}
