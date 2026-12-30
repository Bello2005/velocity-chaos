// Prueba en Chromium: node tests/browser.mjs <salida> <mundo|menu> [segundos de carrera, separados por coma]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [out = '.', what = 'menu', times = '0,8,20', car = 'phantom', q = 'media'] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1120, height: 630 } }); p.setDefaultTimeout(90000);
const errs = []; p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text())) errs.push(m.text().slice(0, 900)); }); p.on('pageerror', (e) => errs.push('PAGE ' + e.stack.slice(0, 600)));
await p.addInitScript(([w, c, q]) => { try { localStorage.setItem('velocity-chaos-v1', JSON.stringify({ quality: q, world: w === 'menu' ? 'jungle' : w, car: c })); } catch {} 
  // el bucle de la página se detiene; la prueba avanza el tiempo a mano para no depender de la velocidad de la GPU
  window.requestAnimationFrame = ((o) => (f) => (window.__hold && f.name === 'loop' ? 0 : o.call(window, f)))(window.requestAnimationFrame); }, [what, car, q]);
await p.goto(process.env.URL || 'http://localhost:5173/'); await p.waitForFunction(() => window.VC?.mode === 'menu');
const shot = async (n) => { await p.evaluate(() => { VC.render(); }); await p.screenshot({ path: `${out}/${n}.png` }); };
if (what === 'menu') {
  await p.evaluate(() => { window.__hold = 1; }); await p.waitForTimeout(500);
  for (const s of ['home', 'car', 'track']) { await p.evaluate((s) => { VC.toMenu(s); for (let i = 0; i < 90; i++) VC.tick(1 / 60); }, s); await p.waitForTimeout(400); await shot('menu_' + s); }
} else {
  await p.evaluate(() => VC.start()); await p.waitForFunction(() => VC.mode === 'race'); await p.evaluate(() => { window.__hold = 1; VC.S.demo = true; });
  let at = 0;
  for (const t of times.split(',').map(Number)) { const ms = await p.evaluate(([n]) => { const a = performance.now(); for (let i = 0; i < n * 60; i++) VC.tick(1 / 60); return (performance.now() - a) / (n * 60 || 1); }, [t - at]); at = t; await shot(`${what}_${t}`);
    console.log(what, t, await p.evaluate((ms) => { const i = VC.R.r.info, s = VC.S; return JSON.stringify({ cpuMs: +ms.toFixed(2), calls: i.render.calls, tris: i.render.triangles, prog: i.programs.length, s: Math.round(s.race.player.s), v: Math.round(s.race.player.speed), state: s.race.state }); }, ms)); }
}
console.log(errs.length ? 'ERRORES:\n' + [...new Set(errs)].slice(0, 6).join('\n---\n') : `${what}: sin errores`);
await b.close();
