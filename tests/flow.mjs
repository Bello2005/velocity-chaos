// Prueba de flujo completo con teclado real: node tests/flow.mjs <salida> [movil]
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const [out = '.', kind = 'pc'] = process.argv.slice(2), mobile = kind === 'movil';
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const cx = await b.newContext(mobile ? { ...devices['Pixel 7 landscape'] } : { viewport: { width: 960, height: 540 } }), p = await cx.newPage(); p.setDefaultTimeout(20000);
const errs = []; p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 500)); }); p.on('pageerror', (e) => errs.push('PAGE ' + e.stack.slice(0, 500)));
await p.addInitScript(() => { try { if (!localStorage.getItem('velocity-chaos-v1')) localStorage.setItem('velocity-chaos-v1', JSON.stringify({ quality: 'baja', laps: 1, world: 'void', difficulty: 'principiante' })); } catch {} window.requestAnimationFrame = ((o) => (f) => (window.__hold && f.name === 'loop' ? 0 : o.call(window, f)))(window.requestAnimationFrame); });
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FALLA'} ${n} ${x}`); };
const ev = (f, a) => p.evaluate(f, a), adv = (s) => ev((s) => { for (let i = 0; i < s * 60; i++) VC.tick(1 / 60); }, s), shot = async (n) => { await p.waitForTimeout(500); await ev(() => VC.render()); await p.screenshot({ path: `${out}/${kind}_${n}.png` }); };
const visible = (id) => ev((id) => document.getElementById(id).classList.contains('show'), id), pl = (f) => ev(`(${f})(VC.S.race.player)`), press = (sel) => (mobile ? p.tap(sel) : p.click(sel));
await p.goto(process.env.URL || 'http://localhost:5173/'); await p.waitForFunction(() => window.VC?.mode === 'menu'); await ev(() => { window.__hold = 1; });
await press('#b-settings'); ok('abre ajustes', await visible('settings')); await shot('ajustes'); await press('#settings [data-close]'); await press('#b-controls'); await shot('controles'); await press('#controls [data-close]');
await press('#b-play'); const c0 = await ev(() => VC.prefs.car); await press('#car-next'); ok('cambia de vehículo', c0 !== await ev(() => VC.prefs.car)); await adv(1); await shot('vehiculo'); await press('#car-ok'); ok('llega a circuitos', await visible('track')); await adv(1); await shot('circuito');
await press('#tr-ok'); await p.waitForFunction(() => VC.mode === 'race'); await adv(7.5); ok('la carrera arranca', await ev(() => VC.S.race.state === 'racing'));
if (mobile) {
  const box = async (s) => { const r = await p.locator(s).boundingBox(); return !!r && r.width >= 44 && r.height >= 44; };
  for (const s of ['left', 'right', 'brake', 'drift', 'turbo']) ok('botón táctil ' + s, await box(`[data-hold=${s}]`));
  await adv(2); ok('acelera solo en táctil', (await pl((r) => r.speed)) > 15); await shot('carrera'); await p.tap('[data-tap=pause]'); ok('pausa táctil', await visible('pause')); await press('#p-go');
} else {
  await p.keyboard.down('KeyW'); await adv(3); const v = await pl((r) => r.speed); ok('W acelera', v > 25, v.toFixed(1)); 
  const x0 = await pl((r) => r.x); await p.keyboard.down('ArrowRight'); await adv(.5); ok('flecha derecha gira', (await pl((r) => r.x)) !== x0); await p.keyboard.down('Space'); await adv(.4); ok('Espacio derrapa', await pl((r) => r.drift !== 0 || r.air)); await p.keyboard.up('Space'); await p.keyboard.up('ArrowRight');
  await pl((r) => { r.energy = 1; }); await p.keyboard.down('ShiftLeft'); await adv(.5); ok('Shift activa el turbo', await pl((r) => r.turbo && r.energy < 1)); await p.keyboard.up('ShiftLeft');
  const cam = await ev(() => VC.chase.mode); await p.keyboard.press('KeyC'); ok('C cambia la cámara', cam !== await ev(() => VC.chase.mode), String(await ev(() => VC.chase.mode))); await adv(1); await shot('camara2'); for (let i = 0; i < 3; i++) await p.keyboard.press('KeyC');
  await p.keyboard.press('Escape'); ok('Esc pausa', (await visible('pause')) && await ev(() => VC.S.paused)); const s1 = await pl((r) => r.s); await adv(1); ok('en pausa no avanza', s1 === await pl((r) => r.s)); await shot('pausa'); await p.keyboard.press('Escape'); ok('Esc reanuda', !(await ev(() => VC.S.paused)) && !(await visible('pause')));
  await ev(() => { VC.S.race.player.item = 'nitro'; }); await p.keyboard.press('KeyE'); ok('E usa el poder', (await pl((r) => r.item)) !== 'nitro');
  await p.keyboard.up('KeyW'); await p.keyboard.press('KeyR'); await adv(.1); ok('R recupera', (await pl((r) => r.t.invuln)) > 0);
  await p.keyboard.down('KeyS'); await adv(3); ok('S frena o da reversa', (await pl((r) => r.vs)) <= 1); await p.keyboard.up('KeyS');
}
for (let run = 0; run < 2; run++) {
  await ev(() => { VC.S.demo = true; }); let n = 0; while (!(await visible('results')) && n++ < 40) await adv(5);
  ok(`resultados ${run + 1}`, await visible('results'), await ev(() => document.getElementById('r-title').textContent)); await shot('resultados');
  const mem = await ev(() => { const m = VC.R.r.info.memory; return `geo ${m.geometries} tex ${m.textures}`; }); console.log('   memoria', mem);
  if (!run) { await press('#r-again'); await p.waitForFunction(() => VC.mode === 'race'); await adv(4); }
}
await press('#r-menu'); await p.waitForTimeout(900); ok('vuelve al menú', await visible('home')); console.log('   memoria en menú', await ev(() => { const m = VC.R.r.info.memory; return `geo ${m.geometries} tex ${m.textures}`; }));
ok('sin errores de consola', !errs.length, errs.slice(0, 3).join('\n')); await b.close(); process.exit(bad ? 1 : 0);
