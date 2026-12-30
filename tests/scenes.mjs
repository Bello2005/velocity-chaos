// Capturas de los sistemas nuevos: node tests/scenes.mjs <salida> <mundo> <carro> <escena,escena...> [calidad]
// Escenas: un evento (storm, zerog...), moment, glide, hover, collapse, rotor, bridge, menus
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [out = '.', world = 'tokyo', car = 'phantom', list = 'storm', q = 'media'] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1120, height: 630 } }); p.setDefaultTimeout(100000);
const errs = []; p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver|KHR_parallel/.test(m.text())) errs.push(m.text().slice(0, 900)); }); p.on('pageerror', (e) => errs.push('PAGE ' + e.stack.slice(0, 700)));
await p.addInitScript(([w, c, q]) => { localStorage.setItem('velocity-chaos-v1', JSON.stringify({ quality: q, world: w, car: c, seed: '77', prog: { credits: 5000, own: [], cars: ['jagua'], cups: { neon: 1 }, ach: ['win'], stats: { races: 3 } }, custom: { [c]: {} } })); window.requestAnimationFrame = ((o) => (f) => (window.__hold && f.name === 'loop' ? 0 : o.call(window, f)))(window.requestAnimationFrame); }, [world, car, q]);
await p.goto(process.env.URL || 'http://localhost:5173/'); await p.waitForFunction(() => window.VC?.mode === 'menu'); await p.evaluate(() => { window.__hold = 1; });
const adv = (s) => p.evaluate((s) => { for (let i = 0; i < s * 60; i++) VC.tick(1 / 60); }, s), snap = async (n) => { await p.waitForTimeout(250); await p.evaluate(() => VC.render()); await p.screenshot({ path: `${out}/${n}.png` }); };
const scenes = list.split(',');
if (scenes[0] === 'menus') {
  for (const s of ['home', 'garage', 'cups', 'profile', 'track']) { await p.evaluate((s) => VC.toMenu(s), s); await adv(1.5); await snap('m_' + s); }
  await p.evaluate(() => VC.toMenu('garage')); for (const [cat, item] of [[1, 3], [2, 1], [3, 0 + 3], [4, 2]]) { await p.click(`#g-cats button:nth-child(${cat + 1})`); await p.click(`#g-items button:nth-child(${item + 1})`); if (await p.isVisible('#g-buy')) await p.click('#g-buy'); }
  await adv(2.2); await snap('m_custom'); for (const m of ['glide', 'hover', 'chaos']) { await p.click(`[data-morph=${m}]`); await adv(1.3); await snap('m_' + m); await adv(3); } console.log(await p.evaluate(() => JSON.stringify([VC.prefs.custom, VC.prefs.prog.credits])));
} else {
  await p.evaluate(() => VC.start()); await p.waitForFunction(() => VC.mode === 'race'); await p.evaluate(() => { VC.S.demo = true; VC.S.race.events.next = 1e9; }); await adv(16);
  for (const s of scenes) {
    await p.evaluate((s) => {
      const R = VC.S.race, E = R.events, me = R.player, T = R.track; me.damage = 0; me.falling = 0; const put = (at, h = 0) => { me.s = T.wrap(at); me.x = 0; me.h = h; me.vh = 0; me.vs = 62; me.yaw = 0; me.air = h > 0; VC.chase.reset(); };
      if (['collapse', 'rotor', 'bridge'].includes(s)) { VC.S.demo = false; if (s === 'collapse') { const h = E.holes[0]; h.state = 1; h.t = 1; put(h.s - 48); } else if (s === 'rotor') { const o = T.obstacles.find((o) => o.kind === 'rotor'); o.on = true; o.up = 1; put(o.s - 60); } else put(E.bridge.s - 58); }
      else if (s === 'moment') { me.flow = 1; me.t.moment = 0; R.powers.ability(me); } else if (s === 'glide') { me.h = 7; me.vh = 8; me.air = true; me.airTime = 1; me.core = 1; me.mode = null; me.transform(); } else if (s === 'hover') { me.core = 1; me.mode = null; me.air = false; me.transform(); } else { E.cur = null; E.start(s); }
    }, s);
    if (s === 'moment') { for (const [i, d] of [.45, .75, 1.6].entries()) { await adv(d); await snap(`${world}_${car}_moment${i}`); } await adv(4); }
    else if (['glide', 'hover'].includes(s)) { await adv(.75); await snap(`${world}_${car}_${s}`); await adv(2); } else if (['collapse', 'rotor', 'bridge'].includes(s)) { await adv(s === 'collapse' ? .3 : .35); await snap(`${world}_${s}0`); if (s === 'collapse') { await p.evaluate(() => { const h = VC.S.race.events.holes[0]; h.state = 2; h.t = 0; }); await adv(.6); await snap(`${world}_${s}1`); } await p.evaluate(() => { VC.S.demo = true; }); await adv(2); }
    else { await adv(1.5); await snap(`${world}_${s}_aviso`); await adv(4.2); await snap(`${world}_${s}`); await p.evaluate(() => { const E = VC.S.race.events; E.cur = null; E.strikes = []; E.drones = []; E.rifts = []; }); await adv(1.5); }
  }
  if (process.env.PIEZAS) for (const k of ['bridge', 'rotor', 'collapse']) { // vista aérea de cada pieza móvil
    await p.evaluate((k) => { const { S, R, THREE } = VC, T = S.track, E = S.race.events, o = T.obstacles.find((q) => q.kind === 'rotor'), h = E.holes[0]; let s = k === 'bridge' ? E.bridge.s + 6 : k === 'rotor' ? o.s : h.s + 14; if (k === 'rotor') { o.on = true; o.up = 1; } if (k === 'collapse') { h.state = 2; h.t = .5; } S.view.update(1, S.race); const V = (a, b, c) => T.point(a, b, c, new THREE.Vector3()); R.camera.position.copy(V(s - 24, 4, 13)); R.camera.up.copy(T.frame(s, VC.chase.g).u); R.camera.lookAt(V(s, 0, 0)); R.u.uSpeed.value = R.u.uBoost.value = 0; VC.render(); }, k); await p.screenshot({ path: `${out}/${world}_pieza_${k}.png` });
  }
  console.log(world, await p.evaluate(() => { const i = VC.R.r.info; return JSON.stringify({ calls: i.render.calls, tris: i.render.triangles, prog: i.programs.length }); }));
}
console.log(errs.length ? 'ERRORES:\n' + [...new Set(errs)].slice(0, 5).join('\n---\n') : 'sin errores'); await b.close();
