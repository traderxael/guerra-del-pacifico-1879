# Fase 2 — Núcleo de Campaña (Guerra del Pacífico 1879–1884)

**Fecha:** 16 de diciembre de 2026 · **Spec:** `docs/design.md` · **Plan previo:** `docs/plans/2026-12-15-vertical-slice.md` (completado)

## Estado actual en `main`
Gran parte del armazón base ya existe en `main`:
- **3 batallas jugables por ambos bandos (Chile y Perú):** Combate Naval de Iquique (`iquique`), Combate Naval de Angamos (`angamos`) y Asalto/Defensa del Morro de Arica (`arica`).
- **Progresión y campaña (`src/data/campaignData.ts`):** 10 capítulos cronológicos (1878–1929) con persistencia en `localStorage` (`gp_campaign_progress_v1`), marcado de capítulos visitados y batallas completadas por bando.
- **UI y soporte táctico (`src/ui/`):** Menú principal, pantalla de despliegue (`ready`), dossier histórico (`src/data/historicalData.ts`), galería de cinemáticas, minimapa naval y carta topográfica de Arica (`MinimapController.ts`), ayuda al apuntar configurable y HUD terrestre con brújula deslizante y marcador 3D.
- **Interfaz de terreno desacoplada (`src/land/LandTerrain.ts`):** `PlayerController`, `SquadAI` y `LandCombatSystem` ya consumen la interfaz `LandTerrain`, lo que deja el camino preparado para nuevos teatros terrestres.

## Siguiente paso concreto: Hitos de Fase 2

### Hito 2.1 — Desacoplar la definición de misión terrestre (`LandMissionConfig`)
**Objetivo:** Sacar de `src/land/LandScene.ts` las constantes y reglas propias de Arica para que cualquier batalla terrestre reutilice `LandScene`, `PlayerController`, `SquadAI` y `LandCombatSystem`.
- [ ] Definir `LandMissionConfig` en `src/land/LandMissionConfig.ts`: fábrica de `LandTerrain`, puntos de aparición por bando, rutas de asalto, reglas de captura/defensa (adaptador de `AricaMissionFlow`), textos de HUD/cinemática y condiciones de victoria/derrota.
- [ ] Convertir `src/land/LandScene.ts` en un orquestador parametrizado por `LandMissionConfig` sin romper los tests de `AricaMissionFlow` ni el flujo actual de Arica.
- [ ] Añadir test unitario en `tests/` verificando transición de etapas y condiciones de fin sobre una `LandMissionConfig` mínima.

### Hito 2.2 — Checkpoints de misión y continuidad de campaña
**Objetivo:** Cumplir el bucle estilo CoD definido en `docs/design.md` (sección 9) y enlazar capítulos sin volver al menú principal tras cada batalla.
- [ ] Guardar checkpoint en memoria durante misiones terrestres al asegurar cada sector/etapa clave (restaurar posición segura, tickets ajustados y estado de sectores si el jugador agota tickets o reintenta desde último punto de control).
- [ ] Añadir botón «Continuar Campaña» en `MenuSystem.ts` que retome el siguiente capítulo pendiente en `CAMPAIGN_CHAPTERS` y permita avanzar directo del cierre de una batalla al siguiente capítulo narrativo o jugable.
- [ ] Cubrir guardado/restauración de checkpoint y cálculo de siguiente capítulo en `tests/campaignProgress.test.ts`.

### Hito 2.3 — Segundo teatro terrestre jugable (Tarapacá o Calama/Topáter)
**Objetivo:** Validar la arquitectura multipunto de Fase 2 con una segunda batalla terrestre fuera de Arica e incorporar la primera experiencia jugable ligada a Bolivia (o la victoria táctica peruana de Tarapacá).
- [ ] Verificar datos históricos pendientes en `docs/design.md` §11 contra `docs/INVESTIGACION_GUERRA_DEL_PACIFICO.md` (especialmente fecha/fuerzas de Calama–Topáter del 23-mar-1879 si se elige Bolivia, o Quebrada de Tarapacá del 27-nov-1879 con Cáceres y Eleuterio Ramírez).
- [ ] Implementar un segundo `LandTerrain` + `LandMissionConfig` (terreno de quebrada/río con coberturas naturales y ruta de flanqueo) y conectarlo en `campaignData.ts` (`playableBattle`) y `MenuSystem.ts`.
- [ ] Añadir tests de visibilidad/terreno y flujo de misión para el nuevo teatro.

### Hito 2.4 — Mapa de campaña interactivo y Códice histórico filtrable
**Objetivo:** Reemplazar la lista lineal actual de capítulos por un mapa geográfico interactivo del teatro del Pacífico (Antofagasta → Iquique → Pisagua/Tarapacá → Tacna/Arica → Lima → Sierra) y separar un Códice histórico consultable.
- [ ] Vista de mapa SVG/Canvas en `MenuSystem.ts` (o `src/ui/CampaignMapView.ts`) con nodos geográficos conectados a `CAMPAIGN_CHAPTERS`, estado por bando completado y resumen de progreso.
- [ ] Pantalla de Códice histórico en `src/ui/CodexView.ts` filtrable por categoría (armas de época, buques, comandantes, batallas y tratados) alimentada por `historicalData.ts` y `campaignData.ts` sin duplicar texto histórico.
- [ ] Verificar `npm test` y `npm run build` limpios al cerrar cada hito.
