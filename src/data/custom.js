// Catálogo de personalización. Lo gratuito no lleva precio; el resto se compra con créditos ganados corriendo.
export const CATALOG = {
  paint: { label: 'Pintura', items: [['serie', 'De fábrica', 0, null], ['cobalto', 'Cobalto', 0, '#1238c8'], ['lava', 'Lava', 0, '#d81e10'], ['selva', 'Selva', 0, '#0b7a3c'], ['perla', 'Perla', 0, '#e9e6f2'], ['noche', 'Noche', 0, '#0b0b16'], ['mango', 'Mango', 150, '#ff8a00'], ['chicle', 'Chicle', 150, '#ff3d9a'], ['uva', 'Uva', 150, '#5a17c9'], ['turquesa', 'Turquesa', 150, '#00b7b0']] },
  finish: { label: 'Acabado', items: [['serie', 'Metalizado', 0], ['mate', 'Mate', 200], ['cromo', 'Cromo', 500], ['holo', 'Holográfico', 900]] },
  rim: { label: 'Rines', items: [['serie', 'De fábrica', 0], ['turbina', 'Turbina', 250], ['garra', 'Garra', 350], ['orbita', 'Órbita', 450]] },
  spoiler: { label: 'Alerón', items: [['serie', 'De fábrica', 0], ['doble', 'Doble hoja', 300], ['aletas', 'Aletas', 300], ['arco', 'Arco', 600]] },
  glow: { label: 'Neón', items: [['serie', 'De fábrica', 0, null], ['hielo', 'Hielo', 0, '#5ad8ff'], ['magenta', 'Magenta', 100, '#ff2fc0'], ['lima', 'Lima', 100, '#9dff1f'], ['oro', 'Oro', 100, '#ffb51f'], ['blanco', 'Blanco', 100, '#e8ecff']] },
  thrust: { label: 'Turbo', items: [['serie', 'De fábrica', 0, null], ['azul', 'Azul', 0, '#4aa8ff'], ['rosa', 'Rosa', 100, '#ff5fd2'], ['esmeralda', 'Esmeralda', 100, '#2dff9a'], ['violeta', 'Violeta', 100, '#a45cff'], ['solar', 'Solar', 100, '#ffd23f']] },
};
export const itemOf = (cat, id) => CATALOG[cat].items.find((i) => i[0] === id) || CATALOG[cat].items[0];

/** Devuelve el vehículo con la personalización encima. Solo cambia lo visual, nunca el rendimiento. */
export function applyCustom(v, c = {}) {
  const o = { ...v };
  for (const k of ['paint', 'glow', 'thrust']) { const hex = itemOf(k, c[k])[3]; if (hex) o[k] = hex; }
  for (const k of ['finish', 'rim', 'spoiler']) o[k] = itemOf(k, c[k])[0];
  return o;
}
/** Configuración visual propia y estable de cada rival, derivada de su nombre. */
export function rivalLook(name) { const h = [...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7), at = (k, d) => CATALOG[k].items[(h >>> d) % CATALOG[k].items.length][0]; return { rim: at('rim', 2), spoiler: at('spoiler', 5), finish: h % 3 === 0 ? 'mate' : 'serie' }; }
