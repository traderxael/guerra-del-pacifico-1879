# Vertical Slice — Guerra del Pacífico (Fase 0 + Fase 1 núcleo)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans or subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Un slice vertical jugable: motor FPS en three.js + 1 misión histórica (Arica) + HUD, corriendo en el navegador.

**Architecture:** Vite + TypeScript + three.js. Sistemas desacoplados (engine, weapons, ai, missions, ui, state). Estado de juego puro (testeable) separado del render. Modelos procedurales placeholder (cajas/cápsulas) para el slice; assets reales llegan en fases posteriores.

**Tech Stack:** three.js, Vite, TypeScript, vitest (tests de lógica pura), Howler (audio, después).

**Spec:** `docs/design.md`

## Global Constraints
- Solo navegador (WebGL), escritorio (pointer lock).
- TypeScript estricto (`strict: true`), sin `any` innecesario.
- Estilo visual low/mid-poly unificado (placeholder procedural en el slice).
- Idioma UI: español.
- 60 fps objetivo en gama media.

## Review Focus
- Pointer lock no se activa / el ratón no controla la cámara → el jugador no puede apuntar.
- El jugador atraviesa el terreno o se cae → colisión rota.
- Disparar no registra hits → la misión es injugable.
- La IA no reacciona / no dispara → sin desafío.
- La misión no se completa ni se pierde → bucle roto.
- Regeneración de vida / munición infinita por error → balance roto.

---

### Task 1: Scaffold del proyecto (Vite + TS + three.js)

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.ts`

- [ ] Step 1: Crear `package.json` con deps: `three`, dev: `vite`, `typescript`, `vitest`, `@types/three`. Scripts: `dev`, `build`, `test`.
- [ ] Step 2: Crear `tsconfig.json` (strict, moduleResolution bundler, target ES2022).
- [ ] Step 3: Crear `vite.config.ts` y `index.html` (canvas a pantalla completa).
- [ ] Step 4: `src/main.ts`: renderer WebGL, escena, cámara, luz, un cubo de prueba, loop con `requestAnimationFrame`.
- [ ] Step 5: `npm install` y `npm run dev` → verificar página carga, cubo visible, sin errores de consola.
- [ ] Step 6: Commit.

### Task 2: GameState puro (lógica testeable)

**Files:**
- Create: `src/state/GameState.ts`, `src/state/GameState.test.ts`

**Interfaces:**
- Produces: `class GameState { health, maxHealth, ammo, magSize, reserveAmmo, takeDamage(n), heal(n), fire(): boolean, reload(): boolean, isDead(), missionComplete }`

- [ ] Step 1: Escribir test fallido: `takeDamage` resta vida, `fire` consume munición y devuelve false si ammo 0, `reload` recarga desde reserve, `isDead` true en 0.
- [ ] Step 2: `npm test` → falla (no definido).
- [ ] Step 3: Implementar `GameState.ts`.
- [ ] Step 4: `npm test` → pasa.
- [ ] Step 5: Commit.

### Task 3: Input + FPSController

**Files:**
- Create: `src/core/Input.ts`, `src/engine/FPSController.ts`

**Interfaces:**
- Consumes: `GameState`.
- Produces: `class Input` (pointer lock, teclas, mouse delta), `class FPSController { constructor(camera, domElement); update(dt); position; }`

- [ ] Step 1: `Input.ts`: pointer lock al click, teclado (WASD, Shift sprint, C agachar), delta del ratón.
- [ ] Step 2: `FPSController.ts`: mover cámara según input, gravedad simple, colisión con el suelo (y=altura ojos), sprint/agachar.
- [ ] Step 3: Conectar en `main.ts`. Verificar: andar/disparar el ratón por la escena de prueba, sin atravesar el suelo.
- [ ] Step 4: Commit.

### Task 4: Mundo (desierto de Atacama)

**Files:**
- Create: `src/engine/World.ts`

**Interfaces:**
- Produces: `class World { constructor(scene); ground; }` — terreno procedural (plano con displacement por ruido), cielo, luz solar, niebla.

- [ ] Step 1: Terreno (PlaneGeometry grande + vértices desplazados por ruido simple), material arena.
- [ ] Step 2: Cielo (color/hemisphere light), sol (DirectionalLight con sombras), niebla leve.
- [ ] Step 3: Verificar visualmente: deserto visible, iluminación correcta, el jugador camina sobre el terreno.
- [ ] Step 4: Commit.

### Task 5: WeaponSystem (disparo)

**Files:**
- Create: `src/weapons/WeaponSystem.ts`, `src/weapons/RifleModel.ts`

**Interfaces:**
- Consumes: `GameState`, `Input`, `Scene`.
- Produces: `class WeaponSystem { constructor(camera, scene, gameState, input); update(dt); fire(); reload(); }`

- [ ] Step 1: Rifle viewmodel placeholder (caja larga adherida a la cámara).
- [ ] Step 2: Disparo por raycast desde cámara; muzzle flash (sprite/luz breve); retroceso; consumir munición vía `GameState.fire()`.
- [ ] Step 3: Recarga con R vía `GameState.reload()`.
- [ ] Step 4: Verificar: click dispara, raycast registra, munición baja, recarga funciona.
- [ ] Step 5: Commit.

### Task 6: Soldier AI (enemigo placeholder)

**Files:**
- Create: `src/ai/Soldier.ts`, `src/ai/SoldierModel.ts`

**Interfaces:**
- Consumes: `Scene`, acceso al jugador.
- Produces: `class Soldier { mesh; state; update(dt, playerPos); takeDamage(n); isDead() }` — máquina de estados: idle → chase → attack → dead.

- [ ] Step 1: `SoldierModel.ts`: malla procedural (cápsula + esfera cabeza), color por bando.
- [ ] Step 2: `Soldier.ts`: IA simple — se mueve hacia el jugador a distancia, dispara cada X seg (raycast al jugador, resta vida a `GameState`), toma cobertura básica, muere al recibir daño.
- [ ] Step 3: Spawnear 3 soldados en la escena de prueba. Verificar: se acercan, disparan, mueren.
- [ ] Step 4: Commit.

### Task 7: MissionBase + MissionArica

**Files:**
- Create: `src/missions/MissionBase.ts`, `src/missions/MissionArica.ts`

**Interfaces:**
- Consumes: `World`, `Soldier`, `GameState`, `HUD`.
- Produces: `abstract class MissionBase { start(); update(dt); objectives; isComplete(); isFailed() }`, `class MissionArica extends MissionBase`.

- [ ] Step 1: `MissionBase`: estructura de objetivos, spawn de entidades, condiciones victoria/derrota, callbacks.
- [ ] Step 2: `MissionArica`: objetivo "Defiende el Morro de Arica" — defender un punto contra oleadas chilenas; victoria al repeler N oleadas; derrota si el jugador muere. Narración histórica al inicio (texto: 7 jun 1880, Bolognesi).
- [ ] Step 3: Verificar: la misión inicia, las oleadas aparecen, se puede ganar y perder.
- [ ] Step 4: Commit.

### Task 8: HUD + Overlay (briefing/resultados)

**Files:**
- Create: `src/ui/HUD.ts`, `src/ui/Overlay.ts`

**Interfaces:**
- Consumes: `GameState`, misión.
- Produces: `class HUD { update(); }` (vida, munición, objetivo, fecha/lugar/bando), `class Overlay { showBriefing(mission); showResult(win); }`.

- [ ] Step 1: HUD HTML/CSS sobre el canvas: barra de vida, contador de munición, objetivo actual, cabecera histórica (fecha, lugar, bando).
- [ ] Step 2: Overlay: pantalla de briefing antes de la misión (texto histórico), pantalla de resultado (victoria/derrota + datos históricos).
- [ ] Step 3: Conectar con GameState y misión. Verificar: HUD se actualiza en vivo, briefing/resultados aparecen.
- [ ] Step 4: Commit.

### Task 9: Integración + pulido del slice

**Files:**
- Modify: `src/main.ts`, `src/core/Game.ts` (crear si hace falta)

- [ ] Step 1: `Game.ts`: máquina de estados (menú → briefing → misión → resultados), enlazar todo.
- [ ] Step 2: Menú principal simple (título "Guerra del Pacífico", botón "Jugar" → Arica).
- [ ] Step 3: Prueba completa de extremo a extremo: menú → briefing → jugar Arica → ganar/perder → resultados. Sin errores de consola.
- [ ] Step 4: `npm run build` → compila sin errores.
- [ ] Step 5: Commit.

---

## Nota de verificación
El slice es visual/jugable: la verificación principal es `npm run dev` + prueba manual en navegador + `npm run build` limpio. Los tests unitarios (vitest) cubren la lógica pura (`GameState`). Renderizado/IA se validan manualmente (no hay headless GL estable en este entorno).

## Fuera de este slice (siguientes fases)
Modelos reales (Blender/CC0), cinemáticas, más misiones y bandos, combate naval, códice, audio, menú de campaña, guardado. Ver `docs/design.md` fases 2–4.