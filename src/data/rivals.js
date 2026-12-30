// Rivales con carácter. `k` ajusta decisiones concretas del piloto automático; no son trampas de velocidad.
export const PERSONAS = {
  agresivo: { label: 'Agresivo', text: 'Usa poderes sin parar y busca el choque', k: { react: .45, ram: 1, hold: 0, turbo: 0, stunt: .3, straight: 0 } },
  estratega: { label: 'Estratega', text: 'Guarda todo para la última vuelta', k: { react: 1, ram: 0, hold: 1, turbo: .25, stunt: .2, straight: 0 } },
  velocista: { label: 'Velocista', text: 'Vive para las rectas', k: { react: 1, ram: 0, hold: 0, turbo: -.35, stunt: 0, straight: .035 } },
  acrobata: { label: 'Acróbata', text: 'Rampas, anillos y atajos', k: { react: 1, ram: 0, hold: 0, turbo: 0, stunt: 1, straight: 0 } },
  vengativo: { label: 'Vengativo', text: 'Si lo golpeas, va por ti', k: { react: .8, ram: .3, hold: 0, turbo: 0, stunt: .3, straight: 0 } },
};
export const PILOTS = [
  { name: 'Kael', persona: 'agresivo' }, { name: 'Yurupary', persona: 'agresivo' },
  { name: 'Vega', persona: 'estratega' }, { name: 'Iris', persona: 'estratega' },
  { name: 'Tornillo', persona: 'velocista' }, { name: 'Doble Cero', persona: 'velocista' },
  { name: 'Marimba', persona: 'acrobata' }, { name: 'Nyx-9', persona: 'vengativo' },
];
/** Frases cortas de radio según lo que acaba de pasar. */
export const RADIO = {
  hitYou: { agresivo: ['¡Quítate!', 'Eso fue por diversión.'], estratega: ['Calculado.'], velocista: ['Estorbabas.'], acrobata: ['¡Y sin manos!'], vengativo: ['Estamos a mano.', 'Te lo debía.'] },
  gotHit: { agresivo: ['¡Ahora sí me enojé!'], estratega: ['Previsto. Casi.'], velocista: ['¡Mi pintura!'], acrobata: ['¡Eso no estaba en la coreografía!'], vengativo: ['Te anoté.', 'No se me olvida.'] },
  passYou: { agresivo: ['¡Fuera de mi carril!'], estratega: ['Justo a tiempo.'], velocista: ['Las rectas son mías.'], acrobata: ['¡Con permiso, artista pasando!'], vengativo: ['Uno a uno.'] },
  moment: { agresivo: ['¡ARDE TODO!'], estratega: ['Ahora.'], velocista: ['¡Pie a fondo!'], acrobata: ['¡El gran final!'], vengativo: ['¿Me recuerdas?'] },
};
