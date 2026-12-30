// Representación visual de un vehículo: carga el GLB de Blender, le pone materiales y lo anima.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VEHICLES } from '../data/vehicles.js';
import { MOMENT_TIME } from './powers.js';
import { damp, clamp, lerp } from '../core/util.js';
import { G, NOISE } from '../fx/glsl.js';
import { newFrame } from '../track/track.js';

const models = {}; let parts = null;
const part = (n) => parts?.getObjectByName(n)?.clone(true) || null;
/** Carga los vehículos y las piezas intercambiables. Si uno falla, se usa una carrocería sencilla para que el juego siga funcionando. */
export async function loadModels(progress = () => {}) {
  const loader = new GLTFLoader(); let n = 0;
  await Promise.all(VEHICLES.map(async (v) => {
    try { models[v.id] = (await loader.loadAsync(`assets/cars/${v.id}.glb`).catch(() => embedded(loader, v.id))).scene; } catch (e) { console.warn('Modelo no disponible, uso el provisional:', v.id, e); models[v.id] = fallback(v); }
    progress(++n / (VEHICLES.length + 1));
  }).concat((async () => { // alas, propulsores, rines y alerones. Sin ellos el juego sigue, solo que sin piezas
    try { parts = (await loader.loadAsync('assets/cars/parts.glb').catch(() => embedded(loader, 'parts'))).scene; } catch (e) { console.warn('Piezas no disponibles', e); } progress(++n / (VEHICLES.length + 1));
  })()));
}

/** Copia en base64 del mismo modelo, por si el servidor no entrega archivos .glb. */
async function embedded(loader, id) { const b = atob((await import(`../../assets/cars/${id}.glb.js`)).default), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return loader.parseAsync(u.buffer, ''); }

function fallback(v) {
  const g = new THREE.Group(), body = new THREE.Group(); body.name = 'body'; g.add(body);
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ name: mat })); m.position.set(x, y, z); body.add(m); };
  add(new THREE.CapsuleGeometry(.8, 2.8, 6, 16).rotateX(Math.PI / 2).scale(1.1, .45, 1), 'paint', 0, .5, 0); add(new THREE.SphereGeometry(.7, 16, 12).scale(.8, .6, 1.5), 'glass', 0, .8, .1); add(new THREE.BoxGeometry(1.9, .06, .4), 'carbon', 0, 1.15, 2); add(new THREE.BoxGeometry(1.5, .08, .05), 'brake', 0, .6, 2.15);
  for (const [n, x, z, i] of [['wheel_FL', -.86, -1.4, 0], ['wheel_FR', .86, -1.4, 0], ['wheel_RL', -.86, 1.4, 1], ['wheel_RR', .86, 1.4, 1]]) { const r = v.wheelR[i], w = new THREE.Mesh(new THREE.CylinderGeometry(r, r, .3, 20).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ name: 'tire' })); w.name = n; w.position.set(x, r, z); g.add(w); }
  return g;
}

/** Halo de borde para el modo fantasma y los estados alterados. */
const ghostMat = (c) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...G, c: { value: new THREE.Color(c) } },
  vertexShader: 'varying vec3 n,v,o; void main(){ vec4 m=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); v=normalize(-m.xyz); o=position; gl_Position=projectionMatrix*m; }',
  fragmentShader: 'uniform float uTime; uniform vec3 c; varying vec3 n,v,o; void main(){ float f=pow(max(0.,1.-abs(dot(n,v))),1.5); float s=.6+.4*sin(o.y*40.-uTime*9.); gl_FragColor=vec4(c*(f*1.5+.07)*s,1.); }' });

export function carMaterials(v, livery = 0) {
  const paint = new THREE.Color(v.paint), neon = new THREE.Color(v.glow);
  if (livery > 0) { paint.offsetHSL(livery * .02, -.05, 0); }
  const FIN = { mate: { metalness: .1, roughness: .62, clearcoatRoughness: .7, envMapIntensity: .8 }, cromo: { metalness: 1, roughness: .05, envMapIntensity: 1.9 }, holo: { metalness: .85, roughness: .16, envMapIntensity: 1.5 } }[v.finish] || {};
  const fu = { uFin: { value: { cromo: 1, holo: 2, mate: 3 }[v.finish] || 0 }, uDmg: { value: 0 }, uTime: G.uTime };
  const flake = (m) => { m.userData.fu = fu; m.onBeforeCompile = (s) => { Object.assign(s.uniforms, fu); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOb;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOb=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vOb; uniform float uFin,uDmg,uTime;\n${NOISE}`).replace('#include <color_fragment>', '#include <color_fragment>\nfloat fk=h3(floor(vOb*260.)); if(uFin<.5) diffuseColor.rgb*=.86+.34*fk; float fr=pow(max(0.,1.-abs(dot(normalize(vNormal),normalize(vViewPosition)))),2.2); if(uFin<.5) diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.gbr*1.1,fr*.45); if(uFin>1.5&&uFin<2.5){ vec3 ir=.5+.5*cos(6.283*(fr*1.1+vOb.z*.16+vOb.y*.5+uTime*.06+vec3(0.,.33,.67))); diffuseColor.rgb=mix(diffuseColor.rgb,ir*1.15,.72)+vec3(.25)*step(.985,fk); } if(uDmg>.01){ float dn=vn(vOb.xz*3.1+vOb.y*2.)*.65+vn(vOb.zy*9.)*.35; float dm=smoothstep(1.02-uDmg*.62,1.08-uDmg*.55,dn+.12*step(.8,vn(vOb.zx*vec2(28.,3.)))); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.025,.022,.02),dm*.9); }'); }; m.customProgramCacheKey = () => 'flake2'; return m; };
  return {
    paint: flake(new THREE.MeshPhysicalMaterial({ color: paint, metalness: .72, roughness: .3, clearcoat: 1, clearcoatRoughness: .06, envMapIntensity: 1.35, ...FIN })),
    accent: new THREE.MeshStandardMaterial({ color: v.accent, metalness: .85, roughness: .3 }),
    carbon: new THREE.MeshStandardMaterial({ color: 0x0c0d11, metalness: .5, roughness: .42 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x05070d, metalness: .9, roughness: .04, clearcoat: 1, envMapIntensity: 1.8 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xb4bac6, metalness: 1, roughness: .22 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x0b0b0d, metalness: 0, roughness: .85 }),
    neon: new THREE.MeshBasicMaterial({ color: neon.clone().multiplyScalar(2) }),
    light: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.6, 2.4) }),
    brake: new THREE.MeshBasicMaterial({ color: new THREE.Color(.9, .03, .03) }),
    thrust: new THREE.MeshBasicMaterial({ color: new THREE.Color(v.thrust) }),
    holo: new THREE.MeshBasicMaterial({ color: neon, transparent: true, opacity: .32, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
  };
}

// Posición [x, y, z] y radio de los propulsores de cada carro (coinciden con build_cars.py)
const JETS = { phantom: [[.42, .43, 2.4, .14], [-.42, .43, 2.4, .14], [0, .42, 2.4, .10]], rex: [[.40, .72, 2.3, .19], [-.40, .72, 2.3, .19]], viper: [[.24, .47, 2.5, .13], [-.24, .47, 2.5, .13]], storm: [[.22, .58, 2.3, .13], [-.22, .58, 2.3, .13], [.56, .58, 2.3, .13], [-.56, .58, 2.3, .13]], quantum: [[0, .5, 2.2, .16]], jagua: [[.32, .68, 2.42, .15], [-.32, .68, 2.42, .15]] };
const SPOT = { storm: [0, .95, 1.75], quantum: [0, .78, 1.75] }; // anclaje del alerón en los que no traen uno
const box = new THREE.Box3(), bs = new THREE.Vector3(), bc = new THREE.Vector3();
const size = (o) => { o.updateWorldMatrix(true, true); box.setFromObject(o); return box.getSize(bs.clone()); };
const plumeGeo = new THREE.CylinderGeometry(1, .15, 1, 14, 6, true).rotateX(-Math.PI / 2).translate(0, 0, .5);
const plumeMat = (c) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...G, c: { value: new THREE.Color(c) }, k: { value: 0 } },
  vertexShader: 'varying float z; varying vec3 n,v; void main(){ z=position.z; vec4 m=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); v=normalize(-m.xyz); gl_Position=projectionMatrix*m; }',
  fragmentShader: 'uniform float uTime,k; uniform vec3 c; varying float z; varying vec3 n,v; void main(){ float f=pow(abs(dot(n,v)),1.4); float d=.7+.3*sin(z*26.-uTime*70.); float a=pow(max(0.,1.-z),1.6)*f*d*k; gl_FragColor=vec4(mix(c,vec3(1.),pow(max(0.,1.-z),3.)*.7)*a*2.6,1.); }' });
const shieldGeo = new THREE.IcosahedronGeometry(1, 4);

export class CarView {
  constructor(v, { livery = 0, shadows = true } = {}) {
    this.v = v; this.root = new THREE.Group(); this.tilt = new THREE.Group(); this.root.add(this.tilt);
    this.mats = carMaterials(v, livery); this.ghost = ghostMat(v.glow); this.meshes = [];
    const src = models[v.id].clone(true); this.tilt.add(src);
    src.traverse((o) => { if (o.isMesh) { const m = this.mats[o.material.name] || this.mats.carbon; o.material = m; o.castShadow = shadows && !['neon', 'holo', 'thrust'].includes(o.material.name); this.meshes.push([o, m]); } });
    const get = (n) => src.getObjectByName(n), dress = (o) => { o.traverse((q) => { if (q.isMesh) { const m = this.mats[q.material.name] || this.mats.carbon; q.material = m; q.castShadow = shadows; this.meshes.push([q, m]); } }); return o; };
    this.stock = [];
    this.body = get('body'); this.wheels = ['FL', 'FR', 'RL', 'RR'].map((n) => { const w = get('wheel_' + n), h = new THREE.Group(); h.position.copy(w.position); w.position.set(0, 0, 0); w.parent.add(h); h.add(w); return { hub: h, w, front: n[0] === 'F', side: n[1] === 'L' ? -1 : 1, y: h.position.y, r: v.wheelR[n[0] === 'F' ? 0 : 1] }; });
    this.wing = get('wing'); this.halo = get('halo'); this.flaps = [get('flap_L'), get('flap_R')];
    // Rines comprados: se escalan al radio y ancho de cada rueda original
    if (v.rim && v.rim !== 'serie') for (const w of this.wheels) { const p = part('rim_' + v.rim); if (!p) break; const a = size(w.w), b = size(p); p.position.set(0, 0, 0); p.scale.set(w.side * a.x / b.x, a.y / b.y, a.z / b.z); const spin = new THREE.Group(); spin.add(dress(p)); w.hub.remove(w.w); w.hub.add(spin); w.w = spin; }
    this.sprung = new THREE.Group(); this.body.parent.add(this.sprung); // lo que se mece con la suspensión
    for (const o of [this.body, this.wing, this.halo, ...this.flaps]) if (o) this.sprung.add(o);
    this.wingY = this.wing?.position.y;
    if (v.spoiler && v.spoiler !== 'serie') { const p = part('spoiler_' + v.spoiler); if (p) { if (this.wing) p.position.copy(this.wing.position); else p.position.set(...(SPOT[v.id] || [0, .9, 1.9])); if (this.wing) this.wing.visible = false; for (const f of this.flaps) if (f) f.visible = false; this.spoiler = dress(p); this.sprung.add(p); } }
    // Transformación: alas de dos paneles con bisagra y propulsores bajo cada rueda
    this.glide = [1, -1].map((s) => { const a = part('glide_in'), b = part('glide_out'); if (!a || !b) return null; const g = new THREE.Group(); g.position.set(s * .62, .62, .15); g.scale.x = s; a.position.set(0, 0, 0); b.position.set(1.25, .05, .30); a.add(b); dress(a); g.add(a); g.visible = false; this.sprung.add(g); return { g, a, b }; }).filter(Boolean);
    this.fans = this.wheels.map((w) => { const p = part('hover'); if (!p) return null; dress(p); p.position.copy(w.hub.position); p.position.y = .16; p.visible = false; this.tilt.add(p); return p; }).filter(Boolean);
    // Aura del Chaos Moment
    this.aura = new THREE.Mesh(shieldGeo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...G, c: { value: new THREE.Color(v.glow) }, k: { value: 0 } }, vertexShader: 'varying vec3 n,v,o; void main(){ o=position; vec3 p=position; p.xy*=1.+max(0.,p.z)*.25; vec4 m=modelViewMatrix*vec4(p,1.); n=normalize(normalMatrix*normal); v=normalize(-m.xyz); gl_Position=projectionMatrix*m; }',
      fragmentShader: `${NOISE} uniform float uTime,k; uniform vec3 c; varying vec3 n,v,o; void main(){ float a=atan(o.y,o.x); float f=pow(max(0.,1.-abs(dot(n,v))),1.6); float s=vn(vec2(a*3.2,o.z*2.2-uTime*7.))*.6+vn(vec2(a*9.,o.z*5.-uTime*15.))*.4; float e=smoothstep(.58,.86,s)*smoothstep(-1.,.1,o.z); float b=smoothstep(.75,1.,f); gl_FragColor=vec4(mix(c,vec3(1.),e*.3)*(b*.28+e*(.16+f*.75))*k,1.); }` }));
    this.aura.scale.set(1.6, 1.1, 3.2); this.aura.position.y = .6; this.aura.visible = false; this.root.add(this.aura);
    this.plume = plumeMat(v.thrust); this.jets = JETS[v.id].map(([x, y, z, r]) => { const m = new THREE.Mesh(plumeGeo, this.plume); m.position.set(x, y, z - .12); m.scale.set(r, r, 1); m.userData.r = r; this.sprung.add(m); return m; });
    // Resplandor bajo el carro
    this.under = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 7).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(v.glow) }, k: { value: .5 } }, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform vec3 c; uniform float k; varying vec2 u; void main(){ float d=length(u*vec2(1.,.9)); gl_FragColor=vec4(c*pow(max(0.,1.-d),2.)*k,1.); }' }));
    this.under.position.y = .07; this.root.add(this.under);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 6.2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, uniforms: { k: { value: .75 } }, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float k; varying vec2 u; void main(){ vec2 q=max(abs(u)-vec2(.35,.55),0.)/vec2(.65,.45); gl_FragColor=vec4(0.,0.,0.,k*pow(max(0.,1.-length(q)),1.5)); }' }));
    this.shadow.position.y = .05; this.root.add(this.shadow);
    this.shield = new THREE.Mesh(shieldGeo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...G, c: { value: new THREE.Color('#3fd8ff') }, k: { value: 0 } }, vertexShader: 'varying vec3 n,v,o; void main(){ o=position; vec4 m=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); v=normalize(-m.xyz); gl_Position=projectionMatrix*m; }',
      fragmentShader: 'uniform float uTime,k; uniform vec3 c; varying vec3 n,v,o; void main(){ float f=pow(max(0.,1.-abs(dot(n,v))),2.4); vec2 q=vec2(atan(o.z,o.x)*4.,o.y*5.); q.x+=mod(floor(q.y),2.)*.5; vec2 h=abs(fract(q)-.5); float l=smoothstep(.42,.5,max(h.x,h.y)); float w=.5+.5*sin(o.y*8.-uTime*6.); gl_FragColor=vec4(c*(f*1.7+l*(.12+.25*w))*k,1.); }' }));
    this.shield.scale.set(1.75, 1.45, 3.1); this.shield.position.y = .7; this.shield.visible = false; this.root.add(this.shield);
    this.a = { roll: 0, pitch: 0, bounce: 0, vb: 0, spin: 0, slide: 0, hover: 0, glide: 0, boost: 0, y: 0, lastV: 0, spinA: 0, steer: 0 };
    this.f = newFrame(); this.M = new THREE.Matrix4(); this.isGhost = false; this.brakeOn = 0;
  }

  setGhost(on) { if (on === this.isGhost) return; this.isGhost = on; for (const [o, m] of this.meshes) o.material = on ? this.ghost : m; }

  /** Animación compartida por la carrera y el garaje. */
  animate(dt, t, { v = 0, steer = 0, throttle = 0, brake = false, boost = 0, drift = 0, slide = 0, air = false, accel = 0, transform = 0, hover = 0, glide = 0 }) {
    const a = this.a;
    a.steer = damp(a.steer, steer, 12, dt);
    a.boost = damp(a.boost, boost, boost ? 9 : 5, dt);
    a.roll = damp(a.roll, clamp(-steer * v * .0011 - drift * .085, -.16, .16), 7, dt);
    a.pitch = damp(a.pitch, clamp(-accel * .0022, -.06, .06) + (air ? .05 : 0), 7, dt);
    a.vb += (-a.bounce * 210 - a.vb * 13) * dt; a.bounce = clamp(a.bounce + a.vb * dt, -.16, .12); // resorte
    const shake = v * .00006 * Math.sin(t * 71) + a.boost * .004 * Math.sin(t * 93);
    this.sprung.rotation.set(-a.pitch, 0, -a.roll); this.sprung.position.y = a.bounce + shake;
    a.spin -= v * dt;
    // Quantum Zero pliega las ruedas y flota al usar turbo: su transformación
    a.hover = damp(a.hover, Math.max(hover, this.v.id === 'quantum' ? Math.max(transform, a.boost) : 0), 6, dt); a.glide = damp(a.glide, glide, glide ? 7 : 9, dt);
    for (const w of this.wheels) {
      w.w.rotation.x = a.spin / w.r;
      w.hub.rotation.y = w.front ? -a.steer * .42 : 0; w.hub.rotation.z = w.side * a.hover * -1.35;
      w.hub.position.y = w.y + (air ? -.06 : 0) - a.hover * .06;
    }
    this.fans.forEach((p, i) => { const k = this.v.id === 'quantum' ? a.hover : a.hover * hover; p.visible = k > .04; if (p.visible) { p.scale.setScalar(Math.max(.01, k) * 1.05); p.rotation.y = t * 22 * (i % 2 ? 1 : -1); } });
    // Las alas se abren en dos tiempos: primero el panel interior, después la punta
    for (const w of this.glide) { const k = a.glide, k1 = clamp(k * 1.6, 0, 1), k2 = clamp(k * 1.9 - .8, 0, 1); w.g.visible = k > .03; if (!w.g.visible) continue; w.a.scale.setScalar(.35 + .65 * k1); w.a.rotation.z = lerp(1.45, .10 + Math.sin(t * 5) * .02, k1); w.b.rotation.z = lerp(-2.7, 0, k2); w.a.rotation.x = -a.steer * w.g.scale.x * .12; }
    const open = Math.max(a.boost, transform, a.glide);
    if (this.spoiler) this.spoiler.rotation.x = brake ? -.35 : 0;
    if (this.wing) { this.wing.position.y = this.wingY + open * .1; this.wing.rotation.x = brake ? -.55 : lerp(0, -.14, 1 - open) + open * .08; }
    if (this.halo) this.halo.rotation.z += dt * (1.2 + v * .04 + a.boost * 8);
    this.flaps.forEach((f, i) => { if (f) { const s = i ? 1 : -1; f.rotation.z = s * ((brake ? .55 : .12) - open * .42 + Math.sin(t * 2 + i) * .02); f.rotation.y = s * open * .22; } });
    this.brakeOn = damp(this.brakeOn, brake ? 1 : 0, 18, dt); this.mats.brake.color.setRGB(.9 + this.brakeOn * 5, .03 + this.brakeOn * .12, .03 + this.brakeOn * .08);
    this.mats.thrust.color.set(this.v.thrust).multiplyScalar(.5 + throttle * .7 + a.boost * 3.5);
    this.plume.uniforms.k.value = throttle * .45 + a.boost * 1.6;
    for (const j of this.jets) j.scale.set(j.userData.r * (1 + a.boost * .35), j.userData.r * (1 + a.boost * .35), .25 + throttle * .55 + a.boost * (2.6 + Math.sin(t * 60 + j.position.x * 9) * .25));
    this.under.material.uniforms.k.value = .32 + a.boost * .8 + a.hover * .9 + (this.moment || 0) * .45;
  }

  /** Sincroniza con el estado físico del corredor. */
  sync(r, dt, t) {
    const tr = r.track, a = this.a, f = tr.frame(r.s, this.f);
    const velA = Math.atan2(r.vx, Math.max(8, r.vs));
    const hole = r.race.isVoid(r.s, r.x), g = r.falling || hole ? 0 : tr.ground(r.s, r.x);
    this.root.visible = !r.gone; this.moment = clamp(r.t.moment * 1.6, 0, 1) * Math.min(1, (MOMENT_TIME - r.t.moment) * 5); this.aura.visible = this.moment > .02; this.aura.material.uniforms.k.value = this.moment * (.85 + .15 * Math.sin(t * 19)); this.mats.paint.userData.fu.uDmg.value = r.damage;
    // Inclinación por rampa o vuelo
    const slope = r.air ? clamp(Math.atan2(r.vh, Math.max(20, r.vs)) * .75, -.4, .4) : Math.atan2(tr.ground(r.s + 1.5, r.x) - tr.ground(r.s - 1.5, r.x), 3); a.slope = damp(a.slope || 0, Math.max(-.4, Math.min(.4, slope)), 9, dt);
    this.M.makeBasis(f.r, f.u, f.t.clone().negate());
    this.root.quaternion.setFromRotationMatrix(this.M);
    this.root.position.copy(f.p).addScaledVector(f.r, r.x).addScaledVector(f.u, r.h);
    let yaw = -r.yaw - (r.drift ? r.drift * .12 : 0);
    if (r.t.spin > 0) { a.spinA += dt * 11; yaw += a.spinA; } else a.spinA = 0;
    this.tilt.rotation.set(a.slope, yaw, 0, 'YXZ'); this.tilt.position.set(0, 0, 0);
    if (r.trick) { const k = r.trick.t, e = k * k * (3 - 2 * k) * Math.PI * 2; if (r.trick.axis === 'spin') this.tilt.rotation.y = yaw + r.trick.dir * e; else { this.tilt.position.y = .6 * Math.sin(k * Math.PI); if (r.trick.axis === 'roll') this.tilt.rotation.z = -r.trick.dir * e; else this.tilt.rotation.x = a.slope + e; } }
    if (r.mode === 'glide') this.tilt.rotation.z = damp(this.bank || 0, -r.steer * .45, 5, dt); this.bank = this.tilt.rotation.z;
    if (r.falling) { this.tilt.rotation.x -= r.falling * 1.6; this.tilt.rotation.z = r.falling * .8; }
    const accel = (r.vs - a.lastV) / Math.max(dt, .001); a.lastV = r.vs; a.acc = damp(a.acc || 0, clamp(accel, -60, 60), 8, dt);
    this.animate(dt, t, { v: r.vs, steer: r.drift ? -r.drift * .8 + r.steer * .3 : r.steer, throttle: r.throttle, brake: r.braking, boost: r.boosting ? 1 : 0, drift: r.drift, slide: velA, air: r.air, accel: a.acc, hover: r.mode === 'hover' ? 1 : 0, glide: r.mode === 'glide' ? 1 : 0 });
    const alt = Math.max(0, r.h - g); this.shadow.position.y = this.under.position.y = .06 - alt; this.shadow.material.uniforms.k.value = .75 * Math.exp(-alt * .3); this.shadow.visible = this.under.visible = !r.falling && !hole; this.shadow.rotation.y = this.under.rotation.y = yaw;
    this.setGhost((r.t.phantom > 0 && r.t.moment <= 0) || (r.t.phantom > 0 && Math.sin(t * 7) > -.6) || (r.t.invuln > 0 && r.t.spin <= 0 && r.speed < 45 && Math.sin(t * 30) > .3));
    const sh = r.t.shield; this.shield.visible = sh > 0; if (sh > 0) this.shield.material.uniforms.k.value = sh < 1.5 ? .5 + .5 * Math.sin(t * 22) : 1;
    // Teletransporte: se estira y reaparece
    const w = r.t.warp > 0 ? clamp(r.t.warp * 2.2, 0, 1) : 0; this.tilt.scale.set(1 - w * .75, 1 - w * .6, 1 + w * 2.2);
  }

  bump(k) { this.a.vb -= k; }
  dispose() { for (const m of Object.values(this.mats)) m.dispose(); this.ghost.dispose(); this.plume.dispose(); for (const o of [this.under, this.shadow, this.shield, this.aura]) o.material.dispose(); }
}
