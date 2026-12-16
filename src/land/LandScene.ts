import * as THREE from 'three';
import { CinematicDirector, CinematicSequence } from '../cinematics/CinematicDirector';
import { AssetManager } from '../core/AssetManager';
import { AudioEngine } from '../core/AudioEngine';
import { ActiveScene, Engine } from '../core/Engine';
import { createSkyDome, followSkyDome } from '../core/SkyDome';
import { VfxSystem } from '../core/VfxSystem';
import { HISTORICAL_OUTCOMES } from '../data/historicalData';
import { BattleStats, Faction, LandHudState, QualityPreset, SquadOrder } from '../types/game';
import { LandCombatSystem, SoldierTarget } from './LandCombatSystem';
import { FortCannonMount, FortZone, MorroTerrain } from './MorroTerrain';
import { PlayerController } from './PlayerController';
import { AISoldier } from './SquadAI';
import { ARICA_ASSAULT_ROUTES, ARICA_SPAWNS, yawToFace } from './arica/AricaBlueprint';
import { GAMEPLAY_BALANCE } from '../data/gameplayBalance';
import { AricaMissionFlow, getSafeSpawn, getPeruReinforcementPoint } from './AricaMissionFlow';
import { selectAimTarget } from './AimAssist';
import { hasLineOfSight } from './LandVisibility';

export interface LandSceneCallbacks {
  onHudUpdate: (hud: LandHudState) => void;
  onBattleEnd: (stats: BattleStats) => void;
}

export class LandScene implements ActiveScene {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;

  public readonly terrain: MorroTerrain;
  public readonly player: PlayerController;
  private vfx: VfxSystem;
  private combat: LandCombatSystem;
  private aiSoldiers: AISoldier[] = [];
  private allTargets: SoldierTarget[] = [];
  private playerTargetProxy: SoldierTarget;

  private playerFaction: Faction;
  private audio: AudioEngine;
  private cinematics: CinematicDirector;
  private callbacks: LandSceneCallbacks;

  private sunLight: THREE.DirectionalLight;
  private skyDome: THREE.Mesh;
  private hemiLight: THREE.HemisphereLight;
  private camanchacaFog: THREE.FogExp2;

  private allyTickets = 36;
  private enemyTickets = 36;
  private battleDuration = 0;
  private playerRespawnTimer = 0;
  private ended = false;
  private aiCannonTimer = 4.0;
  private flagHoistAnim = 0;
  private flagHoisting = false;
  private eventFeed: string[] = [];
  public minimapVisible = true;
  private mission = new AricaMissionFlow();
  private lastStage = '';
  private aimTimer = 0;
  private hitTimer = 0;
  private hitKind: '' | 'hit' | 'kill' = '';
  private readonly tmpProj = new THREE.Vector3();

  constructor(
    engine: Engine,
    assets: AssetManager,
    audio: AudioEngine,
    cinematics: CinematicDirector,
    playerFaction: Faction,
    callbacks: LandSceneCallbacks
  ) {
    this.playerFaction = playerFaction;
    this.audio = audio;
    this.cinematics = cinematics;
    this.callbacks = callbacks;

    this.camera = new THREE.PerspectiveCamera(68, window.innerWidth / Math.max(1, window.innerHeight), 0.12, 1600);
    // 05:30 AM coastal dawn camanchaca mist (más tenue: deja leer mar, ciudad y Morro)
    const fogColor = new THREE.Color('#84919f');
    this.scene.background = fogColor;
    this.camanchacaFog = new THREE.FogExp2('#84919f', 0.0042);
    this.scene.fog = this.camanchacaFog;
    this.scene.environment = engine.getEnvMap('arica_dawn');

    this.hemiLight = new THREE.HemisphereLight(0xa9c2db, 0x635240, 0.98);
    this.scene.add(this.hemiLight);

    // Low golden dawn sun rising from the East (+X)
    this.sunLight = new THREE.DirectionalLight(0xffd3a4, 2.3);
    this.sunLight.position.set(190, 68, 35);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 480;
    // La sombra sigue al jugador (ver update): frustum más estrecho y nítido sobre el Morro.
    const d = 125;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Amanecer con cielo degradado y sol bajo en el este (antes: fondo gris plano tras la camanchaca).
    this.skyDome = createSkyDome('dawn', new THREE.Vector3(190, 68, 35), 1400);
    this.scene.add(this.skyDome);

    this.terrain = new MorroTerrain(this.scene, assets);
    this.vfx = new VfxSystem(this.scene);
    this.vfx.setWind(new THREE.Vector3(-1.8, 0.25, 1.1));
    this.combat = new LandCombatSystem(this.scene, (killed) => {
      this.hitTimer = 0.35;
      this.hitKind = killed ? 'kill' : 'hit';
    });

    // Spawn player at eastern assault pampa (Chile) or Fuerte del Este front (Peru)
    const pStart = this.getSpawnPoint(playerFaction, true);
    const pYaw = this.getFacingYaw(playerFaction);

    this.player = new PlayerController(this.scene, this.camera, assets, this.terrain, audio, this.vfx, playerFaction, pStart, pYaw, {
      onFire: ({ origin, dir }) => {
        this.combat.spawnBullet(origin, dir, this.playerFaction, true, false);
      },
      onBayonet: (origin, dir) => {
        this.handlePlayerBayonet(origin, dir);
      },
      onInteract: () => {
        this.handlePlayerInteract();
      },
      onOrder: (order: SquadOrder) => {
        const labels: Record<SquadOrder, string> = {
          follow: 'Orden a escuadra: ¡Seguir formación!',
          advance: 'Orden a escuadra: ¡Avanzar sobre el objetivo!',
          hold: 'Orden a escuadra: ¡Mantener posición y fuego!',
          charge: 'Orden a escuadra: ¡CALAR BAYONETAS Y CARGAR!',
        };
        this.pushEvent(labels[order]);
      },
      onToggleMinimap: () => {
        this.minimapVisible = !this.minimapVisible;
      },
    });
    this.pushEvent(
      playerFaction === 'chile'
        ? '05:30 AM — Brigada chilena lista en la pampa oriental'
        : '05:30 AM — Guarnición peruana alerta en los bastiones del Morro'
    );

    this.playerTargetProxy = {
      id: 'player',
      faction: this.playerFaction,
      alive: true,
      position: this.player.position,
      isCrouching: false,
      takeDamage: (dmg, _headshot, source) => {
        const wasDead = this.player.dead;
        this.player.applyDamage(dmg, source);
        if (!wasDead && this.player.dead) {
          this.playerTargetProxy.alive = false;
          this.playerRespawnTimer = 4.0;
          this.allyTickets = Math.max(0, this.allyTickets - 1);
        }
      },
    };

    // Spawn 26 rigged soldiers (12 allied, 14 opposing)
    for (let i = 0; i < 12; i++) {
      const sp = this.getSpawnPoint(this.playerFaction, false, i);
      this.aiSoldiers.push(
        new AISoldier(`ally_${i}`, this.playerFaction, i < 6, assets, this.scene, sp, pYaw)
      );
    }
    const enemyFaction: Faction = this.playerFaction === 'chile' ? 'peru' : 'chile';
    const enemyYaw = this.getFacingYaw(enemyFaction);
    for (let i = 0; i < 14; i++) {
      const sp = this.getSpawnPoint(enemyFaction, false, i);
      this.aiSoldiers.push(
        new AISoldier(`enemy_${i}`, enemyFaction, false, assets, this.scene, sp, enemyYaw)
      );
    }

    // La lista de objetivos no cambia durante la batalla: se arma una sola vez.
    this.allTargets = [this.playerTargetProxy, ...this.aiSoldiers];
    this.player.aimTargets = this.allTargets;

    this.audio.startAmbience('arica_wind');
  }

  private getFacingYaw(faction: Faction): number {
    if (faction === 'chile') {
      const s = ARICA_SPAWNS.chilePlayer;
      return yawToFace(s.x, s.z, 96, 82);
    }
    const s = ARICA_SPAWNS.peruPlayer;
    return yawToFace(s.x, s.z, s.x + 26, s.z - 5);
  }

  private getSpawnPoint(faction: Faction, isPlayer: boolean, idx = 0): THREE.Vector3 {
    let p: { x: number; z: number };
    if (faction === 'chile') {
      p = isPlayer ? ARICA_SPAWNS.chilePlayer : ARICA_SPAWNS.chileAllies[idx % ARICA_SPAWNS.chileAllies.length];
    } else if (isPlayer) {
      p = ARICA_SPAWNS.peruPlayer;
    } else {
      p = getPeruReinforcementPoint(this.terrain.forts,idx);
    }
    return new THREE.Vector3(p.x, this.terrain.getHeightAt(p.x, p.z), p.z);
  }

  private handlePlayerBayonet(origin: THREE.Vector3, dir: THREE.Vector3): void {
    for (const s of this.aiSoldiers) {
      if (!s.alive || s.faction === this.playerFaction) continue;
      const toEnemy = s.position.clone().add(new THREE.Vector3(0, 1.1, 0)).sub(origin);
      const dist = toEnemy.length();
      if (dist <= 2.65 && toEnemy.normalize().dot(dir) > 0.55 && hasLineOfSight(this.terrain, origin, s.position.clone().add(new THREE.Vector3(0,1.1,0)))) {
        const wasAlive = s.alive;
        s.takeDamage(110);
        this.hitTimer = 0.35;
        this.hitKind = wasAlive && !s.alive ? 'kill' : 'hit';
        if (wasAlive && !s.alive) this.combat.playerKills += 1;
        this.audio.playExplosion('wood', 0);
        break;
      }
    }
  }

  private getNearestInteractable(): { kind: 'cannon'; cannon: FortCannonMount } | { kind: 'polvorin'; idx: number } | null {
    for (const c of this.terrain.cannons) {
      if (c.cooldown <= 0 && this.player.position.distanceTo(c.position) < 4.2) {
        return { kind: 'cannon', cannon: c };
      }
    }
    if (this.playerFaction === 'peru') {
      for (let i = 0; i < this.terrain.polvorines.length; i++) {
        const m = this.terrain.polvorines[i];
        if (!m.detonated && this.player.position.distanceTo(m.position) < 28) {
          // Allow triggering nearest polvorin via fuse wire when attackers approach
          const hasEnemyNear = this.aiSoldiers.some(
            (s) => s.alive && s.faction === 'chile' && s.position.distanceTo(m.position) < 12
          );
          if (hasEnemyNear) return { kind: 'polvorin', idx: i };
        }
      }
    }
    return null;
  }

  private handlePlayerInteract(): void {
    const inter = this.getNearestInteractable();
    if (!inter || this.cinematics.isPlaying() || this.ended || document.body.dataset.gameState !== 'playing') return;
    this.player.protectionRemaining = 0;

    if (inter.kind === 'cannon') {
      this.fireFortCannon(inter.cannon, true);
    } else if (inter.kind === 'polvorin') {
      const m = this.terrain.polvorines[inter.idx];
      m.detonated = true;
      m.mesh.visible = false;
      this.combat.triggerPolvorin(m.position, this.getAllTargets(), this.vfx, this.audio, this.camera.position);
    }
  }

  private fireFortCannon(cannon: FortCannonMount, fromPlayer: boolean): void {
    cannon.cooldown = 7.5;
    if (cannon.fireClip) {
      cannon.fireClip.reset();
      cannon.fireClip.play();
    }

    const fwd = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), cannon.yaw).normalize();
    const muzzle = cannon.position.clone().add(new THREE.Vector3(0, 1.05, 0)).addScaledVector(fwd, 1.9);
    const dir = fromPlayer
      ? this.player.getLookDirection().add(new THREE.Vector3(0, 0.05, 0)).normalize()
      : fwd.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.14, 0.08, (Math.random() - 0.5) * 0.14)).normalize();

    this.vfx.spawnMuzzleSmoke(muzzle, dir, true);
    this.audio.playCannonBoom('medium', muzzle.distanceTo(this.camera.position));
    const shooterFaction: Faction = fromPlayer ? this.playerFaction : 'peru';
    this.combat.spawnBullet(muzzle, dir, shooterFaction, fromPlayer, true);
  }

  /** Solo QA en desarrollo: estado resumido de unidades y novedades. */
  public debugUnits() {
    return {
      allyTickets: this.allyTickets,
      enemyTickets: this.enemyTickets,
      events: [...this.eventFeed],
      soldiers: this.aiSoldiers.map((s) => ({
        id: s.id,
        faction: s.faction,
        squad: s.isPlayerSquad,
        alive: s.alive,
        health: s.health,
        x: Math.round(s.position.x * 10) / 10,
        y: Math.round(s.position.y * 10) / 10,
        z: Math.round(s.position.z * 10) / 10,
      })),
    };
  }

  private pushEvent(msg: string): void {
    this.eventFeed.unshift(msg);
    if (this.eventFeed.length > 4) this.eventFeed.length = 4;
  }

  private getAllTargets(): SoldierTarget[] {
    return this.allTargets;
  }

  private countAliveSoldiers(faction: Faction | null, onlyPlayerSquad: boolean): number {
    let n = 0;
    for (const s of this.aiSoldiers) {
      if (!s.alive) continue;
      if (faction !== null && s.faction !== faction) continue;
      if (onlyPlayerSquad && !s.isPlayerSquad) continue;
      n++;
    }
    return n;
  }

  private getObjectiveFort(faction: Faction, targets: SoldierTarget[]): FortZone {
    const forts = this.terrain.forts;
    if (faction === 'chile') {
      // Attack Ciudadela or Fuerte del Este first, then Batería del Morro
      const uncapturedOuter = forts.slice(0, 2).find((f) => f.owner !== 'chile');
      return uncapturedOuter ?? forts[2];
    }
    // Peru defends whichever of its forts is most threatened. Taking the first
    // peru-owned fort always returned the Ciudadela, even once the fight had
    // moved on to the Fuerte del Este or the Batería del Morro.
    let best = forts.find((f) => f.owner === 'peru') ?? forts[2];
    let bestDist = Infinity;
    for (const f of forts) {
      if (f.owner !== 'peru') continue;
      let nearest = Infinity;
      for (const t of targets) {
        if (!t.alive || t.faction === 'peru') continue;
        const d = t.position.distanceTo(f.position);
        if (d < nearest) nearest = d;
      }
      if (nearest < bestDist) {
        bestDist = nearest;
        best = f;
      }
    }
    return best;
  }

  public startIntroCinematic(onGameplayStart: () => void): void {
    const tp = (x: number, z: number, lift: number) =>
      new THREE.Vector3(x, this.terrain.getHeightAt(x, z) + lift, z);
    const fireFromFort = (fortId: 'ciudadela' | 'este' | 'morro') => {
      const c = this.terrain.cannons.find((k) => k.fortId === fortId);
      if (c) {
        const dir = new THREE.Vector3(0,0,-1).applyAxisAngle(new THREE.Vector3(0,1,0),c.yaw);
        this.vfx.spawnMuzzleSmoke(c.position.clone().add(new THREE.Vector3(0,1.1,0)),dir,true);
        this.audio.playCannonBoom('medium',80);
        c.fireClip?.reset().play();
      }
    };
    const playerEye = this.player.getEyePosition().clone();
    const morroTop = this.terrain.getHeightAt(2, 10);

    const seq: CinematicSequence = {
      id: 'arica_intro',
      dateLabel: '7 DE JUNIO DE 1880 — 05:30 HRS',
      locationLabel: 'MORRO DE ARICA · CAMANCHACA DEL ALBA',
      subtitles:
        this.playerFaction === 'chile'
          ? [
              {
                startSec: 0.5,
                endSec: 4.5,
                speaker: 'TTE. CORONEL JUAN JOSÉ SAN MARTÍN — 4.° DE LÍNEA',
                text: '«¡Muchachos, antes de que salga el sol debemos coronar los fuertes del Este y el Morro!»',
              },
              {
                startSec: 4.9,
                endSec: 9.0,
                speaker: 'BATALLÓN DE ASALTO',
                text: 'Entre la espesa camanchaca resuenan los primeros cañonazos desde Ciudadela y las alturas de Arica.',
              },
              {
                startSec: 9.5,
                endSec: 13.0,
                speaker: 'CORONEL PEDRO LAGOS',
                text: '«¡Al asalto con bayoneta calada! ¡Arica es nuestra hoy!»',
              },
            ]
          : [
              {
                startSec: 0.5,
                endSec: 4.5,
                speaker: 'CORONEL FRANCISCO BOLOGNESI — BATERÍA DEL MORRO',
                text: '«Tengo deberes sagrados que cumplir y los cumpliré hasta quemar el último cartucho.»',
              },
              {
                startSec: 4.9,
                endSec: 9.0,
                speaker: 'VIGÍA DEL FUERTE DEL ESTE',
                text: '¡Columnas chilenas avanzan por la pendiente entre la neblina! ¡Fuego con las piezas Parrott!',
              },
              {
                startSec: 9.5,
                endSec: 13.0,
                speaker: 'CORONEL ALFONSO UGARTE',
                text: '«¡Sostengan los parapetos y preparen los polvorines!»',
              },
            ],
      shots: [
        {
          // La pampa oriental: campamento y cerros chilenos, con Este, Ciudadela y el Morro al fondo.
          durationSec: 4.5,
          posCurve: new THREE.CatmullRomCurve3([
            tp(166, 102, 10),
            tp(140, 86, 6),
          ]),
          lookCurve: new THREE.CatmullRomCurve3([
            new THREE.Vector3(96, this.terrain.getHeightAt(96, 72) + 5, 72),
            new THREE.Vector3(10, morroTop + 8, 22),
          ]),
          fovStart: 50,
          fovEnd: 44,
        },
        {
          // La bahía de Arica: isla del Alacrán, escuadra, ciudad y acantilado del Morro.
          durationSec: 4.5,
          posCurve: new THREE.CatmullRomCurve3([
            new THREE.Vector3(-76, 21, -34),
            new THREE.Vector3(-46, 26, -58),
          ]),
          lookCurve: new THREE.CatmullRomCurve3([
            new THREE.Vector3(-6, 14, -8),
            new THREE.Vector3(14, 8, -8),
          ]),
          fovStart: 48,
          fovEnd: 52,
        },
        {
          // Ascenso por la ladera este (Morro Gordo → cima) hasta la posición del jugador.
          durationSec: 4.2,
          posCurve: new THREE.CatmullRomCurve3([
            tp(38, 46, 11),
            playerEye.clone().add(new THREE.Vector3(9, 7, 11)),
            playerEye.clone(),
          ]),
          lookCurve: new THREE.CatmullRomCurve3([
            new THREE.Vector3(4, this.terrain.getHeightAt(4, 30) + 6, 30),
            playerEye.clone().addScaledVector(this.player.getLookDirection(), 20),
          ]),
          fovStart: 50,
          fovEnd: 68,
        },
      ],
      events: [
        {
          atSec: 1.5,
          skipPolicy: 'omit',
          action: () => this.audio.playBugleCall('assemble'),
        },
        {
          atSec: 5.2,
          skipPolicy: 'omit',
          action: () => fireFromFort('este'),
        },
        {
          atSec: 7.4,
          skipPolicy: 'omit',
          action: () => fireFromFort('morro'),
        },
        {
          atSec: 10.2,
          skipPolicy: 'omit',
          action: () => this.audio.playBugleCall('charge'),
        },
      ],
      onComplete: () => {
        this.battleDuration = 0;
        this.camera.fov = 68;
        this.camera.updateProjectionMatrix();
        onGameplayStart();
      },
    };

    this.cinematics.play(seq);
  }

  private playEndingCinematic(victory: boolean): void {
    const winningFaction: Faction = victory
      ? this.playerFaction
      : this.playerFaction === 'chile'
      ? 'peru'
      : 'chile';
    this.flagHoisting = true;
    this.flagHoistAnim = 0;
    this.terrain.setSummitFlagOwner(winningFaction, 0.15);

    const polePos = this.terrain.flagpoleRoot.position.clone();
    this.audio.playBugleCall(victory ? 'victory' : 'retreat');
    this.aiSoldiers.forEach((s) => {
      if (s.faction === winningFaction) s.celebrate();
    });

    this.cinematics.play({
      id: 'arica_ending',
      dateLabel: victory ? 'VICTORIA EN EL MORRO DE ARICA' : 'CAÍDA DEL BASTIÓN',
      locationLabel: '7 DE JUNIO DE 1880 — CIMA DEL MORRO',
      subtitles: [
        {
          startSec: 0.4,
          endSec: 7.8,
          speaker: winningFaction === 'chile' ? 'EJÉRCITO DE CHILE' : 'GUARNICIÓN DEL PERÚ',
          text:
            winningFaction === 'chile'
              ? 'El pabellón chileno se iza sobre la cima del Morro de Arica ante la inmensidad del Pacífico.'
              : 'La guarnición sostiene la cima del Morro entre la camanchaca que se disipa al amanecer.',
        },
      ],
      shots: [
        {
          durationSec: 8.0,
          posCurve: new THREE.CatmullRomCurve3([
            polePos.clone().add(new THREE.Vector3(14, 5.0, 16)),
            polePos.clone().add(new THREE.Vector3(15, 8.0, -12)),
            polePos.clone().add(new THREE.Vector3(-16, 9.0, -14)),
          ]),
          lookCurve: new THREE.CatmullRomCurve3([
            polePos.clone().add(new THREE.Vector3(0, 5.0, 0)),
            polePos.clone().add(new THREE.Vector3(-4, 4.0, -2)), // órbita al pabellón con el Pacífico al fondo
          ]),
          fovStart: 46,
          fovEnd: 54,
        },
      ],
      events: [
        {
          atSec: 0.3,
          action: () => {
            this.terrain.setSummitFlagOwner(winningFaction, 1.0);
          },
        },
      ],
      onComplete: () => {
        const outcome = HISTORICAL_OUTCOMES[`arica_${this.playerFaction}`];
        const fortsOwned = this.terrain.forts.filter((f) => f.owner === this.playerFaction).length;
        this.callbacks.onBattleEnd({
          battle: 'arica',
          faction: this.playerFaction,
          victory,
          durationSec: this.battleDuration,
          shotsFired: this.combat.playerShots,
          hitsLanded: this.combat.playerHits,
          enemiesDefeated: this.combat.playerKills,
          objectivesText: `${fortsOwned} / 3 fortificaciones bajo control al cierre de la batalla.`,
          historicalOutcome: victory ? outcome.win : outcome.lose,
        });
      },
    });
  }

  private updateFortCapture(dt: number, fort: FortZone): void {
    const all = this.getAllTargets();
    let chileNear = 0;
    let peruNear = 0;
    for (const t of all) {
      if (!t.alive) continue;
      if (t.position.distanceTo(fort.position) <= fort.radius) {
        if (t.faction === 'chile') chileNear += 1;
        else peruNear += 1;
      }
    }
    const net = chileNear - peruNear;
    if (net !== 0) {
      const prevOwner = fort.owner;
      fort.captureProgress = THREE.MathUtils.clamp(fort.captureProgress + net * 0.045 * dt, 0, 1);
      if (fort.captureProgress >= 0.99) fort.owner = 'chile';
      else if (fort.captureProgress <= 0.01) fort.owner = 'peru';
      if (fort.owner !== prevOwner) {
        this.pushEvent(`${fort.name} bajo control de ${fort.owner === 'chile' ? 'Chile' : 'Perú'}`);
      }
    }
  }

  public update(dt: number, _elapsed: number): void {
    // Cielo pegado a la cámara y sombra del sol siguiendo al jugador por la ladera.
    followSkyDome(this.skyDome, this.camera);
    const focus = this.player.position;
    this.sunLight.position.set(focus.x + 190, focus.y + 68, focus.z + 35);
    this.sunLight.target.position.copy(focus);

    const isCutscene = this.cinematics.isPlaying();
    const gameplayActive = !isCutscene && !this.ended && document.body.dataset.gameState === 'playing';
    this.player.setCutsceneMode(!gameplayActive);
    this.terrain.updateCannons(dt);
    if (!gameplayActive) { this.vfx.update(dt,this.camera); return; }
    this.hitTimer = Math.max(0, this.hitTimer-dt);
    if (this.hitTimer === 0) this.hitKind = '';
    const objective = this.mission.update(this.terrain.forts,this.playerFaction,this.player.position);
    if (objective.stage !== this.lastStage) { this.lastStage = objective.stage; this.pushEvent(objective.objectiveText); }

    if (this.flagHoisting) {
      this.flagHoistAnim = Math.min(1, this.flagHoistAnim + dt * 0.28);
      const winF: Faction = this.terrain.flagChileMesh?.visible ? 'chile' : 'peru';
      this.terrain.setSummitFlagOwner(winF, this.flagHoistAnim);
    }

    // Gradually clear morning camanchaca as sun rises during battle
    if (!isCutscene && !this.ended) {
      this.battleDuration += dt;
      const sunProgress = Math.min(1, this.battleDuration / 240);
      this.camanchacaFog.density = THREE.MathUtils.lerp(0.0042, 0.0020, sunProgress);
      this.sunLight.intensity = THREE.MathUtils.lerp(2.35, 3.05, sunProgress);
    }

    // Player update & respawn
    this.playerTargetProxy.isCrouching = this.player.isCrouching;
    if (!isCutscene) {
      this.player.update(dt, this.camera);
      if (this.player.dead && !this.ended && this.allyTickets > 0) {
        this.playerRespawnTimer -= dt;
        if (this.playerRespawnTimer <= 0) {
          const initial = this.getSpawnPoint(this.playerFaction,true);
          const sp = getSafeSpawn(this.terrain.forts,this.playerFaction,initial,this.terrain,this.allTargets,this.terrain.polvorines);
          const yaw = yawToFace(sp.x,sp.z,objective.waypoint.x,objective.waypoint.z);
          this.player.respawn(sp, yaw);
          this.playerTargetProxy.alive = true;
        }
      }
    }

    // Polvorin proximity trigger by Chilean steps
    if (!isCutscene && !this.ended) {
      const targets = this.getAllTargets();
      for (const m of this.terrain.polvorines) {
        if (m.detonated) continue;
        const triggered = targets.some((t) => t.alive && t.faction === 'chile' && t.position.distanceTo(m.position) < 3.4);
        if (triggered) {
          m.detonated = true;
          m.mesh.visible = false;
          this.combat.triggerPolvorin(m.position, targets, this.vfx, this.audio, this.camera.position);
          this.pushEvent('¡Detonación de polvorín minado en la ladera!');
        }
      }
    }

    // Periodic AI fortress cannon fire from Peruvian batteries
    if (!isCutscene && !this.ended) {
      this.aiCannonTimer -= dt;
      if (this.aiCannonTimer <= 0) {
        this.aiCannonTimer = 9.0 + Math.random() * 4.5;
        const readyCannon = this.terrain.cannons.find((c) => {
          if (c.cooldown > 0) return false;
          const fort = this.terrain.forts.find((f) => f.id === c.fortId);
          return fort?.owner === 'peru';
        });
        if (readyCannon) this.fireFortCannon(readyCannon, false);
      }
    }

    // Update AI soldiers & reinforcements
    const targets = this.getAllTargets();
    const allyFort = this.getObjectiveFort(this.playerFaction, targets);
    const enemyFaction: Faction = this.playerFaction === 'chile' ? 'peru' : 'chile';
    const enemyFort = this.getObjectiveFort(enemyFaction, targets);

    for (let i = 0; i < this.aiSoldiers.length; i++) {
      const s = this.aiSoldiers[i];
      let routeFort = s.faction === this.playerFaction ? allyFort : enemyFort;
      if (s.faction === 'chile') {
        const assigned = this.terrain.forts[i % 2];
        routeFort = s.isPlayerSquad ? this.terrain.forts.find(f => f.id === objective.objectiveId)! :
          assigned.owner === 'peru' ? assigned : this.terrain.forts.find(f => f.id !== 'morro' && f.owner === 'peru') ?? this.terrain.forts[2];
      } else if (!s.isPlayerSquad) {
        routeFort = this.terrain.forts.filter(f => f.owner === 'peru').sort((a,b) => s.position.distanceToSquared(a.position)-s.position.distanceToSquared(b.position))[0] ?? this.terrain.forts[2];
      }
      const obj = routeFort.position;
      const route =
        s.faction === 'chile' && routeFort.owner === 'peru' ? ARICA_ASSAULT_ROUTES[routeFort.id] : undefined;
      const res = s.update(
        dt,
        this.terrain,
        targets,
        this.player.position,
        this.player.squadOrder,
        obj,
        this.combat,
        this.vfx,
        this.audio,
        this.camera.position,
        isCutscene,
        route
      );

      if (res.diedLongAgo && !isCutscene && !this.ended) {
        if (s.faction === this.playerFaction && this.allyTickets > 0) {
          this.allyTickets -= 1;
          s.respawn(this.getSpawnPoint(s.faction, false, i), this.getFacingYaw(s.faction));
        } else if (s.faction !== this.playerFaction && this.enemyTickets > 0) {
          this.enemyTickets -= 1;
          s.respawn(this.getSpawnPoint(s.faction, false, i), this.getFacingYaw(s.faction));
        }
      }
    }

    this.combat.update(dt, this.terrain, targets, this.vfx, this.audio, this.camera.position);
    this.vfx.update(dt, this.camera);
    this.aimTimer -= dt;
    if (this.aimTimer <= 0) {
      this.aimTimer = 0.1;
      this.player.aimTarget = this.player.isAiming && this.player.aimAssistEnabled ? selectAimTarget(
        this.player.getEyePosition(),this.player.getAimDirection(),this.playerFaction,targets,this.terrain) : null;
    }

    // Fort capture & win/loss checks
    if (!isCutscene && !this.ended) {
      for (const f of this.terrain.forts) {
        this.updateFortCapture(dt, f);
      }
      this.terrain.setSummitFlagOwner(this.terrain.forts[2].owner, 1.0);

      const morroCapturedByChile = this.terrain.forts[2].owner === 'chile' && this.terrain.forts.every((f) => f.owner === 'chile');
      const chileLiving = (this.playerFaction === 'chile' ? (this.player.dead ? 0 : 1) : 0) +
        this.countAliveSoldiers('chile', false) +
        (this.playerFaction === 'chile' ? this.allyTickets : this.enemyTickets);

      const peruLiving = (this.playerFaction === 'peru' ? (this.player.dead ? 0 : 1) : 0) +
        this.countAliveSoldiers('peru', false) +
        (this.playerFaction === 'peru' ? this.allyTickets : this.enemyTickets);

      if (morroCapturedByChile) {
        this.ended = true;
        this.playEndingCinematic(this.playerFaction === 'chile');
      } else if (chileLiving <= 0) {
        this.ended = true;
        this.playEndingCinematic(this.playerFaction === 'peru');
      } else if (peruLiving <= 0) {
        this.ended = true;
        this.playEndingCinematic(this.playerFaction === 'chile');
      }

      // Update Land HUD
      const headingDeg = ((THREE.MathUtils.radToDeg(-this.player.yaw) % 360) + 360) % 360;
      const fwdX = -Math.sin(this.player.yaw);
      const fwdZ = -Math.cos(this.player.yaw);
      const inter = this.getNearestInteractable();
      const interactPrompt =
        inter?.kind === 'cannon'
          ? '[E] Disparar Cañón Parrott'
          : inter?.kind === 'polvorin'
          ? '[E] Detonar Polvorín Minado'
          : '';

      this.callbacks.onHudUpdate({
        faction: this.playerFaction,
        health: Math.round(this.player.health),
        maxHealth: this.player.maxHealth,
        recoveryDelay: this.player.recoveryDelay,
        protectionRemaining: this.player.protectionRemaining,
        respawnRemaining: this.player.dead ? Math.max(0,this.playerRespawnTimer) : 0,
        hitFeedback: this.hitKind,
        damageBearing: this.player.damageFeedbackRemaining > 0 ? this.player.damageBearing : null,
        objectiveText: objective.objectiveText,
        objectiveId: objective.objectiveId,
        objectiveDistance: Math.round(Math.hypot(objective.waypoint.x-this.player.position.x,objective.waypoint.z-this.player.position.z)),
        captureStatus: this.captureStatus(objective.objectiveId),
        aimAssistEnabled: this.player.aimAssistEnabled,
        aimTargetVisible: this.player.aimTarget?.alive ?? false,
        stamina: Math.round(this.player.stamina),
        ammoState: this.player.ammoState,
        reloadProgress: this.player.reloadProgress,
        bandages: this.player.bandages,
        weaponName: this.playerFaction === 'chile' ? 'Comblain M1871' : 'Chassepot M1866',
        perspective: this.player.perspective,
        isAiming: this.player.isAiming,
        isCrouching: this.player.isCrouching,
        isSprinting: this.player.isSprintingNow,
        speedNorm: this.player.speedNorm,
        squadOrder: this.player.squadOrder,
        squadAlive: this.countAliveSoldiers(null, true),
        allyTickets: this.allyTickets,
        enemyTickets: this.enemyTickets,
        headingDeg: Math.round(headingDeg),
        playerX: this.player.position.x,
        playerZ: this.player.position.z,
        forts: this.terrain.forts.map((f) => {
          const dx = f.position.x - this.player.position.x;
          const dz = f.position.z - this.player.position.z;
          const b = ((THREE.MathUtils.radToDeg(Math.atan2(dx, -dz)) % 360) + 360) % 360;
          this.tmpProj.set(f.position.x, f.position.y + 7, f.position.z).project(this.camera);
          const behind = this.tmpProj.z > 1;
          let sx = (this.tmpProj.x * 0.5 + 0.5) * 100;
          let sy = (-this.tmpProj.y * 0.5 + 0.5) * 100;
          if (behind) {
            sx = 100 - sx;
            sy = 100;
          }
          const onScreen = !behind && sx >= -4 && sx <= 104 && sy >= -4 && sy <= 104;
          const len = Math.hypot(dx, dz) || 1;
          const rel = Math.atan2((-fwdZ * dx + fwdX * dz) / len, (fwdX * dx + fwdZ * dz) / len);
          return {
            id: f.id,
            name: f.name,
            owner: f.owner,
            captureProgress: f.captureProgress,
            bearingDeg: Math.round(b),
            distanceMeters: Math.round(Math.hypot(dx, dz)),
            x: f.position.x,
            z: f.position.z,
            screenX: THREE.MathUtils.clamp(sx, 3, 97),
            screenY: THREE.MathUtils.clamp(sy, 8, 92),
            onScreen,
            offAngleDeg: Math.round(THREE.MathUtils.radToDeg(rel)),
          };
        }),
        soldiers: this.aiSoldiers
          .filter((s) => s.alive)
          .map((s) => ({
            x: s.position.x,
            z: s.position.z,
            faction: s.faction,
            isPlayerSquad: s.isPlayerSquad,
          })),
        polvorines: this.terrain.polvorines.map((m) => ({
          x: m.position.x,
          z: m.position.z,
          detonated: m.detonated,
        })),
        interactPrompt,
        suppression: this.player.suppression,
        eventFeed: [...this.eventFeed],
        minimapVisible: this.minimapVisible,
      });
    }
  }

  public beginGameplay(): void {
    this.player.protectionRemaining = GAMEPLAY_BALANCE.initialProtection;
    this.player.clearInput();
    this.player.setCutsceneMode(false);
  }

  private captureStatus(id: FortZone['id']): string {
    const f = this.terrain.forts.find(f => f.id === id)!;
    const nearby = this.allTargets.filter(t => t.alive && t.position.distanceTo(f.position) <= f.radius);
    const chile = nearby.some(t => t.faction === 'chile'), peru = nearby.some(t => t.faction === 'peru');
    if (chile && peru) return 'DISPUTADO · ELIMINA A LOS DEFENSORES DEL SECTOR';
    if (f.owner === this.playerFaction) return 'SECTOR ASEGURADO';
    const progress = Math.round((this.playerFaction === 'chile' ? f.captureProgress : 1-f.captureProgress)*100);
    return nearby.some(t => t.faction === this.playerFaction) ? `CAPTURANDO ${progress}%` : 'AVANZA CON TU ESCUADRA';
  }

  public applyQuality(q: QualityPreset): void {
    const size = q === 'high' ? 2048 : q === 'medium' ? 1024 : 512;
    this.sunLight.shadow.mapSize.set(size, size);
    this.sunLight.shadow.map?.dispose();
    this.sunLight.shadow.map = null;
  }

  public dispose(): void {
    this.audio.stopAmbience();
    this.player.dispose(this.camera);
    this.combat.dispose();
    this.vfx.dispose();
    this.terrain.dispose();
    this.sunLight.dispose();
    this.skyDome.geometry.dispose();
    (this.skyDome.material as THREE.Material).dispose();
    for (const s of this.aiSoldiers) {
      s.dispose();
    }
  }
}
