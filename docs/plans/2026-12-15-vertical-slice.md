# Vertical Slice — Guerra del Pacífico (Fase 0 + Fase 1 núcleo)

> **Estado real (16 dic 2026):** **Completado y superado.** Las 9 tareas del vertical slice están implementadas en `main` mediante la arquitectura modular actual (`src/core/Engine.ts`, `src/land/PlayerController.ts`, `src/land/MorroTerrain.ts`, `src/land/LandCombatSystem.ts`, `src/land/SquadAI.ts`, `src/land/AricaMissionFlow.ts`, `src/land/LandScene.ts`, `src/ui/HudController.ts`, `src/ui/MenuSystem.ts`, `src/main.ts` y `tests/*.test.ts`), además de haberse sumado combates navales (Iquique y Angamos), modelos GLB, cinemáticas y línea de tiempo de campaña. El siguiente plan activo es `docs/plans/2026-12-16-fase-2-nucleo-campana.md`.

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

- [x] Step 1: Crear `package.json` con deps: `three`, dev: `vite`, `typescript`, `vitest`, `@types/three`. Scripts: `dev`, `build`, `test`.
- [x] Step 2: Crear `tsconfig.json` (strict, moduleResolution bundler, target ES2022).
- [x] Step 3: Crear `vite.config.ts` y `index.html` (canvas a pantalla completa).
- [x] Step 4: `src/main.ts`: renderer WebGL, escena, cámara, luz, un cubo de prueba, loop con `requestAnimationFrame`.
- [x] Step 5: `npm install` y `npm run dev` → verificar página carga, cubo visible, sin errores de consola.
- [x] Step 6: Commit.

### Task 2: GameState puro (lógica testeable)

**Files:**
- Create: `src/state/GameState.ts`, `src/state/GameState.test.ts`

**Interfaces:**
- Produces: `class GameState { health, maxHealth, ammo, magSize, reserveAmmo, takeDamage(n), heal(n), fire(): boolean, reload(): boolean, isDead(), missionComplete }`

- [x] Step 1: Escribir test fallido: `takeDamage` resta vida, `fire` consume munición y devuelve false si ammo 0, `reload` recarga desde reserve, `isDead` true en 0.
- [x] Step 2: `npm test` → falla (no definido).
- [x] Step 3: Implementar `GameState.ts` (evolucionado a `PlayerController`, `gameplayBalance.ts` y `campaignData.ts` con tests en `tests/`).
- [x] Step 4: `npm test` → pasa.
- [x] Step 5: Commit.

### Task 3: Input + FPSController

**Files:**
- Create: `src/core/Input.ts`, `src/engine/FPSController.ts`

**Interfaces:**
- Consumes: `GameState`.
- Produces: `class Input` (pointer lock, teclas, mouse delta), `class FPSController { constructor(camera, domElement); update(dt); position; }`

- [x] Step 1: `Input.ts`: pointer lock al click, teclado (WASD, Shift sprint, C agachar), delta del ratón (integrado en `PlayerController.ts`).
- [x] Step 2: `FPSController.ts`: mover cámara según input, gravedad simple, colisión con el suelo (y=altura ojos), sprint/agachar (integrado en `PlayerController.ts`).
- [x] Step 3: Conectar en `main.ts`. Verificar: andar/disparar el ratón por la escena de prueba, sin atravesar el suelo.
- [x] Step 4: Commit.

### Task 4: Mundo (desierto de Atacama)

**Files:**
- Create: `src/engine/World.ts`

**Interfaces:**
- Produces: `class World { constructor(scene); ground; }` — terreno procedural (plano con displacement por ruido), cielo, luz solar, niebla.

- [x] Step 1: Terreno (PlaneGeometry grande + vértices desplazados por ruido simple) → reemplazado por `MorroTerrain.ts` y `src/land/arica/AricaHeightfield.ts`.
- [x] Step 2: Cielo (color/hemisphere light), sol (DirectionalLight con sombras), niebla leve (`SkyDome.ts` + camanchaca en `LandScene.ts`).
- [x] Step 3: Verificar visualmente: deserto visible, iluminación correcta, el jugador camina sobre el terreno.
- [x] Step 4: Commit.

### Task 5: WeaponSystem (disparo)

**Files:**
- Create: `src/weapons/WeaponSystem.ts`, `src/weapons/RifleModel.ts`

**Interfaces:**
- Consumes: `GameState`, `Input`, `Scene`.
- Produces: `class WeaponSystem { constructor(camera, scene, gameState, input); update(dt); fire(); reload(); }`

- [x] Step 1: Rifle viewmodel placeholder → reemplazado por modelos rigged Comblain M1871 / Chassepot M1866 en `PlayerController.ts`.
- [x] Step 2: Disparo por raycast/proyectil barrido (`LandCombatSystem.ts`), muzzle flash (`VfxSystem.ts`), retroceso, munición monotiro con atascos por pólvora.
- [x] Step 3: Recarga con R (`PlayerController.startReload()`).
- [x] Step 4: Verificar: click dispara, registra impactos (`tests/landVisibility.test.ts`), munición baja, recarga funciona.
- [x] Step 5: Commit.

### Task 6: Soldier AI (enemigo placeholder)

**Files:**
- Create: `src/ai/Soldier.ts`, `src/ai/SoldierModel.ts`

**Interfaces:**
- Consumes: `Scene`, acceso al jugador.
- Produces: `class Soldier { mesh; state; update(dt, playerPos); takeDamage(n); isDead() }` — máquina de estados: idle → chase → attack → dead.

- [x] Step 1: `SoldierModel.ts`: malla procedural → modelos rigged GLB (`soldier_chile.glb`, `soldier_peru.glb`).
- [x] Step 2: `Soldier.ts` → `SquadAI.ts` (`AISoldier` con órdenes, cobertura, desvío de obstáculos y animación por clips).
- [x] Step 3: Spawnear soldados aliados y enemigos en `LandScene.ts` (12 aliados + 14 enemigos).
- [x] Step 4: Commit.

### Task 7: MissionBase + MissionArica

**Files:**
- Create: `src/missions/MissionBase.ts`, `src/missions/MissionArica.ts`

**Interfaces:**
- Consumes: `World`, `Soldier`, `GameState`, `HUD`.
- Produces: `abstract class MissionBase { start(); update(dt); objectives; isComplete(); isFailed() }`, `class MissionArica extends MissionBase`.

- [x] Step 1: Estructura de objetivos, spawns y condiciones victoria/derrota (`AricaMissionFlow.ts` + `LandScene.ts`).
- [x] Step 2: Misión de Arica (7 jun 1880) jugable por ambos bandos (Chile al asalto / Perú en defensa con Bolognesi), cinemática intro/final y polvorines.
- [x] Step 3: Verificar: la misión inicia, los fuertes se disputan/capturan, se puede ganar y perder (`tests/aricaMissionFlow.test.ts`).
- [x] Step 4: Commit.

### Task 8: HUD + Overlay (briefing/resultados)

**Files:**
- Create: `src/ui/HUD.ts`, `src/ui/Overlay.ts`

**Interfaces:**
- Consumes: `GameState`, misión.
- Produces: `class HUD { update(); }` (vida, munición, objetivo, fecha/lugar/bando), `class Overlay { showBriefing(mission); showResult(win); }`.

- [x] Step 1: HUD HTML/CSS sobre el canvas (`HudController.ts` + `MinimapController.ts` + `main.css`): integridad, estamina, munición/recarga, objetivo, brújula deslizante y marcador 3D.
- [x] Step 2: Overlay (`MenuSystem.ts` + `CinematicDirector.ts`): briefing/despliegue, dossier histórico, pantalla de resultados.
- [x] Step 3: Conectar con estado de escena y misión. Verificar: HUD se actualiza en vivo, briefing/resultados aparecen.
- [x] Step 4: Commit.

### Task 9: Integración + pulido del slice

**Files:**
- Modify: `src/main.ts`, `src/core/Game.ts` (crear si hace falta)

- [x] Step 1: Máquina de estados en `src/main.ts` (`loading` → `menu` → `ready` → `cutscene` → `playing` → `paused` → `victory`/`defeat`).
- [x] Step 2: Menú principal con selección de batalla, bando, campaña, dossier y galería de cinemáticas (`MenuSystem.ts`).
- [x] Step 3: Prueba de flujo y tests unitarios de ciclo de vida (`tests/gameplayLifecycle.test.ts`, `tests/playerSurvival.test.ts`).
- [x] Step 4: `npm run build` → compila sin errores.
- [x] Step 5: Commit.

---

## Nota de verificación
El slice es visual/jugable: la verificación principal es `npm run dev` + prueba manual en navegador + `npm run build` limpio. Los tests unitarios (vitest) cubren la lógica pura (`GameState`). Renderizado/IA se validan manualmente (no hay headless GL estable en este entorno).

## Fuera de este slice (siguientes fases)
Modelos reales (Blender/CC0), cinemáticas, más misiones y bandos, combate naval, códice, audio, menú de campaña, guardado. Ver `docs/design.md` fases 2–4.