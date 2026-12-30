# Velocity Chaos: Beyond Speed

Carreras arcade 3D en el navegador: 5 vehículos (y uno secreto), 5 mundos, 10 poderes,
8 eventos aleatorios, 4 modos, 5 copas y editor de pistas. Three.js + WebGL 2, modelos
generados con Blender (Python) y sonido sintetizado con Web Audio. Sin compilación ni dependencias en línea.

## Ejecutar

    npm start          # abre http://localhost:5173   (Node 20 o superior)

No funciona abriendo `index.html` con doble clic: los módulos ES necesitan un servidor.

## Controles

La física y la dificultad no cambian con la personalización: todo lo del garaje es visual.

| Acción | Teclado | Mando |
|---|---|---|
| Acelerar / frenar | W S o flechas | Gatillos |
| Girar | A D o flechas | Palanca izquierda |
| Derrape; acrobacia en el aire | Espacio | A |
| Turbo | Shift | B |
| Poder / Chaos Moment | E / Q | X / Y |
| Transformar: antigravedad en el suelo, alas en el aire | F | Cruceta arriba |
| Giro de 360° en el aire | S + Espacio | Gatillo izq. + A |
| Cámara / recuperar / pausa | C / R / Esc | Select / sin asignar / Start |

Todas las teclas se cambian en **Controles**, en el menú o en la pausa: toca una y pulsa la nueva. Cada acción acepta dos. Si la tecla
ya estaba ocupada, se intercambian. Esc siempre pausa; Ctrl, Alt, Tab y F1 a F12 no se pueden usar porque son atajos del navegador.
Los botones del mando son fijos.

En pantallas táctiles salen botones y se acelera solo.

### Dos jugadores en la misma pantalla (solo computador)

| Acción | Jugador 1 | Jugador 2 |
|---|---|---|
| Conducir | W A S D | Flechas |
| Derrape y acrobacia / turbo | Espacio / Shift izquierdo | K / L |
| Poder / Chaos Moment / transformar | E / Q / F | O / I / P |
| Cámara / recuperar | C / R | U / J |

Cada jugador tiene sus propias teclas en Controles (por ejemplo, el teclado numérico para el 2). Con un mando, lo usa el jugador 2. Con dos, uno para cada quien. Algunos teclados no registran muchas teclas a la vez:
si una se "traga", conecta un mando.

## Sistemas

- **Chaos Moment:** 5,5 s con habilidad única por carro, música, cámara y escenario propios.
- **Eventos:** tormenta, gravedad cero, meteoritos, impulso, drones, portales, eclipse y coloso. Siempre avisan 3 s antes.
  La misma semilla repite los mismos eventos (Elige el circuito y Ajustes).
- **Combos:** encadenar maniobras sube hasta x8; repetir la misma da cada vez menos.
- **Pista cambiante:** puente móvil, rodillos giratorios y tramos que se derrumban; siempre queda un carril libre.
- **Rivales:** agresivo, estratega, velocista, acróbata y vengativo (`src/data/rivals.js`).
- **Modos:** carrera, contrarreloj con fantasma, eliminación y acrobacias; además 5 copas de 4 carreras.
- **Dos jugadores:** Carrera o Eliminación, arriba y abajo o lado a lado, con cuatro rivales. Cada quien tiene su cámara, HUD y motor.
  No suma créditos ni récords.
- **Repeticiones:** botón "Ver repetición" al terminar cualquier carrera. Línea de tiempo con los momentos importantes marcados,
  velocidad de 1/4 a 2x, cuatro cámaras, cambio de carro y "Mejores momentos", que salta de uno a otro. Teclas: Espacio, flechas
  (5 s), A D (carro), C (cámara) y Esc. "Guardar repetición" la deja en **Repeticiones** (menú principal), hasta 40: ahí se ven, renombran, descargan como
  archivo `.json` y se abren las de otra persona. Una pista propia viaja dentro del archivo.
- **Editor de pistas:** "Crear pista" en el menú o "Mis pistas" al elegir circuito. Se dibuja el trazado de una pasada y luego se ajusta:
  mover, agregar y quitar puntos, altura, rizos, tirabuzones, ancho, mundo y 13 tipos de pieza. "Arreglar" corrige trazados imposibles
  y "Probar" lanza una vuelta sin rivales, marcas ni créditos. Las pistas sirven en todos los modos, menos las copas, y con dos jugadores.
  Se comparten con un código de texto. Máximo 30 pistas, 40 puntos y 80 piezas por pista. Las pistas cortas pagan menos créditos.
  Mouse: rueda acerca, botón derecho o fondo mueve la vista. Pantalla táctil: dos dedos. Teclas: Ctrl+Z, Ctrl+Y, Supr y Esc.
- **Guardado:** `localStorage` del navegador. Las repeticiones van en `IndexedDB`. Borrar los datos del sitio borra todo.

## Estructura

- `src/race/` simulación (física, IA, poderes, reglas), vista del carro y cámara. La simulación no toca el DOM.
- `src/track/` geometría de circuitos, colocación de rampas, portales y cajas, y su malla.
- `src/world/` los cinco mundos y el garaje. `src/fx/` partículas y efectos.
- `src/core/` render y posproceso, entrada, audio. `src/ui/` interfaz. `src/data/` datos de carros y mundos.
- `blender/build_cars.py` genera los cinco carros base; `blender/build_parts.py`, el secreto y las piezas (alas, rines, alerones).

La física trabaja en coordenadas de pista (avance, lateral, altura) en vez de usar un motor de cuerpos rígidos:
así los rizos y los tirabuzones son estables y las colisiones contra los bordes no se atraviesan.

`src/data/maker.js` convierte el dibujo en pista, valida, arregla y codifica, sin tocar el DOM; `src/ui/editor.js` es solo la pantalla.
Una pista propia usa el escenario de su mundo (`def.theme`). Cambiar el trazado borra su récord y su fantasma.

Una repetición guarda controles, no posiciones: `src/race/replay.js` vuelve a correr la carrera con la misma semilla y los mismos
pasos de tiempo. Por eso toda acción del jugador debe pasar por `act()` y la simulación no puede usar `Math.random` ni la hora.
Al abrir una guardada se corre completa antes y se compara el final (`src/data/tape.js`). Si cambia la física, o si el archivo viene de un
navegador con otra matemática, el juego avisa en vez de mostrar una carrera que no pasó. **Tocar la simulación invalida las grabaciones viejas.**

`src/data/keys.js` decide qué tecla hace qué. `src/core/store.js` guarda y descarga; en claude.ai usa el permiso `downloads` de la página.
En pantalla dividida la escena se dibuja dos veces en un mismo búfer y el resplandor se calcula una sola vez (`src/core/renderer.js`).

## Pruebas

    npm install                                # solo para las pruebas
    npm test                                   # simulación, eventos, progreso, repetición, archivos, teclas, dos jugadores y editor: 81 pruebas, sin navegador
    node tests/flow.mjs <carpeta> [pc|movil]   # recorrido completo en Chromium (requiere Playwright y npm start)
    node tests/modes.mjs <carpeta> garaje|modos|copa|duo|repeticion   # garaje, foto, modos y campeonato
    node tests/maker.mjs <carpeta> pc|h|v|mundos   # editor en computador, teléfono acostado y parado, y pistas propias en los 5 mundos
    node tests/extras.mjs <carpeta> teclas|cintas|marco|h|v   # teclas y repeticiones guardadas
    node tests/menu.mjs   # el menú cabe en 11 tamaños de pantalla
    node tests/scenes.mjs <carpeta> <mundo> <carro> moment,storm,beast   # captura escenas concretas
    node tests/browser.mjs <carpeta> <mundo|menu> 9,24 phantom alta

## Regenerar los vehículos

    python3.13 -m venv .venv && .venv/bin/pip install bpy
    .venv/bin/python blender/build_cars.py [phantom|rex|viper|storm|quantum] [--preview]
    .venv/bin/python blender/build_parts.py [--preview]
    npm run embed      # actualiza la copia de respaldo en JS

Los modelos ya vienen en `assets/cars/`; solo hace falta si cambias el diseño.

## Estado

Implementado: todo lo anterior, tres dificultades, cuatro cámaras, minimapa, récord de vuelta por circuito,
tres calidades con resolución dinámica, vuelta final que transforma cada mundo.

Pendiente: multijugador en línea, reasignar botones del mando.

Requiere prueba en equipo real: cuadros por segundo con tarjeta gráfica, mezcla de sonido, mandos y teléfonos físicos (también el editor con dedos),
y fluidez con pantalla dividida (dibuja la escena dos veces).
