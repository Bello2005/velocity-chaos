// Renderizador, posprocesado y calidad adaptable.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export const QUALITY = {
  baja: { label: 'Baja', pr: .7, shadows: false, msaa: 0, fx: .4, scenery: .5, bloom: .5 },
  media: { label: 'Media', pr: 1, shadows: true, msaa: 0, fx: .75, scenery: .8, bloom: .5 },
  alta: { label: 'Alta', pr: 1.5, shadows: true, msaa: 4, fx: 1, scenery: 1, bloom: .5 },
};

// Pase final: desenfoque radial, aberración cromática, líneas de velocidad, onda expansiva,
// gradación de color y tonemapping. Un solo pase para no pagar varios blits.
const FinalShader = {
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uSpeed: { value: 0 }, uBoost: { value: 0 }, uAspect: { value: 1.7 },
    uFlash: { value: new THREE.Vector4(1, 1, 1, 0) }, uShock: { value: new THREE.Vector4(.5, .5, 0, 0) }, uCenter: { value: new THREE.Vector2(.5, .52) },
    uTint: { value: new THREE.Color(1, 1, 1) }, uShadow: { value: new THREE.Color(0, 0, 0) }, uSat: { value: 1.12 }, uExposure: { value: 1 },
    uGhost: { value: 0 }, uFade: { value: 0 }, uHue: { value: 0 }, uLine: { value: new THREE.Color(1, 1, 1) }, uCell: { value: new THREE.Vector4(0, 0, 1, 1) },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime,uSpeed,uBoost,uAspect,uSat,uExposure,uGhost,uFade,uHue;
    uniform vec4 uFlash,uShock,uCell; vec4 T(vec2 p){ return texture2D(tDiffuse,uCell.xy+(uCell.z+uCell.w<2.?clamp(p,.002,.998):p)*uCell.zw); } uniform vec2 uCenter; uniform vec3 uTint,uShadow,uLine; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
    void main(){
      vec2 uv = vUv, d = uv-uCenter; float r = length(d*vec2(uAspect,1.));
      if(uShock.w>0.){ vec2 q=(uv-uShock.xy)*vec2(uAspect,1.); float l=length(q); float w=smoothstep(.09,.0,abs(l-uShock.z)); uv -= normalize(q+1e-5)*w*uShock.w*.045; }
      float edge = smoothstep(.22,.95,r);
      float blur = edge*(uSpeed*.035+uBoost*.055);
      vec3 c;
      if(blur>.002){
        c=vec3(0.); float j=h(gl_FragCoord.xy+uTime)*.8; float wt=0.;
        for(int i=0;i<7;i++){ float t=(float(i)+j)/7.; vec2 p=uv-d*blur*t; float ca=edge*(.0015+uBoost*.004)*(1.+t);
          c+=vec3(T(p+d*ca).r,T(p).g,T(p-d*ca).b); wt+=1.; }
        c/=wt;
      } else { float ca=edge*.0015; c=vec3(T(uv+d*ca).r,T(uv).g,T(uv-d*ca).b); }
      // líneas de velocidad en la periferia
      float a = atan(d.y,d.x*uAspect); float seg=floor(a*38.); float rnd=h(vec2(seg,floor(uTime*14.+h(vec2(seg,3.))*9.)));
      float ln = step(.90-uBoost*.07,rnd)*smoothstep(.0,.5,fract(a*38.))*smoothstep(1.,.5,fract(a*38.))*smoothstep(.42,.95,r);
      c += uLine*ln*(uBoost*.5+max(0.,uSpeed-.75)*.5);
      float lum=dot(c,vec3(.2126,.7152,.0722));
      c=mix(vec3(lum),c,uSat*(1.-uGhost*.55)); c=mix(c,vec3(lum)*vec3(.6,.85,1.5),uGhost*.35);
      c=mix(c,c.brg,uHue*.72); // otra realidad: los colores cambian de lugar
      c=c*uTint*uExposure+uShadow*(1.-smoothstep(0.,.5,lum));
      c*=1.-.42*smoothstep(.45,1.25,r);
      c+=uFlash.rgb*uFlash.a*(.35+edge);
      c=aces(c);
      c=mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c));
      c+=(h(gl_FragCoord.xy+fract(uTime)*61.)-.5)*.022;
      gl_FragColor=vec4(c*(1.-uFade),1.);
    }`,
};

// Pantalla dividida: la escena se dibuja una vez por jugador en su mitad del mismo búfer, el resplandor se
// calcula una sola vez para todo, y el pase final se aplica por mitades con los efectos de cada quien.
const CELLS = { h: [[0, .5, 1, .5], [0, 0, 1, .5]], v: [[0, 0, .5, 1], [.5, 0, .5, 1]] };
class ScenePass extends RenderPass {
  constructor(R) { super(R.scene, R.camera); this.R = R; }
  render(r, w, read, ...o) {
    const R = this.R; if (!R.split) { super.render(r, w, read, ...o); return; }
    const auto = r.autoClear, W = read.width, H = read.height; r.autoClear = false; r.setRenderTarget(read); r.clear();
    CELLS[R.split].forEach(([x, y, a, b], i) => { R.before?.(i); const q = [Math.round(x * W), Math.round(y * H), Math.round(a * W), Math.round(b * H)]; read.viewport.set(...q); read.scissor.set(...q); read.scissorTest = true; r.setRenderTarget(read); r.render(this.scene, R.cams[i]); });
    read.viewport.set(0, 0, W, H); read.scissor.set(0, 0, W, H); read.scissorTest = false; r.autoClear = auto;
  }
}
class FinalPass extends ShaderPass {
  constructor(R) { super(FinalShader); this.R = R; }
  render(r, w, read, ...o) {
    const R = this.R; if (!R.split) { super.render(r, w, read, ...o); return; }
    const W = innerWidth, H = innerHeight, u = this.uniforms; r.setRenderTarget(null); r.setScissorTest(true);
    CELLS[R.split].forEach(([x, y, a, b], i) => { R.grade?.(i); u.uCell.value.set(x, y, a, b); u.uAspect.value = (a * W) / (b * H); r.setViewport(x * W, y * H, a * W, b * H); r.setScissor(x * W, y * H, a * W, b * H); super.render(r, w, read, ...o); });
    r.setScissorTest(false); r.setViewport(0, 0, W, H); u.uCell.value.set(0, 0, 1, 1);
  }
}

export class Renderer {
  constructor(canvas, quality) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.r.shadowMap.type = THREE.PCFShadowMap;
    this.r.toneMapping = THREE.NoToneMapping;
    this.r.info.autoReset = false;
    this.camera = new THREE.PerspectiveCamera(62, 1, .15, 4200);
    this.camera2 = this.camera.clone(); this.cams = [this.camera, this.camera2]; this.split = null;
    this.scene = new THREE.Scene();
    this.scale = 1; this.slow = 0; this.fast = 0; this.fps = 60;
    this.setQuality(quality);
    addEventListener('resize', () => this.resize());
  }

  setQuality(q) {
    this.q = QUALITY[q] || QUALITY.alta; this.qualityName = q;
    this.r.shadowMap.enabled = this.q.shadows;
    this.composer?.dispose();
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.q.msaa });
    this.composer = new EffectComposer(this.r, rt);
    this.pass = new ScenePass(this);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .5, .6, 1.0);
    this.final = this.final || new FinalPass(this);
    this.final.renderToScreen = true;
    [this.pass, this.bloom, this.final].forEach((p) => this.composer.addPass(p));
    this.u = this.final.uniforms;
    this.scale = 1;
    this.resize();
  }

  setScene(scene) { this.scene = scene; this.pass.scene = scene; }

  resize() {
    const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio || 1, this.q.pr) * (this.q.pr < 1 ? this.q.pr : 1) * this.scale;
    this.r.setPixelRatio(pr); this.r.setSize(w, h, false);
    this.composer.setPixelRatio(pr); this.composer.setSize(w, h);
    const a = (w / h) * (this.split === 'h' ? 2 : this.split === 'v' ? .5 : 1); for (const c of this.cams) { c.aspect = a; c.updateProjectionMatrix(); }
    this.u.uAspect.value = w / h;
  }

  /** null: una vista. 'h': arriba y abajo. 'v': lado a lado. */
  setSplit(s) { if (this.split === s) return; this.split = s; this.before = this.grade = null; this.resize(); }

  /** Baja o sube la resolución interna para sostener los FPS sin que el jugador toque nada. */
  adapt(dt) {
    this.fps += ((1 / Math.max(dt, .001)) - this.fps) * .05;
    if (this.fps < 48) { this.slow += dt; this.fast = 0; } else if (this.fps > 57) { this.fast += dt; this.slow = 0; } else this.slow = this.fast = 0;
    if (this.slow > 1.5 && this.scale > .5) { this.scale = Math.max(.5, this.scale - .12); this.slow = 0; this.resize(); }
    if (this.fast > 12 && this.scale < 1) { this.scale = Math.min(1, this.scale + .06); this.fast = 0; this.resize(); }
  }

  render(time) { this.u.uTime.value = time % 100; this.r.info.reset(); this.composer.render(); }
}

/** Libera geometrías, materiales y texturas de una escena que se descarta. */
export function disposeTree(root, keep = new Set()) {
  root.traverse((o) => {
    if (o.isInstancedMesh) o.dispose();
    if (o.geometry && !keep.has(o.geometry)) o.geometry.dispose();
    for (const m of [].concat(o.material || [])) if (!keep.has(m)) { for (const k in m) if (m[k]?.isTexture && !keep.has(m[k])) m[k].dispose(); m.dispose(); }
  });
}
