# Arturo Prat v2 — capturas de verificación en el juego

Capturas tomadas en Chromium headless (ANGLE D3D11 sobre GPU) contra
`http://127.0.0.1:5173/?debug=1`, jugando **Iquique · Chile** por la UI real.

| Archivo | Qué muestra |
| --- | --- |
| `01_cinematica_prat_esmeralda.jpg` | Cinemática introductoria: Prat (modelo reconstruido, pose de saludo) en el puente de la Esmeralda. |
| `02_abordaje_buque_al_costado.jpg` | Estado de juego a 38 m del Huáscar: el HUD ofrece «¡BUQUE ENEMIGO AL COSTADO! PULSA [E] AL ABORDAJE». |
| `03_cinematica_espolonazo.jpg` | Cinemática de espolonazo/abordaje disparada al pulsar `E` (cámara del juego, sin intervención). |
| `04_prat_en_cubierta_huascar_camara_qa.jpg` | Prat sobre la cubierta del Huáscar tras el abordaje. La cámara es una **cámara de inspección de QA** (override temporal de la cámara, restaurado después); el resto es el juego real. |

## Cómo se probó

- El juego sirvió el GLB nuevo: `models/arturo_prat.glb`, HTTP 200, 1 426 364 bytes.
- Sin errores de página ni de consola; ~60 fps.
- Estado inicial de Prat: hijo del modelo de la Esmeralda, posición local `(2.2, 2.75, 10.5)`, 7 mallas skinned, 7 404 triángulos, clips `Idle/Run/Salute/Walk`, clip activo `Idle`.
- Tras pulsar `E` (tecla real): Prat pasa a ser hijo del modelo del Huáscar, posición local `(2.16, 1.90, 10.5)` sobre la cubierta (intersección por raycast), clip `Run` durante la cinemática y `Idle` al terminar.
- El abordaje se probó colocando la Esmeralda a 38 m del Huáscar mediante un fixture de QA (hook inyectado solo en la respuesta de red del navegador de pruebas), porque acercarse de frente a toda máquina hace que la Esmeralda se hunda en pocos segundos por el balance existente del combate. No se modificó ningún archivo del juego para el fixture.
- Script de la prueba: `%TEMP%\opencode\prat-recon\qa-game\play3.py` (Playwright).
