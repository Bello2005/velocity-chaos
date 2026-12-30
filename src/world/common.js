// Piezas comunes de los mundos: cielo, instancias, clima y utilidades de siembra.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE, G } from '../fx/glsl.js';
import { patched } from '../track/trackview.js';

export { THREE, mergeGeometries, NOISE, G, patched };
export const C = (h) => new THREE.Color(h);
export const glow = (h, k = 1) => new THREE.MeshBasicMaterial({ color: C(h).multiplyScalar(k) });
export const std = (h, o = {}) => new THREE.MeshStandardMaterial({ color: h, roughness: .7, metalness: .2, ...o });

const e = new THREE.Euler(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), m = new THREE.Matrix4();
/** Instancia una geometría. items: [x,y,z, escala|[sx,sy,sz], ry, color?, rx?, rz?] */
export function scatter(geo, mat, items, { cull = true } = {}) {
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
  im.count = items.length;
  items.forEach((it, i) => {
    const k = it[3];
    e.set(it[6] || 0, it[4] || 0, it[7] || 0);
    im.setMatrixAt(i, m.compose(p.set(it[0], it[1], it[2]), q.setFromEuler(e), Array.isArray(k) ? s.set(...k) : s.setScalar(k)));
    if (it[5]) im.setColorAt(i, it[5]);
  });
  if (items.length) im.computeBoundingSphere();
  im.frustumCulled = cull;
  return im;
}

/** Quita uv/índices dispares para poder unir geometrías y les pinta un color por vértice. */
export function tint(geo, color, color2 = null) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const n = g.attributes.position.count, a = new Float32Array(n * 3), c = C(color), d = color2 ? C(color2) : c, t = new THREE.Color();
  g.computeBoundingBox(); const y0 = g.boundingBox.min.y, h = g.boundingBox.max.y - y0 || 1;
  for (let i = 0; i < n; i++) t.lerpColors(c, d, (g.attributes.position.getY(i) - y0) / h).toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.computeVertexNormals();
  return g;
}
/** Deforma una geometría con ruido barato, coherente por posición. */
export function rough(geo, amt, f = 1) {
  const P = geo.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), n = Math.sin(x * 3.1 * f + z * 1.7) * Math.cos(y * 2.3 * f + x) + Math.sin(z * 4.3 * f - y * 2.9) * .6;
    const k = 1 + n * amt; P.setXYZ(i, x * k, y * (1 + n * amt * .5), z * k);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Cúpula de cielo. `body` calcula `vec3 c` a partir de la dirección `d`. */
export function sky(body, uniforms = {}) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(3600, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { ...G, ...uniforms },
    vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform float uTime,uChaos; varying vec3 vD; ${NOISE}
      float stars(vec3 d,float s){ vec3 p=d*s,i=floor(p); float h=h3(i); vec3 o=fract(p)-.5; return step(.985,h)*smoothstep(.22,.0,length(o))*(.6+.4*sin(uTime*3.+h*400.)); }
      void main(){ vec3 d=normalize(vD); vec3 c=vec3(0.); ${body} gl_FragColor=vec4(c,1.); }`,
  }));
  mesh.renderOrder = -10; mesh.frustumCulled = false;
  return mesh;
}

/** Clima: partículas en una caja que envuelve la cámara (lluvia, ceniza, luciérnagas, pétalos). */
export function weather(count, { box = 60, vel = [0, -40, 0], size = .05, stretch = 0, color = '#fff', color2 = null, gain = 1, wander = 0, twinkle = 0, additive = true, soft = true }) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const a = new Float32Array(count * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random();
  g.setAttribute('aR', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = count;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { ...G, uCam: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3(...vel) }, uCv: { value: new THREE.Vector3() }, a: { value: C(color).multiplyScalar(gain) }, b: { value: C(color2 || color).multiplyScalar(gain) } },
    vertexShader: `attribute vec4 aR; uniform float uTime,uChaos; uniform vec3 uCam,uVel,uCv,a,b; varying vec2 vQ; varying vec3 vC; const float B=${box.toFixed(1)};
      void main(){ vec3 w=aR.xyz*B+uVel*uTime*(.8+aR.w*.4)*(1.+uChaos*.0); w+=${wander.toFixed(2)}*vec3(sin(uTime*(.6+aR.x)+aR.w*40.),cos(uTime*(.5+aR.y)+aR.x*40.),sin(uTime*(.4+aR.z)+aR.y*40.));
        w=mod(w-uCam+B*.5,B)-B*.5; float dist=length(w); w+=uCam;
        vec4 m=viewMatrix*vec4(w,1.); vec3 rv=(viewMatrix*vec4(uVel-uCv*.55,0.)).xyz; vec2 d=rv.xy; float L=length(d); vec2 ax=L>.01?d/L:vec2(0.,1.); vec2 pr=vec2(-ax.y,ax.x);
        float s=${size.toFixed(3)}*(.6+aR.w*.8); m.xy+=pr*position.x*s+ax*position.y*(s+min(L,90.)*${stretch.toFixed(4)});
        float f=smoothstep(B*.5,B*.3,dist)*smoothstep(1.,3.,dist); ${twinkle ? `f*=.35+.65*pow(.5+.5*sin(uTime*(1.+aR.x*3.)+aR.y*60.),2.);` : ''}
        vC=mix(a,b,aR.z)*f; vQ=position.xy; gl_Position=projectionMatrix*m; }`,
    fragmentShader: `varying vec2 vQ; varying vec3 vC; void main(){ float d=dot(vQ,vQ); ${soft ? 'if(d>1.) discard; float k=(1.-d)*(1.-d);' : 'float k=1.-abs(vQ.x);'} gl_FragColor=vec4(vC*k,${additive ? '1.' : 'k'}); }`,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 7;
  mesh.userData.follow = (cam, v) => { mesh.material.uniforms.uCam.value.copy(cam); mesh.material.uniforms.uCv.value.copy(v); };
  return mesh;
}

/** Plano grande con shader propio, con niebla exponencial manual. */
export function ground(y, size, body, fogColor, fogD, uniforms = {}, seg = 1) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { ...G, uFog: { value: C(fogColor) }, ...uniforms },
    vertexShader: 'varying vec3 w; void main(){ vec4 q=modelMatrix*vec4(position,1.); w=q.xyz; gl_Position=projectionMatrix*viewMatrix*q; }',
    fragmentShader: `uniform float uTime,uChaos; uniform vec3 uFog; varying vec3 w; ${NOISE} void main(){ vec3 c=vec3(0.); vec2 p=w.xz; float dist=distance(cameraPosition,w); ${body} float fogK=1.-exp(-pow(dist*${fogD.toFixed(5)},2.)); gl_FragColor=vec4(mix(c,uFog,fogK),1.); }`,
  }));
  mesh.position.y = y;
  return mesh;
}

/** Busca `n` posiciones alrededor de la pista con separación mínima al trazado. */
export function sites(tr, R, n, min, max, tries = 12) {
  const out = [];
  for (let i = 0; i < n * tries && out.length < n; i++) {
    const j = Math.floor(R() * tr.N), a = R() * 6.283, d = R.range(min, max), x = tr.pos[j * 3] + Math.cos(a) * d, z = tr.pos[j * 3 + 2] + Math.sin(a) * d, c = tr.clearance(x, z);
    if (c >= min) out.push({ x, z, c, y: tr.pos[j * 3 + 1], j });
  }
  return out;
}

/** Atlas de anuncios ficticios dibujado en canvas. */
export function adTexture(ads) {
  const W = 512, H = 256, cv = document.createElement('canvas'); cv.width = W * 2; cv.height = H * Math.ceil(ads.length / 2);
  const x = cv.getContext('2d'); x.textAlign = 'center'; x.textBaseline = 'middle';
  ads.forEach(([a, b, bg, fg], i) => {
    const ox = (i % 2) * W, oy = Math.floor(i / 2) * H; x.save(); x.translate(ox, oy); x.beginPath(); x.rect(0, 0, W, H); x.clip();
    x.fillStyle = bg; x.fillRect(0, 0, W, H); x.fillStyle = fg; x.globalAlpha = .16; for (let k = -2; k < 9; k++) { x.beginPath(); x.moveTo(k * 80, H); x.lineTo(k * 80 + 140, 0); x.lineTo(k * 80 + 175, 0); x.lineTo(k * 80 + 35, H); x.fill(); }
    x.globalAlpha = 1; let f = 118; do { x.font = `italic 700 ${f}px "Chakra Petch", sans-serif`; f -= 4; } while (x.measureText(a).width > W - 50);
    x.fillText(a, W / 2, 112); x.font = '600 34px "Chakra Petch", sans-serif'; x.fillText(b, W / 2, 204); x.restore();
  });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { t, rows: Math.ceil(ads.length / 2), n: ads.length };
}
export function adPlane(ad, i, w, h) {
  const g = new THREE.PlaneGeometry(w, h), u = g.attributes.uv, cx = i % 2, cy = ad.rows - 1 - Math.floor((i % ad.n) / 2);
  for (let k = 0; k < u.count; k++) u.setXY(k, (u.getX(k) + cx) / 2, (u.getY(k) + cy) / ad.rows);
  return g;
}

/** Vuelo en bandada: dos alas que aletean en el shader, siguiendo círculos amplios. */
export function flock(n, center, radius, height, geo, mat, speed = 1) {
  const im = new THREE.InstancedMesh(geo, mat, n), data = [];
  for (let i = 0; i < n; i++) data.push({ r: radius * (.4 + Math.random() * .8), h: height + Math.random() * 40, a: Math.random() * 6.28, v: (.05 + Math.random() * .05) * speed, k: .8 + Math.random() * .9 });
  im.frustumCulled = false;
  im.userData.tick = (t) => { data.forEach((d, i) => { const a = d.a + t * d.v; e.set(0, -a, .35); im.setMatrixAt(i, m.compose(p.set(center[0] + Math.cos(a) * d.r, d.h + Math.sin(t * .5 + i) * 5, center[2] + Math.sin(a) * d.r), q.setFromEuler(e), s.setScalar(d.k))); }); im.instanceMatrix.needsUpdate = true; };
  im.userData.tick(0);
  return im;
}
export function wingGeo(span, chord, color, tip) {
  const g = new THREE.BufferGeometry(), v = [0, 0, -chord, 0, 0, chord, span * .5, 0, chord * .2, span * .5, 0, chord * .2, 0, 0, chord, span, 0, chord * 1.1, 0, 0, -chord, -span * .5, 0, chord * .2, 0, 0, chord, -span * .5, 0, chord * .2, -span, 0, chord * 1.1, 0, 0, chord, 0, .1, -chord * 1.5, .25, 0, chord * 1.6, -.25, 0, chord * 1.6];
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); const a = C(color), b = C(tip), col = []; for (let i = 0; i < v.length; i += 3) new THREE.Color().lerpColors(a, b, Math.abs(v[i]) / span).toArray(col, i);
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}
export const wingMat = (k = .6) => patched({ vertexColors: true, side: THREE.DoubleSide, roughness: .6 }, { vert: 'transformed.y+=abs(position.x)*sin(uTime*7.+instanceMatrix[3].x*.05)*.55;', emissive: `totalEmissiveRadiance+=vColor.rgb*${k.toFixed(2)};` });

/** Drones que patrullan sobre la pista. */
export function drones(tr, n, c1, c2) {
  const g = new THREE.Group(), body = mergeGeometries([new THREE.BoxGeometry(1.5, .35, .8), new THREE.CylinderGeometry(.6, .6, .1, 10).translate(1.3, .2, 0), new THREE.CylinderGeometry(.6, .6, .1, 10).translate(-1.3, .2, 0)].map((x) => x.toNonIndexed()));
  const a = new THREE.InstancedMesh(body, std(0x252833, { metalness: .8, roughness: .3 }), n), b = new THREE.InstancedMesh(new THREE.BoxGeometry(.9, .12, .1).translate(0, 0, .42), glow(c1, 3), n);
  const d = [...Array(n)].map((_, i) => ({ s: i / n * tr.length, v: 18 + (i % 4) * 7, x: ((i * 37) % 20) - 10, h: 11 + (i % 5) * 2.5 }));
  a.frustumCulled = b.frustumCulled = false; g.add(a, b); void c2;
  const v = new THREE.Vector3();
  g.userData.tick = (t) => { d.forEach((k, i) => { const o = k.s + t * k.v; tr.point(o, k.x + Math.sin(t + i) * 3, k.h + Math.sin(t * 2 + i), v); const w = tr.point(o + 4, k.x, k.h, s).clone(); m.lookAt(v, w, p.set(0, 1, 0)); m.setPosition(v); a.setMatrixAt(i, m); b.setMatrixAt(i, m); }); a.instanceMatrix.needsUpdate = b.instanceMatrix.needsUpdate = true; };
  g.userData.tick(0);
  return g;
}
