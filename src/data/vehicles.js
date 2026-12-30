// Los cinco vehículos. Las cifras alimentan la física; `bars` es lo que muestra el menú (1-10).
export const VEHICLES = [
  { id: 'phantom', name: 'NEON PHANTOM', tag: 'Equilibrio y velocidad limpia', color: '#2f7bff', paint: '#1648ff', accent: '#9fb4d8', glow: '#1f8dff', thrust: '#5fb8ff',
    top: 86, accel: 30, handling: 1.05, drift: 1.0, mass: 1.0, ability: 'ghost', abilityName: 'Dimensión espectral', abilityText: 'Atraviesas todo. Cada rival que cruzas te entrega su energía.', bars: [8, 7, 8, 5], wheelR: [.37, .39] },
  { id: 'rex', name: 'INFERNO REX', tag: 'Fuerza bruta, difícil de mover', color: '#ff5a1f', paint: '#c41a08', accent: '#26201f', glow: '#ff4a0c', thrust: '#ff8a2a',
    top: 88, accel: 26, handling: .94, drift: .92, mass: 1.6, ability: 'inferno', abilityName: 'Meteoro viviente', abilityText: 'Eres imparable: embistes todo y dejas la pista en llamas.', bars: [9, 5, 5, 10], wheelR: [.50, .54] },
  { id: 'viper', name: 'CYBER VIPER', tag: 'La reina del derrape', color: '#3dff5a', paint: '#0a8a3c', accent: '#aebf86', glow: '#35ff4d', thrust: '#8dff7a',
    top: 84, accel: 32, handling: 1.14, drift: 1.25, mass: .9, ability: 'emp', abilityName: 'Mordida eléctrica', abilityText: 'Apagas a los de adelante y tu derrape carga casi el triple.', bars: [6, 8, 10, 4], wheelR: [.36, .39] },
  { id: 'storm', name: 'STORM BREAKER', tag: 'Aceleración de relámpago', color: '#a05cff', paint: '#b9bccb', accent: '#4a1c96', glow: '#8a3dff', thrust: '#c79bff',
    top: 85, accel: 36, handling: 1.02, drift: 1.05, mass: 1.1, ability: 'tempest', abilityName: 'Ojo de la tormenta', abilityText: 'Un rayo por segundo cae sobre quien vaya delante.', bars: [7, 10, 7, 6], wheelR: [.39, .42] },
  { id: 'quantum', name: 'QUANTUM ZERO', tag: 'Experimental y vertiginoso', color: '#19f0dc', paint: '#eaf1f6', accent: '#0b8f94', glow: '#16f5e0', thrust: '#a8fff6',
    top: 90, accel: 29, handling: 1.0, drift: .98, mass: .75, ability: 'leap', abilityName: 'Paradoja', abilityText: 'Saltas 110 metros y dejas una réplica que engaña a los rivales.', bars: [10, 6, 7, 2], wheelR: [.37, .40] },
  { id: 'jagua', name: 'AURUM JAGUA', tag: 'Leyenda dorada de la selva', color: '#ffc23d', paint: '#d98a12', accent: '#1a1410', glow: '#12ffa0', thrust: '#8dffcf', secret: true,
    top: 87, accel: 32, handling: 1.08, drift: 1.1, mass: 1.1, ability: 'pounce', abilityName: 'Salto del jaguar', abilityText: 'Un salto enorme. Al caer, la onda manda a volar a los cercanos.', bars: [8, 8, 9, 7], wheelR: [.40, .43] },
];
export const vehicleById = (id) => VEHICLES.find((v) => v.id === id);
