import * as THREE from 'three';
import { CinematicDirector, CinematicSequence } from '../cinematics/CinematicDirector';
import { AssetManager } from '../core/AssetManager';
import { AudioEngine } from '../core/AudioEngine';
import { ActiveScene, Engine } from '../core/Engine';
import { VfxSystem } from '../core/VfxSystem';
import { HISTORICAL_OUTCOMES } from '../data/historicalData';
import { BattleStats, Faction, NavalHudState, QualityPreset } from '../types/game';
import { DifficultyPreset } from '../core/Difficulty';
import { NavalAI } from './NavalAI';
import { computeAssistWeight, computeLeadPoint } from './AimAssist';
import { NavalBallistics } from './NavalBallistics';
import { OceanSurface } from './OceanShader';
import {
  BLANCO_CFG,
  COCHRANE_CFG,
  ESMERALDA_CFG,
  HUASCAR_CFG,
  ShipController,
} from './ShipController';
import { ShipWakeSystem } from './ShipWake';

export interface NavalSceneCallbacks {
  onHudUpdate: (hud: NavalHudState) => void;
  onBattleEnd: (stats: BattleStats) => void;
}

// Orbit elevation of the third-person camera. Kept separate from the aim pitch
// so the reticle can point at the horizon without dragging the camera down.
const CAM_ORBIT_ELEVATION = 0.2;
const MAX_AIM_RANGE = 750;
// The turret must be within this of the aim point before a buffered shot fires.
const TURRET_ALIGN_RAD = 0.026;
// Half-angle tolerance of the Esmeralda's broadside around the beam normal.
const BROADSIDE_CONE_RAD = THREE.MathUtils.degToRad(35);

export class NavalScene implements ActiveScene {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;

  private readonly battle: 'iquique' | 'angamos';
  private ocean: OceanSurface;
  private wakes: ShipWakeSystem;
  private vfx: VfxSystem;
  private ballistics: NavalBallistics;
  private ai = new NavalAI();

  public readonly ships: ShipController[] = [];
  public readonly huascar: ShipController;
  public readonly primaryEnemyTarget: ShipController;
  public readonly playerShip: ShipController;
  public readonly enemyShip: ShipController;

  private playerFaction: Faction;
  private audio: AudioEngine;
  private cinematics: CinematicDirector;
  private callbacks: NavalSceneCallbacks;

  private keys = new Set<string>();
  // Yaw relative to the ship's heading, so the camera turns with the ship.
  private camYawRel = 0.55;
  // Aim elevation, independent from the orbit elevation so the reticle can
  // reach the horizon while the camera stays above the ship.
  private aimPitch = 0.06;
  private camDist = 94;
  private cameraMode: 'tactical' | 'bridge' = 'tactical';
  private pointerLocked = false;
  private aimingDown = false;
  private fireHeld = false;
  private mouseNDC = new THREE.Vector2(0, 0);
  private aimWorldPoint = new THREE.Vector3();
  private aimRaycaster = new THREE.Raycaster();
  private seaPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private aimHitPoint = new THREE.Vector3();
  private scratchDir = new THREE.Vector3();
  private scratchLook = new THREE.Vector3();
  private leadPoint = new THREE.Vector3();
  private assistScratch = new THREE.Vector3();
  private fireBufferTimer = 0;
  private aimRing: THREE.Mesh;
  private arcGroup = new THREE.Group();
  private arcMat: THREE.MeshBasicMaterial;
  private sunLight: THREE.DirectionalLight;

  private battleDuration = 0;
  private ended = false;
  private ramCinematicCooldown = 0;
  private boardingCooldown = 0;
  private statusBanner = '';
  private statusBannerTimer = 0;
  private eventFeed: string[] = [];
  public minimapVisible = true;
  private hitMarkerKind: 'hit' | 'ricochet' = 'hit';
  private hitMarkerSeq = 0;

  private disposables: { dispose(): void }[] = [];
  private listeners: [EventTarget, string, EventListenerOrEventListenerObject][] = [];

  constructor(
    engine: Engine,
    assets: AssetManager,
    audio: AudioEngine,
    cinematics: CinematicDirector,
    battle: 'iquique' | 'angamos',
    playerFaction: Faction,
    callbacks: NavalSceneCallbacks,
    preset: DifficultyPreset
  ) {
    this.battle = battle;
    this.playerFaction = playerFaction;
    this.audio = audio;
    this.cinematics = cinematics;
    this.callbacks = callbacks;

    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / Math.max(1, window.innerHeight), 0.5, 4000);
    const skyHex = battle === 'iquique' ? '#9cb4c9' : '#94aec4';
    this.scene.background = new THREE.Color(skyHex);
    this.scene.fog = new THREE.FogExp2(skyHex, 0.00072);
    this.scene.environment = engine.getEnvMap('iquique_morning');

    const hemi = new THREE.HemisphereLight(0xd7ecff, 0x264459, 0.88);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.85);
    this.sunLight.position.set(220, 145, -180);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 900;
    const d = 280;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);

    this.ocean = new OceanSurface(2600, 160, new THREE.Color(skyHex), 0.00072);
    this.scene.add(this.ocean.mesh);
    this.wakes = new ShipWakeSystem(this.scene);

    this.buildCoastline(battle);

    if (battle === 'iquique') {
      this.huascar = new ShipController(HUASCAR_CFG, assets, new THREE.Vector3(-165, 0, -135), -Math.PI * 0.72);
      const esmeralda = new ShipController(ESMERALDA_CFG, assets, new THREE.Vector3(145, 0, 115), Math.PI * 0.28);
      this.ships.push(this.huascar, esmeralda);
      this.scene.add(this.huascar.root, esmeralda.root);
      this.playerShip = playerFaction === 'peru' ? this.huascar : esmeralda;
      this.enemyShip = playerFaction === 'peru' ? esmeralda : this.huascar;
      this.primaryEnemyTarget = esmeralda;
      this.pushEvent('Rada de Iquique — Todos los puestos a zafarrancho de combate');
    } else {
      // Angamos (8 oct 1879): Huáscar running north, Cochrane closing from SE, Blanco Encalada from SW
      this.huascar = new ShipController(HUASCAR_CFG, assets, new THREE.Vector3(0, 0, 95), 0.08);
      const cochrane = new ShipController(COCHRANE_CFG, assets, new THREE.Vector3(195, 0, -70), 0.85);
      const blanco = new ShipController(BLANCO_CFG, assets, new THREE.Vector3(-210, 0, -45), -0.82);
      this.ships.push(this.huascar, cochrane, blanco);
      this.scene.add(this.huascar.root, cochrane.root, blanco.root);
      this.playerShip = playerFaction === 'peru' ? this.huascar : cochrane;
      this.enemyShip = playerFaction === 'peru' ? cochrane : this.huascar;
      this.primaryEnemyTarget = cochrane;
      this.pushEvent('Punta Angamos — ¡División blindada chilena cierra el horizonte!');
    }

    // Dificultad: el jugador recibe y hace daño según el preset; los barcos
    // enemigos recargan y disparan con la cadencia y dispersión configuradas.
    this.playerShip.incomingDamageScale = preset.damageTaken;
    for (const s of this.ships) {
      if (s === this.playerShip) continue;
      s.incomingDamageScale = preset.damageDealt;
      s.fireIntervalScale = preset.enemyCadence;
      s.spreadScale = preset.enemySpread;
    }

    // Orient camera behind/beside player ship
    this.camYawRel = 0.55;

    const ringGeo = new THREE.RingGeometry(4.2, 5.2, 32);
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xe3be6b, transparent: true, opacity: 0.65, side: THREE.DoubleSide });
    this.aimRing = new THREE.Mesh(ringGeo, ringMat);
    this.scene.add(this.aimRing);
    this.disposables.push(ringGeo, ringMat);

    // Arco de tiro de la Esmeralda: dos bandas de ±35° sobre cada banda, a la
    // distancia del enemigo. Solo el borde, para no tapar el mar.
    this.arcMat = new THREE.MeshBasicMaterial({
      color: 0x66ff88,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (const start of [-BROADSIDE_CONE_RAD, Math.PI - BROADSIDE_CONE_RAD]) {
      const arcGeo = new THREE.RingGeometry(0.955, 1, 32, 1, start, BROADSIDE_CONE_RAD * 2);
      arcGeo.rotateX(-Math.PI / 2);
      this.arcGroup.add(new THREE.Mesh(arcGeo, this.arcMat));
      this.disposables.push(arcGeo);
    }
    this.disposables.push(this.arcMat);
    this.arcGroup.visible = false;
    this.scene.add(this.arcGroup);

    this.vfx = new VfxSystem(this.scene);
    this.vfx.setWind(new THREE.Vector3(3.2, 0.45, -1.6));
    this.ballistics = new NavalBallistics(this.scene);
    this.ballistics.onPlayerHit = (ricochet) => {
      this.hitMarkerKind = ricochet ? 'ricochet' : 'hit';
      this.hitMarkerSeq += 1;
    };

    this.bindInputs();
    this.audio.startAmbience('ocean');
  }

  private pushEvent(msg: string): void {
    this.eventFeed.unshift(msg);
    if (this.eventFeed.length > 4) this.eventFeed.length = 4;
  }

  private buildCoastline(battle: 'iquique' | 'angamos'): void {
    const geo = new THREE.PlaneGeometry(2400, 750, 96, 36);
    geo.rotateX(-Math.PI * 0.5);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const distShore = Math.max(0, (z + 250) / 750);
      const ridge =
        Math.sin(x * 0.008) * (battle === 'angamos' ? 38 : 28) +
        Math.cos(x * 0.021 + z * 0.01) * 18 +
        Math.sin(x * 0.045) * 7;
      const h = distShore > 0.08 ? Math.pow(distShore, 1.35) * (battle === 'angamos' ? 245 : 210) + ridge * distShore - 6 : -8;
      pos.setY(i, h);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: battle === 'angamos' ? 0x8b6c4e : 0x9b7c5a,
      roughness: 0.94,
      metalness: 0.0,
    });
    const coast = new THREE.Mesh(geo, mat);
    coast.position.set(0, 0, -960);
    coast.receiveShadow = true;
    this.scene.add(coast);
    this.disposables.push(geo, mat);
  }

  private addEv(target: EventTarget, evt: string, fn: EventListenerOrEventListenerObject): void {
    target.addEventListener(evt, fn);
    this.listeners.push([target, evt, fn]);
  }

  private bindInputs(): void {
    this.addEv(window, 'keydown', (ev) => {
      const e = ev as KeyboardEvent;
      this.keys.add(e.code);
      if (this.cinematics.isPlaying() || this.ended) return;
      // El auto-repeat del sistema volvería a sumar un paso de telégrafo por
      // cada evento repetido: mantener W pulsada saturaba a 3 en dos eventos.
      if (e.repeat) return;

      if (e.code === 'KeyW') this.playerShip.adjustTelegraph(1);
      if (e.code === 'KeyS') this.playerShip.adjustTelegraph(-1);
      if (e.code === 'KeyC' || e.code === 'KeyV') {
        this.cameraMode = this.cameraMode === 'tactical' ? 'bridge' : 'tactical';
      }
      if (e.code === 'KeyM') {
        this.minimapVisible = !this.minimapVisible;
      }
      if (e.code === 'KeyR') {
        if (this.playerShip.triggerDamageControl()) {
          this.setBanner('Control de daños: bombas de achique y brigadas contraincendios activadas');
          this.pushEvent('Control de daños en progreso');
        }
      }
      if (e.code === 'KeyE') {
        this.tryBoardingAction();
      }
      if (e.code === 'KeyQ') {
        const salvo = this.playerShip.fireSecondaryGuns(this.aimWorldPoint, this.vfx, this.audio);
        if (salvo.length > 0) this.ballistics.spawnSalvo(salvo, true);
      }
    });

    this.addEv(window, 'keyup', (ev) => {
      this.keys.delete((ev as KeyboardEvent).code);
    });

    // Sin esto, perder el foco con A pulsada deja el barco girando: el keyup
    // nunca llega y la tecla queda en el Set para siempre.
    this.addEv(window, 'blur', () => this.keys.clear());
    this.addEv(document, 'pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === document.getElementById('game-canvas');
      this.keys.clear();
    });

    const canvas = document.getElementById('game-canvas')!;
    this.addEv(canvas, 'mousedown', (ev) => {
      const e = ev as MouseEvent;
      if (this.cinematics.isPlaying() || this.ended) return;
      if (!this.pointerLocked) {
        // Headless rejects the request; the click still has to work.
        try {
          const pending = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
          if (pending && typeof pending.catch === 'function') pending.catch(() => {});
        } catch {
          // pointer lock no disponible
        }
      }
      if (e.button === 0) {
        this.fireHeld = true;
        this.firePlayerMain();
      }
      if (e.button === 2) this.aimingDown = true;
    });

    this.addEv(window, 'mouseup', (ev) => {
      const e = ev as MouseEvent;
      if (e.button === 0) this.fireHeld = false;
      if (e.button === 2) this.aimingDown = false;
    });

    this.addEv(window, 'mousemove', (ev) => {
      const e = ev as MouseEvent;
      this.camYawRel -= e.movementX * 0.0055;
      this.aimPitch = THREE.MathUtils.clamp(this.aimPitch + e.movementY * 0.004, -0.1, 0.55);
    });

    this.addEv(canvas, 'contextmenu', (ev) => ev.preventDefault());

    this.addEv(canvas, 'wheel', (ev) => {
      const e = ev as WheelEvent;
      this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.06, 36, 210);
    });
  }

  private setBanner(text: string): void {
    this.statusBanner = text;
    this.statusBannerTimer = 4.5;
  }

  public firePlayerMain(): void {
    if (this.playerShip.state.reloadMain < 1) {
      this.setBanner(`RECARGANDO ${Math.round(this.playerShip.state.reloadMain * 100)}%`);
      this.audio.playReloadClick('open');
      return;
    }
    // La torreta gira a 22°/s: si el jugador hace clic con la torreta todavía
    // lejos del punto, la orden queda guardada y se dispara al alinearse.
    if (this.playerShip.turretAimErrorRad > TURRET_ALIGN_RAD) {
      this.fireBufferTimer = 1.5;
      return;
    }
    this.fireBufferTimer = 0;
    if (!this.playerShip.cfg.hasTurret) {
      const err = this.playerShip.broadsideArcErrorRad(this.aimWorldPoint);
      if (err > BROADSIDE_CONE_RAD) {
        // El arco en el agua queda fuera de pantalla cuando el enemigo no está
        // de través, así que el banner dice cuánto y hacia dónde girar.
        const local = this.playerShip.root.worldToLocal(this.aimWorldPoint.clone());
        const enemySide = local.x >= 0 ? 'ESTRIBOR' : 'BABOR';
        const turnTo = local.x >= 0 ? 'BABOR' : 'ESTRIBOR';
        const needed = Math.round(THREE.MathUtils.radToDeg(err - BROADSIDE_CONE_RAD));
        this.setBanner(`FUERA DEL ARCO DE ${enemySide} — GIRÁ ${needed}° A ${turnTo}`);
        return;
      }
    }
    const salvo = this.playerShip.fireMainBattery(this.aimWorldPoint, this.vfx, this.audio, {
      coneRad: BROADSIDE_CONE_RAD,
      spreadScale: this.aimingDown ? 0.6 : 1,
    });
    if (salvo.length > 0) {
      this.ballistics.spawnSalvo(salvo, true);
    }
  }

  private tryBoardingAction(): void {
    if (this.boardingCooldown > 0) return;
    const target = this.getActiveEnemyTarget();
    const dist = this.playerShip.root.position.distanceTo(target.root.position);
    if (dist > 44 || this.playerShip.sunk || target.sunk) return;

    this.boardingCooldown = 6;
    this.audio.playBugleCall('charge');
    this.vfx.spawnShipImpact(target.root.position.clone().add(new THREE.Vector3(0, 2.5, 0)), false);
    target.state.crew = Math.max(0, target.state.crew - 28);
    target.state.hull = Math.max(0, target.state.hull - 14);
    this.playerShip.state.crew = Math.max(0, this.playerShip.state.crew - 12);

    this.setBanner(
      this.playerFaction === 'chile'
        ? '¡AL ABORDAJE, MUCHACHOS! — Combate cuerpo a cuerpo sobre la cubierta'
        : '¡Rechazar el abordaje chileno en cubierta!'
    );
    this.pushEvent('¡Acción de abordaje en curso!');
    this.playRamCinematic(target);
  }

  private getActiveEnemyTarget(): ShipController {
    if (!this.enemyShip.sunk) return this.enemyShip;
    const alt = this.ships.find((s) => s.cfg.faction !== this.playerFaction && !s.sunk);
    return alt ?? this.enemyShip;
  }

  public startIntroCinematic(onGameplayStart: () => void): void {
    if (this.battle === 'angamos') {
      this.startAngamosIntroCinematic(onGameplayStart);
      return;
    }

    const hPos = this.huascar.root.position;
    const ePos = this.primaryEnemyTarget.root.position;
    const mid = hPos.clone().lerp(ePos, 0.5);

    const seq: CinematicSequence = {
      id: 'iquique_intro',
      dateLabel: '21 DE MAYO DE 1879 — 08:30 HRS',
      locationLabel: 'RADA DE IQUIQUE · OCÉANO PACÍFICO',
      subtitles:
        this.playerFaction === 'chile'
          ? [
              {
                startSec: 0.5,
                endSec: 4.5,
                speaker: 'VIGÍA DE LA ESMERALDA',
                text: '¡Humos al norte! ¡Es el monitor Huáscar entrando en la bahía!',
              },
              {
                startSec: 5.0,
                endSec: 9.2,
                speaker: 'CAP. ARTURO PRAT',
                text: '«Muchachos, la contienda es desigual, pero ánimo y valor. Nunca se ha arriado nuestra bandera ante el enemigo.»',
              },
              {
                startSec: 9.6,
                endSec: 12.6,
                speaker: 'OFICIAL DE CUBIERTA',
                text: '¡A sus puestos de combate! ¡Baterías de babor y estribor listas!',
              },
            ]
          : [
              {
                startSec: 0.5,
                endSec: 4.5,
                speaker: 'CAP. MIGUEL GRAU — HUÁSCAR',
                text: '«Avante a toda máquina. Rompamos el bloqueo enemigo frente a Iquique.»',
              },
              {
                startSec: 5.0,
                endSec: 9.2,
                speaker: 'TORRE COLES',
                text: 'Corbeta chilena Esmeralda a estribor. Cañones Armstrong de 300 libras cargados y en puntería.',
              },
              {
                startSec: 9.6,
                endSec: 12.6,
                speaker: 'CAP. MIGUEL GRAU',
                text: '«¡Fuego sobre su línea de flotación! Mantengan rumbo para espolonear.»',
              },
            ],
      shots: [
        {
          durationSec: 4.5,
          posCurve: new THREE.CatmullRomCurve3([
            hPos.clone().add(new THREE.Vector3(-42, 14, -45)),
            hPos.clone().add(new THREE.Vector3(38, 11, -18)),
            hPos.clone().add(new THREE.Vector3(46, 13, 28)),
          ]),
          lookCurve: new THREE.CatmullRomCurve3([
            hPos.clone().add(new THREE.Vector3(0, 3, 0)),
            hPos.clone().add(new THREE.Vector3(0, 3.5, 4)),
          ]),
          fovStart: 46,
          fovEnd: 40,
        },
        {
          durationSec: 4.5,
          posCurve: new THREE.CatmullRomCurve3([
            ePos.clone().add(new THREE.Vector3(-45, 10, 35)),
            ePos.clone().add(new THREE.Vector3(30, 12, 30)),
            mid.clone().add(new THREE.Vector3(55, 22, 15)),
          ]),
          lookCurve: new THREE.CatmullRomCurve3([
            ePos.clone().add(new THREE.Vector3(0, 5, 0)),
            ePos.clone().add(new THREE.Vector3(0, 4, 0)),
            mid.clone().add(new THREE.Vector3(0, 3, 0)),
          ]),
          fovStart: 44,
          fovEnd: 48,
        },
        {
          durationSec: 4.0,
          posCurve: new THREE.CatmullRomCurve3([
            this.playerShip.root.position.clone().add(new THREE.Vector3(48, 28, 52)),
            this.getDesiredTacticalCamPos(),
          ]),
          lookCurve: new THREE.CatmullRomCurve3([
            this.enemyShip.root.position.clone().add(new THREE.Vector3(0, 2, 0)),
            this.playerShip.root.position.clone().add(new THREE.Vector3(0, 3, 0)),
          ]),
          fovStart: 48,
          fovEnd: 50,
        },
      ],
      events: [
        {
          atSec: 1.8,
          action: () => {
            this.huascar.aimTurretAtWorldPoint(this.primaryEnemyTarget.root.position);
            this.audio.playBugleCall('assemble');
          },
        },
        {
          atSec: 6.2,
          action: () => {
            const splashPos = mid.clone().add(new THREE.Vector3(18, 0, -14));
            this.vfx.spawnWaterSplash(splashPos, true);
            this.audio.playCannonBoom('heavy300', 80);
          },
        },
      ],
      onComplete: () => {
        this.battleDuration = 0;
        this.camera.fov = 50;
        this.camera.updateProjectionMatrix();
        onGameplayStart();
      },
    };

    this.cinematics.play(seq);
  }

  private startAngamosIntroCinematic(onGameplayStart: () => void): void {
    const hPos = this.huascar.root.position;
    const cPos = this.ships[1].root.position;
    const bPos = this.ships[2].root.position;
    const mid = hPos.clone().lerp(cPos, 0.5);

    this.cinematics.play({
      id: 'angamos_intro',
      dateLabel: '8 DE OCTUBRE DE 1879 — 09:20 HRS',
      locationLabel: 'PUNTA ANGAMOS · ANTOFAGASTA',
      subtitles:
        this.playerFaction === 'chile'
          ? [
              {
                startSec: 0.5,
                endSec: 4.5,
                speaker: 'CTE. JUAN JOSÉ LATORRE — COCHRANE',
                text: '«Ahí está el Huáscar por el oeste. ¡Toda máquina para cerrarle el paso junto al Blanco Encalada!»',
              },
              {
                startSec: 4.9,
                endSec: 9.0,
                speaker: 'BATERÍA DE CASAMATA (9 PULGADAS)',
                text: 'Proyectiles Palliser perforantes listos en las seis piezas Armstrong de 250 libras.',
              },
              {
                startSec: 9.4,
                endSec: 12.6,
                speaker: 'CTE. JUAN JOSÉ LATORRE',
                text: '«¡Apunten a su torre de mando y batería giratoria! ¡Fuego!»',
              },
            ]
          : [
              {
                startSec: 0.5,
                endSec: 4.5,
                speaker: 'CONTRALMIRANTE MIGUEL GRAU — HUÁSCAR',
                text: '«Dos blindados chilenos nos cierran el paso por Punta Angamos. No queda más camino que el combate.»',
              },
              {
                startSec: 4.9,
                endSec: 9.0,
                speaker: 'TORRE COLES',
                text: '¡El Cochrane cierra a toda máquina por estribor! ¡El Blanco Encalada acorta distancia a popa!',
              },
              {
                startSec: 9.4,
                endSec: 12.6,
                speaker: 'CONTRALMIRANTE MIGUEL GRAU',
                text: '«¡Mantengan honor al pabellón! ¡Abran fuego con los cañones de 300 libras!»',
              },
            ],
      shots: [
        {
          durationSec: 4.4,
          posCurve: new THREE.CatmullRomCurve3([
            hPos.clone().add(new THREE.Vector3(-48, 12, 32)),
            hPos.clone().add(new THREE.Vector3(34, 15, -24)),
          ]),
          lookCurve: new THREE.CatmullRomCurve3([
            hPos.clone().add(new THREE.Vector3(0, 4, 0)),
            hPos.clone().add(new THREE.Vector3(0, 3, -10)),
          ]),
          fovStart: 46,
          fovEnd: 42,
        },
        {
          durationSec: 4.4,
          posCurve: new THREE.CatmullRomCurve3([
            cPos.clone().add(new THREE.Vector3(46, 15, -36)),
            bPos.clone().lerp(cPos, 0.35).add(new THREE.Vector3(0, 26, -65)),
          ]),
          lookCurve: new THREE.CatmullRomCurve3([
            cPos.clone().add(new THREE.Vector3(0, 4, 0)),
            mid.clone().add(new THREE.Vector3(0, 4, 0)),
          ]),
          fovStart: 44,
          fovEnd: 48,
        },
        {
          durationSec: 4.0,
          posCurve: new THREE.CatmullRomCurve3([
            this.playerShip.root.position.clone().add(new THREE.Vector3(55, 28, 48)),
            this.getDesiredTacticalCamPos(),
          ]),
          lookCurve: new THREE.CatmullRomCurve3([
            this.enemyShip.root.position.clone().add(new THREE.Vector3(0, 3, 0)),
            this.playerShip.root.position.clone().add(new THREE.Vector3(0, 3, 0)),
          ]),
          fovStart: 48,
          fovEnd: 50,
        },
      ],
      events: [
        {
          atSec: 1.6,
          action: () => {
            this.huascar.aimTurretAtWorldPoint(cPos);
            this.audio.playBugleCall('assemble');
          },
        },
        {
          atSec: 6.4,
          action: () => {
            this.vfx.spawnWaterSplash(mid.clone().add(new THREE.Vector3(14, 0, 12)), true);
            this.audio.playCannonBoom('heavy300', 70);
          },
        },
      ],
      onComplete: () => {
        this.battleDuration = 0;
        this.camera.fov = 50;
        this.camera.updateProjectionMatrix();
        onGameplayStart();
      },
    });
  }

  private playRamCinematic(target: ShipController): void {
    if (this.ramCinematicCooldown > 0 || this.cinematics.isPlaying()) return;
    this.ramCinematicCooldown = 18;
    const mid = this.huascar.root.position.clone().lerp(target.root.position, 0.5);
    const side = new THREE.Vector3(38, 12, 32);

    this.cinematics.play({
      id: `${this.battle}_ram`,
      dateLabel: '¡IMPACTO NAVAL!',
      locationLabel: 'ESPOLONAZO Y ABORDAJE',
      subtitles: [
        {
          startSec: 0.1,
          endSec: 3.1,
          speaker: 'COMBATE CERRADO',
          text: '¡Crujen las planchas y cuadernas entre descargas a quemarropa!',
        },
      ],
      shots: [
        {
          durationSec: 3.2,
          timeScale: 0.35,
          posCurve: new THREE.CatmullRomCurve3([
            mid.clone().add(side),
            mid.clone().add(new THREE.Vector3(-22, 9, 36)),
          ]),
          lookCurve: new THREE.CatmullRomCurve3([mid.clone().add(new THREE.Vector3(0, 2, 0)), mid.clone().add(new THREE.Vector3(0, 2.5, 0))]),
          fovStart: 42,
          fovEnd: 36,
        },
      ],
      onComplete: () => {
        this.camera.fov = 50;
        this.camera.updateProjectionMatrix();
      },
    });
  }

  private playEndingCinematic(victory: boolean): void {
    const winner = victory
      ? this.playerShip
      : this.ships.find((s) => s.cfg.faction !== this.playerFaction && !s.sunk) ?? this.enemyShip;
    const loser = victory ? this.enemyShip : this.playerShip;
    const wPos = winner.root.position.clone();
    const lPos = loser.root.position.clone();

    this.audio.playBugleCall(victory ? 'victory' : 'retreat');

    this.cinematics.play({
      id: `${this.battle}_ending`,
      dateLabel:
        this.battle === 'iquique'
          ? victory
            ? 'VICTORIA EN IQUIQUE'
            : 'HONOR EN EL PACÍFICO'
          : victory
          ? 'VICTORIA EN PUNTA ANGAMOS'
          : 'RESISTENCIA EN ANGAMOS',
      locationLabel: this.battle === 'iquique' ? '21 DE MAYO DE 1879' : '8 DE OCTUBRE DE 1879',
      subtitles: [
        {
          startSec: 0.4,
          endSec: 6.8,
          speaker: winner.cfg.name.toUpperCase(),
          text: victory
            ? 'El pabellón ondea victorioso sobre el Pacífico entre columnas de humo negro.'
            : 'Con el casco averiado entre llamas, la tripulación combate hasta el último instante.',
        },
      ],
      shots: [
        {
          durationSec: 7.5,
          posCurve: new THREE.CatmullRomCurve3([
            lPos.clone().add(new THREE.Vector3(45, 16, 45)),
            wPos.clone().add(new THREE.Vector3(55, 22, -45)),
            wPos.clone().add(new THREE.Vector3(-48, 18, -42)),
          ]),
          lookCurve: new THREE.CatmullRomCurve3([
            lPos.clone().add(new THREE.Vector3(0, 2, 0)),
            wPos.clone().add(new THREE.Vector3(0, 4, 0)),
          ]),
          fovStart: 45,
          fovEnd: 40,
        },
      ],
      onComplete: () => {
        const outcome = HISTORICAL_OUTCOMES[`${this.battle}_${this.playerFaction}`];
        const defeated = this.ships.filter((s) => s.cfg.faction !== this.playerFaction && s.sunk).length;
        this.callbacks.onBattleEnd({
          battle: this.battle,
          faction: this.playerFaction,
          victory,
          durationSec: this.battleDuration,
          shotsFired: this.ballistics.totalPlayerShots,
          hitsLanded: this.ballistics.totalPlayerHits,
          enemiesDefeated: defeated,
          objectivesText: victory
            ? 'Escuadra enemiga neutralizada en alta mar.'
            : `${this.playerShip.cfg.name} quedó fuera de combate.`,
          historicalOutcome: victory ? outcome.win : outcome.lose,
        });
      },
    });
  }

  private getAimYaw(): number {
    return this.playerShip.root.rotation.y + this.camYawRel;
  }

  private getAimDirection(out: THREE.Vector3): THREE.Vector3 {
    const yaw = this.getAimYaw();
    return out.set(
      -Math.sin(yaw) * Math.cos(this.aimPitch),
      -Math.sin(this.aimPitch),
      -Math.cos(yaw) * Math.cos(this.aimPitch)
    );
  }

  private getDesiredTacticalCamPos(): THREE.Vector3 {
    const target = this.playerShip.root.position;
    if (this.cameraMode === 'bridge') {
      const fwd = this.playerShip.getForward();
      return target.clone().add(new THREE.Vector3(0, 6.2, 0)).addScaledVector(fwd, -12);
    }
    const yaw = this.getAimYaw();
    const offset = new THREE.Vector3(
      Math.sin(yaw) * Math.cos(CAM_ORBIT_ELEVATION) * this.camDist,
      Math.sin(CAM_ORBIT_ELEVATION) * this.camDist + 4.5,
      Math.cos(yaw) * Math.cos(CAM_ORBIT_ELEVATION) * this.camDist
    );
    return target.clone().add(offset);
  }

  private updateCamera(dt: number): void {
    const desired = this.getDesiredTacticalCamPos();
    this.camera.position.lerp(desired, Math.min(1, dt * 6));
    // The camera looks along the aim direction instead of at the ship, so the
    // reticle at the screen centre is what the guns point at.
    this.getAimDirection(this.scratchDir);
    this.scratchLook.copy(this.camera.position).addScaledVector(this.scratchDir, 300);
    this.camera.lookAt(this.scratchLook);

    const targetFov = this.aimingDown ? 34 : 50;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 10));
      this.camera.updateProjectionMatrix();
    }
  }

  private updateAim(): void {
    this.aimRaycaster.setFromCamera(this.mouseNDC, this.camera);
    if (this.aimRaycaster.ray.intersectPlane(this.seaPlane, this.aimHitPoint)) {
      const offset = this.aimHitPoint.sub(this.playerShip.root.position);
      if (offset.length() > MAX_AIM_RANGE) offset.setLength(MAX_AIM_RANGE);
      this.aimWorldPoint.copy(this.playerShip.root.position).add(offset);
    } else {
      // Looking above the horizon: project the horizontal direction and pin the
      // point at maximum range. Falling back to the enemy here would be auto-aim.
      const d = this.aimRaycaster.ray.direction;
      const horiz = Math.hypot(d.x, d.z);
      if (horiz > 1e-4) {
        this.aimWorldPoint.set(
          this.playerShip.root.position.x + (d.x / horiz) * MAX_AIM_RANGE,
          0,
          this.playerShip.root.position.z + (d.z / horiz) * MAX_AIM_RANGE
        );
      }
    }
    this.aimRing.position.set(this.aimWorldPoint.x, 0.45, this.aimWorldPoint.z);
    this.aimRing.visible = true;

    if (!this.enemyShip.sunk) {
      computeLeadPoint(
        this.playerShip.root.position,
        this.enemyShip.root.position,
        this.enemyShip.velocity,
        this.playerShip.mainProjectileSpeed,
        this.leadPoint
      );
      // Apuntar al centro del casco, no a la linea de flotacion.
      this.leadPoint.y = this.enemyShip.root.position.y + 2.0;
      const weight = computeAssistWeight(
        this.camera,
        this.leadPoint,
        this.enemyShip.root.position,
        this.enemyShip.cfg.length * 0.5,
        this.assistScratch
      );
      this.aimWorldPoint.lerp(this.leadPoint, weight);
    }

    this.playerShip.aimTurretAtWorldPoint(this.aimWorldPoint);
  }

  private updateArc(): void {
    if (this.playerShip.cfg.hasTurret || this.cinematics.isPlaying() || this.ended) {
      this.arcGroup.visible = false;
      return;
    }
    // El arco se dibuja a la distancia del enemigo, para que se vea si queda
    // dentro o fuera de la ventana de tiro.
    const dist = this.playerShip.root.position.distanceTo(this.enemyShip.root.position);
    const radius = THREE.MathUtils.clamp(dist, 60, 600);
    this.arcGroup.visible = true;
    this.arcGroup.position.set(this.playerShip.root.position.x, 0.45, this.playerShip.root.position.z);
    this.arcGroup.rotation.y = this.playerShip.root.rotation.y;
    this.arcGroup.scale.set(radius, 1, radius);

    const outside = this.playerShip.broadsideArcErrorRad(this.aimWorldPoint) > BROADSIDE_CONE_RAD;
    const ready = this.playerShip.state.reloadMain >= 1;
    this.arcMat.color.setHex(outside ? 0xff5a4a : ready ? 0x66ff88 : 0xe3be6b);
  }

  private checkShipRammingCollisions(): void {
    for (let a = 0; a < this.ships.length; a++) {
      for (let b = a + 1; b < this.ships.length; b++) {
        const sA = this.ships[a];
        const sB = this.ships[b];
        if (sA.sunk || sB.sunk) continue;
        const distCenter = sA.root.position.distanceTo(sB.root.position);
        if (distCenter > 52) continue;

        if (sA.cfg.faction !== sB.cfg.faction) {
          // Check if either ram-capable ironclad strikes the other
          for (const [rammer, victim] of [
            [sA, sB],
            [sB, sA],
          ] as [ShipController, ShipController][]) {
            if (rammer.cfg.id === 'esmeralda' || rammer.ramCooldown > 0) continue;
            const bow = rammer.getBowPosition();
            const localBow = victim.root.worldToLocal(bow.clone());
            const ramHit =
              Math.abs(localBow.z) < victim.cfg.length * 0.48 &&
              Math.abs(localBow.x) < victim.cfg.beam * 0.65;
            if (ramHit && rammer.getSpeedMPS() > 4.5) {
              rammer.ramCooldown = 9.0;
              const ramDmg = Math.min(42, 16 + rammer.getSpeedMPS() * 1.8);
              victim.applyRamDamage(ramDmg, 24);
              rammer.applyRamDamage(5, 2);
              this.vfx.spawnShipImpact(bow, false);
              this.vfx.spawnWaterSplash(bow, true);
              this.audio.playExplosion('wood', bow.distanceTo(this.camera.position));
              this.setBanner(`¡ESPOLONAZO DE ${rammer.cfg.name.toUpperCase()}!`);
              this.pushEvent(`¡Espolonazo de ${rammer.cfg.name} sobre ${victim.cfg.name}!`);
              this.playRamCinematic(victim);
            }
          }
        }

        if (distCenter < 28) {
          const push = sB.root.position.clone().sub(sA.root.position).setY(0).normalize();
          sB.root.position.addScaledVector(push, 0.35);
          sA.root.position.addScaledVector(push, -0.35);
        }
      }
    }
  }

  public update(dt: number, elapsed: number): void {
    this.ocean.update(elapsed);
    this.wakes.update(dt);
    this.ramCinematicCooldown = Math.max(0, this.ramCinematicCooldown - dt);
    this.boardingCooldown = Math.max(0, this.boardingCooldown - dt);
    if (this.statusBannerTimer > 0) {
      this.statusBannerTimer = Math.max(0, this.statusBannerTimer - dt);
      if (this.statusBannerTimer === 0) this.statusBanner = '';
    }

    const isCutscene = this.cinematics.isPlaying();
    const activeEnemy = this.getActiveEnemyTarget();

    // La camara va primero: el rayo de punteria sale del centro de la pantalla.
    if (!isCutscene) {
      this.updateCamera(dt);
    }

    // Player steering & turret aiming
    if (!isCutscene && !this.ended) {
      this.battleDuration += dt;
      let steer = 0;
      if (this.keys.has('KeyA')) steer -= 1;
      if (this.keys.has('KeyD')) steer += 1;
      this.playerShip.steerRudder(steer, dt);

      this.updateAim();
      this.updateArc();

      if (this.fireBufferTimer > 0) {
        this.fireBufferTimer = Math.max(0, this.fireBufferTimer - dt);
        if (this.playerShip.state.reloadMain >= 1 && this.playerShip.turretAimErrorRad <= TURRET_ALIGN_RAD) {
          this.firePlayerMain();
        }
      } else if (this.fireHeld && this.playerShip.state.reloadMain >= 1) {
        this.firePlayerMain();
      }

      // Update AI for all non-player ships
      for (const s of this.ships) {
        if (s === this.playerShip || s.sunk) continue;
        const aiTarget =
          s.cfg.faction === this.playerFaction
            ? activeEnemy
            : this.playerShip;
        this.ai.update(dt, s, aiTarget, this.ballistics, this.vfx, this.audio, this.camera.position);
      }
    } else {
      this.aimRing.visible = false;
      this.arcGroup.visible = false;
    }

    for (const s of this.ships) {
      s.update(dt, elapsed, this.vfx, this.wakes);
    }
    this.ballistics.update(dt, elapsed, this.ships, this.playerShip, this.vfx, this.audio, this.camera.position);
    this.checkShipRammingCollisions();

    this.vfx.update(dt, this.camera);

    if (!this.ended && !isCutscene) {
      const enemiesAlive = this.ships.some((s) => s.cfg.faction !== this.playerFaction && !s.sunk);
      if (this.playerShip.sunk || !enemiesAlive) {
        this.ended = true;
        this.playEndingCinematic(!this.playerShip.sunk && !enemiesAlive);
      }
    }

    if (!isCutscene && !this.ended) {
      const delta = activeEnemy.root.position.clone().sub(this.playerShip.root.position);
      const dist = delta.length();
      const bearing = ((THREE.MathUtils.radToDeg(Math.atan2(delta.x, -delta.z)) % 360) + 360) % 360;
      const bowDist = this.playerShip.getBowPosition().distanceTo(activeEnemy.root.position);
      this.callbacks.onHudUpdate({
        battle: this.battle,
        playerShip: { ...this.playerShip.state },
        enemyShip: { ...activeEnemy.state },
        allShips: this.ships.map((s) => ({
          name: s.cfg.name,
          faction: s.cfg.faction,
          x: s.root.position.x,
          z: s.root.position.z,
          headingDeg: s.state.headingDeg,
          isPlayer: s === this.playerShip,
          sunk: s.sunk,
        })),
        distanceMeters: Math.round(dist),
        bearingDeg: Math.round(bearing),
        ramReady: this.playerShip.cfg.id !== 'esmeralda' && bowDist < 120 && this.playerShip.state.telegraph >= 2,
        boardingReady: this.playerFaction === 'chile' && dist < 44,
        canDamageControl:
          this.playerShip.state.damageControlCooldown <= 0 &&
          (this.playerShip.state.fire > 0 || this.playerShip.state.flooding > 0),
        cameraMode: this.cameraMode,
        statusBanner: this.statusBanner,
        eventFeed: [...this.eventFeed],
        minimapVisible: this.minimapVisible,
        hitMarker: this.hitMarkerKind,
        hitMarkerSeq: this.hitMarkerSeq,
        turretErrorDeg: Math.round(THREE.MathUtils.radToDeg(this.playerShip.turretAimErrorRad)),
      });
    }
  }

  public applyQuality(q: QualityPreset): void {
    const size = q === 'high' ? 2048 : q === 'medium' ? 1024 : 512;
    this.sunLight.shadow.mapSize.set(size, size);
    this.sunLight.shadow.map?.dispose();
    this.sunLight.shadow.map = null;
  }

  public dispose(): void {
    this.audio.stopAmbience();
    for (const [t, e, fn] of this.listeners) {
      t.removeEventListener(e, fn);
    }
    this.listeners = [];
    this.wakes.dispose();
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // ignore
      }
    }
    this.vfx.dispose();
    this.ballistics.dispose();
    this.ocean.dispose();
    this.sunLight.dispose();
    for (const s of this.ships) {
      s.dispose(this.scene);
    }
    this.disposables.forEach((d) => d.dispose());
  }
}
