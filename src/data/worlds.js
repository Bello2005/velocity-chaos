// Trazado y reglas de cada mundo. Los puntos son [x, y, z, opciones]; una entrada {loop} inserta un rizo.
// Los elementos (rampas, vacíos, poderes...) se ubican solos según la curvatura: ver track/features.js.
export const WORLDS = [
  {
    id: 'tokyo', name: 'NEON TOKYO OVERDRIVE', short: 'Neon Tokyo', tag: 'Metrópolis bajo la lluvia', color: '#ff2f8e', color2: '#22e0ff', seed: 11, width: 12,
    points: [[0, 24, 230], [0, 24, 90], { loop: 38, shift: 30 }, [30, 24, -60], [32, 26, -210], [80, 32, -330], [190, 38, -380], [310, 38, -330], [345, 32, -205], [280, 28, -80], [310, 24, 40], [430, 24, 85],
      [520, 30, 180], [500, 38, 310], [390, 44, 400], [250, 38, 385], [150, 30, 425], [50, 25, 430], [2, 24, 350]],
    gaps: 2, gapLen: 34, open: 0, tunnels: 2, obstacles: { crate: 5, slider: 3, laser: 2 }, portals: 1, chaos: 'APAGÓN TOTAL', chaosText: 'La ciudad entra en sobrecarga',
  },
  {
    id: 'volcano', name: 'VOLCANIC APOCALYPSE', short: 'Volcanic', tag: 'Puentes sobre ríos de lava', color: '#ff5a1f', color2: '#ffc23d', seed: 23, width: 12.5,
    points: [[0, 16, 180], [0, 16, 40], [-4, 20, -100], [-50, 28, -225], [-160, 40, -290], [-285, 50, -255], [-345, 54, -140], [-300, 48, -25], [-205, 38, 45], [-190, 30, 150], [-275, 26, 235], [-365, 26, 330],
      [-320, 22, 450], [-190, 18, 475], [-70, 16, 410], [-5, 16, 300]],
    gaps: 2, gapLen: 38, open: .10, tunnels: 1, obstacles: { crate: 5, meteor: 5, slider: 2 }, portals: 1, chaos: 'ERUPCIÓN FINAL', chaosText: 'El volcán despierta: ¡cuidado arriba!',
  },
  {
    id: 'sky', name: 'SKYBOUND PARADISE', short: 'Skybound', tag: 'Islas flotantes y saltos enormes', color: '#19b7ff', color2: '#ffd76a', seed: 37, width: 12.5,
    points: [[0, 60, 200], [0, 60, 50], [12, 70, -110], [95, 86, -220], [225, 92, -240], [320, 82, -145], [315, 68, -15], [390, 62, 95], [530, 72, 115], [615, 86, 225], [550, 92, 360], [405, 82, 390], [285, 68, 345],
      [165, 60, 415], [52, 58, 410], [0, 60, 320]],
    gaps: 3, gapLen: 50, open: .32, tunnels: 0, obstacles: { crate: 4, slider: 3 }, portals: 2, chaos: 'TORMENTA DORADA', chaosText: 'El cielo se parte en dos',
  },
  {
    id: 'jungle', name: 'CYBER JUNGLE', short: 'Cyber Jungle', tag: 'Selva bioluminiscente del Pacífico', color: '#19e68c', color2: '#c86bff', seed: 41, width: 11.5,
    points: [[0, 12, 230], [0, 12, 90], [-22, 15, -40], [-110, 21, -115], [-215, 25, -85], [-315, 21, -145], [-315, 17, -270], [-190, 15, -345], [-40, 23, -325], [90, 33, -365], [225, 37, -310], [255, 29, -175],
      [190, 19, -70], [205, 13, 50], [290, 12, 150], [255, 12, 290], [130, 12, 365], [22, 12, 335]],
    gaps: 2, gapLen: 34, open: .08, tunnels: 3, obstacles: { crate: 7, slider: 3 }, portals: 2, chaos: 'FLORACIÓN SALVAJE', chaosText: 'La selva despierta y brilla entera',
  },
  {
    id: 'void', name: 'QUANTUM VOID', short: 'Quantum Void', tag: 'Donde la gravedad es una sugerencia', color: '#b04dff', color2: '#34f5e4', seed: 59, width: 12.5,
    points: [[0, 0, 270], [0, 0, 120], { loop: 46, shift: 32 }, [32, 0, -40], [36, 4, -190], [80, 20, -310], [200, 46, -370], [330, 58, -310], [372, 46, -180], [372, 34, -60, { roll: 0 }], [372, 26, 70, { roll: .5 }], [365, 14, 190, { roll: 1 }], [300, 0, 300], [270, -16, 420],
      [170, -20, 500], [50, -8, 480], [0, 0, 390]],
    gaps: 3, gapLen: 42, open: .22, tunnels: 0, obstacles: { crate: 5, laser: 3, slider: 2 }, portals: 2, chaos: 'COLAPSO DIMENSIONAL', chaosText: 'La realidad se pliega sobre la pista',
  },
];
/** Pistas del jugador ya listas para correr; las llena main.js. */
export const CUSTOM = [];
export const worldById = (id) => WORLDS.find((w) => w.id === id) || CUSTOM.find((w) => w.id === id);
