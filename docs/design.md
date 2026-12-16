# Guerra del Pacífico (1879–1884) — Documento de Diseño

**Fecha:** 15 de diciembre de 2026 · **Estado:** Aprobado por el usuario
**Motor:** three.js (WebGL) · **Build:** Vite + TypeScript · **Cinemáticas:** Blender (EEVEE → MP4)

## 1. Intención
Juego de guerra jugable en el navegador que permite *experimentar* la Guerra del Pacífico (Chile vs. Perú-Bolivia) tal como ocurrió, desde el estallido hasta los tratados. Jugabilidad FPS estilo Call of Duty con fidelidad histórica: cada misión es un evento real con su fecha, comandantes y consecuencias.

## 2. Objetivo
- Campaña completa y cronológica: Antofagasta (feb 1879) → Tratado de Ancón (oct 1883) → tregua Bolivia (1884) → epílogo (1904, 1929).
- Jugable desde ambos bandos (Chile y Perú/Bolivia).
- FPS estilo CoD: controlador en primera persona, armas de época, IA, objetivos, checkpoints, HUD.
- Cinemáticas en Blender entre misiones.
- Códice histórico con datos reales.
- Fluido en navegador (~60 fps gama media), escritorio.

## 3. No-objetivos
Sin multijugador · sin gráficos AAA fotorrealistas (semi-realista low/mid-poly) · sin mundo abierto · sin violencia gratuita · no es estrategia.

## 4. Restricciones
Navegador (three.js + WebGL) · Node.js + Vite · Blender para cinemáticas y piezas clave · assets CC0 como base · precisión histórica verificada · idioma español.

## 5. Enfoque elegido
**Vite + three.js + TypeScript.** (Descartado: three.js estático sin build; framework de juego encima.)

## 6. Arquitectura (módulos)
- `core/` bucle de juego, gestor de escenas, estados, guardado (localStorage).
- `engine/` controlador FPS, cámara, renderer, colisiones.
- `weapons/` armas de época (rifle, sable, cañones navales).
- `ai/` soldado enemigo, aliados, tripulación naval.
- `missions/` definición de misión (objetivos, spawns, triggers, bando).
- `naval/` combate naval en cubierta (Iquique, Angamos).
- `ui/` HUD, menú, mapa de campaña, selección de misión, códice.
- `audio/` SFX, ambiente, música.
- `cutscenes/` reproductor MP4 + transiciones.
- `assets/` GLTF, texturas, terrenos.

## 7. Campaña (~12–14 misiones + 4–6 cinemáticas)
**Acto I — El estallido (1879):** C0 antecedentes (video) · M1 Antofagasta (Chile, tutorial) · M2 Iquique naval (Chile/Perú) · M3 resistencia boliviana/Abaroa (Bolivia).
**Acto II — Tarapacá y Arica (1879–80):** M4 Angamos naval · M5 caída de Iquique (Chile) · M6 Arica/Bolognesi (Perú-Bolivia def o Chile ata).
**Acto III — Lima (1881):** M7 San Juan y Chorrillos · M8 Miraflores · M9 ocupación de Lima (Chile).
**Acto IV — Breña (1881–83):** M10 guerrilla/Cáceres (Perú) · M11 Huamachuco.
**Acto V — Tratados:** C1 Tratado de Ancón (video) · C2 Bolivia 1884/1904/1929 (video) · cinemática final.
Modo selección de misión para repetir batallas.

## 8. Pipeline de assets
Modelos híbridos (CC0 + Blender + procedural) · cinemáticas Blender EEVEE→MP4 · audio CC0/libre.

## 9. Jugabilidad
FPS pointer lock, sprint, ADS, recarga · estilo CoD accesible (vida regenerativa + checkpoints) · IA con cobertura/flanqueo · misiones navales en cubierta · códice histórico · narración antes/después.

## 10. Fases
- **Fase 0 (completada):** scaffold Vite+TS+three.js, escena básica, FPS moviéndose.
- **Fase 1 (completada):** slice vertical jugable (Arica 1P/3P, IA de escuadra, HUD) + expansión naval (Iquique y Angamos), modelos GLB y cinemáticas. Ver `docs/plans/2026-12-15-vertical-slice.md`.
- **Fase 2 (en curso — siguiente paso):** núcleo de campaña (desacoplar `LandMissionConfig`, checkpoints, segundo teatro terrestre, mapa de campaña interactivo y códice filtrable; ya están implementados 3 combates por ambos bandos, línea de tiempo de 10 capítulos con `localStorage`, dossier y minimapa). Plan activo: `docs/plans/2026-12-16-fase-2-nucleo-campana.md`.
- **Fase 3:** contenido completo (misiones restantes, cinemáticas, assets, audio).
- **Fase 4:** QA/publicación.

## 11. Pendientes de verificar (build)
Batalla/fecha de Abaroa · batallas menores de Tarapacá · armas/uniformes por bando · expediciones Breña/Letelier · Huamachuco · fechas 13 ene 1881 · términos textuales de tratados.

## 12. Decisiones
Vite+three.js+TypeScript · assets híbridos · cinemáticas Blender+in-engine · campaña cronológica bando alternado + selección · CoD accesible · solo un jugador · español · prioridad escritorio · fases con slice vertical primero.