// Los cinco mundos. Cada constructor recibe la pista ya calculada y siembra el escenario a su alrededor.
import { rng } from '../core/util.js';
import { THREE, mergeGeometries, NOISE, G, C, patched, glow, std, scatter, tint, rough, sky, weather, ground, sites, adTexture, adPlane, flock, wingGeo, wingMat, drones } from './common.js';
import { trackMatrix } from '../track/trackview.js';

// Parámetros de pista, luz y revelado por mundo
export const THEMES = {
  tokyo: { road: 0x1a1c26, rough: .42, puddle: .05, metal: .55, roadEnv: 1.6, floor: -70, tunnel: 0x14151f, fog: '#1a0f33', fogD: .0021, sun: ['#8fa8ff', 1.0], hemi: ['#5a4bb0', '#2a0f3a', 1.0], bloom: [.62, 1.0], tint: [1.02, .98, 1.08], lift: [.012, .002, .03], exposure: 1.15, env: 1.1 },
  volcano: { road: 0x1d1c22, rough: .6, puddle: .3, metal: .35, floor: -12, under: 0x2a201d, rail: 0x3a2c27, tunnel: 0x1a1210, fog: '#2a1018', fogD: .0019, sun: ['#ffd2b0', 2.6], hemi: ['#5a5c9c', '#ff5a1c', 1.25], bloom: [.55, 1.05], tint: [1.03, .99, .98], lift: [.008, .002, .016], exposure: 1.15, env: .8, crate: 0x4a3830 },
  sky: { road: 0x3d4660, rough: .42, metal: .25, supports: false, floor: -400, under: 0xd9d2c4, rail: 0xe8e0cf, fog: '#6fb4dc', fogD: .0007, sun: ['#fff0cf', 3.1], hemi: ['#bfe6ff', '#c9b48f', 1.5], bloom: [.32, 1.35], tint: [1.04, 1.0, .97], lift: [.0, .002, .010], exposure: .92, env: .8, crate: 0xc79a55, hazard: 0x9a8f7c },
  jungle: { road: 0x16231f, rough: .55, puddle: .10, metal: .35, roadEnv: 1.2, floor: 0, under: 0x1d2a22, rail: 0x26382e, tunnel: 0x14201a, fog: '#0a2f33', fogD: .0030, sun: ['#c4f4ff', 1.9], hemi: ['#4fb3a6', '#2a6a38', 1.5], bloom: [.6, 1.0], tint: [.98, 1.04, 1.0], lift: [.0, .014, .016], exposure: 1.2, env: .9, crate: 0x2c4a3a,
    tunnelGLSL: 'float v=fbm(vec2(vR.x*7.,vR.y*.12)); float vein=smoothstep(.045,.0,abs(v-.5)); vec3 e=mix(vec3(.05,1.,.5),vec3(.7,.25,1.),.5+.5*sin(vR.y*.06)); diffuseColor.rgb*=.6+v; totalEmissiveRadiance+=e*vein*(1.1+.9*sin(uTime*2.-vR.y*.12));' },
  void: { road: 0x120f1f, rough: .22, metal: .8, roadEnv: 1.5, supports: false, floor: -400, under: 0x171226, rail: 0x2b2146, fog: '#150a2e', fogD: .0011, sun: ['#d8c6ff', 1.6], hemi: ['#7a4dff', '#0fb8b0', 1.1], bloom: [.6, 1.0], tint: [1.0, .98, 1.08], lift: [.012, .0, .035], exposure: 1.1, env: 1.1,
    roadGLSL: '', crate: 0x3a2d66 },
};

const ADS = [['KAOS FM', 'LA RADIO QUE NO FRENA', '#ff2f8e', '#fff'], ['RAMEN 88', 'ABIERTO SIEMPRE', '#ffd23d', '#1a0d20'], ['YURUMÍ', 'COLA DE BOROJÓ', '#19e6c0', '#07241f'], ['SIN FRENOS', 'SEGUROS DE VIDA', '#f4f4ff', '#d4123f'],
  ['MEKA-MOTO', 'REPUESTOS DUDOSOS', '#2438ff', '#fff'], ['ÓRBITA', 'HOTEL A GRAVEDAD CERO', '#ff6a1f', '#fff'], ['PIXEL TV', 'TODO EL RUIDO', '#0b0b16', '#22e0ff'], ['DORMIR', 'ES PARA PEATONES', '#7a2bff', '#fff']];

function billboards(tr, R, n, ads, group, { y = 7, off = 10, w = 15, frame = 0x20222c } = {}) {
  const ad = adTexture(ads), mat = new THREE.MeshBasicMaterial({ map: ad.t, color: new THREE.Color(1.25, 1.25, 1.25) }), geos = [], posts = [], M = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const s = tr.wrap((i + .5) / n * tr.length), j = tr.idx(s), k = tr.k[j], sd = Math.abs(k) > .003 ? -Math.sign(k) : R.sign();
    if (tr.loop[j] || tr.twist[j] || tr.tunnel[j]) continue;
    trackMatrix(tr, s, sd * (tr.def.width + off), y, M).multiply(new THREE.Matrix4().makeRotationY(-sd * .65));
    const p = new THREE.Vector3().setFromMatrixPosition(M); if (tr.clearance(p.x, p.z, 3) < tr.def.width + 5) continue;
    geos.push(adPlane(ad, i, w, w / 2).applyMatrix4(M));
    posts.push(new THREE.BoxGeometry(w + .6, w / 2 + .6, .4).translate(0, 0, -.3).applyMatrix4(M), new THREE.CylinderGeometry(.3, .4, 16, 6).translate(0, -w / 4 - 8, -.4).applyMatrix4(M));
  }
  group.add(new THREE.Mesh(mergeGeometries(geos), mat), new THREE.Mesh(mergeGeometries(posts), std(frame, { metalness: .8, roughness: .35 })));
}

const BUILD = {
  tokyo(tr, R, k) {
    const g = new THREE.Group(), th = THEMES.tokyo, tick = [];
    g.add(sky(`float h=d.y; c=mix(vec3(.16,.05,.24),vec3(.012,.010,.045),smoothstep(-.05,.55,h)); c+=vec3(.75,.16,.45)*exp(-abs(h+.02)*9.)*.55; c+=vec3(.05,.35,.6)*exp(-abs(h-.03)*5.)*.25;
      float cl=fbm(d.xz/(abs(h)+.18)*1.2+uTime*.02); c=mix(c,vec3(.26,.10,.34),smoothstep(.45,.8,cl)*.55*smoothstep(0.,.2,h)); c+=stars(d,160.)*smoothstep(.2,.6,h)*(1.-smoothstep(.4,.6,cl));
      vec3 mo=normalize(vec3(-.35,.34,-.87)); float md=dot(d,mo); c+=vec3(1.,.55,.7)*smoothstep(.9905,.992,md)*(.75+.4*fbm(d.xy*22.))*1.2+vec3(.9,.25,.5)*pow(max(md,0.),60.)*.35;
      float fl=step(.985,vn(vec2(uTime*3.,1.)))*uChaos; c+=vec3(.5,.6,1.)*fl*smoothstep(.3,.7,cl); c=mix(c,c.brg*1.5,uChaos*.45);`));
    // Rascacielos con ventanas procedurales
    const near = sites(tr, R, Math.round(300 * k), 34, 130), far = sites(tr, R, Math.round(190 * k), 130, 620), towers = [], caps = [], ant = [];
    const pal = ['#ff2f8e', '#22e0ff', '#8a4dff', '#ffb03a'];
    for (const [list, a, b] of [[near, 60, 190], [far, 120, 420]]) for (const s of list) {
      const w = R.range(15, 30), d = R.range(15, 30); if (s.c < 18 + Math.max(w, d) * .75) continue;
      const h = R.range(a, b) * (s.c > 60 ? 1.1 : .85), y0 = -70, ry = R.pick([0, 0, .3, .8]), col = C(R.pick(pal));
      towers.push([s.x, y0 + h / 2, s.z, [w, h, d], ry, col]); caps.push([s.x, y0 + h + .4, s.z, [w * 1.03, .9, d * 1.03], ry, col.clone().multiplyScalar(1.7)]);
      if (R() < .5) { const h2 = R.range(8, 34); towers.push([s.x, y0 + h + h2 / 2, s.z, [w * .55, h2, d * .55], ry, col]); ant.push([s.x, y0 + h + h2 + 9, s.z, [.35, 18, .35], 0, C('#ff2030').multiplyScalar(1.6)]); }
    }
    const box = new THREE.BoxGeometry(1, 1, 1);
    g.add(scatter(box, patched({ color: 0xffffff, roughness: .28, metalness: .75 }, {
      vhead: 'varying vec3 vS; varying vec3 vN2; varying float vId;', vert: 'vS=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vN2=normal; vId=fract(instanceMatrix[3].x*.137+instanceMatrix[3].z*.071);',
      head: 'varying vec3 vS; varying vec3 vN2; varying float vId;',
      color: 'vec3 sig=diffuseColor.rgb; diffuseColor.rgb=vec3(.022,.024,.04);',
      emissive: `if(abs(vN2.y)<.5){ vec2 q=abs(vN2.x)>.5?vec2(vO.z*vS.z,vO.y*vS.y):vec2(vO.x*vS.x,vO.y*vS.y); float side=abs(vN2.x)>.5?vS.z:vS.x;
        vec2 cs=mix(vec2(2.2,3.1),vec2(5.,2.),step(.6,vId)); vec2 id=floor(q/cs),f=fract(q/cs); float r=h1(id+floor(vId*90.)); float on=step(.60-.10*vId,r);
        float dist=distance(cameraPosition,vW), aa=clamp(1.-dist/420.,0.,1.); float win=smoothstep(.10,.18,f.x)*smoothstep(.90,.82,f.x)*smoothstep(.18,.26,f.y)*smoothstep(.84,.76,f.y);
        vec3 wc=mix(vec3(1.,.72,.42),vec3(.45,.75,1.),step(.5,fract(r*17.))); wc=mix(wc,sig,step(.86,fract(r*31.)));
        float dark=uChaos*step(.35,h1(id+floor(uTime*1.5)));
        totalEmissiveRadiance+=wc*on*mix(.30,win,aa)*(.35+.9*fract(r*7.))*(1.-dark*.9);
        float ed=smoothstep(.45,.2,side*.5-abs(q.x)); totalEmissiveRadiance+=sig*ed*step(.45,vId)*1.5;
        float band=step(.80,vId)*smoothstep(.4,.2,abs(fract(q.y/38.)-.5)*38.-17.5)*0.; totalEmissiveRadiance+=sig*band;
        float scr=step(.72,fract(vId*7.))*step(vS.y*.12,q.y)*step(q.y,vS.y*.34)*step(abs(q.x),side*.36); vec2 sp=vec2(q.x*.35,q.y*.35-uTime*1.5); vec3 ho=.5+.5*cos(6.283*(fbm(sp*.6)+vId+vec3(0.,.33,.6))); totalEmissiveRadiance=mix(totalEmissiveRadiance,ho*(.5+.5*step(.5,fract(q.y*1.6)))*1.15,scr);
      }`,
    }), towers));
    g.add(scatter(box, new THREE.MeshBasicMaterial(), caps), scatter(box, new THREE.MeshBasicMaterial(), ant));
    // Calles de la ciudad, muy abajo
    g.add(ground(-70, 5200, `vec2 q=p/70.; vec2 f=abs(fract(q)-.5); float st=smoothstep(.40,.5,max(f.x,f.y)); float car=0.; vec2 lane=fract(vec2(p.x/22.+uTime*.9,p.y/22.-uTime*.8)); car+=step(.45,f.y)*step(.8,lane.x)+step(.45,f.x)*step(.8,lane.y); float n=fbm(p*.004);
      c=vec3(.02,.012,.04)+mix(vec3(.9,.25,.5),vec3(.15,.6,.9),n)*st*.42+vec3(1.,.75,.4)*car*1.2+vec3(.5,.2,.7)*n*.12;`, th.fog, th.fogD * .8));
    // Tráfico aéreo en corredores
    const lanes = []; for (let i = 0; i < Math.round(170 * k); i++) lanes.push([0, 0, 0, [1.8, .8, R.range(3.4, 6)], 0, C(R.pick(['#ffffff', '#ff3048', '#ffd9a0', '#7fe0ff'])).multiplyScalar(2)]);
    const tm = new THREE.MeshBasicMaterial(); tm.onBeforeCompile = (s) => { Object.assign(s.uniforms, G); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; attribute vec4 aL;').replace('#include <project_vertex>', `float q=mod(aL.x+uTime*aL.w,2400.)-1200.; vec3 lp=vec3(aL.y,aL.z,q); vec3 tp=transformed*vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vec3 wp=lp+tp; if(fract(aL.y*.013)>.5) wp=vec3(wp.z,wp.y,wp.x); vec4 mvPosition=viewMatrix*vec4(wp+vec3(180.,0.,40.),1.); gl_Position=projectionMatrix*mvPosition;`); };
    const cars = scatter(box, tm, lanes, { cull: false }), aL = new Float32Array(lanes.length * 4);
    for (let i = 0; i < lanes.length; i++) { const l = i % 9, dir = l % 2 ? 1 : -1; aL.set([R() * 2400, -520 + l * 128 + dir * 4, 75 + (l * 29) % 70, dir * R.range(38, 60)], i * 4); }
    cars.geometry = box.clone(); cars.geometry.setAttribute('aL', new THREE.InstancedBufferAttribute(aL, 4)); g.add(cars);
    billboards(tr, R, 20, ADS, g, { y: 8, off: 11, w: 17 });
    const dr = drones(tr, 14, '#22e0ff'); g.add(dr); tick.push(dr.userData.tick);
    const rain = weather(Math.round(2600 * k), { box: 56, vel: [3, -46, 0], size: .016, stretch: .012, color: '#9fc4ff', gain: .55, soft: false }); g.add(rain);
    return { group: g, tick, weather: [rain], envPos: [0, 45] };
  },

  volcano(tr, R, k) {
    const g = new THREE.Group(), th = THEMES.volcano, tick = [];
    g.add(sky(`float h=d.y; c=mix(vec3(.62,.15,.05),mix(vec3(.17,.035,.09),vec3(.022,.018,.06),smoothstep(.18,.7,h)),smoothstep(-.04,.24,h)); float a=atan(d.z,d.x); float cl=fbm3(d*vec3(3.,6.,3.)+vec3(uTime*.02,-uTime*.03,0.)); c=mix(c,vec3(.022,.014,.028),smoothstep(.42,.72,cl)*.85); c+=vec3(1.,.32,.05)*smoothstep(.44,.52,cl)*smoothstep(.62,.52,cl)*smoothstep(.5,.0,h)*.55;
      vec3 su=normalize(vec3(.5,.16,-.85)); c+=vec3(1.,.45,.12)*pow(max(dot(d,su),0.),40.)*.8+vec3(1.,.8,.5)*smoothstep(.997,.998,dot(d,su))*2.; c+=vec3(1.,.5,.2)*step(.99,vn(vec2(uTime*5.,2.)))*smoothstep(.5,.7,cl)*(.3+uChaos); c*=1.+uChaos*.7;`));
    // Mar de lava con costra
    g.add(ground(-12, 5200, `vec2 q=p*.012; float n=fbm(q+vec2(uTime*.02,uTime*.012)+fbm(q*2.-uTime*.03)*.9); float cr=smoothstep(.03+uChaos*.04,.0,abs(n-.5)); float pool=smoothstep(.56,.70-uChaos*.06,n); float det=vn(p*.25+uTime*.2);
      c=mix(vec3(.028,.014,.012)*(1.+det),vec3(1.7,.34,.03),cr); c=mix(c,vec3(2.0,.62,.07)*(.6+.6*det),pool); c+=vec3(.5,.09,.01)*smoothstep(.12,.0,abs(n-.5))*.8;`, th.fog, th.fogD));
    // Volcanes
    const cone = (r, h, seg = 56) => { const pts = []; for (let i = 0; i <= 26; i++) { const t = i / 26; pts.push(new THREE.Vector2(r * (.12 + .88 * (1 - t) ** 2.1), h * t)); } pts.push(new THREE.Vector2(r * .08, h * .93), new THREE.Vector2(.01, h * .9));
      const q = new THREE.LatheGeometry(pts, seg), P = q.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), y = P.getY(i), a = Math.atan2(z, x), n = Math.sin(a * 9 + y * .02) * .06 + Math.sin(a * 23 + y * .05) * .03 + Math.sin(a * 4) * .05; const m = 1 + n * (1 - y / h * .5); P.setXYZ(i, x * m, y, z * m); } q.computeVertexNormals(); return q; };
    const vm = patched({ color: 0x2a1d1a, roughness: .95, metalness: .05, side: THREE.DoubleSide }, { color: 'float hN=vR.y; diffuseColor.rgb*=.6+.8*fbm(vW.xz*.05+vW.y*.03);',
      emissive: 'float an=vR.x*40.; float rv=fbm(vec2(an+fbm(vec2(an*.4,vW.y*.02))*3.,vW.y*.012+uTime*.05)); float w=smoothstep(.065+uChaos*.05,.0,abs(rv-.52))*smoothstep(.05,.45,vR.y); float fl=.6+.6*vn(vec2(an*3.,vW.y*.08+uTime*1.3)); totalEmissiveRadiance+=vec3(1.9,.42,.04)*w*fl+vec3(2.2,.7,.1)*smoothstep(.93,.97,vR.y);' });
    const peaks = [[-190, -210, 210, 250]]; for (const [x, z, r, h] of [[620, -520, 330, 390], [-900, -60, 300, 330], [420, 620, 260, 270], [-640, 900, 300, 280], [80, -960, 340, 420]]) peaks.push([x, z, r, h]);
    const clear = (x, z) => tr.clearance(x, z);
    let main = null;
    for (let [x, z, r, h] of peaks) { const c = clear(x, z); if (!main) { for (let i = 0; i < 300; i++) { const X = R.range(-420, 40), Z = R.range(-330, 560), q = clear(X, Z); if (q > (main?.[2] || 0)) main = [X, Z, q]; } [x, z] = main; r = Math.min(main[2] * .92, tr.def.custom ? 150 : 1e9); h = r * 1.35; main = [x, h - 12, z]; } else if (c < r * .7) continue; const m = new THREE.Mesh(cone(r, h), vm); m.position.set(x, -14, z); g.add(m); }
    // Rocas y agujas de basalto
    const spire = rough(new THREE.ConeGeometry(1, 2.6, 7, 6), .16, 1), rock = rough(new THREE.IcosahedronGeometry(1, 2), .22, .8);
    const rm = patched({ color: 0x2c211f, roughness: .95, flatShading: true }, { emissive: 'totalEmissiveRadiance+=vec3(1.5,.3,.02)*smoothstep(2.,-14.,vW.y)*.55*(.7+.3*sin(uTime+vW.x*.1));' });
    g.add(scatter(spire, rm, sites(tr, R, Math.round(150 * k), 26, 260).map((s) => { const q = R.range(6, 22) * Math.min(1, s.c / 40); return [s.x, -14 + q * 1.4, s.z, [q * .7, q * R.range(1.2, 2.6), q * .7], R() * 6, null, R.range(-.12, .12), R.range(-.12, .12)]; })));
    g.add(scatter(rock, rm, sites(tr, R, Math.round(170 * k), 24, 200).map((s) => { const q = R.range(3, 13); return [s.x, -13, s.z, [q * 1.4, q, q * 1.2], R() * 6]; })));
    // Refinerías: torres, tanques y cerchas
    const parts = [tint(new THREE.CylinderGeometry(3, 4, 46, 12).translate(0, 23, 0), '#3a2f2c', '#57443c'), tint(new THREE.CylinderGeometry(6.5, 6.5, 14, 16).translate(13, 7, 3), '#3d3431', '#6a5046'), tint(new THREE.CylinderGeometry(1.6, 2, 62, 8).translate(-8, 31, 5), '#2b2422', '#57443c'), tint(new THREE.BoxGeometry(30, 1.2, 1.2).translate(3, 17, 3), '#6a4a3a')];
    for (let i = 0; i < 6; i++) parts.push(tint(new THREE.TorusGeometry(3.6 - i * .08, .25, 5, 14).rotateX(Math.PI / 2).translate(0, 6 + i * 7, 0), '#8a5a3a'));
    const ind = sites(tr, R, 14, 46, 120).map((s) => [s.x, -14, s.z, R.range(.8, 1.3), R() * 6]);
    g.add(scatter(mergeGeometries(parts), std(0xffffff, { vertexColors: true, metalness: .7, roughness: .5 }), ind));
    g.add(scatter(mergeGeometries([new THREE.SphereGeometry(1.1, 8, 6).translate(0, 47, 0), new THREE.SphereGeometry(.9, 8, 6).translate(-8, 63, 5), new THREE.TorusGeometry(6.6, .16, 4, 24).rotateX(Math.PI / 2).translate(13, 10, 3)].map((q) => q.toNonIndexed())), glow('#ff6a1a', 2.4), ind));
    billboards(tr, R, 9, [['MAGMA GRILL', 'CARNE A 1.200 GRADOS', '#ff5a1f', '#fff'], ['INFERNO', 'LLANTAS QUE NO LLORAN', '#120806', '#ffb02e'], ['¡CORRE!', 'EN SERIO', '#ffc23d', '#2a0a04'], ['LAVA-AUTO', 'LITERALMENTE', '#f5ece4', '#c22a0a']], g, { y: 8, off: 11, w: 15, frame: 0x2f2420 });
    const ash = weather(Math.round(900 * k), { box: 60, vel: [4, -2.4, 2], size: .07, color: '#ff7a1e', color2: '#ff3a08', gain: 1.6, wander: 1.6, twinkle: 1 }), dust = weather(Math.round(700 * k), { box: 70, vel: [3, -3, 1], size: .09, color: '#8a7f7a', gain: .5, wander: 1.2, additive: false });
    g.add(ash, dust);
    return { group: g, tick, weather: [ash, dust], crater: main, envPos: [0, 40] };
  },

  sky(tr, R, k) {
    const g = new THREE.Group(), th = THEMES.sky, tick = [];
    g.add(sky(`float h=d.y; c=mix(vec3(.24,.62,.90),vec3(.012,.13,.52),smoothstep(-.02,.62,h)); c=mix(c,vec3(1.,.62,.46),exp(-abs(h-.02)*13.)*.6); vec3 su=normalize(vec3(-.45,.42,-.79)); float sd=max(dot(d,su),0.); c+=vec3(1.,.82,.5)*(pow(sd,8.)*.28+pow(sd,90.)*.6)+vec3(3.)*smoothstep(.9988,.9993,sd);
      float cl=fbm(d.xz/(abs(h)+.22)*1.5+vec2(uTime*.008,0.)); c=mix(c,vec3(1.,.95,.9),smoothstep(.54,.80,cl)*.72*smoothstep(-.02,.2,h)); if(h<0.) c=mix(c,vec3(.38,.62,.82),smoothstep(0.,-.3,h));
      vec3 pl=normalize(vec3(.72,.38,.3)); float pd=dot(d,pl); float disc=smoothstep(.985,.9856,pd); c=mix(c,mix(vec3(.75,.82,.95),vec3(1.,.8,.75),fbm(d.yz*vec2(40.,6.))),disc*.45); vec3 st=d-pl*pd; float rr=length(vec2(dot(st,normalize(vec3(1.,.3,-2.5))),dot(st,vec3(0.,1.,0.))*4.)); c+=vec3(1.,.92,.85)*smoothstep(.02,.0,abs(rr-.29))*.30*step(0.,pd);
      c=mix(c,mix(vec3(1.,.55,.18),vec3(.42,.12,.40),smoothstep(0.,.6,h))+vec3(1.,.7,.3)*smoothstep(.45,.75,cl)*.6,uChaos*.7);`));
    // Isla: copa de pasto + raíz de roca invertida
    const island = (seed) => { const N = 26, H = 9, pos = [], idx = [], col = [], c = new THREE.Color(), grass = C('#5fae3c'), grass2 = C('#8fcf4d'), dirt = C('#8a6a4a'), stone = C('#6f6a78');
      const rr = (a) => 1 + .16 * Math.sin(a * 3 + seed) + .09 * Math.sin(a * 7 + seed * 2);
      for (let j = 0; j <= H; j++) for (let i = 0; i < N; i++) { const a = i / N * 6.283, t = j / H; let r, y; if (j < 4) { r = [.02, .5, .86, 1][j]; y = [.13, .11, .05, 0][j] + (j < 3 ? .03 * Math.sin(a * 4 + seed * j) : 0); } else { const u = (j - 3) / (H - 3); r = (1 - u) ** .72 * (.95 + .18 * Math.sin(a * 5 + j * 2 + seed)); y = -u * 1.15 - .06 * Math.sin(a * 9 + j); if (j === H) r = .01; }
        const q = r * rr(a); pos.push(Math.cos(a) * q, y, Math.sin(a) * q); c.copy(j < 3 ? grass2 : j === 3 ? grass : j < 5 ? dirt : stone).multiplyScalar(.85 + .3 * ((i * 7 + j * 13) % 10) / 10); col.push(c.r, c.g, c.b); void t; }
      for (let j = 0; j < H; j++) for (let i = 0; i < N; i++) { const a = j * N + i, b = j * N + (i + 1) % N; idx.push(a, b, a + N, b, b + N, a + N); }
      const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); q.setIndex(idx); const f = q.toNonIndexed(); f.computeVertexNormals(); return f; };
    const im = std(0xffffff, { vertexColors: true, roughness: .95, metalness: 0 }), kinds = [[], [], []], trees = [], ruins = [], falls = [];
    const place = (x, z, y, r) => { const kd = R.pick([0, 1, 2]), ry = R() * 6.28; kinds[kd].push([x, y, z, [r, r * R.range(.7, 1.1), r], ry]);
      const nt = Math.round(r * .5 * k); for (let i = 0; i < nt; i++) { const a = R() * 6.28, d = Math.sqrt(R()) * r * .72, q = R.range(1.6, 4.2) * Math.min(1.5, .6 + r / 50); trees.push([x + Math.cos(a) * d, y + r * .07, z + Math.sin(a) * d, q, R() * 6, C(R.pick(['#4f9a3a', '#6fb544', '#e58aa8', '#f2b05a', '#3f8a55']))]); }
      if (r > 20 && R() < .6) { const a = R() * 6.28; ruins.push([x + Math.cos(a) * r * .35, y + r * .08, z + Math.sin(a) * r * .35, R.range(.8, 1.5), R() * 6]); }
      if (r > 18 && R() < .7) { const a = R() * 6.28; falls.push([x + Math.cos(a) * r * .97, y - r * 2, z + Math.sin(a) * r * .97, [r * .2, r * 4, 1], Math.PI / 2 - a]); } };
    for (const s of sites(tr, R, Math.round(46 * k), 34, 130)) place(s.x, s.z, s.y + R.range(-34, 6), Math.min(s.c - 17, R.range(12, 44)));
    for (const s of sites(tr, R, Math.round(44 * k), 150, 800)) place(s.x, s.z, R.range(-30, 210), R.range(30, 120));
    for (let s = 60; s < tr.length; s += 150) { const j = tr.idx(s); if (tr.gap[j]) continue; const p = tr.point(s, 0, -15); let ok = true; for (let q = 0; q < tr.N; q += 3) { const d = Math.hypot(tr.pos[q * 3] - p.x, tr.pos[q * 3 + 2] - p.z); if (d < 40 && tr.pos[q * 3 + 1] < p.y + 5) ok = false; } if (ok) kinds[0].push([p.x, p.y, p.z, [24, 22, 24], R() * 6]); }
    kinds.forEach((l, i) => g.add(scatter(island(i * 2.3 + 1), im, l)));
    const tree = mergeGeometries([tint(new THREE.CylinderGeometry(.12, .2, 1.3, 6).translate(0, .65, 0), '#5b4030'), tint(rough(new THREE.IcosahedronGeometry(.85, 1), .16).translate(0, 1.8, 0), '#b8b8b8', '#ffffff'), tint(rough(new THREE.IcosahedronGeometry(.6, 1), .16).translate(.5, 1.4, .2), '#a8a8a8', '#ffffff'), tint(rough(new THREE.IcosahedronGeometry(.55, 1), .16).translate(-.45, 1.5, -.25), '#a8a8a8', '#ffffff')]);
    g.add(scatter(tree, std(0xffffff, { vertexColors: true, roughness: .9 }), trees));
    const rp = []; for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28, h = [9, 9, 4, 9, 6, 2.5][i]; rp.push(tint(new THREE.CylinderGeometry(.75, .85, h, 10).translate(Math.cos(a) * 7, h / 2, Math.sin(a) * 7), '#cfc3a6', '#efe6cf'), tint(new THREE.BoxGeometry(2.2, .5, 2.2).translate(Math.cos(a) * 7, .2, Math.sin(a) * 7), '#b8ab8c')); }
    rp.push(tint(new THREE.TorusGeometry(7, .55, 6, 20, 2.3).rotateX(Math.PI / 2).translate(0, 9.3, 0), '#efe6cf'), tint(new THREE.CylinderGeometry(8.6, 9.2, .5, 20), '#b8ab8c'));
    g.add(scatter(mergeGeometries(rp), std(0xffffff, { vertexColors: true, roughness: .85 }), ruins), scatter(new THREE.OctahedronGeometry(1.5).translate(0, 5, 0), glow('#5ff0ff', 1.6), ruins));
    g.add(scatter(new THREE.PlaneGeometry(1, 1, 1, 8), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...G }, vertexShader: 'varying vec2 u; void main(){ u=uv; vec3 p=position; p.z+=pow(1.-uv.y,.6)*4.; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.); }',
      fragmentShader: `${NOISE} uniform float uTime; varying vec2 u; void main(){ float n=fbm(vec2(u.x*9.,u.y*5.+uTime*1.6)); float a=smoothstep(0.,.18,u.x)*smoothstep(1.,.82,u.x)*smoothstep(.0,.35,u.y); gl_FragColor=vec4(mix(vec3(.55,.82,.95),vec3(1.05),n),a*(.45+.55*n)); }` }), falls));
    // Nubes: racimos de esferas suaves por billboard
    const cg = new THREE.PlaneGeometry(1, 1), cm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...G }, vertexShader: 'varying vec2 u; varying float s; uniform float uTime; void main(){ u=uv; s=fract(instanceMatrix[3].x*.17); vec3 c=instanceMatrix[3].xyz; c.x+=sin(uTime*.03+s*6.)*20.; vec4 m=viewMatrix*vec4(c,1.); m.xy+=position.xy*vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz)); gl_Position=projectionMatrix*m; }',
      fragmentShader: `${NOISE} varying vec2 u; varying float s; uniform float uChaos; void main(){ vec2 q=u*2.-1.; float n=fbm(u*4.+s*30.); float a=smoothstep(.95,.1,length(q*vec2(1.,1.25))+n*.75-.25); vec3 c=mix(vec3(.72,.78,.90),vec3(1.12,1.04,.98),smoothstep(.1,.8,u.y+n*.4-.2)); c=mix(c,vec3(1.,.62,.45),uChaos*.5); gl_FragColor=vec4(c,a*.8); }` });
    const cl = []; for (const s of sites(tr, R, Math.round(80 * k), 70, 900)) { const w = R.range(70, 240); cl.push([s.x, R.range(-120, 160) - (s.c < 130 ? 90 : 0), s.z, [w, w * .5, 1], 0]); }
    const clouds = scatter(cg, cm, cl, { cull: false }); clouds.renderOrder = 3; g.add(clouds);
    g.add(ground(-190, 7600, `float n=fbm(p*.0028+uTime*.004); float n2=fbm(p*.011-uTime*.006); c=mix(vec3(.10,.36,.62),vec3(.92,.90,.92),smoothstep(.38,.74,n*.7+n2*.4)); c=mix(c,vec3(1.,.55,.35),uChaos*.5);`, '#7dbbdd', .00055));
    // Anillos de energía sobre la pista y globos
    for (let i = 0; i < 7; i++) { const s = (i + .3) / 7 * tr.length, j = tr.idx(s); if (tr.gap[j]) continue; const m = new THREE.Mesh(new THREE.TorusGeometry(19, .5, 8, 64), glow(i % 2 ? '#ffd76a' : '#4fe6ff', 1.5)); m.applyMatrix4(trackMatrix(tr, s, 0, 6)); g.add(m); }
    const bal = mergeGeometries([tint(new THREE.SphereGeometry(6, 14, 12).scale(1, 1.15, 1), '#ffffff'), tint(new THREE.ConeGeometry(4.4, 5, 14).rotateX(Math.PI).translate(0, -6.6, 0), '#ffffff'), tint(new THREE.BoxGeometry(2.4, 1.8, 2.4).translate(0, -11, 0), '#6a4a30')]);
    g.add(scatter(bal, std(0xffffff, { vertexColors: true, roughness: .6 }), sites(tr, R, 14, 40, 170).map((s) => [s.x, s.y + R.range(16, 60), s.z, R.range(.9, 1.6), 0, C(R.pick(['#ff6b5a', '#ffd24a', '#4fc3ff', '#ff9ac0', '#ffffff']))])));
    const birds = flock(Math.round(34 * k), [120, 0, 80], 260, 95, wingGeo(2.6, .7, '#ffffff', '#ffb86a'), wingMat(.15), 1.6); g.add(birds); tick.push(birds.userData.tick);
    const dr = drones(tr, 8, '#ffd76a'); g.add(dr); tick.push(dr.userData.tick);
    const pet = weather(Math.round(420 * k), { box: 56, vel: [5, -1.6, 2], size: .09, color: '#ffc4d8', color2: '#fff2c0', gain: 1, wander: 1.8, additive: false }); g.add(pet);
    return { group: g, tick, weather: [pet], envPos: [0, 60] };
  },

  jungle(tr, R, k) {
    const g = new THREE.Group(), th = THEMES.jungle, tick = [];
    g.add(sky(`float h=d.y; c=mix(vec3(.03,.20,.20),vec3(.008,.03,.075),smoothstep(-.02,.6,h)); c+=vec3(.08,.6,.5)*exp(-abs(h)*8.)*.4; c+=stars(d,190.)*smoothstep(.05,.4,h);
      float a=atan(d.z,d.x); float w=fbm(vec2(a*2.5+uTime*.03,h*2.+uTime*.02)); float au=smoothstep(.12,.0,abs(h-.34-(w-.5)*.45))*(.4+.6*vn(vec2(a*26.,uTime*.4))); c+=mix(vec3(.05,1.,.55),vec3(.7,.2,1.),smoothstep(.2,.55,h))*au*(.55+uChaos*1.6);
      vec3 mo=normalize(vec3(.38,.42,-.82)); float md=dot(d,mo); c+=vec3(.75,1.,.92)*smoothstep(.9925,.9932,md)*(.8+.5*fbm(d.xy*20.))+vec3(.2,.8,.7)*pow(max(md,0.),70.)*.35;`));
    // Terreno: colinas que se hunden bajo la pista
    const S = 1700, n = 150, tg = new THREE.PlaneGeometry(S, S, n, n).rotateX(-Math.PI / 2).translate(-30, 0, 10), P = tg.attributes.position, tx = [];
    const H = (x, z) => 14 * Math.sin(x * .011 + 1) * Math.cos(z * .013) + 7 * Math.sin(x * .031 + z * .024) + 3 * Math.sin(x * .07 - z * .06);
    const lower = (x, z) => { let best = 1e9, y = 0; for (let i = 0; i < tr.N; i += 3) { const a = tr.pos[i * 3] - x, b = tr.pos[i * 3 + 2] - z, d = a * a + b * b - (30 - tr.pos[i * 3 + 1]) * 12; if (d < best) { best = d; y = tr.pos[i * 3 + 1]; } } let q = 1e9; for (let i = 0; i < tr.N; i += 3) { const a = tr.pos[i * 3] - x, b = tr.pos[i * 3 + 2] - z; q = Math.min(q, a * a + b * b); } const d = Math.sqrt(q), base = H(x, z) + 8; const t = THREE.MathUtils.smoothstep(d, 16, 60); return THREE.MathUtils.lerp(Math.min(base, y - 5), base + Math.max(0, d - 90) * .13, t); };
    for (let i = 0; i < P.count; i++) P.setY(i, lower(P.getX(i), P.getZ(i)));
    tg.computeVertexNormals(); void tx;
    const at = (x, z) => { const c = S / n, i = Math.round((x + 30 + S / 2) / c), j = Math.round((z - 10 + S / 2) / c); return i < 0 || j < 0 || i > n || j > n ? -50 : P.getY(j * (n + 1) + i); };
    g.add(new THREE.Mesh(tg, patched({ color: 0x14301f, roughness: .95 }, { color: 'float f=fbm(vW.xz*.09); diffuseColor.rgb*=.45+1.3*f;', emissive: 'float v=fbm(vW.xz*.035+7.); float ln=smoothstep(.018,.0,abs(v-.5)); totalEmissiveRadiance+=mix(vec3(.02,.75,.42),vec3(.55,.15,.9),smoothstep(.3,.7,fbm(vW.xz*.01)))*ln*(.55+.45*sin(uTime*1.3+vW.x*.05))*(1.+uChaos*2.2);' })));
    // Río luminoso
    g.add(ground(3.2, 2600, `float n=fbm(p*.03+vec2(uTime*.10,uTime*.05)); float m=fbm(p*.09-uTime*.12); c=mix(vec3(.004,.05,.06),vec3(.02,.42,.40),smoothstep(.35,.75,n)); c+=vec3(.25,1.,.85)*smoothstep(.62,.68,m)*smoothstep(.74,.68,m)*.55; c+=vec3(.6,.2,1.)*smoothstep(.7,.8,n)*.4*(1.+uChaos);`, th.fog, th.fogD));
    // Árboles gigantes: tronco con raíces tabulares y copas en capas
    const trunk = (() => { const q = new THREE.CylinderGeometry(.55, 1, 1, 18, 14, true).translate(0, .5, 0), A = q.attributes.position; for (let i = 0; i < A.count; i++) { const x = A.getX(i), y = A.getY(i), z = A.getZ(i), a = Math.atan2(z, x), fl = Math.exp(-y * 9) * 1.5, rb = 1 + (.5 + .5 * Math.cos(a * 6)) * fl + .07 * Math.sin(a * 11 + y * 14) + Math.exp((y - 1) * 7) * .6; A.setXYZ(i, x * rb + Math.sin(y * 4) * .12, y, z * rb); } q.computeVertexNormals(); return q; })();
    const tm = patched({ color: 0x2b2620, roughness: .9, side: THREE.DoubleSide }, { color: 'diffuseColor.rgb*=.55+.9*fbm(vec2(vR.x*22.,vR.y*5.)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03,.14,.06),smoothstep(.5,.7,fbm(vR*vec2(9.,7.))));', emissive: 'float v=fbm(vec2(vR.x*14.+sin(vR.y*9.)*.6,vR.y*2.4)); float ln=smoothstep(.022,.0,abs(v-.5)); float up=fract(vR.y*1.5-uTime*.22+vW.x*.01); totalEmissiveRadiance+=mix(vec3(.05,1.,.6),vec3(.7,.25,1.),step(.5,fract(vW.x*.011)))*ln*(.35+2.*pow(up,6.))*(1.+uChaos);' });
    const crown = (() => { const l = []; for (let i = 0; i < 9; i++) { const a = i * 2.4, r = i ? .62 : 0, q = rough(new THREE.IcosahedronGeometry(i ? .55 : .75, i ? 1 : 2), .2, 1.6).scale(1, .42, 1).translate(Math.cos(a) * r, (i % 3) * .13, Math.sin(a) * r); l.push(tint(q, '#0a2417', '#2c7a45')); } return mergeGeometries(l); })();
    const cm = patched({ color: 0xffffff, vertexColors: true, roughness: .85 }, { color: 'diffuseColor.rgb*=.6+.9*fbm(vW.xz*.25+vW.y*.2);', emissive: 'float s=step(.78,h3(floor(vW*.75))); vec3 q=fract(vW*.75)-.5; totalEmissiveRadiance+=mix(vec3(.1,1.,.55),vec3(.85,.35,1.),h3(floor(vW*.75)+3.))*s*smoothstep(.34,.0,length(q))*(.5+.5*sin(uTime*1.5+h3(floor(vW*.75))*60.))*(1.3+uChaos*2.);' });
    const T = [], K = [], vines = [];
    for (const [cnt, a, b] of [[Math.round(120 * k), 24, 95], [Math.round(150 * k), 95, 420]]) for (const s of sites(tr, R, cnt, a, b)) { const y = at(s.x, s.z); if (y < -20) continue; const h = R.range(34, 78) * (s.c > 90 ? 1.25 : 1), r = Math.min(h * .055, (s.c - 16) * .28), ry = R() * 6; T.push([s.x, y - 2, s.z, [r, h, r], ry]); const c = Math.min(h * R.range(.32, .46), s.c > 60 ? 40 : Math.max(9, s.c - 8)); K.push([s.x + .12 * r, y + h - 2, s.z, [c, c * .9, c], ry]); if (h > 45 && s.c > 34) K.push([s.x, y + h * .72, s.z, [c * .62, c * .6, c * .62], ry + 1]);
      if (s.c < 80) for (let i = 0; i < 3; i++) { const q = R() * 6.28, L = R.range(8, 20); vines.push([s.x + Math.cos(q) * c * .6, y + h - L / 2, s.z + Math.sin(q) * c * .6, [.09, L, .09], 0]); } }
    g.add(scatter(trunk, tm, T), scatter(crown, cm, K), scatter(new THREE.CylinderGeometry(1, 1, 1, 4), patched({ color: 0x102a1c }, { emissive: 'totalEmissiveRadiance+=vec3(.15,1.,.6)*pow(.5+.5*sin(vO.y*40.+uTime*2.),10.)*2.;' }), vines));
    // Sotobosque: helechos, hongos, hojas
    const leaf = (() => { const l = []; for (let i = 0; i < 7; i++) { const q = new THREE.PlaneGeometry(.34, 1.7, 1, 4).translate(0, .85, 0), A = q.attributes.position; for (let j = 0; j < A.count; j++) { const y = A.getY(j) / 1.7; A.setXYZ(j, A.getX(j) * Math.sin(Math.PI * Math.min(.98, y + .12)) , y * 1.25 - y * y * .55, y * y * 1.3 + y * .35); } q.rotateY(i / 7 * 6.283); l.push(tint(q, '#0c3a22', '#3fae62')); } return mergeGeometries(l); })();
    const ferns = [], mush = [];
    for (const s of sites(tr, R, Math.round(1500 * k), 15.5, 46, 4)) { const y = at(s.x, s.z); if (y > 1) ferns.push([s.x, y - .3, s.z, R.range(1.6, 4.6), R() * 6, C(R.pick(['#ffffff', '#b8ffd8', '#d8b8ff', '#8fffe0']))]); }
    for (const s of sites(tr, R, Math.round(330 * k), 16.5, 60, 4)) { const y = at(s.x, s.z); if (y > 1) for (let i = 0; i < 2; i++) mush.push([s.x + R.range(-3, 3), y - .3, s.z + R.range(-3, 3), R.range(.8, 3.8), R() * 6, C(R.pick(['#27ffc0', '#c06bff', '#ff7ad9', '#4fd0ff'])).multiplyScalar(1.1)]); }
    g.add(scatter(leaf, patched({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, roughness: .7 }, { vert: 'transformed.x+=sin(uTime*1.6+instanceMatrix[3].x)*.09*position.y;', emissive: 'totalEmissiveRadiance+=vColor.rgb*vec3(.35,1.,.7)*smoothstep(.4,1.1,vO.y)*(.55+uChaos*1.2);' }), ferns));
    const cap = new THREE.SphereGeometry(.8, 12, 6, 0, 6.283, 0, 1.6).scale(1, .62, 1).translate(0, 1.5, 0), stem = new THREE.CylinderGeometry(.11, .2, 1.6, 6).translate(0, .8, 0);
    g.add(scatter(mergeGeometries([cap.toNonIndexed(), stem.toNonIndexed()]), patched({ color: 0xffffff, roughness: .5, side: THREE.DoubleSide }, { emissive: 'float sp=step(.72,vn(vO.xz*7.)); totalEmissiveRadiance+=diffuseColor.rgb*(vO.y>1.45?(.45+sp*.9):.16)*(.75+.25*sin(uTime*1.7+vW.x))*(1.+uChaos*1.3); diffuseColor.rgb*=.3;' }), mush));
    // Ruinas tecnológicas con glifos
    const mono = mergeGeometries([new THREE.BoxGeometry(5, 17, 2.4, 1, 1, 1).translate(0, 8.5, 0), new THREE.BoxGeometry(7.5, 1.6, 4).translate(0, .8, 0), new THREE.BoxGeometry(3.4, 2, 2).translate(0, 18, 0)].map((q) => q.toNonIndexed()));
    g.add(scatter(mono, patched({ color: 0x3c4740, roughness: .85, metalness: .2 }, { color: 'diffuseColor.rgb*=.5+.9*fbm(vW.xy*.4+vW.z*.3);', emissive: 'vec2 q=vec2(vO.x,vO.y)*1.15; vec2 id=floor(q),f=fract(q)-.5; float r=h1(id+floor(vW.x*.02)); float gl=step(.45,r)*max(smoothstep(.09,.03,abs(max(abs(f.x),abs(f.y))-.3)),step(.7,fract(r*9.))*smoothstep(.12,.05,abs(f.x))*step(abs(f.y),.3)); totalEmissiveRadiance+=vec3(.95,.75,.2)*gl*step(abs(vO.x),1.9)*step(1.8,vO.y)*step(vO.y,15.5)*(.5+1.4*pow(.5+.5*sin(uTime*1.2+id.y*.7),3.))*(1.+uChaos);' }),
      sites(tr, R, 34, 21, 60).map((s) => [s.x, at(s.x, s.z) - 1, s.z, R.range(.8, 1.7), R() * 6, null, R.range(-.1, .1), R.range(-.12, .12)])));
    // La rana dorada: guardiana de la salida (guiño a la selva del Chocó)
    const E = (r, sx, sy, sz, x, y, z, rx = 0, rz = 0) => new THREE.SphereGeometry(r, 18, 14).scale(sx, sy, sz).rotateX(rx).rotateZ(rz).translate(x, y, z).toNonIndexed();
    const frog = [E(1, 1.15, .85, 1.5, 0, 1.6, .2, -.28), E(.85, 1.15, .72, .95, 0, 2.15, 1.45, -.1)];
    for (const s of [-1, 1]) { frog.push(E(.55, .75, .85, 1.7, s * 1.25, 1.0, -.55, -.5), E(.32, .8, .8, 2.2, s * 1.55, .45, .1, .35), E(.3, 1.3, .35, 1.7, s * 1.6, .18, .85), E(.3, .75, 2.4, .8, s * 1.05, .95, 1.5, -.25, s * .28), E(.28, 1.5, .35, 1.2, s * 1.35, .16, 1.9)); }
    const eyes = []; for (const s of [-1, 1]) eyes.push(E(.34, 1, 1, 1, s * .66, 2.72, 1.65));
    const fg = mergeGeometries(frog), eg = mergeGeometries(eyes), fr = [];
    for (const [s, sd] of [[26, -1], [26, 1], [tr.length * .5, 1]]) { const w = tr.point(s, sd * (tr.def.width + 23), 0), y = at(w.x, w.z), q = Math.atan2(tr.point(s - 60, 0, 0).x - w.x, tr.point(s - 60, 0, 0).z - w.z); if (tr.clearance(w.x, w.z) > tr.def.width + 14) fr.push([w.x, Math.max(y, w.y - 3), w.z, 5.2, q]); }
    g.add(scatter(fg, patched({ color: 0xffb400, metalness: .75, roughness: .25 }, { emissive: 'totalEmissiveRadiance+=vec3(1.,.55,.03)*(.22+.18*sin(uTime*1.4))*(1.+uChaos);' }), fr), scatter(eg, glow('#0a0a10', 1), fr));
    const ped = fr.map((f) => [f[0], f[1] - 14, f[2], [13, 28, 13], 0]); g.add(scatter(new THREE.CylinderGeometry(1, 1.15, 1, 10), std(0x3c4740, { roughness: .9 }), ped));
    // Guacamayas luminosas y mantas del dosel
    const mac = flock(Math.round(40 * k), [-30, 0, 0], 240, 48, wingGeo(2.2, .8, '#ff3d5a', '#2fb8ff'), wingMat(.75), 2.2), ray = flock(9, [-30, 0, 0], 330, 84, wingGeo(13, 4.5, '#0fd6b0', '#a04dff'), wingMat(.5), .7); g.add(mac, ray); tick.push(mac.userData.tick, ray.userData.tick);
    billboards(tr, R, 7, [['RANA DORADA', 'NO LA TOQUES. EN SERIO', '#ffc21a', '#1d1200'], ['MANGLAR', 'BATERÍAS VIVAS', '#0c3b30', '#5dffc0'], ['¡LLUEVE!', 'SIEMPRE', '#c86bff', '#fff'], ['VIVA EL RÍO', 'RADIO ATRATO 88.8', '#0a5fd0', '#fff']], g, { y: 8, off: 9, w: 13, frame: 0x26382e });
    const fire = weather(Math.round(900 * k), { box: 64, vel: [.6, .3, .4], size: .11, color: '#5dffb0', color2: '#d77bff', gain: 2, wander: 3, twinkle: 1 }), rain = weather(Math.round(700 * k), { box: 50, vel: [1, -34, 0], size: .014, stretch: .012, color: '#8fe8e0', gain: .4, soft: false }); g.add(fire, rain);
    return { group: g, tick, weather: [fire, rain], envPos: [0, 30] };
  },

  void(tr, R, k) {
    const g = new THREE.Group(), tick = [];
    g.add(sky(`vec3 q=d; float tw=uTime*.015; q.xz=mat2(cos(tw),sin(tw),-sin(tw),cos(tw))*q.xz; float n=fbm3(q*2.6+fbm3(q*3.+uTime*.02)*1.3); float m=fbm3(q*5.+4.);
      c=mix(vec3(.012,.006,.04),vec3(.22,.05,.46),smoothstep(.38,.72,n)); c+=vec3(.02,.55,.55)*smoothstep(.52,.78,m)*smoothstep(.35,.65,n)*.8; c+=vec3(.95,.2,.6)*pow(smoothstep(.45,.75,n*m*2.),3.)*.55; c+=stars(q,120.)*1.6+stars(q,240.)*.8;
      vec3 bh=normalize(vec3(-.25,.30,-.92)); float bd=acos(clamp(dot(d,bh),-1.,1.)); vec3 bx=normalize(cross(bh,vec3(.2,1.,.1))),by=cross(bx,bh); vec2 bp=vec2(dot(d,bx),dot(d,by)); float el=length(bp*vec2(1.,3.6)); float ang=atan(bp.y*3.6,bp.x);
      float dk=smoothstep(.17,.24,el)*smoothstep(.62,.30,el); float sw=.55+.75*fbm(vec2(ang*2.+uTime*.5,el*16.)); vec3 dc=mix(vec3(1.6,.9,.45),vec3(.75,.15,1.2),smoothstep(.2,.5,el)); float hole=smoothstep(.155,.150,bd); c=mix(c,vec3(0.),hole); c+=vec3(1.5,1.1,.9)*smoothstep(.012,.0,abs(bd-.158)); c+=dc*dk*sw*(1.-hole*step(0.,-bp.y)*0.)*step(hole*.5,.5+step(bp.y,0.)); 
      vec2 gr=abs(fract(vec2(atan(d.z,d.x)*9.549,d.y*16.))-.5); c+=vec3(.4,.2,1.)*smoothstep(.485,.5,max(gr.x,gr.y))*(.07+uChaos*.5); c=mix(c,vec3(dot(c,vec3(.4)))*vec3(1.9,.35,.9)+c.gbr*.5,uChaos*.55);`));
    // Fragmentos geométricos que giran: rotación en el shader
    const spin = 'float a=uTime*(.12+fract(instanceMatrix[3].x*.13)*.35)+instanceMatrix[3].z; float cA=cos(a),sA=sin(a); transformed.xz=mat2(cA,sA,-sA,cA)*transformed.xz; transformed.xy=mat2(cA,sA,-sA,cA)*transformed.xy;';
    const near = sites(tr, R, Math.round(190 * k), 30, 150), far = sites(tr, R, Math.round(170 * k), 150, 900);
    const geos = [new THREE.OctahedronGeometry(1), new THREE.TetrahedronGeometry(1.2), new THREE.BoxGeometry(1.2, 1.2, 1.2), new THREE.DodecahedronGeometry(1)];
    const mat = patched({ color: 0x1c1436, metalness: .9, roughness: .15, flatShading: true }, { vert: spin, emissive: 'float e=fwidth(length(vO))*0.; vec3 q=normalize(vO); float ln=smoothstep(.03,.0,abs(fract(dot(q,vec3(1.7,2.3,1.1))*1.5+uTime*.12)-.5)); totalEmissiveRadiance+=mix(vec3(.6,.2,1.6),vec3(.1,1.3,1.1),step(.5,fract(vW.x*.003)))*(ln*1.3+e)*(1.+uChaos);' });
    const edge = (q) => { const eg = new THREE.EdgesGeometry(q), P = eg.attributes.position, l = [], a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4(); for (let i = 0; i < P.count; i += 2) { a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1); const L = a.distanceTo(b), c = new THREE.CylinderGeometry(.022, .022, L, 4, 1, true); M.compose(a.clone().add(b).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize()), new THREE.Vector3(1, 1, 1)); l.push(c.applyMatrix4(M)); } return mergeGeometries(l); };
    const wire = new THREE.MeshBasicMaterial(); wire.onBeforeCompile = (s) => { Object.assign(s.uniforms, G); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>\n${spin}`); };
    geos.forEach((q, i) => { const a = [], b = []; [...near, ...far].forEach((s, n) => { if (n % 4 !== i) return; const r = s.c > 140 ? R.range(8, 46) : Math.min(R.range(2, 13), s.c * .28), it = [s.x, s.y + R.range(-70, 110), s.z, r, 0]; (R() < .55 ? a : b).push(it); }); b.forEach((t) => t.push(C(R.pick(['#8a4dff', '#22f0dc', '#ff4fb0'])).multiplyScalar(1.3))); g.add(scatter(q, mat, a, { cull: false }), scatter(edge(q), wire, b, { cull: false })); });
    // Arcos monumentales que rodean la pista
    const arcs = []; for (let i = 0; i < 9; i++) { const s = (i + .6) / 9 * tr.length, m = new THREE.Mesh(new THREE.TorusGeometry(R.range(30, 46), .9, 4, R.pick([3, 4, 6, 60])), glow(i % 2 ? '#7a3dff' : '#19e6d4', 1.3)); const h = new THREE.Group(); h.applyMatrix4(trackMatrix(tr, s, 0, 4)); h.add(m); m.userData.v = R.range(.08, .25) * R.sign(); arcs.push(m); g.add(h); }
    tick.push((t) => arcs.forEach((m) => { m.rotation.z = t * m.userData.v; }));
    // Escaleras y calles rotas a la deriva
    const st = []; for (let i = 0; i < 12; i++) st.push(new THREE.BoxGeometry(6, .7, 2).translate(0, i * 1.1, i * 1.9)); g.add(scatter(mergeGeometries(st), std(0x2a2050, { metalness: .6, roughness: .3, emissive: 0x3a14a0, emissiveIntensity: .35 }), sites(tr, R, 40, 32, 150).map((s) => [s.x, s.y + R.range(-40, 70), s.z, R.range(.7, 2.2), R() * 6, null, R.range(-3, 3), R.range(-3, 3)])));
    const mo = new THREE.Mesh(new THREE.TorusKnotGeometry(46, 9, 220, 20, 2, 3), new THREE.MeshPhysicalMaterial({ color: 0x5a35c0, metalness: 1, roughness: .12, iridescence: 1, iridescenceIOR: 1.6, emissive: 0x12063a })); { let p = [200, 90]; if (tr.def.custom) { let b = 0; for (let x = -160; x < 660; x += 40) for (let z = -330; z < 520; z += 40) { const c = Math.min(tr.clearance(x, z, 9), 130); if (c > b) { b = c; p = [x, z]; } } if (b < 75) mo.visible = false; } mo.position.set(p[0], 70, p[1]); } g.add(mo); tick.push((t) => mo.rotation.set(t * .06, t * .09, 0));
    billboards(tr, R, 6, [['¿ARRIBA?', 'RELATIVO', '#b04dff', '#fff'], ['AYER', 'PRÓXIMA SALIDA', '#0b0718', '#34f5e4'], ['404', 'PISTA NO ENCONTRADA', '#34f5e4', '#0b0718'], ['CAOS', 'EL ORDEN PUEDE ESPERAR', '#ff3f8a', '#fff']], g, { y: 9, off: 12, w: 14, frame: 0x2b2146 });
    const dust = weather(Math.round(900 * k), { box: 70, vel: [0, 1.4, 0], size: .06, color: '#b48aff', color2: '#4ffff0', gain: 1.6, wander: 1, twinkle: 1 }); g.add(dust);
    return { group: g, tick, weather: [dust], envPos: [0, 20] };
  },
};

export function buildWorld(tr, quality) {
  const w = BUILD[tr.def.theme || tr.def.id](tr, rng(tr.def.seed + 100), quality.scenery);
  // La cúpula del cielo acompaña a la cámara: nunca se llega al horizonte
  const dome = w.group.children[0];
  w.update = (time, dt, cam, vel) => { dome.position.copy(cam); for (const f of w.tick) f(time); for (const p of w.weather) p.userData.follow(cam, vel); };
  return w;
}
