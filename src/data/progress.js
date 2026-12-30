// Progresión: campeonatos, créditos, logros y estadísticas. Funciones puras; quien llama decide cuándo guardar.
import { itemOf } from './custom.js';

export const POINTS = [10, 7, 5, 3, 2, 1];
export const CUPS = [
  { id: 'neon', name: 'Copa Neón', text: 'Para calentar motores', diff: 'principiante', events: 'normal', laps: 2, races: ['tokyo', 'jungle', 'sky', 'tokyo'], prize: 300 },
  { id: 'magma', name: 'Copa Magma', text: 'Calor, meteoros y poca paciencia', diff: 'intermedio', events: 'normal', laps: 2, races: ['volcano', 'tokyo', 'volcano', 'jungle'], prize: 450 },
  { id: 'selva', name: 'Copa Selva', text: 'Dicen que un jaguar de oro cuida la meta', diff: 'intermedio', events: 'caos', laps: 2, races: ['jungle', 'sky', 'volcano', 'jungle'], prize: 600, car: 'jagua' },
  { id: 'cielo', name: 'Copa Cielo', text: 'Mucho aire y ninguna red', diff: 'experto', events: 'normal', laps: 3, races: ['sky', 'void', 'jungle', 'sky'], prize: 800 },
  { id: 'caos', name: 'Copa del Caos', text: 'Los cinco mundos se salen de control', diff: 'experto', events: 'caos', laps: 3, races: ['tokyo', 'volcano', 'sky', 'void'], prize: 1200 },
];
export const MEDALS = [[60000, 'Oro'], [35000, 'Plata'], [15000, 'Bronce']];
export const medalFor = (score) => MEDALS.find(([m]) => score >= m)?.[1] || null;

export const ACHIEVEMENTS = [
  ['win', 'Primera corona', 'Gana una carrera', (s) => s.wins >= 1],
  ['combo8', 'Obra maestra', 'Cierra un combo de 10.000 puntos', (s) => s.bestCombo >= 10000],
  ['chaos', 'Chaos Combo', 'Derrape, giro y aterrizaje perfecto en un solo combo', (s) => s.chaosCombos >= 1],
  ['moment10', 'Alma del caos', 'Activa 10 Chaos Moments', (s) => s.moments >= 10],
  ['dodge10', 'Intocable', 'Esquiva 10 impactos de eventos', (s) => s.dodges >= 10],
  ['drift5k', 'Goma quemada', 'Derrapa 5 kilómetros en total', (s) => s.drift >= 5000],
  ['tricks50', 'Circo volador', 'Completa 50 acrobacias', (s) => s.tricks >= 50],
  ['morph20', 'Metamorfo', 'Transfórmate 20 veces', (s) => s.morphs >= 20],
  ['survivor', 'Última chispa', 'Gana una eliminación', (s) => s.elims >= 1],
  ['gold', 'Dedos de oro', 'Consigue oro en acrobacias', (s) => s.golds >= 1],
  ['cup', 'Campeón', 'Gana una copa', (s) => s.cups >= 1],
  ['caos', 'Rey del caos', 'Gana la Copa del Caos', (s, p) => p.cups.caos === 1],
];

export const newProgress = () => ({ credits: 200, own: [], cars: [], cups: {}, ach: [], stats: {} });
/** Completa datos guardados viejos o incompletos sin perder lo que ya había. */
export function normalize(p) { const n = newProgress(); if (p && typeof p === 'object') for (const k in n) if (p[k] != null && typeof p[k] === typeof n[k] && Array.isArray(p[k]) === Array.isArray(n[k])) n[k] = p[k]; const s = {}; for (const k of ['races', 'wins', 'podiums', 'drift', 'tricks', 'moments', 'dodges', 'bestCombo', 'chaosCombos', 'morphs', 'elims', 'golds', 'cups']) s[k] = Number(n.stats[k]) || 0; n.stats = s; return n; }

export const owns = (p, cat, id) => !itemOf(cat, id)[2] || p.own.includes(cat + ':' + id);
export function buy(p, cat, id) { const cost = itemOf(cat, id)[2]; if (owns(p, cat, id)) return true; if (p.credits < cost) return false; p.credits -= cost; p.own.push(cat + ':' + id); return true; }
export const cupOpen = (p, i) => i === 0 || (p.cups[CUPS[i - 1].id] || 9) <= 3;

function award(p) { const got = []; for (const a of ACHIEVEMENTS) if (!p.ach.includes(a[0]) && a[3](p.stats, p)) { p.ach.push(a[0]); p.credits += 100; got.push(a); } return got; }

/** Suma una carrera terminada. `r`: { mode, place, drift, tricks, moments, dodges, bestCombo, chaosCombos, morphs, score } */
export function addRace(p, r) {
  const s = p.stats; s.races++;
  for (const k of ['drift', 'tricks', 'moments', 'dodges', 'chaosCombos', 'morphs']) s[k] += r[k] || 0;
  s.bestCombo = Math.max(s.bestCombo, r.bestCombo || 0);
  let pay = 0;
  if (r.mode === 'race' || r.mode === 'elim') { pay = [120, 90, 70, 50, 40, 30][r.place - 1] || 30; if (r.place === 1) { s.wins++; if (r.mode === 'elim') s.elims++; } if (r.place <= 3) s.podiums++; }
  if (r.mode === 'trial') pay = r.record ? 80 : 30;
  if (r.mode === 'stunt') { const m = medalFor(r.score); pay = { Oro: 150, Plata: 100, Bronce: 60 }[m] || 25; if (m === 'Oro') s.golds++; }
  pay += Math.min(80, Math.round((r.score || 0) / 1000)); if (r.scale !== undefined) pay = Math.round(pay * r.scale); // pista propia corta: paga en proporción a lo corrido
  p.credits += pay;
  return { credits: pay, ach: award(p) };
}
/** Cierra un campeonato: premio completo al ganar, parcial en podio, y vehículo secreto si toca. */
export function addCup(p, cup, place) {
  const first = p.cups[cup.id] !== 1, pay = place === 1 ? cup.prize : place <= 3 ? Math.round(cup.prize * .4) : 0;
  p.cups[cup.id] = Math.min(p.cups[cup.id] || 9, place); p.credits += pay; if (place === 1 && first) p.stats.cups++;
  let car = null; if (place === 1 && cup.car && !p.cars.includes(cup.car)) { p.cars.push(cup.car); car = cup.car; }
  return { credits: pay, car, ach: award(p) };
}
/** Tabla de una copa: puntos por nombre, de mayor a menor. */
export function tally(points, standings) { standings.forEach((q, i) => { const n = q.r.name; points[n] = (points[n] || 0) + (POINTS[i] || 0); }); return Object.entries(points).sort((a, b) => b[1] - a[1] || (a[0] === 'TÚ' ? -1 : 1)); }
