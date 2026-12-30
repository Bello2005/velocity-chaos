// Partículas en GPU: la CPU solo escribe al nacer; el movimiento se calcula en el shader.
// Un único draw call por sistema (aditivo para chispas/fuego, normal para humo).
import * as THREE from 'three';
import { G } from './glsl.js';

export class Particles {
  constructor(max, additive) {
    this.max = max; this.i = 0; this.dirty = 0; this.start = 0;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const A = (n, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a.array; };
    this.p = A('aPos', 4);  // xyz, nacimiento
    this.v = A('aVel', 4);  // xyz, vida
    this.c = A('aCol', 4);  // rgb, gravedad
    this.s = A('aSize', 4); // tamaño inicial, final, estiramiento, freno
    for (let i = 0; i < max; i++) this.p[i * 4 + 3] = -99;
    g.instanceCount = max;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uTime: G.uTime }, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute vec4 aPos,aVel,aCol,aSize; uniform float uTime; varying vec2 vQ; varying vec4 vC;
        void main(){ float t=uTime-aPos.w, k=t/aVel.w; vQ=position.xy;
          if(k<0.||k>=1.){ gl_Position=vec4(2.,2.,2.,1.); vC=vec4(0.); return; }
          float dr=aSize.w, e=dr>0.?(1.-exp(-dr*t))/dr:t;
          vec3 w=aPos.xyz+aVel.xyz*e; w.y-=.5*aCol.w*t*t;
          vec3 vel=aVel.xyz*(dr>0.?exp(-dr*t):1.); vel.y-=aCol.w*t;
          vec4 m=viewMatrix*vec4(w,1.); vec2 d=(viewMatrix*vec4(vel,0.)).xy; float L=length(d);
          float s=mix(aSize.x,aSize.y,k); vec2 ax=L>.01?d/L:vec2(0.,1.); vec2 pr=vec2(-ax.y,ax.x);
          m.xy+=pr*position.x*s+ax*position.y*(s+L*aSize.z);
          gl_Position=projectionMatrix*m; vC=vec4(aCol.rgb,1.-k*k); }`,
      fragmentShader: additive
        ? 'varying vec2 vQ; varying vec4 vC; void main(){ float d=dot(vQ,vQ); if(d>1.) discard; float a=exp(-d*3.2)-.04; gl_FragColor=vec4(vC.rgb*a*vC.a,1.); }'
        : 'varying vec2 vQ; varying vec4 vC; void main(){ float d=dot(vQ,vQ); if(d>1.) discard; gl_FragColor=vec4(vC.rgb,(1.-d)*(1.-d)*.45*vC.a); }',
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 6;
    this.attrs = ['aPos', 'aVel', 'aCol', 'aSize'].map((n) => g.attributes[n]);
  }

  spawn(x, y, z, vx, vy, vz, life, col, s0, s1 = 0, { grav = 0, stretch = 0, drag = 0, gain = 1 } = {}) {
    const j = this.i * 4; this.i = (this.i + 1) % this.max; this.dirty++;
    this.p[j] = x; this.p[j + 1] = y; this.p[j + 2] = z; this.p[j + 3] = G.uTime.value;
    this.v[j] = vx; this.v[j + 1] = vy; this.v[j + 2] = vz; this.v[j + 3] = life;
    this.c[j] = col.r * gain; this.c[j + 1] = col.g * gain; this.c[j + 2] = col.b * gain; this.c[j + 3] = grav;
    this.s[j] = s0; this.s[j + 1] = s1; this.s[j + 2] = stretch; this.s[j + 3] = drag;
  }

  /** Apaga todo lo que esté volando. */
  clear() { for (let i = 0; i < this.max; i++) this.p[i * 4 + 3] = -99; this.dirty = this.max; }

  /** Sube a la GPU solo lo que nació en este cuadro. */
  flush() {
    if (!this.dirty) return;
    for (const a of this.attrs) {
      a.clearUpdateRanges();
      if (this.dirty < this.max) {
        const end = this.i, st = end - this.dirty;
        if (st >= 0) a.addUpdateRange(st * 4, this.dirty * 4); else { a.addUpdateRange(0, end * 4); a.addUpdateRange((this.max + st) * 4, -st * 4); }
      }
      a.needsUpdate = true;
    }
    this.dirty = 0;
  }
}
