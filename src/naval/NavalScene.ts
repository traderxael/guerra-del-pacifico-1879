import * as THREE from 'three';
import { CinematicDirector, CinematicSequence } from '../cinematics/CinematicDirector';
import { AssetManager } from '../core/AssetManager';
import { AudioEngine } from '../core/AudioEngine';
import { ActiveScene, Engine } from '../core/Engine';
import { VfxSystem } from '../core/VfxSystem';
import { HISTORICAL_OUTCOMES } from '../data/historicalData';
import { BattleStats, Faction, NavalHudState, QualityPreset } from '../types/game';
import { NavalAI } from './NavalAI';
import { NavalBallistics } from './NavalBallistics';
import { OceanSurface } from './OceanShader';
import { ESMERALDA_CFG, HUASCAR_CFG, ShipController } from './ShipController';

export interface NavalSceneCallbacks {
  onHudUpdate: (hud: NavalHudState) => void;
  onBattleEnd: (stats: BattleStats) => void;
}

export class NavalScene implements ActiveScene {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;

  private ocean: OceanSurface;
  private vfx: VfxSystem;
  private ballistics: NavalBallistics;
  private ai = new NavalAI();

  public readonly huascar: ShipController;
  public readonly esmeralda: ShipController;
  public readonly playerShip: ShipController;
  public readonly enemyShip: ShipController;

  private playerFaction: Faction;
  private audio: AudioEngine;
  private cinematics: CinematicDirector;
  private callbacks: NavalSceneCallbacks;

  private keys = new Set<string>();
  private camYaw = 0.55;
  private camPitch = 0.24;
  private camDist = 92;
  private cameraMode: 'tactical' | 'bridge' = 'tactical';
  private isDragging = false;
  private mouseNDC = new THREE.Vector2(0, 0);
  private aimWorldPoint = new THREE.Vector3();
  private aimRaycaster = new THREE.Raycaster();
  private seaPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private aimHitPoint = new THREE.Vector3();
  private aimRing: THREE.Mesh;
  private sunLight: THREE.DirectionalLight;

  private battleDuration = 0;
  private ended = false;
  private ramCinematicCooldown = 0;
  private boardingCooldown = 0;
  private statusBanner = '';
  private statusBannerTimer = 0;

  private disposables: { dispose(): void }[] = [];
  private listeners: [EventTarget, string, EventListenerOrEventListenerObject][] = [];

  constructor(
    engine: Engine,
    assets: AssetManager,
    audio: AudioEngine,
    cinematics: CinematicDirector,
    playerFaction: Faction,
    callbacks: NavalSceneCallbacks
  ) {
    this.playerFaction = playerFaction;
    this.audio = audio;
    this.cinematics = cinematics;
    this.callbacks = callbacks;

    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / Math.max(1, window.innerHeight), 0.5, 4000);
    this.scene.background = new THREE.Color('#9cb4c9');
    this.scene.fog = new THREE.FogExp2('#9cb4c9', 0.00075);
    this.scene.environment = engine.getEnvMap('iquique_morning');

    // Lighting: 08:30 AM clear Tarapacá coastal morning
    const hemi = new THREE.HemisphereLight(0xd7ecff, 0x264459, 0.85);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.8);
    this.sunLight.position.set(220, 145, -180);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 900;
    const d = 240;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);

    this.ocean = new OceanSurface(2600, 160, new THREE.Color('#9cb4c9'), 0.00075);
    this.scene.add(this.ocean.mesh);

    this.buildIquiqueCoastline();

    // Ships placed ~340 m apart in historical engagement posture
    this.huascar = new ShipController(HUASCAR_CFG, assets, new THREE.Vector3(-165, 0, -135), -Math.PI * 0.72);
    this.esmeralda = new ShipController(ESMERALDA_CFG, assets, new THREE.Vector3(145, 0, 115), Math.PI * 0.28);
    this.scene.add(this.huascar.root);
    this.scene.add(this.esmeralda.root);

    this.playerShip = playerFaction === 'peru' ? this.huascar : this.esmeralda;
    this.enemyShip = playerFaction === 'peru' ? this.esmeralda : this.huascar;

    // Orient camera behind/beside player ship
    this.camYaw = this.playerShip.root.rotation.y + 0.55;

    // Sea-surface brass aiming reticle ring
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

  private buildIquiqueCoastline(): void {
    // Distant arid coastal range of Iquique / Tarapacá to the East (+X)
    const geo = new THREE.PlaneGeometry(2400, 750, 96, 36);
    geo.rotateX(-Math.PI * 0.5);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      // Ridge rises as z goes toward shore (-Z -> East/South coast)
      const distShore = Math.max(0, (z + 250) / 750);
      const ridge =
        Math.sin(x * 0.008) * 28 +
        Math.cos(x * 0.021 + z * 0.01) * 16 +
        Math.sin(x * 0.045) * 7;
      const h = distShore > 0.08 ? Math.pow(distShore, 1.35) * 210 + ridge * distShore - 6 : -8;
      pos.setY(i, h);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: 0x9b7c5a,
      roughness: 0.94,
      metalness: 0.0,
    });
    const coast = new THREE.Mesh(geo, mat);
    coast.position.set(0, 0, -920);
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

      if (e.code === 'KeyW') this.playerShip.adjustTelegraph(1);
      if (e.code === 'KeyS') this.playerShip.adjustTelegraph(-1);
      if (e.code === 'KeyC') {
        this.cameraMode = this.cameraMode === 'tactical' ? 'bridge' : 'tactical';
      }
      if (e.code === 'KeyR') {
        if (this.playerShip.triggerDamageControl()) {
          this.setBanner('Control de daños: bombas de achique y brigadas contraincendios activadas');
        }
      }
      if (e.code === 'KeyE') {
        this.tryBoardingAction();
      }
    });

    this.addEv(window, 'keyup', (ev) => {
      this.keys.delete((ev as KeyboardEvent).code);
    });

    const canvas = document.getElementById('game-canvas')!;
    this.addEv(canvas, 'mousedown', (ev) => {
      const e = ev as MouseEvent;
      if (this.cinematics.isPlaying() || this.ended) return;
      if (e.button === 2) {
        this.isDragging = true;
        // Also fire secondary if quick click? Right drag rotates camera; secondary fires on KeyQ or Right click without drag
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
      this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.06, 36, 210);
    });

    this.addEv(window, 'keydown', (ev) => {
      if ((ev as KeyboardEvent).code === 'KeyQ' && !this.cinematics.isPlaying() && !this.ended) {
        const salvo = this.playerShip.fireSecondaryGuns(this.aimWorldPoint, this.vfx, this.audio);
        if (salvo.length > 0) this.ballistics.spawnSalvo(salvo, true);
      }
    });
  }

  private setBanner(text: string): void {
    this.statusBanner = text;
    this.statusBannerTimer = 4.5;
  }

  public firePlayerMain(): void {
    const salvo = this.playerShip.fireMainBattery(this.aimWorldPoint, this.vfx, this.audio);
    if (salvo.length > 0) {
      this.ballistics.spawnSalvo(salvo, true);
    }
  }

  private tryBoardingAction(): void {
    if (this.boardingCooldown > 0) return;
    const dist = this.playerShip.root.position.distanceTo(this.enemyShip.root.position);
    if (dist > 44 || this.playerShip.sunk || this.enemyShip.sunk) return;

    this.boardingCooldown = 6;
    this.audio.playBugleCall('charge');
    this.vfx.spawnShipImpact(this.enemyShip.root.position.clone().add(new THREE.Vector3(0, 2.5, 0)), false);
    this.enemyShip.state.crew = Math.max(0, this.enemyShip.state.crew - 28);
    this.enemyShip.state.hull = Math.max(0, this.enemyShip.state.hull - 14);
    this.playerShip.state.crew = Math.max(0, this.playerShip.state.crew - 12);

    this.setBanner(
      this.playerFaction === 'chile'
        ? '¡AL ABORDAJE, MUCHACHOS! — Combate cuerpo a cuerpo sobre el monitor'
        : '¡Rechazar el abordaje chileno en cubierta!'
    );
    this.playRamCinematic();
  }

  public startIntroCinematic(onGameplayStart: () => void): void {
    const hPos = this.huascar.root.position;
    const ePos = this.esmeralda.root.position;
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
            this.huascar.aimTurretAtWorldPoint(this.esmeralda.root.position);
            this.audio.playBugleCall('assemble');
          },
        },
        {
          atSec: 6.2,
          action: () => {
            // Opening warning shot into the sea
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

  private playRamCinematic(): void {
    if (this.ramCinematicCooldown > 0 || this.cinematics.isPlaying()) return;
    this.ramCinematicCooldown = 18;
    const mid = this.huascar.root.position.clone().lerp(this.esmeralda.root.position, 0.5);
    const side = new THREE.Vector3(38, 12, 32);

    this.cinematics.play({
      id: 'iquique_ram',
      dateLabel: '¡IMPACTO EN LA RADA!',
      locationLabel: 'ESPOLONAZO Y ABORDAJE',
      subtitles: [
        {
          startSec: 0.1,
          endSec: 3.1,
          speaker: 'COMBATE CERRADO',
          text: '¡Crujen las cuadernas bajo el espolón de proa entre descargas a quemarropa!',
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
    const winner = victory ? this.playerShip : this.enemyShip;
    const loser = victory ? this.enemyShip : this.playerShip;
    const wPos = winner.root.position.clone();
    const lPos = loser.root.position.clone();

    this.audio.playBugleCall(victory ? 'victory' : 'retreat');

    this.cinematics.play({
      id: 'iquique_ending',
      dateLabel: victory ? 'VICTORIA EN IQUIQUE' : 'HONOR EN EL PACÍFICO',
      locationLabel: '21 DE MAYO DE 1879',
      subtitles: [
        {
          startSec: 0.4,
          endSec: 6.8,
          speaker: winner.cfg.name.toUpperCase(),
          text: victory
            ? 'El pabellón ondea sobre la rada entre columnas de humo negro y vítores de la tripulación.'
            : 'Con el buque escorado entre llamas, la tripulación combate hasta el último instante con su bandera al tope.',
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
        const outcome = HISTORICAL_OUTCOMES[`iquique_${this.playerFaction}`];
        this.callbacks.onBattleEnd({
          battle: 'iquique',
          faction: this.playerFaction,
          victory,
          durationSec: this.battleDuration,
          shotsFired: this.ballistics.totalPlayerShots,
          hitsLanded: this.ballistics.totalPlayerHits,
          enemiesDefeated: victory ? 1 : 0,
          objectivesText: victory
            ? `${this.enemyShip.cfg.name} neutralizada en combate naval.`
            : `${this.playerShip.cfg.name} sucumbió al fuego y espolón enemigo.`,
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

  private checkShipRammingCollision(): void {
    if (this.huascar.sunk || this.esmeralda.sunk) return;
    const hBow = this.huascar.getBowPosition();
    const distCenter = this.huascar.root.position.distanceTo(this.esmeralda.root.position);
    if (distCenter > 48) return;

    // Check if Huáscar bow enters Esmeralda hull bounds
    const localBow = this.esmeralda.root.worldToLocal(hBow.clone());
    const ramHit = Math.abs(localBow.z) < this.esmeralda.cfg.length * 0.48 && Math.abs(localBow.x) < this.esmeralda.cfg.beam * 0.65;

    if (ramHit && this.huascar.ramCooldown <= 0) {
      const relSpeed = this.huascar.getSpeedMPS();
      if (relSpeed > 4.5) {
        this.huascar.ramCooldown = 9.0;
        const ramDamage = Math.min(44, 18 + relSpeed * 1.9);
        this.esmeralda.applyRamDamage(ramDamage, 28);
        this.huascar.applyRamDamage(4, 2);
        this.vfx.spawnShipImpact(hBow, false);
        this.vfx.spawnWaterSplash(hBow, true);
        this.audio.playExplosion('wood', hBow.distanceTo(this.camera.position));
        this.setBanner('¡ESPOLONAZO DEL HUÁSCAR! Daño severo en casco e inundación');
        this.playRamCinematic();
      }
    }

    // Soft separation push so hulls don't interpenetrate endlessly
    if (distCenter < 26) {
      const push = this.esmeralda.root.position.clone().sub(this.huascar.root.position).setY(0).normalize();
      this.esmeralda.root.position.addScaledVector(push, 0.35);
      this.huascar.root.position.addScaledVector(push, -0.2);
    }
  }

  public update(dt: number, elapsed: number): void {
    this.ocean.update(elapsed);
    this.ramCinematicCooldown = Math.max(0, this.ramCinematicCooldown - dt);
    this.boardingCooldown = Math.max(0, this.boardingCooldown - dt);
    if (this.statusBannerTimer > 0) {
      this.statusBannerTimer = Math.max(0, this.statusBannerTimer - dt);
      if (this.statusBannerTimer === 0) this.statusBanner = '';
    }

    const isCutscene = this.cinematics.isPlaying();

    // Player steering & turret aiming
    if (!isCutscene && !this.ended) {
      this.battleDuration += dt;
      let steer = 0;
      if (this.keys.has('KeyA')) steer -= 1;
      if (this.keys.has('KeyD')) steer += 1;
      this.playerShip.steerRudder(steer, dt);

      // Raycast mouse to sea plane y=0 for aim reticle
      this.aimRaycaster.setFromCamera(this.mouseNDC, this.camera);
      if (this.aimRaycaster.ray.intersectPlane(this.seaPlane, this.aimHitPoint)) {
        // Clamp aim point to sensible tactical range
        const offset = this.aimHitPoint.sub(this.playerShip.root.position);
        if (offset.length() > 750) offset.setLength(750);
        this.aimWorldPoint.copy(this.playerShip.root.position).add(offset);
      } else {
        this.aimWorldPoint.copy(this.enemyShip.root.position);
      }
      this.aimRing.position.set(this.aimWorldPoint.x, 0.45, this.aimWorldPoint.z);
      this.aimRing.visible = true;
      this.playerShip.aimTurretAtWorldPoint(this.aimWorldPoint);

      this.ai.update(dt, this.enemyShip, this.playerShip, this.ballistics, this.vfx, this.audio, this.camera.position);
    } else {
      this.aimRing.visible = false;
    }

    this.huascar.update(dt, elapsed, this.vfx);
    this.esmeralda.update(dt, elapsed, this.vfx);
    this.ballistics.update(dt, elapsed, [this.huascar, this.esmeralda], this.playerShip, this.vfx, this.audio, this.camera.position);
    this.checkShipRammingCollision();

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

    // Check victory / defeat
    if (!this.ended && !isCutscene && (this.huascar.sunk || this.esmeralda.sunk)) {
      this.ended = true;
      const victory = this.enemyShip.sunk && !this.playerShip.sunk;
      this.playEndingCinematic(victory);
    }

    if (!isCutscene && !this.ended) {
      const delta = this.enemyShip.root.position.clone().sub(this.playerShip.root.position);
      const dist = delta.length();
      const bearing = ((THREE.MathUtils.radToDeg(Math.atan2(delta.x, -delta.z)) % 360) + 360) % 360;
      const bowDist = this.huascar.getBowPosition().distanceTo(this.esmeralda.root.position);
      this.callbacks.onHudUpdate({
        playerShip: { ...this.playerShip.state },
        enemyShip: { ...this.enemyShip.state },
        distanceMeters: Math.round(dist),
        bearingDeg: Math.round(bearing),
        ramReady: this.playerFaction === 'peru' && bowDist < 120 && this.huascar.state.telegraph >= 2,
        boardingReady: this.playerFaction === 'chile' && dist < 44,
        canDamageControl:
          this.playerShip.state.damageControlCooldown <= 0 &&
          (this.playerShip.state.fire > 0 || this.playerShip.state.flooding > 0),
        cameraMode: this.cameraMode,
        statusBanner: this.statusBanner,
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
    this.vfx.dispose();
    this.ballistics.dispose();
    this.ocean.dispose();
    this.sunLight.dispose();
    this.disposables.forEach((d) => d.dispose());
  }
}
