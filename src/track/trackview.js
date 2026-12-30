// Malla de la pista y de todos sus elementos interactivos.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE, G } from '../fx/glsl.js';
import { newFrame } from './track.js';

const V = () => new THREE.Vector3();
const rot = new THREE.Matrix4(), eu = new THREE.Euler();
const m4 = new THREE.Matrix4(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/** Matriz orientada con la pista: X derecha, Y arriba, -Z adelante. */
export function trackMatrix(tr, s, x, h, out = new THREE.Matrix4(), scale = 1) {
  const f = tr.frame(s, F);
  out.makeBasis(f.r, f.u, f.t.negate()); f.p.addScaledVector(f.r, x).addScaledVector(f.u, h);
  if (scale !== 1) out.scale(S.setScalar(scale));
  return out.setPosition(f.p);
}
const F = newFrame(), S = V();

/** Barre un perfil [(x,h)] a lo largo de la pista. `ok(i)` decide qué tramos existen. */
export function sweep(tr, prof, ok, { from = 0, count = tr.N, step = 1, sharp = true } = {}) {
  const pos = [], uv = [], nor = [], idx = [], f = newFrame(), a = V(), n2 = V();
  const cols = [];
  for (let k = 0; k < prof.length - 1; k++) cols.push([prof[k], prof[k + 1]]);
  let row = -1;
  for (let q = 0; q <= count; q += step) {
    const i = (from + q) % tr.N, s = (from + q) * tr.ds;
    tr.frame(s, f);
    for (const [p, r] of cols) {
      const dx = r[0] - p[0], dh = r[1] - p[1], L = Math.hypot(dx, dh) || 1;
      n2.copy(f.u).multiplyScalar(dx / L).addScaledVector(f.r, -dh / L);
      for (const e of [p, r]) { a.copy(f.p).addScaledVector(f.r, e[0]).addScaledVector(f.u, e[1]); pos.push(a.x, a.y, a.z); nor.push(n2.x, n2.y, n2.z); uv.push(e[2] ?? e[0], s); }
    }
    row++;
    if (row > 0 && ok(i) && ok((i + tr.N - 1) % tr.N)) for (let c = 0; c < cols.length; c++) {
      const w = cols.length * 2, A = (row - 1) * w + c * 2, B = row * w + c * 2;
      idx.push(A, A + 1, B, A + 1, B + 1, B);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Material estándar con GLSL propio para color, emisión y rugosidad. */
export function patched(params, { head = '', color = '', emissive = '', rough = '', uniforms = {}, vert = '', vhead = '' }) {
  const m = new THREE.MeshStandardMaterial(params);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, G, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec2 vR; varying vec3 vW; varying vec3 vO; uniform float uTime,uChaos;\n${vhead}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n#ifdef USE_UV_R\n vR=uv;\n#endif\n vO=position; ${vert}
        #ifdef USE_INSTANCING\n vW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;\n#else\n vW=(modelMatrix*vec4(transformed,1.)).xyz;\n#endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vR; varying vec3 vW; varying vec3 vO; uniform float uTime,uChaos;\n${NOISE}${head}`)
      .replace('#include <map_fragment>', color).replace('#include <emissivemap_fragment>', emissive)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor=roughness; ${rough}`);
  };
  m.defines = { ...m.defines, USE_UV_R: '' };
  m.customProgramCacheKey = () => head + color + emissive + rough + vert + vhead;
  return m;
}

const glsl3 = (c) => `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`;

/** Derrumbes en GLSL: cada losa desaparece a su tiempo. w<0 avisa, w>0 son segundos desde la caída. */
const HOLE = `uniform vec4 uH0,uH1; uniform float uL;
  float hl(vec4 H,float s){ return step(mod(s-H.x+uL,uL),H.y); }
  bool gone(vec4 H,float x,float s){ return H.w>0.&&hl(H,s)>.5&&x*H.z>.4&&H.w*2.2>h1(floor(vec2(x/3.4,s/4.))+3.); }
  bool anyGone(float x,float s){ return gone(uH0,x,s)||gone(uH1,x,s); }
  float alarm(vec4 H,float x,float s){ float near=hl(vec4(H.x-46.,H.y+46.,H.z,H.w),s); return step(.4,x*H.z)*(H.w<0.?near*(.35+.65*step(.5,fract((s+x*H.z)*.125-uTime*1.5))):H.w>0.?(near-hl(H,s))*.8*step(.5,fract((s+x*H.z)*.125-uTime*1.5)):0.)+(H.w>0.?hl(H,s)*smoothstep(.75,.0,abs(x-H.z*.15))*1.6:0.); }`;

/** Portal animado; lo usan los atajos fijos y las rupturas dimensionales. */
export function portalMesh(r, col) {
  const g = new THREE.Group(), d = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...G, c: { value: col } },
    vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `${NOISE} uniform float uTime; uniform vec3 c; varying vec2 u; void main(){ float r=length(u); if(r>1.) discard; float a=atan(u.y,u.x); float s=fbm(vec2(a*1.6+r*5.-uTime*2.2,r*4.-uTime*1.6)); float s2=.5+.5*sin(a*5.+r*13.-uTime*7.); vec3 k=mix(c*.25,c*2.,s*s2)+vec3(1.4)*smoothstep(.62,.9,s)*(1.-r)+c*smoothstep(.75,1.,r)*2.; gl_FragColor=vec4(k,.92); }` }));
  d.position.y = r * .8; g.add(d);
  const t = new THREE.Mesh(new THREE.TorusGeometry(r, .24, 10, 48), new THREE.MeshStandardMaterial({ color: 0x30323c, metalness: .9, roughness: .25, emissive: col, emissiveIntensity: .6 })); t.position.copy(d.position); g.add(t);
  for (let i = 0; i < 6; i++) { const q = new THREE.Mesh(new THREE.BoxGeometry(.5, 1, .7), new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.8) })); const a = i / 6 * 6.283; q.position.set(Math.cos(a) * r * 1.12, d.position.y + Math.sin(a) * r * 1.12, 0); q.rotation.z = a; g.add(q); }
  return g;
}

export class TrackView {
  constructor(tr, theme) {
    this.tr = tr; this.group = new THREE.Group(); this.theme = theme;
    this.c1 = new THREE.Color(tr.def.color); this.c2 = new THREE.Color(tr.def.color2);
    this.hU = { uH0: { value: new THREE.Vector4(0, 0, 1, 0) }, uH1: { value: new THREE.Vector4(0, 0, 1, 0) }, uL: { value: tr.length } };
    this._road(); this._pads(); this._ramps(); this._pickups(); this._rings(); this._portals(); this._obstacles(); this._gate(); this._signs(); this._tunnels(); this._supports(); this._dynamic();
  }
  add(o) { this.group.add(o); return o; }

  _road() {
    const { tr, theme } = this, w = tr.def.width, solid = (i) => !tr.gap[i], c1 = glsl3(this.c1), c2 = glsl3(this.c2);
    const kArr = tr.k; // curvatura por vértice, para pintar flechas solo donde hay curva
    const g = sweep(tr, [[-w, 0], [-w * .5, 0], [0, 0], [w * .5, 0], [w, 0]], solid);
    const k = new Float32Array(g.attributes.uv.count);
    for (let i = 0; i < k.length; i++) k[i] = kArr[tr.idx(g.attributes.uv.getY(i) + .01)];
    g.setAttribute('aK', new THREE.BufferAttribute(k, 1));
    const road = this.add(new THREE.Mesh(g, patched({ color: theme.road, roughness: theme.rough, metalness: theme.metal ?? .25, side: THREE.DoubleSide, envMapIntensity: theme.roadEnv ?? 1 }, {
      vhead: 'attribute float aK; varying float vK;', vert: 'vK=aK;',
      head: 'varying float vK;' + HOLE, uniforms: this.hU,
      color: `
        if(anyGone(vR.x,vR.y)) discard;
        float ax=abs(vR.x), W=${w.toFixed(2)}; vec2 rp=vec2(vR.x,vR.y);
        float grain=vn(rp*7.)*.5+vn(rp*1.3)*.5; diffuseColor.rgb*=.72+.5*grain;
        float seam=smoothstep(.06,.0,abs(fract(vR.y/16.)-.5)*16.-7.94); diffuseColor.rgb*=1.-.35*seam;
        float worn=smoothstep(.35,.7,vn(rp*vec2(.25,.03)+4.)); diffuseColor.rgb*=1.-.22*worn*smoothstep(W*.7,0.,ax);
        ${theme.roadGLSL || ''}`,
      rough: `roughnessFactor=mix(roughnessFactor,${(theme.puddle ?? theme.rough * .8).toFixed(3)},smoothstep(.48,.62,fbm(vR*vec2(.16,.06))));`,
      emissive: `
        float fw=fwidth(vR.y)+.02;
        float lane=smoothstep(.13,.05,abs(ax-W*.333))*step(.5,fract(vR.y/9.));
        float mid=smoothstep(.09,.03,abs(vR.x))*step(.72,fract(vR.y/18.));
        float edge=smoothstep(.34,.10,abs(ax-(W-.55)));
        float pulse=pow(fract(vR.y/120.-uTime*.75),14.);
        float bk=smoothstep(.0042,.0075,abs(vK)); float sg=sign(vK);
        float ch=fract((vR.y+abs(vR.x-sg*(W-3.))*1.0)/7.-0.); float onOut=step(W-4.6,-vR.x*sg)*step(-vR.x*sg,W-1.4);
        float chev=bk*onOut*step(.5,ch);
        vec3 e1=${c1}, e2=${c2};
        totalEmissiveRadiance+=vec3(.8)*lane*.32*exp(-fw*2.)+e2*mid*.5+mix(e2,e1,step(0.,vR.x))*edge*(1.1+3.2*pulse+uChaos*.8);
        totalEmissiveRadiance+=vec3(1.,.22,.03)*(alarm(uH0,vR.x,vR.y)+alarm(uH1,vR.x,vR.y))*(.55+.45*sin(uTime*9.))*exp(-fw*3.);
        totalEmissiveRadiance+=e1*chev*(.75+.4*sin(uTime*7.-vR.y*.3));
        totalEmissiveRadiance+=mix(e1,e2,.5)*uChaos*smoothstep(.93,1.,vn(vec2(vR.x*.6,vR.y*.22-uTime*4.)))*1.4;`,
    })));
    road.receiveShadow = true;
    // Cuerpo inferior: da espesor y silueta desde lejos
    const under = sweep(tr, [[w, 0], [w + .5, -.25], [w * .8, -1.5], [-w * .8, -1.5], [-w - .5, -.25], [-w, 0]], solid, { step: 2 });
    this.add(new THREE.Mesh(under, patched({ color: theme.under || 0x15161c, roughness: .6, metalness: .6, side: THREE.DoubleSide }, { head: HOLE, uniforms: this.hU, color: 'if(anyGone(vR.x,vR.y)) discard;',
      emissive: `float rib=smoothstep(.46,.5,abs(fract(vR.y/12.)-.5)); totalEmissiveRadiance+=mix(${c1},${c2},step(0.,vR.x))*rib*.5;` })));
    // Barandas: base sólida y campo de energía translúcido que se enciende en las curvas
    for (const sd of [-1, 1]) {
      const W = sd < 0 ? tr.wallL : tr.wallR, ok = (i) => W[i] && !tr.gap[i];
      const x = sd * (w - .1), o = sd * (w + .45);
      const base = sweep(tr, sd < 0 ? [[o, -.2], [o, .62], [x, .5], [x, 0]] : [[x, 0], [x, .5], [o, .62], [o, -.2]], ok);
      this.add(new THREE.Mesh(base, patched({ color: theme.rail || 0x2a2c36, roughness: .35, metalness: .85, side: THREE.DoubleSide }, { head: HOLE, uniforms: this.hU, color: 'if(anyGone(vR.x,vR.y)) discard;',
        emissive: `float st=step(.86,fract(vR.y/6.)); totalEmissiveRadiance+=${sd < 0 ? c2 : c1}*st*.9;` })));
      const field = sweep(tr, [[o, .62, 0], [o + sd * .1, 1.9, 1]], ok);
      this.add(new THREE.Mesh(field, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...G, ...this.hU, c: { value: sd < 0 ? this.c2 : this.c1 } },
        vertexShader: 'varying vec2 u; varying float d; void main(){ u=uv; vec4 m=modelViewMatrix*vec4(position,1.); d=-m.z; gl_Position=projectionMatrix*m; }',
        fragmentShader: `${NOISE} uniform float uTime; ${HOLE} uniform vec3 c; varying vec2 u; varying float d; void main(){ if(anyGone(${(sd * w).toFixed(1)},u.y)) discard; ` + 'float p=pow(fract(u.y/90.-uTime*.9),9.); float l=smoothstep(.12,0.,abs(u.x-.93))+smoothstep(.1,0.,u.x); float m=step(.5,fract(u.y/2.+u.x*.5))*.12; gl_FragColor=vec4(c*((1.-u.x)*.16+m*(1.-u.x)+l*.55+p*(1.-u.x)*1.3)*exp(-d*.0035),1.); }' })));
    }
    // Bordes de vacíos: franja de advertencia
    for (const q of tr.gaps) for (const s of [q.s0 - 1.2, q.s0 + q.len + 2.2]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * 2, .3, 1.1), new THREE.MeshBasicMaterial({ color: this.c1.clone().multiplyScalar(2.2) }));
      m.applyMatrix4(trackMatrix(tr, s, 0, tr.ground(tr.wrap(s), 0) - .05)); this.add(m);
    }
  }

  _pads() {
    const { tr } = this, geos = [];
    for (const p of tr.pads) {
      const hw = Math.min(p.half, tr.def.width - 1);
      const g = sweep(tr, [[p.x - hw, .05, -1], [p.x + hw, .05, 1]], () => true, { from: Math.round(p.s / tr.ds), count: Math.ceil(p.len / tr.ds) + 1 });
      const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setY(i, (u.getY(i) - p.s) / 3.4);
      geos.push(g);
    }
    this.add(new THREE.Mesh(mergeGeometries(geos), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, uniforms: { ...G, a: { value: this.c2 }, b: { value: this.c1 } },
      vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform float uTime; uniform vec3 a,b; varying vec2 u; void main(){ float c=fract(u.y+abs(u.x)*.8-uTime*3.2); float s=smoothstep(.45,.6,c)*smoothstep(1.,.85,c); float e=smoothstep(.9,1.,abs(u.x)); gl_FragColor=vec4(mix(a,b,c)*(s*2.6+.18+e*1.5),1.); }' })));
  }

  _ramps() {
    const { tr } = this;
    for (const r of tr.ramps) {
      const n = 14, hw = Math.min(r.half, tr.def.width - .3), pos = [], uv = [], idx = [], p = V();
      const H = (t) => r.height * t ** 1.25;
      for (let i = 0; i <= n; i++) for (const [x, bot] of [[-hw, 1], [-hw, 0], [hw, 0], [hw, 1]]) { const t = i / n; tr.point(r.s + t * r.len, r.x + x, bot ? -.1 : H(t) + .03, p); pos.push(p.x, p.y, p.z); uv.push(x / hw, t * r.len / 4); }
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const a = i * 4 + k, b = a + 4; idx.push(a, a + 1, b, a + 1, b + 1, b); }
      const e = n * 4; idx.push(e, e + 1, e + 2, e, e + 2, e + 3);
      let g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      g = g.toNonIndexed(); g.computeVertexNormals();
      const m = this.add(new THREE.Mesh(g, patched({ color: 0x23252f, roughness: .4, metalness: .7, side: THREE.DoubleSide }, {
        emissive: `float c=fract(vR.y+abs(vR.x)*.7-uTime*1.8); totalEmissiveRadiance+=mix(${glsl3(this.c2)},${glsl3(this.c1)},c)*(step(.55,c)*.85+step(.93,abs(vR.x))*1.6);` })));
      m.receiveShadow = true;
    }
  }

  _pickups() {
    const { tr } = this;
    // Cajas de poder: cristal facetado con arcoíris interno
    const box = new THREE.IcosahedronGeometry(1.15, 0);
    this.items = this.add(new THREE.InstancedMesh(box, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...G },
      vertexShader: `uniform float uTime; varying vec3 vN,vV,vP; void main(){ float a=uTime*1.7+instanceMatrix[3].x; mat3 R=mat3(cos(a),0.,sin(a),0.,1.,0.,-sin(a),0.,cos(a));
        vec3 p=R*position; p.y+=sin(uTime*2.6+instanceMatrix[3].z)*.16; vec4 m=modelViewMatrix*instanceMatrix*vec4(p,1.); vN=normalize(normalMatrix*mat3(instanceMatrix)*(R*normal)); vV=normalize(-m.xyz); vP=position; gl_Position=projectionMatrix*m; }`,
      fragmentShader: `uniform float uTime; varying vec3 vN,vV,vP; void main(){ float f=pow(max(0.,1.-abs(dot(vN,vV))),1.6); vec3 r=.5+.5*cos(6.283*(vP.y*.35+uTime*.35+vec3(0.,.33,.67))); gl_FragColor=vec4(r*(f*1.5+.22)+vec3(.05),1.); }` }), tr.items.length));
    const core = this.add(new THREE.InstancedMesh(new THREE.OctahedronGeometry(.42), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.15, 1.15, 1.15) }), tr.items.length));
    this.itemCore = core;
    tr.items.forEach((o) => { o.m = trackMatrix(tr, o.s, o.x, 1.35); });
    // Fragmentos de energía
    this.orbs = this.add(new THREE.InstancedMesh(new THREE.OctahedronGeometry(.42).scale(.7, 1.15, .7), patched({ color: 0x000000, roughness: .2 }, {
      vert: 'float a=uTime*3.+instanceMatrix[3].x; transformed.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*transformed.xz;',
      emissive: `totalEmissiveRadiance+=${glsl3(this.c2)}*(1.5+.8*vO.y)+.25;` }), tr.orbs.length));
    tr.orbs.forEach((o) => { o.m = trackMatrix(tr, o.s, o.x, .95); });
    this.vis = new Map();
    for (const m of [this.items, core, this.orbs]) m.frustumCulled = false;
    this._syncList(tr.items, [this.items, core], true); this._syncList(tr.orbs, [this.orbs], true);
  }

  /** Oculta o muestra instancias solo cuando cambian de estado. */
  _syncList(list, meshes, force) {
    let ch = false;
    list.forEach((o, i) => { const on = !(o.off > 0); if (force || o.vis !== on) { o.vis = on; for (const m of meshes) m.setMatrixAt(i, on ? o.m : ZERO); ch = true; } });
    if (ch) for (const m of meshes) m.instanceMatrix.needsUpdate = true;
  }

  _rings() {
    const { tr } = this, mat = new THREE.MeshBasicMaterial({ color: this.c2.clone().multiplyScalar(2) });
    this.ringMeshes = tr.rings.map((r) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r.r, .22, 8, 48), mat); m.applyMatrix4(trackMatrix(tr, r.s, r.x, r.h)); return this.add(m); });
  }

  _portals() {
    const { tr } = this;
    for (const p of tr.portals) for (const [s, x, col] of [[p.s, p.x, this.c1], [p.to, 0, this.c2]]) {
      const g = portalMesh(p.r * (x === 0 ? 1.5 : 1), col);
      g.applyMatrix4(trackMatrix(tr, s, x, 0)); this.add(g);
    }
  }

  _obstacles() {
    const { tr } = this, crates = tr.obstacles.filter((o) => o.kind === 'crate');
    this.crates = crates;
    const c1 = glsl3(this.c1);
    const cm = patched({ color: this.theme.crate || 0x3a3d4c, roughness: .35, metalness: .6 }, { emissive: `vec3 q=abs(vO)/1.1; float e=max(max(min(q.x,q.y),min(q.y,q.z)),min(q.x,q.z)); totalEmissiveRadiance+=${c1}*(smoothstep(.84,.95,e)*1.9+smoothstep(.12,.0,abs(q.x+q.y-1.))*.0);` });
    this.crateMesh = this.add(new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 2.2, 2.2), cm, Math.max(1, crates.length)));
    this.crateMesh.frustumCulled = false; if (!crates.length) this.crateMesh.count = 0;
    crates.forEach((o, i) => { o.m = trackMatrix(tr, o.s, o.x, 1.12).multiply(new THREE.Matrix4().makeRotationY(((i * 37) % 10 - 5) * .06)); });
    this._syncList(crates, [this.crateMesh], true);

    // Triturador: rodillo con púas que cruza la pista
    const parts = [new THREE.CylinderGeometry(1.5, 1.5, 2.6, 10)];
    for (let i = 0; i < 10; i++) for (const y of [-.7, .5]) { const a = (i + (y > 0 ? .5 : 0)) / 10 * 6.283; const c = new THREE.ConeGeometry(.32, .9, 5); c.rotateZ(-Math.PI / 2); c.translate(1.8, y, 0); c.rotateY(a); parts.push(c); }
    const spin = mergeGeometries(parts.map((g) => g.toNonIndexed()));
    const sm = patched({ color: this.theme.hazard || 0x4a4d58, roughness: .4, metalness: .8 }, { emissive: `totalEmissiveRadiance+=vec3(1.,.28,.03)*(smoothstep(.16,.04,abs(vO.y+.1))*2.4+step(2.02,length(vO.xz))*1.4);` });
    this.sliders = tr.obstacles.filter((o) => o.kind === 'slider').map((o) => {
      const m = this.add(new THREE.Mesh(spin, sm)); m.castShadow = true; m.matrixAutoUpdate = false;
      const rail = new THREE.Mesh(sweep(tr, [[-o.amp - 2, .06], [o.amp + 2, .06]], () => true, { from: Math.round(o.s / tr.ds), count: 1 }), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, .35, .05), transparent: true, opacity: .55, depthWrite: false })); this.add(rail);
      return { o, m };
    });
    // Compuerta láser: ocupa medio carril y avisa antes de cambiar de lado
    this.lasers = tr.obstacles.filter((o) => o.kind === 'laser').map((o) => {
      const g = new THREE.Group(); g.matrixAutoUpdate = false;
      const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...G, on: { value: 1 } }, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: 'uniform float uTime,on; varying vec2 u; void main(){ float b=pow(.5+.5*cos(u.y*31.4),18.); float f=.8+.2*sin(uTime*60.+u.x*20.); gl_FragColor=vec4(vec3(1.,.08,.16)*(b*3.*f+.12)*mix(.10,1.,on),1.); }' });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(o.half * 2, 2.5), mat); p.position.y = 1.4; g.add(p); this.add(g);
      for (const x of [-tr.def.width + .5, 0, tr.def.width - .5]) { const q = new THREE.Mesh(new THREE.CylinderGeometry(.16, .24, 2.9, 8), new THREE.MeshStandardMaterial({ color: 0x33353f, metalness: .9, roughness: .3, emissive: 0xff1030, emissiveIntensity: .5 })); q.applyMatrix4(trackMatrix(tr, o.s, x, 1.45)); this.add(q); }
      return { o, g, mat };
    });
    // Meteoros: círculo de aviso en el suelo + roca que cae
    const rock = new THREE.IcosahedronGeometry(1.7, 1); { const p = rock.attributes.position; for (let i = 0; i < p.count; i++) { const k = .8 + .4 * Math.abs(Math.sin(p.getX(i) * 7 + p.getY(i) * 5 + p.getZ(i) * 3)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } rock.computeVertexNormals(); }
    this.meteors = tr.obstacles.filter((o) => o.kind === 'meteor').map((o) => {
      const m = this.add(new THREE.Mesh(rock, new THREE.MeshStandardMaterial({ color: 0x201410, emissive: 0xff4a08, emissiveIntensity: 1.6, roughness: .9 })));
      const w = this.add(new THREE.Mesh(new THREE.PlaneGeometry(o.r * 2, o.r * 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...G, k: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: 'uniform float k,uTime; varying vec2 u; void main(){ float r=length(u); if(r>1.) discard; float a=smoothstep(.06,0.,abs(r-.94))+smoothstep(.08,0.,abs(r-(1.-k)))*step(.01,k)+.14; gl_FragColor=vec4(vec3(1.,.3,.04)*a*(.7+.5*sin(uTime*18.))*2.*step(.01,k)*step(k,.999),1.); }' })));
      w.applyMatrix4(trackMatrix(tr, o.s, o.x, .08));
      return { o, m, w, from: tr.point(o.s, o.x + 14, 70), to: tr.point(o.s, o.x, .4) };
    });
  }

  _gate() {
    const { tr } = this, w = tr.def.width, g = new THREE.Group();
    const dark = new THREE.MeshStandardMaterial({ color: 0x1b1d26, metalness: .85, roughness: .3 });
    const n1 = new THREE.MeshBasicMaterial({ color: this.c1.clone().multiplyScalar(2) }), n2 = new THREE.MeshBasicMaterial({ color: this.c2.clone().multiplyScalar(2) });
    const box = (sx, sy, sz, x, y, z, m, rz = 0) => { const q = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); q.position.set(x, y, z); q.rotation.z = rz; g.add(q); return q; };
    for (const s of [-1, 1]) {
      box(1.6, 13, 2.2, s * (w + 2.4), 6, 0, dark, s * .10); box(.18, 12.4, .3, s * (w + 1.5), 6, 1.15, s < 0 ? n2 : n1, s * .10);
      box(3.4, .8, 3.6, s * (w + 2.9), -.2, 0, dark); box(4.6, 1, 1.6, s * (w - .6), 11.6, 0, dark, s * -.5);
    }
    box(w * 2 - 1, 2.9, 1.3, 0, 12.6, 0, dark); box(w * 2 - 2, .14, .2, 0, 11.1, .7, n1); box(w * 2 - 2, .14, .2, 0, 14.1, .7, n2);
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 128; const x = cv.getContext('2d');
    x.fillStyle = '#05060b'; x.fillRect(0, 0, 1024, 128); x.font = 'italic 700 84px "Chakra Petch", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.fillText('VELOCITY CHAOS', 512, 68);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) { x.fillRect(i * 16, j * 32, 16, 32); x.fillRect(1024 - 96 + i * 16, j * 32, 16, 32); }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    for (const s of [1, -1]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(w * 2 - 3, 2.5), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.5, 1.5, 1.5) })); b.position.set(0, 12.6, s * .68); if (s < 0) b.rotation.y = Math.PI; g.add(b); }
    this.lamps = [-3, 0, 3].map((q) => { const l = new THREE.Mesh(new THREE.CylinderGeometry(.62, .62, .5, 24).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x220508 })); l.position.set(q, 10.2, .5); g.add(l); return l; });
    g.applyMatrix4(trackMatrix(tr, 0, 0, 0)); this.add(g);
    // Damero en el asfalto y puestos de la parrilla
    const chk = new THREE.Mesh(sweep(tr, [[-w + .8, .04], [w - .8, .04]], () => true, { from: 0, count: 2 }), new THREE.ShaderMaterial({ polygonOffset: true, polygonOffsetFactor: -2, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 u; void main(){ float c=mod(floor(u.x)+floor(u.y),2.); gl_FragColor=vec4(vec3(mix(.02,.85,c)),1.); }' }));
    this.add(chk);
    const slot = new THREE.MeshBasicMaterial({ color: 0xbfc4d4, transparent: true, opacity: .7 });
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(3, .02, .16).translate(0, 0, -2.6), new THREE.BoxGeometry(.16, .02, 1.6).translate(-1.45, 0, -1.8), new THREE.BoxGeometry(.16, .02, 1.6).translate(1.45, 0, -1.8)]), slot); m.applyMatrix4(trackMatrix(tr, -9 - i * 7.5, (i % 2 ? 1 : -1) * 4.2, .06)); this.add(m); }
    // Tribunas con público: un solo InstancedMesh que salta en el shader
    const ppl = [], stand = new THREE.MeshStandardMaterial({ color: 0x20222c, metalness: .6, roughness: .5 });
    for (const sd of [-1, 1]) for (let row = 0; row < 5; row++) {
      const st = this.add(new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.2, 74), stand)); st.applyMatrix4(trackMatrix(tr, 40, sd * (w + 7 + row * 2.2), 1.2 + row * 1.2));
      for (let i = 0; i < 46; i++) ppl.push(trackMatrix(tr, 5 + i * 1.55 + Math.random(), sd * (w + 7 + row * 2.2), 2.4 + row * 1.2));
    }
    const body = mergeGeometries([new THREE.CapsuleGeometry(.3, .7, 2, 6), new THREE.SphereGeometry(.23, 6, 5).translate(0, .85, 0)]);
    const crowd = this.add(new THREE.InstancedMesh(body, patched({ color: 0xffffff, roughness: .8 }, { vert: 'float q=instanceMatrix[3].x*3.1+instanceMatrix[3].z*1.7; transformed.y+=abs(sin(uTime*(5.+fract(q)*3.)+q))*.45;', emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*.28;' }), ppl.length));
    const col = new THREE.Color(); ppl.forEach((m, i) => { crowd.setMatrixAt(i, m); crowd.setColorAt(i, col.setHSL(Math.random(), .75, .5)); });
  }

  _signs() {
    // Paneles de flechas en la parte exterior de las curvas cerradas
    const { tr } = this, list = [];
    for (let i = 0, last = -99; i < tr.N; i++) { const k = tr.k[i], s = i * tr.ds; if (Math.abs(k) > .0068 && s - last > 24 && !tr.tunnel[i] && !tr.gap[i]) { last = s; list.push(trackMatrix(tr, s, -Math.sign(k) * (tr.def.width + 1.6), 2.9).multiply(m4.makeRotationY(Math.sign(k) * .5)).multiply(new THREE.Matrix4().makeScale(Math.sign(k), 1, 1))); } }
    if (!list.length) return;
    const m = this.add(new THREE.InstancedMesh(new THREE.PlaneGeometry(5, 2), new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...G, c: { value: this.c1 } }, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform float uTime; uniform vec3 c; varying vec2 u; void main(){ float q=fract(u.x*3.-abs(u.y-.5)*1.3-uTime*1.6); float b=step(.96,max(abs(u.x-.5),abs(u.y-.5))*2.); gl_FragColor=vec4(mix(vec3(.012,.013,.02),c*2.,max(step(.5,q)*.9,b)),1.); }' }), list.length));
    list.forEach((q, i) => m.setMatrixAt(i, q));
  }

  _tunnels() {
    const { tr, theme } = this, w = tr.def.width;
    for (const t of tr.tunnels) {
      const arc = []; for (let i = 0; i <= 12; i++) { const a = Math.PI * i / 12; arc.push([Math.cos(a) * (w + 1.6), .4 + Math.sin(a) * 9.5, i / 12]); }
      const from = Math.round(t.s / tr.ds), count = Math.round(t.len / tr.ds);
      this.add(new THREE.Mesh(sweep(tr, arc, () => true, { from, count }), patched({ color: theme.tunnel || 0x1a1c26, roughness: .45, metalness: .5, side: THREE.DoubleSide }, {
        emissive: theme.tunnelGLSL || `float r=fract(vR.y/9.-0.); float ring=smoothstep(.10,.03,abs(r-.5)); float run=pow(fract(vR.y/60.-uTime*1.3),5.); vec3 e=mix(${glsl3(this.c1)},${glsl3(this.c2)},.5+.5*sin(vR.y*.07)); totalEmissiveRadiance+=e*ring*(.9+2.5*run); totalEmissiveRadiance+=vec3(.9)*smoothstep(.012,.0,abs(vR.x-.5))*.8;` })));
    }
  }

  _supports() {
    const { tr, theme } = this;
    if (theme.supports === false) return;
    const list = [], f = newFrame();
    for (let s = 0; s < tr.length; s += 46) { const i = tr.idx(s); if (tr.gap[i] || tr.loop[i] || tr.twist[i]) continue; tr.frame(s, f); const h = f.p.y - theme.floor; if (h < 6) continue;
      // no plantar un pilar sobre otro tramo de la pista
      let ok = true; for (let q = 0; q < tr.N; q += 3) { const dx = tr.pos[q * 3] - f.p.x, dz = tr.pos[q * 3 + 2] - f.p.z; if (dx * dx + dz * dz < 330 && tr.pos[q * 3 + 1] < f.p.y - 6) ok = false; }
      if (ok) list.push([f.p.x, f.p.y - 1.4 - h / 2, f.p.z, h, Math.atan2(f.t.x, f.t.z)]); }
    const geo = mergeGeometries([new THREE.CylinderGeometry(1.1, 1.7, 1, 8), new THREE.CylinderGeometry(1.5, 1.5, .02, 8).translate(0, .3, 0)]);
    const m = this.add(new THREE.InstancedMesh(geo, patched({ color: theme.under || 0x1b1d25, roughness: .6, metalness: .5 }, { emissive: `totalEmissiveRadiance+=${glsl3(this.c1)}*smoothstep(.02,.0,abs(fract(vO.y*4.)-.5)-.0)*.8;` }), Math.max(1, list.length)));
    m.count = list.length;
    const q = new THREE.Quaternion(); list.forEach(([x, y, z, h, a], i) => m.setMatrixAt(i, m4.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a), new THREE.Vector3(1, h, 1))));
    m.computeBoundingSphere();
  }

  /** Piezas que cambian durante la carrera: rodillos, losas que caen y puente móvil. */
  _dynamic() {
    const { tr } = this, hot = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, .5, .06) }), dark = new THREE.MeshStandardMaterial({ color: this.theme.hazard || 0x4a4d58, metalness: .85, roughness: .35 });
    this.rotors = tr.obstacles.filter((o) => o.kind === 'rotor').map((o) => {
      const g = new THREE.Group(), L = o.r * 2, add = (geo, m, x, y, z) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.castShadow = m === dark; g.add(q); };
      add(new THREE.CylinderGeometry(1.1, 1.35, 1.5, 12), dark, 0, .75, 0); add(new THREE.CylinderGeometry(.8, .8, .2, 20), hot, 0, 1.55, 0); add(new THREE.CylinderGeometry(.46, .46, L, 10).rotateX(Math.PI / 2), dark, 0, .85, 0);
      const st = [], sp = []; for (let z = -L / 2 + .8; z < L / 2; z += 1.5) if (Math.abs(z) > 1.4) { st.push(new THREE.CylinderGeometry(.5, .5, .34, 10).rotateX(Math.PI / 2).translate(0, .85, z)); for (const s of [-1, 1]) sp.push(new THREE.ConeGeometry(.2, .6, 5).rotateZ(-s * Math.PI / 2).translate(s * .7, .85, z + .6)); }
      add(mergeGeometries(st), hot, 0, 0, 0); add(mergeGeometries(sp), dark, 0, 0, 0); g.matrixAutoUpdate = false; g.visible = false; this.add(g);
      const ring = new THREE.Mesh(new THREE.RingGeometry(o.r - .3, o.r + .1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, .35, .05), transparent: true, opacity: .5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); ring.applyMatrix4(trackMatrix(tr, o.s, 0, .07)); ring.visible = false; this.add(ring);
      return { o, g, ring };
    });
    const w = tr.def.width; this.slabs = [];
    for (const [i, h] of tr.collapses.entries()) for (let s = 2; s < h.len; s += 4) for (let x = 2; x < w; x += 3.4) this.slabs.push({ i, s: tr.wrap(h.s + s), x: x * h.side, d: .06 + Math.random() * .4, r: Math.random() * 6 });
    this.slabMesh = this.add(new THREE.InstancedMesh(new THREE.BoxGeometry(3.2, .9, 3.8), new THREE.MeshStandardMaterial({ color: this.theme.under || 0x15161c, metalness: .5, roughness: .6, emissive: 0xff3a08, emissiveIntensity: .25 }), Math.max(1, this.slabs.length))); this.slabMesh.frustumCulled = false; this.slabMesh.visible = false;
    if (tr.bridge) { // plataforma que cruza el vacío de lado a lado
      const n = this.bn = Math.ceil(tr.bridge.len / 3) + 1; this.bridgeMesh = this.add(new THREE.InstancedMesh(new THREE.BoxGeometry(tr.bridge.half * 2, .5, 3.05), patched({ color: 0x2a2d3a, metalness: .7, roughness: .4 }, { emissive: `float ed=smoothstep(${(tr.bridge.half - .35).toFixed(2)},${(tr.bridge.half - .1).toFixed(2)},abs(vO.x)); totalEmissiveRadiance+=${glsl3(this.c2)}*(ed*2.2+step(.8,fract(vO.z*.33+.5-uTime))*.35);` }), n)); this.bridgeMesh.frustumCulled = false;
    }
  }
  _syncDynamic(race) {
    const { tr } = this;
    for (const { o, g, ring } of this.rotors) { g.visible = ring.visible = !!o.on; if (o.on) { trackMatrix(tr, o.s, 0, (o.up - 1) * 2.2, g.matrix).multiply(m4.makeRotationY(-o.phase)); g.matrixWorldNeedsUpdate = true; } }
    const H = race.events.holes; [this.hU.uH0, this.hU.uH1].forEach((u, i) => { const h = H[i]; if (h) u.value.set(h.s, h.len, h.side, h.state === 0 ? 0 : h.state === 1 ? -1 : Math.max(.001, h.t)); });
    const falling = H.some((h) => h.state === 2 && h.t < 3.5); this.slabMesh.visible = falling;
    if (falling) { this.slabs.forEach((q, i) => { const h = H[q.i], t = h.state === 2 ? Math.max(0, h.t - q.d) : 0; if (h.state !== 2 || h.t > 3.5) { this.slabMesh.setMatrixAt(i, ZERO); return; } trackMatrix(tr, q.s, q.x, -.6 - 15 * t * t, m4).multiply(rot.makeRotationFromEuler(eu.set(t * Math.sin(q.r) * 2, 0, t * Math.cos(q.r) * 2))); this.slabMesh.setMatrixAt(i, m4); }); this.slabMesh.instanceMatrix.needsUpdate = true; }
    if (this.bridgeMesh) { const b = race.events.bridge; for (let i = 0; i < this.bn; i++) this.bridgeMesh.setMatrixAt(i, trackMatrix(tr, b.s + (i + .5) * 3 - 1.5, b.x, -.25, m4)); this.bridgeMesh.instanceMatrix.needsUpdate = true; }
  }

  setLamps(n) { this.lamps.forEach((l, i) => l.material.color.setRGB(...(n === 0 ? [.2, 3, .6] : i < 4 - n ? [3, .25, .1] : [.13, .02, .03]))); }

  update(time, race) {
    const { tr } = this; if (race) this._syncDynamic(race);
    this._syncList(tr.items, [this.items, this.itemCore]); this._syncList(tr.orbs, [this.orbs]); this._syncList(this.crates, [this.crateMesh]);
    for (const { o, m } of this.sliders) { trackMatrix(tr, o.s, o.x, 1.4, m.matrix).multiply(m4.makeRotationY(time * 5)); m.matrixWorldNeedsUpdate = true; }
    for (const { o, g, mat } of this.lasers) { trackMatrix(tr, o.s, o.x, 0, g.matrix); g.matrixWorldNeedsUpdate = true; mat.uniforms.on.value = o.on ? 1 : .5 + .5 * Math.sin(time * 40); }
    for (const { o, m, w, from, to } of this.meteors) {
      const c = o.c || 0, k = THREE.MathUtils.clamp((c - .47) / .15, 0, 1); w.material.uniforms.k.value = c < .62 ? c / .62 : 0;
      m.visible = c > .47 && c < .74; if (m.visible) { m.position.lerpVectors(from, to, k * k); m.rotation.set(time * 3, time * 2, 0); m.scale.setScalar(c > .62 ? Math.max(.01, 1 - (c - .62) / .12) : 1); }
    }
    this.ringMeshes.forEach((m, i) => m.scale.setScalar(1 + .05 * Math.sin(time * 4 + i)));
  }
}
