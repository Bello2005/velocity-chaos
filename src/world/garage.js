// Garaje del menú: el vehículo elegido sobre una plataforma o el circuito como holograma.
import * as THREE from 'three';
import { CarView } from '../race/carview.js';
import { sweep } from '../track/trackview.js';
import { G, NOISE } from '../fx/glsl.js';
import { damp } from '../core/util.js';

export class Garage {
  constructor(renderer) {
    this.scene = new THREE.Scene(); this.r = renderer; this.views = {}; this.holo = null; this.mode = 'home'; this.yaw = .6; this.flash = 0; this.col = new THREE.Color('#2f7bff'); this.tcol = this.col.clone();
    // Luces de estudio horneadas en el mapa de entorno
    const env = new THREE.Scene(), soft = (x, y, z, w, h, k, c = 0xffffff) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); };
    env.background = new THREE.Color(.02, .018, .04); soft(0, 9, 0, 9, 3, 9); soft(0, 9, 5, 9, 1, 6); soft(9, 3, 2, 2, 6, 7, 0xbfd4ff); soft(-9, 3, -2, 2, 6, 7, 0xffc0d8); soft(0, 2, -11, 16, 1.4, 4, 0x8fd0ff); soft(0, 2, 11, 16, 1.4, 4, 0xffa0c0);
    this.scene.environment = renderer.pmrem(env); this.scene.background = new THREE.Color(.006, .005, .012); this.scene.fog = new THREE.Fog(0x050410, 9, 34);
    const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(4, 9, 5); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 25 }); key.shadow.radius = 4; this.scene.add(key);
    const u = this.u = { ...G, c: { value: this.col }, h: { value: 0 } };
    // Fondo: rayos de velocidad que convergen detrás del carro
    const bg = new THREE.Mesh(new THREE.SphereGeometry(60, 40, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: u, vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `${NOISE} uniform float uTime,h; uniform vec3 c; varying vec3 d; void main(){ vec3 q=normalize(d); float a=atan(q.z,q.x); float y=q.y; float r=h1(vec2(floor(y*70.),3.)); float x=fract(a*.32*(1.+r)+r*7.+uTime*(.05+.22*r)); float s=smoothstep(.0,.45,x)*smoothstep(.5,.45,x)*step(.62,r)*smoothstep(.5,.3,abs(fract(y*70.)-.5)); float hz=exp(-abs(y-.03)*6.); vec3 k=c*hz*.055+c*s*hz*.6+vec3(1.,.18,.36)*exp(-abs(y+.02)*16.)*.25*(.5+.5*sin(a*2.+uTime*.3)); gl_FragColor=vec4(k+vec3(.006,.005,.014),1.); }` })); this.scene.add(bg);
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(60, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x07060d, metalness: .6, roughness: .38, envMapIntensity: .28 })); this.floor.receiveShadow = true; this.scene.add(this.floor);
    this.glowm = new THREE.MeshBasicMaterial(); const ring = (r, t) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 96).rotateX(Math.PI / 2), this.glowm); m.position.y = .03; this.scene.add(m); return m; }; ring(3.9, .035); ring(4.25, .012); this.rim = ring(9, .05);
    this.dash = new THREE.Mesh(new THREE.RingGeometry(4.6, 6.4, 96, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: u, vertexShader: 'varying vec2 p; void main(){ p=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float uTime; uniform vec3 c; varying vec2 p; void main(){ float a=atan(p.y,p.x),r=length(p); float s=step(.5,fract(a*11.459+r*.9-uTime*.35)); float e=smoothstep(4.6,4.9,r)*smoothstep(6.4,5.6,r); gl_FragColor=vec4(c*s*e*.14,1.); }' })); this.dash.position.y = .02; this.scene.add(this.dash);
    this.slot = new THREE.Group(); this.scene.add(this.slot);
    // Cámara orbital: arrastrar gira, la rueda acerca. En el garaje también sube y baja
    this.pitch = .16; this.zoom = 1; this.hold = 0; this.morph = null; const cv = renderer.r.domElement;
    addEventListener('pointermove', (e) => { if (!e.buttons || !['car', 'garage'].includes(this.mode) || e.target !== cv && !e.target.classList?.contains('screen')) return; this.yaw += e.movementX * .008; this.hold = 4; if (this.mode === 'garage') this.pitch = Math.max(.02, Math.min(1.1, this.pitch + e.movementY * .005)); });
    addEventListener('wheel', (e) => { if (this.mode === 'garage') this.zoom = Math.max(.62, Math.min(1.45, this.zoom + Math.sign(e.deltaY) * .07)); }, { passive: true });
  }

  setCar(v) {
    const key = [v.id, v.paint, v.finish, v.rim, v.spoiler, v.glow, v.thrust].join(); let c = this.views[v.id];
    if (!c || c.key !== key) { const old = c, a = old?.a; c = this.views[v.id] = new CarView(v, { shadows: true }); c.key = key; if (a) c.a = a; if (old) { if (this.cur === old) { this.slot.remove(old.root); this.cur = null; } old.dispose(); } } if (this.cur === c) return; if (this.cur) this.slot.remove(this.cur.root); this.cur = c; this.slot.add(c.root); this.tcol.set(v.color); this.flash = this.mode === 'garage' ? .35 : 1;
  }
  setTrack(tr) {
    if (this.holo) { this.scene.remove(this.holo); this.holo.children.forEach((m) => { m.geometry.dispose(); m.material.dispose(); }); }
    const g = this.holo = new THREE.Group(); let r = 0, y0 = 1e9; const c = new THREE.Vector3(); for (let i = 0; i < tr.N; i++) { c.x += tr.pos[i * 3] / tr.N; c.z += tr.pos[i * 3 + 2] / tr.N; y0 = Math.min(y0, tr.pos[i * 3 + 1]); } for (let i = 0; i < tr.N; i++) r = Math.max(r, Math.hypot(tr.pos[i * 3] - c.x, tr.pos[i * 3 + 2] - c.z));
    const col = { a: { value: new THREE.Color(tr.def.color) }, b: { value: new THREE.Color(tr.def.color2) } }, w = tr.def.width;
    const m = new THREE.Mesh(sweep(tr, [[-w, 0, -1], [w, 0, 1]], (i) => !tr.gap[i], { step: 2 }), new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...G, ...col }, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float uTime; uniform vec3 a,b; varying vec2 u; void main(){ float e=smoothstep(.62,.9,abs(u.x)); float p=pow(fract(u.y/420.-uTime*.35),8.); float g=step(.86,fract(u.y/40.)); gl_FragColor=vec4(mix(a*.16,mix(b,a,step(0.,u.x))*1.5,e)+vec3(1.)*p*1.6+a*g*.22,1.); }' }));
    const curt = new THREE.Mesh(sweep(tr, [[0, -120, 0], [0, 0, 1]], (i) => !tr.gap[i], { step: 2 }), new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...G, ...col }, vertexShader: m.material.vertexShader, fragmentShader: 'uniform vec3 a; varying vec2 u; void main(){ gl_FragColor=vec4(a*pow(max(0.,u.x),4.)*.28,1.); }' }));
    g.add(m, curt); const k = 5.2 / r; g.scale.setScalar(k); g.children.forEach((q) => q.position.set(-c.x, -y0, -c.z)); g.position.y = 1.1; this.scene.add(g); this.tcol.set(tr.def.color); this.flash = .6;
  }

  update(dt, t, cam) {
    const track = this.mode === 'track'; this.slot.visible = !track; if (this.holo) this.holo.visible = track;
    this.col.lerp(this.tcol, 1 - Math.exp(-4 * dt)); this.glowm.color.copy(this.col).multiplyScalar(1.1); this.flash = damp(this.flash, 0, 3.5, dt);
    this.hold -= dt; const gar = this.mode === 'garage'; if (this.hold <= 0) this.yaw += dt * (this.mode === 'home' ? .16 : gar ? .12 : .24); if (this.morph) { this.morph.t -= dt; if (this.morph.t <= 0) this.morph = null; } if (this.holo) this.holo.rotation.y = t * .16;
    if (this.cur) { this.cur.root.scale.setScalar(1 + this.flash * .12); this.cur.animate(dt, t, { v: 0, throttle: .35 + .25 * Math.sin(t * 1.7), boost: Math.max(0, Math.sin(t * .55) - .72) * 1.1, steer: Math.sin(t * .7) * .5, transform: this.mode === 'car' ? Math.max(0, Math.sin(t * .8)) : 0, hover: this.morph?.id === 'hover' ? 1 : 0, glide: this.morph?.id === 'glide' ? 1 : 0 }); this.lift = damp(this.lift || 0, this.morph ? .75 : 0, 5, dt); this.cur.root.position.y = this.lift; this.cur.shadow.position.y = .05 - this.lift; this.cur.moment = this.morph?.id === 'chaos' ? Math.min(1, this.morph.t * 2) : 0; this.cur.aura.visible = this.cur.moment > 0; this.cur.aura.material.uniforms.k.value = this.cur.moment; this.cur.root.rotation.y = this.yaw; this.cur.under.material.uniforms.k.value *= .45; this.cur.plume.uniforms.k.value *= .5; }
    const wide = cam.aspect > 1.15, shift = wide ? (this.mode === 'garage' ? -.21 : -.17) : 0, D = track ? (wide ? 13 : 20) : wide ? 7.4 : 12.5, H = track ? 7.6 : 2.1;
    cam.up.set(0, 1, 0); if (gar) { const d = D * this.zoom * 1.12; cam.position.set(0, .6 + Math.sin(this.pitch) * d, Math.cos(this.pitch) * d); } else cam.position.set(Math.sin(t * .1) * .5, H + Math.sin(t * .23) * .12, D); cam.lookAt(0, track ? 1.6 : wide ? .75 : 1.3, 0);
    { const W = innerWidth, H2 = innerHeight; cam.setViewOffset(W, H2, shift * W, wide ? 0 : H2 * .05, W, H2); } // el objeto queda a la derecha del texto
    if (cam.fov !== 42) { cam.fov = 42; } cam.updateProjectionMatrix();
    this.r.u.uSpeed.value = this.flash * .5;
  }
}
