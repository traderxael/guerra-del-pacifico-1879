# Guerra del Pacífico 1879–1880 — Simulador Histórico 3D

Videojuego histórico de combate táctico terrestre y naval en **Three.js + TypeScript**, con modelos 3D PBR, esqueletos y animaciones generados de forma reproducible en **Blender 5.3** (`.glb`), cinemáticas en tiempo real y audio procedural Web Audio API.

Inspirado en simuladores históricos del siglo XIX como *War of Rights*, *Holdfast: Nations at War* y *Total War: Fall of the Samurai*, recrea tres enfrentamientos emblemáticos de la **Guerra del Pacífico** jugables desde **Chile o Perú**:

1. **Combate Naval de Iquique (21 de mayo de 1879)** — *Corbeta Esmeralda* vs. *Monitor Blindado Huáscar*.
2. **Combate Naval de Angamos (8 de octubre de 1879)** — Cacería en alta mar: *Fragata Blindada Almirante Cochrane* + *Blanco Encalada* vs. *Monitor Blindado Huáscar*.
3. **Asalto y Toma del Morro de Arica (7 de junio de 1880)** — Combate de infantería en **1.ª y 3.ª persona** al alba entre la *camanchaca*.

---

## Jugar ahora

[![CI & GitHub Pages](https://github.com/traderxael/guerra-del-pacifico-1879/actions/workflows/ci.yml/badge.svg)](https://github.com/traderxael/guerra-del-pacifico-1879/actions/workflows/ci.yml)

**▶ [Jugar en el navegador](https://traderxael.github.io/guerra-del-pacifico-1879/)** — no requiere instalación.

---

## Capturas del Juego

| Menú Principal & Diorama Naval 3D | Cinemática de Apertura — Iquique 1879 |
|---|---|
| ![Menú Principal](docs/screenshots/01_menu_principal.png) | ![Cinemática Iquique](docs/screenshots/02_cinematica_iquique.png) |

| Combate Naval de Iquique (Océano GLSL + Andanadas) | Cinemática — Combate Naval de Angamos 1879 |
|---|---|
| ![Combate Naval de Iquique](docs/screenshots/03_combate_naval_iquique.png) | ![Cinemática Angamos](docs/screenshots/07_cinematica_angamos.png) |

| Combate Naval de Angamos (Cochrane + Blanco vs. Huáscar) | Cinemática del Alba — Morro de Arica 1880 |
|---|---|
| ![Combate Naval de Angamos](docs/screenshots/08_combate_naval_angamos.png) | ![Cinemática Morro de Arica](docs/screenshots/04_cinematica_arica.png) |

| Morro de Arica — 1.ª Persona (Manos 1P + Comblain) | Morro de Arica — 3.ª Persona (Escuadra y Bastiones) |
|---|---|
| ![Morro de Arica 1P](docs/screenshots/05_morro_arica_1p.png) | ![Morro de Arica 3P](docs/screenshots/06_morro_arica_3p.png) |

| Carta de Arica (7 de junio de 1880) | Arica desde la cima del Morro: bahía, ciudad y Azapa |
|---|---|
| ![Carta de Arica 1880](docs/screenshots/13_carta_arica_1880.png) | ![Arica desde el Morro](docs/screenshots/14_arica_desde_el_morro.png) |

---

## Características Principales

### Pipeline 3D Realista en Blender 5.3 (`assets/blender/`)
Todos los activos principales se modelan, texturizan (mapas PBR Albedo/Roughness/Metallic/Normal empaquetados) y animan mediante scripts headless en **Blender 5.3**:
- **`cochrane.glb`**: Fragata blindada chilena de casamata central (*Almirante Cochrane* / *Blanco Encalada*) con casco de hierro remachado y cinturón blindado, espolón, casamata con troneras y portas blindadas batientes, 6 cañones Armstrong de 250 lb (3 por banda), puente de mando blanco con rueda y telégrafo, doble chimenea ocre con coronas de latón, 3 mástiles con cofas de combate, velas aferradas, jarcias y obenques, bauprés, botes en pescantes, anclas y cadenas, nombre «COCHRANE» en latón en el espejo de popa, hélice de bronce y timón tras la hélice con marco de popa, y bandera chilena animada (`FlagWave`).
- **`huascar.glb`**: Monitor blindado de bajo francobordo con espolón de proa, **Torre Coles** giratoria independiente con dos cañones Armstrong de 300 lb y portas blindadas, torre de mando hexagonal, chimenea ocre con corona de latón, arboladura de bergantín con cofas blindadas, jarcias, obenques y velas aferradas, botes, anclas, cabrestante, barandillas, faroles de popa, hélice de bronce y timón tras la hélice con marco de popa, y bandera peruana animada (`FlagWave`).
- **`esmeralda.glb`**: Corbeta de madera con casco negro y forro de cobre, banda blanca de troneras con tapas abiertas y 12 cañones laterales (6 por banda), galería de popa y mascarón dorado, bauprés con botalón y martingala, 3 mástiles de bricbarca con velas desplegadas, jarcias y obenques, chimenea ocre, rueda de timón, bitácora, campana, botes en pescantes, anclas y cadenas, hélice de bronce y timón tras la hélice con marco de popa, y bandera chilena animada (`FlagWave`).
- **`soldier_chile.glb` y `soldier_peru.glb`**: Soldados con uniformes históricos de campaña de 1879–1880, esqueleto de 21 huesos (`Armature`) y **9 clips animados** (`Idle`, `Walk`, `Run`, `Aim`, `Fire`, `Reload`, `BayonetCharge`, `Death`, `Salute`).
- **`arturo_prat.glb`**: Arturo Prat, oficial naval chileno con esqueleto de 21 huesos y clips `Idle`, `Walk`, `Run` y `Salute`; aparece en primer plano durante la cinemática inicial de Iquique.
- **`rifle_comblain.glb` y `rifle_chassepot.glb`**: Viewmodels de 1.ª persona con brazos, puños y manos uniformados (`FP_Arm_*`, `FP_Hand_*`, hueso `Hand_R`), miras metálicas alineadas y 4 animaciones mecánicas (`Idle`, `Fire`, `Reload` con bloque descendente/cerrojo + cartucho de latón, `BayonetThrust`).
- **`cannon_parrott.glb` y `fort_props.glb`**: Cañón de fortaleza Parrott con retroceso animado (`FireRecoil`), parapetos de sacos de arena, gaviones (`Gabion_Cluster`), caballos de frisa (`Cheval_De_Frise`), revestimientos de trinchera (`Trench_Revetment`), cajones de munición, barriles de pólvora, polvorines minados y asta de bandera del Morro con pabellones intercambiables.

### Teatro Naval: Iquique y Angamos (1879)
- Océano del Pacífico en **GLSL (ondas Gerstner)** con cálculo sincronizado en CPU para flotación, cabeceo, rolido y **estelas espumosas de proa y popa** (`ShipWakeSystem`).
- **Iquique (21 de mayo)**: el *Huáscar* dispone de blindaje oblicuo, Torre Coles de 300 lb y espolón letal; la *Esmeralda* sufre calderas averiadas pero compensa con rápidas andanadas laterales y acción de abordaje (`E`) a corta distancia.
- **Angamos (8 de octubre)**: maniobra de cerco a dos puntas en alta mar con la *Almirante Cochrane* y su gemela IA *Blanco Encalada* contra el *Monitor Huáscar*, con ángulos de impacto de blindaje casamata y fuego cruzado.
- Daños por subsistemas: casco, inundación progresiva, calderas, timón, incendios y tripulación, control de daños (`R`), **minimapa náutico circular (`M`)** y **registro táctico de eventos**.

### Teatro Terrestre: Morro de Arica (1880)
- Reconstrucción cartográfica de Arica el 7 de junio de 1880 (escala territorial 1 u ≈ 18 m): **bahía y rada**, **isla del Alacrán**, la cresta del **Morro** (acantilado oeste, cara norte sobre la ciudad, meseta y ladera este en dos tramos), la **ciudad baja** de tejados rojos con la Catedral San Marcos, la Casa Bolognesi, la Aduana, el hospital, la estación, molinos de viento y el muelle; el **ferrocarril Tacna–Arica** con puente sobre el Lluta; el **valle de Azapa** con acequias, campos y árboles, y la pampa oriental con Cerro Sombrero.
- **Fuerte Ciudadela** (cerro Chuño) y **Fuerte del Este** (cerro Aniani) como objetivos exteriores, y **Batería del Morro** en la cima; el **reducto Morro Gordo**, la Batería Baja y los fuertes del norte (**San José, Santa Rosa, Dos de Mayo**) completan el paisaje histórico con guarnición. Los ataques se apoyan en obras de tierra, gaviones, sacos, caballos de frisa y minas en los accesos.
- En la rada, el blindado **Cochrane** y siluetas de la escuadra chilena frente al monitor peruano **Manco Cápac** (sin la *Esmeralda*, hundida en Iquique en mayo de 1879).
- Colisiones reales con mar, acantilados, edificios, muros y sacos; ascenso a pie por la ladera oriental entre la *camanchaca* del alba (05:30 AM), con rutas de aproximación para las columnas del 3.º y 4.º de Línea.
- **Carta de Arica** en el HUD (`M`): panel rectangular de época dibujado a partir del mismo relieve 3D, con costa, Morro achurado, trama urbana, ríos, ferrocarril, caminos, rosa de los vientos, escala y leyenda; los símbolos de fuertes, minas, tropas y jugador se actualizan en tiempo real.
- Cambio libre entre **1.ª persona** (brazos uniformados y alza metálica real con clic derecho) y **3.ª persona** (`V`).
- Fusiles monotiro históricos con recarga manual (`R`), nube densa y persistente de humo de pólvora negra, carga a la bayoneta (`F`), vendaje (`H`), uso de cañones Parrott y polvorines minados (`E`).
- **Escuadra IA** con órdenes tácticas en tiempo real (`1` Seguir, `2` Asaltar, `3` Mantener, `4` Carga a la bayoneta con toque de corneta), carta táctica (`M`) y parte de novedades en pantalla.

### Acción táctica asistida y progreso
- **Más margen para aprender en Arica**: 150 HP, daño recibido reducido y recuperación de 25 HP/s tras 3 s sin daño. Los vendajes recuperan 60 HP en 1,5 s; las armas enemigas y la recarga monotiro se mantienen.
- **Apuntado asistido opcional** en menú y pausa: ayuda suave únicamente con clic derecho y enemigos visibles; confirmación de impacto/baja y dirección del daño recibido. Compatible con 1.ª y 3.ª persona.
- **Objetivos guiados**: asegurar Ciudadela y Este en cualquier orden, avanzar por Morro Gordo y asaltar la cima. Columnas separadas, guarniciones por sector, órdenes Seguir/Mantener y reaparición avanzada en posiciones aseguradas y sin amenazas próximas.
- **Despliegue bajo control** en las tres batallas: la introducción termina en una tarjeta con objetivo y controles; no empieza el combate hasta pulsar «Entrar en combate». El primer clic terrestre activa el ratón sin disparar; si no se puede capturar, es posible apuntar arrastrando con clic derecho.
- **Victoria registrada por bando** en la campaña existente y reintento sin repetir la introducción. La galería y las derrotas no cuentan como victorias; se informa si el navegador bloquea el guardado.
- **Pruebas de lógica**: `npm test`; **build**: `npm run build`.

### Cinemáticas, Galería y Audio Procedural
- **6 secuencias cinemáticas 3D en tiempo real** (`CinematicDirector`) accesibles también desde la **Galería de Cinemáticas** del menú principal: aperturas de Iquique, Angamos y Arica (Chile y Perú) con subtítulos históricos y citas de Arturo Prat, Miguel Grau, Juan José Latorre, Pedro Lagos y Francisco Bolognesi; cámara lenta en espolonazos/abordajes; y epílogos con izamiento del pabellón ganador sobre el Morro.
- **Selector de calidad gráfica** (`Bajo` / `Medio` / `Alto`) con sombras, antialiasing y resolución oceánica adaptables en tiempo real.
- **Audio 100 % procedural (Web Audio API)**: disparos de fusil con eco costero, clics de recarga, estampidos de cañones de 300 lb, 250 lb y Parrott, explosiones de polvorines, impactos en madera vs. rebote en hierro, oleaje/viento y toques de corneta militar.

---

## Controles

### Combate Terrestre (Morro de Arica)
| Tecla / Ratón | Acción |
|---|---|
| `W A S D` | Moverse (`Shift` Sprint, `C` / `Ctrl` Agacharse, `Espacio` Saltar) |
| `Ratón` + `Clic Izq` | Apuntar y disparar fusil monotiro |
| `Clic Der` (mantener) | Apuntar por alza y mira metálica |
| `R` | Recargar cartucho único |
| `F` | Embestida / ataque con bayoneta |
| `H` | Aplicar vendaje de campaña |
| `V` | Alternar cámara **1.ª Persona ↔ 3.ª Persona** |
| `E` | Disparar cañón Parrott o detonar polvorín (Perú) |
| `1` `2` `3` `4` | Órdenes a la escuadra (Seguir, Asaltar, Mantener, ¡Bayoneta!) |
| `M` | Mostrar / ocultar minimapa táctico |
| `Esc` | Pausa / Menú |

### Combate Naval (Iquique y Angamos)
| Tecla / Ratón | Acción |
|---|---|
| `W / S` | Telégrafo de máquinas (Avante / Atrás) |
| `A / D` | Timón a Babor / Estribor |
| `Ratón` + `Rueda` | Orientar batería / Torre Coles y zoom (arrastre derecho para rotar cámara) |
| `Clic Izquierdo` | Disparar batería principal (Torre Coles o Andanada) |
| `Q` | Disparar piezas secundarias |
| `R` | Activar control de daños (bombas de achique y contraincendios) |
| `E` | Ordenar abordaje al contacto (*Esmeralda*) |
| `C` | Alternar vista táctica / cubierta |
| `M` | Mostrar / ocultar carta náutica táctica (minimapa) |

---

## Instalación y Desarrollo Local

### Requisitos
- **Node.js 20+** y **npm**
- *(Opcional, solo para regenerar los `.glb`)* **Blender 5.3**

### Ejecutar el juego
```bash
npm install
npm run dev
```
Abre `http://localhost:5173` en tu navegador.

### Compilar para producción
```bash
npm run build
```

### Regenerar los modelos 3D en Blender 5.3 (opcional)
Los archivos `.glb` compilados ya se incluyen en `public/models/`. Si deseas modificar la geometría, materiales PBR o animaciones en Blender:
```powershell
npm run assets:build
```

---

## Arquitectura del Proyecto

```text
├── assets/blender/          # Scripts Python headless para Blender 5.3 + QA visual
│   ├── common_pbr.py        # Generación procedural de texturas PBR y exportación GLB
│   ├── build_ships.py       # Huáscar, Corbeta Esmeralda y Blindado Almirante Cochrane
│   ├── ship_kit.py          # Kit procedural de jarcias, velas, armas y accesorios navales
│   ├── build_soldiers.py    # Soldados con Armature de 21 huesos y 9 animaciones
│   ├── build_arturo_prat.py # Arturo Prat con uniforme naval y clips Idle/Walk/Run/Salute
│   ├── build_weapons_props.py # Comblain/Chassepot (con manos 1P), Parrott y fortificaciones
│   └── verify_assets.py     # Auditoría automática y renders de QA
├── public/models/           # Activos 3D .glb listos para Three.js
├── src/
│   ├── core/                # Engine WebGL ACES, AssetManager, AudioEngine, VfxSystem
│   ├── cinematics/          # CinematicDirector (cámaras spline, slow-mo, subtítulos)
│   ├── naval/               # OceanShader GLSL, ShipController, ShipWake, NavalBallistics, NavalAI
│   ├── land/                # MorroTerrain, PlayerController 1P/3P, LandCombat, SquadAI
│   ├── data/                # Dossiers históricos (Iquique, Angamos, Arica) y desenlaces reales
│   └── ui/                  # MenuSystem, Galería de Cinemáticas, HudController y MinimapController
└── .github/workflows/ci.yml # Build automático y despliegue a GitHub Pages
```

---

## Licencia

Distribuido bajo la licencia **MIT**. Consulta el archivo [LICENSE](LICENSE) para más detalles.
