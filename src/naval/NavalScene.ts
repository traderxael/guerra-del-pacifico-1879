import * as THREE from 'three';
import { CinematicDirector, CinematicSequence } from '../cinematics/CinematicDirector';
import { AssetManager } from '../core/AssetManager';
import { AudioEngine } from '../core/AudioEngine';
import { ActiveScene, Engine } from '../core/Engine';
import { createSkyDome, followSkyDome } from '../core/SkyDome';
import { VfxSystem } from '../core/VfxSystem';
import { HISTORICAL_OUTCOMES } from '../data/historicalData';
import { BattleStats, Faction, NavalHudState, QualityPreset } from '../types/game';
import { NavalAI } from './NavalAI';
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
  private pratRoot: THREE.Group | null = null;
  private pratMixer: THREE.AnimationMixer | null = null;
  private pratActions: Record<string, THREE.AnimationAction> = {};
  private activePratAction: THREE.AnimationAction | null = null;
  private pratAboardHuascar = false;

  private keys = new Set<string>();
  private camYaw = 0.55;
  private camPitch = 0.24;
  private camDist = 94;
  private cameraMode: 'tactical' | 'bridge' = 'tactical';
  private isDragging = false;
  private mouseNDC = new THREE.Vector2(0, 0);
  private aimWorldPoint = new THREE.Vector3();
  private aimRaycaster = new THREE.Raycaster();
  private seaPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private aimHitPoint = new THREE.Vector3();
  private aimRing: THREE.Mesh;
  private sunLight: THREE.DirectionalLight;
  private skyDome: THREE.Mesh;

  private battleDuration = 0;
  private ended = false;
  private ramCinematicCooldown = 0;
  private boardingCooldown = 0;
  private statusBanner = '';
  private statusBannerTimer = 0;
  private eventFeed: string[] = [];
  public minimapVisible = true;

  private disposables: { dispose(): void }[] = [];
  private listeners: [EventTarget, string, EventListenerOrEventListenerObject][] = [];

  constructor(
    engine: Engine,
    assets: AssetManager,
    audio: AudioEngine,
    cinematics: CinematicDirector,
    battle: 'iquique' | 'angamos',
    playerFaction: Faction,
    callbacks: NavalSceneCallbacks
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
    // La sombra sigue al buque del jugador (ver update): basta un frustum estrecho y nítido.
    const d = 175;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Cielo con gradiente y sol localizado (antes: color plano de fondo).
    this.skyDome = createSkyDome('morning', new THREE.Vector3(220, 145, -180), 3200);
    this.scene.add(this.skyDome);

    this.ocean = new OceanSurface(2600, 160, new THREE.Color(skyHex), 0.00072);
    this.scene.add(this.ocean.mesh);
    this.wakes = new ShipWakeSystem(this.scene);

    this.buildCoastline(battle);

    if (battle === 'iquique') {
      this.huascar = new ShipController(HUASCAR_CFG, assets, new THREE.Vector3(-165, 0, -135), -Math.PI * 0.72);
      const esmeralda = new ShipController(ESMERALDA_CFG, assets, new THREE.Vector3(145, 0, 115), Math.PI * 0.28);
      this.ships.push(this.huascar, esmeralda);
      this.scene.add(this.huascar.root, esmeralda.root);

      const prat = assets.cloneRigged('arturo_prat');
      this.pratRoot = new THREE.Group();
      this.pratRoot.name = 'ArturoPrat';
      this.pratRoot.add(prat.scene);
      const pratBounds = new THREE.Box3().setFromObject(prat.scene);
      const pratHeight = pratBounds.getSize(new THREE.Vector3()).y;
      prat.scene.scale.setScalar(1.78 / Math.max(pratHeight, 0.01));
      const scaledPratBounds = new THREE.Box3().setFromObject(prat.scene);
      prat.scene.position.y -= scaledPratBounds.min.y;
      // Puesto canonico de Prat: el puente de la Esmeralda, su buque, en Iquique (21-may-1879).
      this.pratRoot.position.set(2.2, 2.75, 10.5);
      esmeralda.model.add(this.pratRoot);

      this.pratMixer = new THREE.AnimationMixer(prat.scene);
      for (const clip of prat.animations) {
        this.pratActions[clip.name] = this.pratMixer.clipAction(clip);
      }
      this.playPratAnimation('Idle');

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

    this.camYaw = this.playerShip.root.rotation.y + 0.55;

    const ringGeo = new THREE.RingGeometry(4.2, 5.2, 32);
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xe3be6b, transparent: true, opacity: 0.65, side: THREE.DoubleSide });
    this.aimRing = new THREE.Mesh(ringGeo, ringMat);
    this.scene.add(this.aimRing);
    this.disposables.push(ringGeo, ringMat);

    this.vfx = new VfxSystem(this.scene);
    this.vfx.setWind(new THREE.Vector3(3.2, 0.45, -1.6));
    this.ballistics = new NavalBallistics(this.scene);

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

  public clearInput(): void {
    this.keys.clear();
    this.isDragging = false;
  }

  public beginGameplay(): void {
    this.playerShip.protectionRemaining = 8;
    this.clearInput();
  }

  private acceptsInput(): boolean {
    return document.body.dataset.gameState === 'playing' && !this.cinematics.isPlaying() && !this.ended;
  }

  private bindInputs(): void {
    this.addEv(window, 'keydown', (ev) => {
      const e = ev as KeyboardEvent;
      if (!this.acceptsInput() || e.repeat) return;
      this.keys.add(e.code);

      if (e.code === 'KeyW') this.playerShip.adjustTelegraph(1);
      if (e.code === 'KeyS') this.playerShip.adjustTelegraph(-1);
      if (e.code === 'KeyC') {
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
        this.playerShip.protectionRemaining = 0;
        const salvo = this.playerShip.fireSecondaryGuns(this.aimWorldPoint, this.vfx, this.audio);
        if (salvo.length > 0) this.ballistics.spawnSalvo(salvo, true);
      }
    });

    this.addEv(window, 'keyup', (ev) => {
      this.keys.delete((ev as KeyboardEvent).code);
    });

    const canvas = document.getElementById('game-canvas')!;
    this.addEv(canvas, 'mousedown', (ev) => {
      const e = ev as MouseEvent;
      if (!this.acceptsInput()) return;
      if (e.button === 2) {
        this.isDragging = true;
      }
      if (e.button === 0) {
        this.firePlayerMain();
      }
    });

    this.addEv(window, 'mouseup', (ev) => {
      const e = ev as MouseEvent;
      if (e.button === 2) this.isDragging = false;
    });

    this.addEv(window, 'mousemove', (ev) => {
      const e = ev as MouseEvent;
      if (!this.acceptsInput()) return;
      this.mouseNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouseNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;
      if (this.isDragging || e.buttons === 2 || e.buttons === 4) {
        this.camYaw -= e.movementX * 0.0055;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + e.movementY * 0.004, 0.04, 0.72);
      }
    });

    this.addEv(canvas, 'contextmenu', (ev) => ev.preventDefault());

    this.addEv(canvas, 'wheel', (ev) => {
      const e = ev as WheelEvent;
      if (!this.acceptsInput()) return;
      this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.06, 36, 210);
    });
  }

  private setBanner(text: string): void {
    this.statusBanner = text;
    this.statusBannerTimer = 4.5;
  }

  public firePlayerMain(): void {
    if (!this.acceptsInput()) return;
    this.playerShip.protectionRemaining = 0;
    const salvo = this.playerShip.fireMainBattery(this.aimWorldPoint, this.vfx, this.audio);
    if (salvo.length > 0) {
      this.ballistics.spawnSalvo(salvo, true);
    }
  }

  private tryBoardingAction(): void {
    if (!this.acceptsInput() || this.boardingCooldown > 0) return;
    const target = this.getActiveEnemyTarget();
    const dist = this.playerShip.root.position.distanceTo(target.root.position);
    if (dist > 44 || this.playerShip.sunk || target.sunk) return;

    this.playerShip.protectionRemaining = 0;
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
    // Canonico: al abordaje chileno, Prat salta a la cubierta del Huascar.
    if (this.playerFaction === 'chile' && this.battle === 'iquique') {
      this.transferPratAboardHuascar(target);
    }
    this.playRamCinematic(target);
  }

  /**
   * Salto de Prat a la cubierta del Huascar al ordenar el abordaje, como en
   * Iquique (21-may-1879): deja el puente de la Esmeralda y cae sobre la
   * cubierta del monitor enemigo, apoyado sobre la superficie real del modelo.
   */
  private transferPratAboardHuascar(target: ShipController): void {
    if (!this.pratRoot || this.pratAboardHuascar) return;
    this.pratAboardHuascar = true;
    const ship = target.model;
    ship.attach(this.pratRoot);
    ship.updateWorldMatrix(true, true);
    const root = this.pratRoot;
    const worldPoint = ship.localToWorld(new THREE.Vector3(2.2, 0, 10.5));
    const raycaster = new THREE.Raycaster(
      worldPoint.clone().setY(worldPoint.y + 80),
      new THREE.Vector3(0, -1, 0)
    );
    const hits = raycaster.intersectObjects(
      ship.children.filter((child) => child !== root),
      true
    );
    if (hits.length > 0) {
      const deckLocal = ship.worldToLocal(hits[0].point.clone());
      root.position.set(deckLocal.x, deckLocal.y, deckLocal.z);
    } else {
      root.position.set(2.2, 2.75, 10.5);
    }
    this.playPratAnimation('Run');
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
    const pratPos = this.pratRoot?.getWorldPosition(new THREE.Vector3()) ?? ePos.clone().add(new THREE.Vector3(0, 3, 0));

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
            pratPos.clone().add(new THREE.Vector3(-8, 4, 10)),
            pratPos.clone().add(new THREE.Vector3(8, 4, 8)),
            mid.clone().add(new THREE.Vector3(55, 22, 15)),
          ]),
          lookCurve: new THREE.CatmullRomCurve3([
            pratPos.clone().add(new THREE.Vector3(0, 1.25, 0)),
            pratPos.clone().add(new THREE.Vector3(0, 1.25, 0)),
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
          skipPolicy: 'omit',
          action: () => {
            this.huascar.aimTurretAtWorldPoint(this.primaryEnemyTarget.root.position);
            this.audio.playBugleCall('assemble');
          },
        },
        {
          atSec: 5.0,
          action: () => this.playPratAnimation('Salute'),
        },
        {
          atSec: 6.2,
          skipPolicy: 'omit',
          action: () => {
            const splashPos = mid.clone().add(new THREE.Vector3(18, 0, -14));
            this.vfx.spawnWaterSplash(splashPos, true);
            this.audio.playCannonBoom('heavy300', 80);
          },
        },
        {
          atSec: 9.4,
          action: () => this.playPratAnimation('Idle'),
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
          skipPolicy: 'omit',
          action: () => {
            this.huascar.aimTurretAtWorldPoint(cPos);
            this.audio.playBugleCall('assemble');
          },
        },
        {
          atSec: 6.4,
          skipPolicy: 'omit',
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
        if (this.pratAboardHuascar) this.playPratAnimation('Idle');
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

  private getDesiredTacticalCamPos(): THREE.Vector3 {
    const target = this.playerShip.root.position;
    if (this.cameraMode === 'bridge') {
      const fwd = this.playerShip.getForward();
      return target.clone().add(new THREE.Vector3(0, 6.2, 0)).addScaledVector(fwd, -12);
    }
    const offset = new THREE.Vector3(
      Math.sin(this.camYaw) * Math.cos(this.camPitch) * this.camDist,
      Math.sin(this.camPitch) * this.camDist + 4.5,
      Math.cos(this.camYaw) * Math.cos(this.camPitch) * this.camDist
    );
    return target.clone().add(offset);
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
    // Cielo pegado a la cámara y sol cuya sombra sigue al buque del jugador:
    // sin esto las sombras quedaban clavadas en el origen y se perdían al navegar lejos.
    followSkyDome(this.skyDome, this.camera);
    const focus = this.playerShip.root.position;
    this.sunLight.position.set(focus.x + 220, 145, focus.z - 180);
    this.sunLight.target.position.set(focus.x, 0, focus.z);

    this.ocean.update(elapsed);
    this.wakes.update(dt);
    this.pratMixer?.update(dt);
    const isCutscene = this.cinematics.isPlaying();
    const gameplayActive = !isCutscene && !this.ended && document.body.dataset.gameState === 'playing';
    if (gameplayActive) {
      this.ramCinematicCooldown = Math.max(0, this.ramCinematicCooldown - dt);
      this.boardingCooldown = Math.max(0, this.boardingCooldown - dt);
      if (this.statusBannerTimer > 0) {
        this.statusBannerTimer = Math.max(0, this.statusBannerTimer - dt);
        if (this.statusBannerTimer === 0) this.statusBanner = '';
      }
    } else this.clearInput();
    const activeEnemy = this.getActiveEnemyTarget();

    if (!isCutscene && !this.ended) {
      this.battleDuration += dt;
      let steer = 0;
      if (this.keys.has('KeyA')) steer -= 1;
      if (this.keys.has('KeyD')) steer += 1;
      this.playerShip.steerRudder(steer, dt);

      this.aimRaycaster.setFromCamera(this.mouseNDC, this.camera);
      if (this.aimRaycaster.ray.intersectPlane(this.seaPlane, this.aimHitPoint)) {
        const offset = this.aimHitPoint.sub(this.playerShip.root.position);
        if (offset.length() > 750) offset.setLength(750);
        this.aimWorldPoint.copy(this.playerShip.root.position).add(offset);
      } else {
        this.aimWorldPoint.copy(activeEnemy.root.position);
      }
      this.aimRing.position.set(this.aimWorldPoint.x, 0.45, this.aimWorldPoint.z);
      this.aimRing.visible = true;
      this.playerShip.aimTurretAtWorldPoint(this.aimWorldPoint);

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
    }

    for (const s of this.ships) {
      s.update(dt, elapsed, this.vfx, this.wakes, gameplayActive);
    }
    if (gameplayActive) {
      this.ballistics.update(dt, elapsed, this.ships, this.playerShip, this.vfx, this.audio, this.camera.position);
      this.checkShipRammingCollisions();
    }

    if (!isCutscene) {
      const desired = this.getDesiredTacticalCamPos();
      this.camera.position.lerp(desired, Math.min(1, dt * 6));
      if (this.cameraMode === 'bridge') {
        const lookPt = this.playerShip.root.position.clone().addScaledVector(this.playerShip.getForward(), 80).add(new THREE.Vector3(0, 2, 0));
        this.camera.lookAt(lookPt);
      } else {
        this.camera.lookAt(this.playerShip.root.position.clone().add(new THREE.Vector3(0, 3.2, 0)));
      }
    }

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
      });
    }
  }

  private playPratAnimation(name: string): void {
    const action = this.pratActions[name];
    if (!action || action === this.activePratAction) return;
    if (this.activePratAction) this.activePratAction.fadeOut(0.2);
    action.reset().setEffectiveWeight(1);
    if (name === 'Salute') {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    } else {
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.clampWhenFinished = false;
    }
    action.fadeIn(0.2).play();
    this.activePratAction = action;
  }

  public applyQuality(q: QualityPreset): void {
    const size = q === 'high' ? 2048 : q === 'medium' ? 1024 : 512;
    this.sunLight.shadow.mapSize.set(size, size);
    this.sunLight.shadow.map?.dispose();
    this.sunLight.shadow.map = null;
  }

  public dispose(): void {
    this.audio.stopAmbience();
    this.pratMixer?.stopAllAction();
    this.pratMixer = null;
    this.pratActions = {};
    this.activePratAction = null;
    for (const [t, e, fn] of this.listeners) {
      t.removeEventListener(e, fn);
    }
    this.listeners = [];
    this.wakes.dispose();
    this.vfx.dispose();
    this.ballistics.dispose();
    this.ocean.dispose();
    this.sunLight.dispose();
    this.skyDome.geometry.dispose();
    (this.skyDome.material as THREE.Material).dispose();
    for (const s of this.ships) {
      s.dispose(this.scene);
    }
    this.disposables.forEach((d) => d.dispose());
  }
}
