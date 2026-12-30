// Puesta en escena de los eventos: avisos en el suelo, impactos, drones, ruptura, eclipse y el coloso.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, NOISE } from './glsl.js';
import { trackMatrix, portalMesh } from '../track/trackview.js';
import { CarView } from '../race/carview.js';
import { EVENTS, WARN } from '../race/events.js';
import { newFrame } from '../track/track.js';
import { damp } from '../core/util.js';

const KIND = { bolt: '#fff07a', rock: '#ff6a1e', bomb: '#ff3f6e', beast: '#ff4fd0' };
/** Gradación de color de cada evento. Suave a propósito: la pista siempre debe leerse. */
const LOOK = { storm: [[.80, .88, 1.15], .84], zerog: [[1, .90, 1.18], .98], meteors: [[1.1, .94, .84], .95], surge: [[.92, 1.1, 1.02], 1.1], drones: [[1.08, .90, .93], .93], rift: [[.92, 1.06, 1.1], 1], eclipse: [[1.02, .80, .96], .66], beast: [[1.05, .86, 1.08], .88] };
const rnd = (a) => (Math.random() - .5) * 2 * a;

export class EventFx {
  constructor(fx) {
    this.fx = fx; this.race = fx.race; this.tr = fx.tr; this.group = fx.group; this.f = newFrame(); this.v = new THREE.Vector3(); this.w = new THREE.Vector3();
    this.tint = new THREE.Color(1, 1, 1); this.gain = 1; this.dark = 0;
    const tr = this.tr, add = (o) => { o.visible = false; o.frustumCulled = false; this.group.add(o); return o; };
    // Círculos de aviso: se cierran justo en el momento del impacto
    this.marks = [...Array(16)].map(() => add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, blending: THREE.AdditiveBlending, uniforms: { ...G, k: { value: 0 }, c: { value: new THREE.Color() } }, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform float k,uTime; uniform vec3 c; varying vec2 u; void main(){ float r=length(u); if(r>1.) discard; float a=smoothstep(.07,0.,abs(r-.93))+smoothstep(.09,0.,abs(r-(1.-k)))+.13+.2*k+smoothstep(.06,0.,min(abs(u.x),abs(u.y)))*step(r,.3)*.7; gl_FragColor=vec4(c*a*(1.1+.9*step(.5,fract(uTime*(2.+k*6.)))),1.); }' }))));
    const rock = new THREE.IcosahedronGeometry(1.7, 1), rm = new THREE.MeshStandardMaterial({ color: 0x241612, emissive: 0xff4a08, emissiveIntensity: 1.3, roughness: .9, flatShading: true }), bm = new THREE.MeshStandardMaterial({ color: 0x23242e, emissive: 0xff2050, emissiveIntensity: 1.8, metalness: .8, roughness: .3 });
    this.fall = [...Array(16)].map(() => add(new THREE.Mesh(rock, rm))); this.rm = rm; this.bm = bm;
    // Drones: cuerpo, cuatro rotores y ojo
    const body = mergeGeometries([new THREE.OctahedronGeometry(.9).scale(1.3, .45, 1.1), ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].flatMap(([x, z]) => [new THREE.BoxGeometry(1.6, .1, .16).rotateY(-Math.atan2(z, x)).translate(x * .8, .05, z * .8).toNonIndexed(), new THREE.TorusGeometry(.62, .07, 6, 18).rotateX(Math.PI / 2).translate(x * 1.45, .12, z * 1.45).toNonIndexed()])].map((g) => { g.deleteAttribute('uv'); return g; }));
    const dark = new THREE.MeshStandardMaterial({ color: 0x2c2e3a, metalness: .9, roughness: .3 }), red = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, .35, .8) });
    this.drones = [0, 1, 2].map(() => { const g = add(new THREE.Group()), e = new THREE.Mesh(new THREE.SphereGeometry(.34, 14, 10), red), blades = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => { const b = new THREE.Mesh(new THREE.BoxGeometry(1.1, .02, .1), red); b.position.set(x * 1.45, .14, z * 1.45); g.add(b); return b; }); e.position.set(0, -.12, .8); g.add(new THREE.Mesh(body, dark), e); g.scale.setScalar(1.35); g.userData.blades = blades; return g; });
    this.rift = [new THREE.Color('#24fff0'), new THREE.Color('#ff3fd0')].map((c, i) => add(portalMesh(i ? 4.6 : 3.3, c)));
    this.fires = add(new THREE.InstancedMesh(new THREE.PlaneGeometry(4.6, 4.6).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, blending: THREE.AdditiveBlending, uniforms: { ...G }, vertexShader: 'varying vec2 u; varying float s; void main(){ u=uv*2.-1.; s=instanceMatrix[3].x+instanceMatrix[3].z; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
      fragmentShader: `${NOISE} uniform float uTime; varying vec2 u; varying float s; void main(){ float r=length(u); float n=fbm(u*2.4+vec2(s,-uTime*2.6)); float a=smoothstep(1.,.25,r+n*.5); gl_FragColor=vec4(mix(vec3(1.,.16,.02),vec3(1.,.75,.25),a*n*1.4)*a*1.7,1.); }` }), 72)); this.fires.count = 0;
    // Sol negro del eclipse
    this.sun = add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { ...G, k: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `${NOISE} uniform float uTime,k; varying vec2 u; void main(){ float r=length(u),a=atan(u.y,u.x); float n=fbm(vec2(a*2.2,uTime*.12))*.6+fbm(vec2(a*7.,uTime*.2-r*2.))*.4; float co=smoothstep(1.,.36,r)*pow(max(0.,1.-(r-.36)*1.4),3.)*(.35+n*1.4); float rim=smoothstep(.05,0.,abs(r-.365)); float d=smoothstep(.37,.355,r); vec3 c=vec3(1.,.55,.75)*co*1.3+vec3(1.,.9,.8)*rim*2.2; gl_FragColor=vec4(mix(c,vec3(.004,.002,.008),d),max(d,clamp(co*1.3+rim,0.,1.))*k); }` }))); this.sun.renderOrder = -1;
    this._titan(add);
    // Réplica holográfica de Quantum Zero
    const q = this.race.racers.filter((r) => r.veh.id === 'quantum'); this.decoys = q.map((r) => { const v = new CarView(r.veh, { shadows: false }); v.setGhost(true); v.root.visible = false; this.group.add(v.root); return { r, v }; });
    this.motes = 0; void tr;
  }

  /** El coloso: guardián de piedra y energía que asoma junto a la pista. */
  _titan(add) {
    const g = this.titan = add(new THREE.Group()), stone = new THREE.MeshStandardMaterial({ color: 0x2b2338, roughness: .75, metalness: .35, flatShading: true }), hot = this.hot = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, .7, 2.6) });
    const M = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0, p = g) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.rotation.set(rx, ry, rz); p.add(q); return q; };
    const rough = (geo, k) => { const n = geo.index ? geo.toNonIndexed() : geo, a = n.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i), q = 1 + k * Math.sin(x * 1.7 + y * 2.3 + z * 1.1); a.setXYZ(i, x * q, y * q, z * q); } n.computeVertexNormals(); return n; };
    M(rough(new THREE.DodecahedronGeometry(9, 1), .06), stone, 0, -9, 0).scale.set(1.7, 1, .9); const head = this.head = new THREE.Group(); head.position.set(0, 5.5, 2); g.add(head);
    M(rough(new THREE.DodecahedronGeometry(5, 1), .05), stone, 0, 0, 0, 0, 0, 0, head).scale.set(.9, 1.15, .9);
    for (const s of [-1, 1]) { M(new THREE.OctahedronGeometry(1).scale(1.5, .42, .5), hot, s * 1.9, .7, 4.15, 0, 0, s * .28, head); M(new THREE.ConeGeometry(1.1, 8, 6), stone, s * 4, 5, -1, -.2, 0, -s * .55, head); M(new THREE.ConeGeometry(.5, 3, 5), hot, s * 6.2, 8.6, -1.8, -.2, 0, -s * .55, head); M(rough(new THREE.DodecahedronGeometry(4.6, 0), .05), stone, s * 14.5, -5, 1); }
    M(new THREE.BoxGeometry(3.4, .4, .5), hot, 0, -2.6, 3.9, 0, 0, 0, head); M(new THREE.OctahedronGeometry(2.4), hot, 0, -7, 8);
    this.halo = M(new THREE.TorusGeometry(12, .3, 6, 48), hot, 0, 8, -4); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; M(new THREE.OctahedronGeometry(1.1), hot, Math.cos(a) * 12, Math.sin(a) * 12, 0, 0, 0, a, this.halo); }
    this.fist = add(new THREE.Group()); const F = (geo, m, x, y, z, rx) => M(geo, m, x, y, z, rx, 0, 0, this.fist); F(rough(new THREE.DodecahedronGeometry(3.6, 0), .04), stone, 0, 3, 0, 0).scale.set(1.1, .9, 1.3); for (let i = -1.5; i < 2; i++) F(new THREE.BoxGeometry(1.5, 2, 3), stone, i * 1.75, 1.3, -3.4, .2); F(new THREE.CylinderGeometry(2.2, 3, 26, 8), stone, 0, 17, 5, .32); F(new THREE.TorusGeometry(2.9, .28, 6, 24), hot, 0, 7, 1.5, 1.9); this.titanK = 0;
  }

  event(type, d) {
    const { fx, tr } = this;
    if (type === 'strike') {
      const o = d.o, p = tr.point(o.s, o.x, .4, this.v).clone();
      if (o.kind === 'bolt') { fx.bolt(tr.point(o.s, o.x + 8, 70), p, .4); fx.burst(p, 40, '#fff07a', 17, .5, .14); } else fx.boom(p, KIND[o.kind], o.kind === 'beast' ? 2.2 : o.kind === 'rock' ? 1.5 : 1.1);
    } else if (type === 'collapse') for (let i = 0; i < 7; i++) { const p = tr.point(d.h.s + i * 6, d.h.side * (2 + Math.random() * 6), 0, this.v); fx.burst(p, 16, '#ff8a3a', 12, .8, .16); fx.puff(p, 4, 4); }
    else if (type === 'mutate' && d.kind === 'rotor') fx.burst(tr.point(d.s, 0, .3, this.v), 60, '#ff8a3a', 15, .8, .15);
    else if (type === 'riftopen' && d.p) for (const [s, x] of [[d.p.s, d.p.x], [d.p.to, 0]]) fx.burst(tr.point(s, x, 2.5, this.v), 60, '#24fff0', 18, .8, .2, { grav: 0 });
  }

  /** El sol negro cuelga siempre frente a la cámara que se está dibujando. */
  placeSun(r, cam) { if (!this.sun.visible) return; const f = this.tr.frame(r.s + 60, this.f); this.sun.position.copy(cam).addScaledVector(this.w.copy(f.t).setY(0).normalize(), 1500); this.sun.position.y = cam.y + 560; this.sun.lookAt(cam); }

  update(dt, t, cam) {
    const { race, tr, fx } = this, E = race.events, act = E.active, me = race.player;
    this.marks.forEach((m, i) => {
      const o = E.strikes[i], b = this.fall[i], live = o && !o.done; m.visible = !!live; b.visible = false; if (!live) return;
      const k = 1 - o.t / o.T; trackMatrix(tr, o.s, o.x, .09 + i * .004, m.matrix).multiply(M4.makeScale(o.rx, 1, o.rs)); m.matrixAutoUpdate = false; m.matrixWorldNeedsUpdate = true; m.material.uniforms.k.value = k; m.material.uniforms.c.value.set(KIND[o.kind]);
      if (o.kind === 'rock' && o.t < .75) { const q = o.t / .75; b.visible = true; b.material = this.rm; tr.point(o.s, o.x + q * 13, q * 62 + 1, b.position); b.scale.setScalar(1.25); b.rotation.set(t * 4, t * 3, 0); if (Math.random() < .8) fx.fire.spawn(b.position.x, b.position.y, b.position.z, rnd(3), 5, rnd(3), .5, fx.col.set('#ff7a1e'), 1, .1, { gain: 2 }); }
      if (o.kind === 'bomb') { const q = o.t / o.T; b.visible = true; b.material = this.bm; tr.point(o.s, o.x, q * q * 6 + .5, b.position); b.scale.setScalar(.36); b.rotation.set(t * 5, 0, t * 3); }
    });
    this.drones.forEach((g, i) => { const q = E.drones[i]; g.visible = !!q; if (!q) return; tr.point(q.s, q.x, q.h, g.position); const f = tr.frame(q.s, this.f); g.up.copy(f.u); g.lookAt(this.w.copy(g.position).sub(f.t)); g.rotateZ(Math.sin(q.ph * 1.3) * .25); for (const b of g.userData.blades) b.rotation.y = t * 40; });
    { const p = E.rifts[0]; this.rift.forEach((g, i) => { g.visible = !!p; if (p) { g.matrixAutoUpdate = false; trackMatrix(tr, i ? p.to : p.s, i ? 0 : p.x, 0, g.matrix, Math.min(1, p.life, (EVENTS.rift.dur - p.life) * 2 + .05)); g.matrixWorldNeedsUpdate = true; } }); }
    this.fires.count = Math.min(72, E.hazards.length); this.fires.visible = this.fires.count > 0; for (let i = 0; i < this.fires.count; i++) { const h = E.hazards[i]; this.fires.setMatrixAt(i, trackMatrix(tr, h.s, h.x, .08, M4, Math.min(1, h.life))); if (Math.random() < .12 * fx.q.fx) { tr.point(h.s, h.x + rnd(1), .2, this.v); fx.fire.spawn(this.v.x, this.v.y, this.v.z, rnd(1), 5 + Math.random() * 4, rnd(1), .5, fx.col.set('#ff7a1e'), .5, .05, { gain: 1.8 }); } } if (this.fires.visible) this.fires.instanceMatrix.needsUpdate = true;
    for (const { r, v } of this.decoys) { const d = race.decoys.find((q) => q.src === r); v.root.visible = !!d; if (!d) continue; const f = tr.frame(d.s, this.f); M4.makeBasis(f.r, f.u, f.t.clone().negate()); v.root.quaternion.setFromRotationMatrix(M4); v.root.position.copy(f.p).addScaledVector(f.r, d.x).addScaledVector(f.u, d.h); v.shadow.visible = false; v.animate(dt, t, { v: d.v, throttle: 1, boost: .6 }); }
    // Coloso: sube con el aviso, golpea y se hunde al terminar
    const near = E.cur?.id === 'beast', focus = E.focus(); this.titanK = damp(this.titanK, near ? 1 : 0, near ? 1.6 : 1, dt); this.titan.visible = this.titanK > .02;
    if (this.titan.visible) {
      const s = focus.s + 150; this.ts = this.ts === undefined || Math.abs(tr.delta(this.ts, s)) > 200 ? tr.wrap(s) : tr.wrap(this.ts + Math.min(tr.delta(this.ts, s), 160 * dt)); const f = tr.frame(this.ts, this.f), side = this.titanSide || 1; this.titan.position.copy(f.p).addScaledVector(f.r, side * (tr.def.width + 27)); this.titan.position.y += 15 - 60 * (1 - this.titanK) + Math.sin(t * 1.4) * 1.5; this.titan.up.set(0, 1, 0); this.titan.lookAt(this.w.copy(cam).setY(this.titan.position.y - 4)); this.titan.scale.setScalar(1.35); this.halo.rotation.z = t * .4; this.head.rotation.x = .12 + Math.sin(t * 2) * .05;
    } else this.titanSide = Math.random() < .5 ? -1 : 1;
    { const o = E.strikes.find((q) => q.kind === 'beast'); this.fist.visible = !!o && o.t < 1; if (this.fist.visible) { const q = o.t > 0 ? Math.max(0, o.t) ** 1.5 * 34 : Math.max(0, -o.t - .35) * 40; this.fist.matrixAutoUpdate = false; trackMatrix(tr, o.s, o.x, q, this.fist.matrix); this.fist.matrixWorldNeedsUpdate = true; } }
    this.dark = damp(this.dark, act === 'eclipse' ? 1 : 0, 1.6, dt); this.sun.visible = this.dark > .02; if (this.sun.visible) { this.sun.scale.setScalar(620); this.placeSun(me, cam); this.sun.material.uniforms.k.value = this.dark; }
    if (act === 'zerog' || me.t.moment > 0) for (let i = 0; i < 2 * fx.q.fx; i++) if (Math.random() < .7) { tr.point(me.s + 20 + Math.random() * 70, rnd(tr.def.width), Math.random() * 4, this.v); fx.fire.spawn(this.v.x, this.v.y, this.v.z, rnd(1), 3 + Math.random() * 6, rnd(1), 1.3, fx.col.set(act === 'zerog' ? '#a98bff' : me.veh.glow), .16, .02, { grav: -2, gain: 1.7 }); }
    // Gradación hacia el evento activo; ruptura y Chaos Moment suman la suya
    const L = LOOK[act] || [[1, 1, 1], 1], k = 1 - Math.exp(-2.4 * dt); this.tint.r += (L[0][0] - this.tint.r) * k; this.tint.g += (L[0][1] - this.tint.g) * k; this.tint.b += (L[0][2] - this.tint.b) * k; this.gain = damp(this.gain, L[1], 2.4, dt);
  }
}
const M4 = new THREE.Matrix4();
export { WARN };
