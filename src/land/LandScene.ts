import * as THREE from 'three';
import { CinematicDirector, CinematicSequence } from '../cinematics/CinematicDirector';
import { AssetManager } from '../core/AssetManager';
import { AudioEngine } from '../core/AudioEngine';
import { ActiveScene, Engine } from '../core/Engine';
import { VfxSystem } from '../core/VfxSystem';
import { HISTORICAL_OUTCOMES } from '../data/historicalData';
import { DifficultyPreset } from '../core/Difficulty';
import { BattleStats, Faction, LandHudState, QualityPreset, SquadOrder } from '../types/game';
import { LandCombatSystem, SoldierTarget } from './LandCombatSystem';
import { FortCannonMount, FortZone, MorroTerrain } from './MorroTerrain';
import { PlayerController } from './PlayerController';
import { AISoldier } from './SquadAI';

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
  private hemiLight: THREE.HemisphereLight;
  private camanchacaFog: THREE.FogExp2;

  private allyTickets = 36;
  private enemyTickets = 36;
  private preset: DifficultyPreset;
  private battleDuration = 0;
  private playerRespawnTimer = 0;
  private ended = false;
  private aiCannonTimer = 4.0;
  private flagHoistAnim = 0;
  private flagHoisting = false;
  private eventFeed: string[] = [];
  public minimapVisible = true;

  constructor(
    engine: Engine,
    assets: AssetManager,
    audio: AudioEngine,
    cinematics: CinematicDirector,
    playerFaction: Faction,
    callbacks: LandSceneCallbacks,
    preset: DifficultyPreset
  ) {
    this.playerFaction = playerFaction;
    this.audio = audio;
    this.cinematics = cinematics;
    this.callbacks = callbacks;
    this.preset = preset;
    this.allyTickets = preset.tickets;
    this.enemyTickets = preset.tickets;

    this.camera = new THREE.PerspectiveCamera(68, window.innerWidth / Math.max(1, window.innerHeight), 0.12, 1600);
    // 05:30 AM coastal dawn camanchaca mist
    const fogColor = new THREE.Color('#7f8a96');
    this.scene.background = fogColor;
    this.camanchacaFog = new THREE.FogExp2('#7f8a96', 0.0085);
    this.scene.fog = this.camanchacaFog;
    this.scene.environment = engine.getEnvMap('arica_dawn');

    this.hemiLight = new THREE.HemisphereLight(0xa5b9cf, 0x4b3b2c, 0.72);
    this.scene.add(this.hemiLight);

    // Low golden dawn sun rising from the East (+X)
    this.sunLight = new THREE.DirectionalLight(0xffbd7c, 2.35);
    this.sunLight.position.set(190, 68, 35);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 480;
    const d = 165;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);

    this.terrain = new MorroTerrain(this.scene, assets);
    this.vfx = new VfxSystem(this.scene);
    this.vfx.setWind(new THREE.Vector3(-1.8, 0.25, 1.1));
    this.combat = new LandCombatSystem(this.scene);

    // Spawn player at eastern assault ridge (Chile) or Fuerte del Este / Morro (Peru)
    const pStart = this.getSpawnPoint(playerFaction, true);
    const pYaw = playerFaction === 'chile' ? Math.PI * 0.52 : -Math.PI * 0.48;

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
      takeDamage: (dmg) => {
        this.player.applyDamage(dmg * this.preset.damageTaken);
        if (this.player.dead) {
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
    const enemyYaw = enemyFaction === 'chile' ? Math.PI * 0.52 : -Math.PI * 0.48;
    for (let i = 0; i < 14; i++) {
      const sp = this.getSpawnPoint(enemyFaction, false, i);
      this.aiSoldiers.push(
        new AISoldier(`enemy_${i}`, enemyFaction, false, assets, this.scene, sp, enemyYaw, {
          spreadScale: this.preset.enemySpread,
          fireIntervalScale: this.preset.enemyCadence,
          damageScale: this.preset.damageDealt,
        })
      );
    }

    // La lista de objetivos no cambia durante la batalla: se arma una sola vez.
    this.allTargets = [this.playerTargetProxy, ...this.aiSoldiers];

    this.audio.startAmbience('arica_wind');
  }

  private getSpawnPoint(faction: Faction, isPlayer: boolean, idx = 0): THREE.Vector3 {
    if (faction === 'chile') {
      const bx = isPlayer ? 124 : 114 + (idx % 4) * 5.5;
      const bz = isPlayer ? 12 : -26 + idx * 5.2;
      return new THREE.Vector3(bx, this.terrain.getHeightAt(bx, bz), bz);
    }
    // Peru garrisons Ciudadela, Fuerte del Este & Morro
    if (isPlayer) {
      const f = this.terrain.forts[1]; // Fuerte del Este front line
      return new THREE.Vector3(f.position.x + 2, f.position.y, f.position.z + 2);
    }
    const fort = this.terrain.forts[idx % 3];
    const ang = (idx * 1.9) % (Math.PI * 2);
    const x = fort.position.x + Math.cos(ang) * 7;
    const z = fort.position.z + Math.sin(ang) * 7;
    return new THREE.Vector3(x, this.terrain.getHeightAt(x, z), z);
  }

  private handlePlayerBayonet(origin: THREE.Vector3, dir: THREE.Vector3): void {
    for (const s of this.aiSoldiers) {
      if (!s.alive || s.faction === this.playerFaction) continue;
      const toEnemy = s.position.clone().add(new THREE.Vector3(0, 1.1, 0)).sub(origin);
      const dist = toEnemy.length();
      if (dist <= 2.65 && toEnemy.normalize().dot(dir) > 0.55) {
        const wasAlive = s.alive;
        s.takeDamage(110);
        this.combat.playerHits += 1;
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
    if (!inter) return;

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

  private getObjectiveForFaction(faction: Faction, targets: SoldierTarget[]): THREE.Vector3 {
    const forts = this.terrain.forts;
    if (faction === 'chile') {
      // Attack Ciudadela or Fuerte del Este first, then Batería del Morro
      const uncapturedOuter = forts.slice(0, 2).find((f) => f.owner !== 'chile');
      return (uncapturedOuter ?? forts[2]).position;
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
    return best.position;
  }

  public startIntroCinematic(onGameplayStart: () => void): void {
    const eastRidge = new THREE.Vector3(115, this.terrain.getHeightAt(115, 8), 8);
    const este = this.terrain.forts[1].position;
    const morro = this.terrain.forts[2].position;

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
          durationSec: 4.5,
          posCurve: new THREE.CatmullRomCurve3([
            eastRidge.clone().add(new THREE.Vector3(14, 3.5, 16)),
            eastRidge.clone().add(new THREE.Vector3(-4, 4.2, -12)),
          ]),
          lookCurve: new THREE.CatmullRomCurve3([
            eastRidge.clone().add(new THREE.Vector3(-12, 2.2, 0)),
            este.clone().add(new THREE.Vector3(0, 4, 0)),
          ]),
          fovStart: 50,
          fovEnd: 44,
        },
        {
          durationSec: 4.5,
          posCurve: new THREE.CatmullRomCurve3([
            este.clone().add(new THREE.Vector3(24, 9, 22)),
            morro.clone().add(new THREE.Vector3(28, 14, 18)),
          ]),
          lookCurve: new THREE.CatmullRomCurve3([
            este.clone().add(new THREE.Vector3(0, 2.5, 0)),
            morro.clone().add(new THREE.Vector3(-4, 5, 0)),
          ]),
          fovStart: 46,
          fovEnd: 50,
        },
        {
          durationSec: 4.2,
          posCurve: new THREE.CatmullRomCurve3([
            morro.clone().add(new THREE.Vector3(-16, 18, -18)),
            this.player.getEyePosition().add(new THREE.Vector3(10, 8, 12)),
            this.player.getEyePosition(),
          ]),
          lookCurve: new THREE.CatmullRomCurve3([
            morro.clone().add(new THREE.Vector3(0, 4, 0)),
            this.player.getEyePosition().addScaledVector(this.player.getLookDirection(), 18),
          ]),
          fovStart: 50,
          fovEnd: 68,
        },
      ],
      events: [
        {
          atSec: 1.5,
          action: () => this.audio.playBugleCall('assemble'),
        },
        {
          atSec: 5.2,
          action: () => {
            if (this.terrain.cannons[1]) this.fireFortCannon(this.terrain.cannons[1], false);
          },
        },
        {
          atSec: 7.4,
          action: () => {
            if (this.terrain.cannons[2]) this.fireFortCannon(this.terrain.cannons[2], false);
          },
        },
        {
          atSec: 10.2,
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
            polePos.clone().add(new THREE.Vector3(16, 4.5, 16)),
            polePos.clone().add(new THREE.Vector3(10, 7.5, -18)),
            polePos.clone().add(new THREE.Vector3(-14, 11.0, -14)),
          ]),
          lookCurve: new THREE.CatmullRomCurve3([
            polePos.clone().add(new THREE.Vector3(0, 6.0, 0)),
            polePos.clone().add(new THREE.Vector3(-35, -8.0, -5)), // Pan over 130m Pacific cliff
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
    const isCutscene = this.cinematics.isPlaying();
    this.player.setCutsceneMode(isCutscene);
    this.terrain.updateCannons(dt);

    if (this.flagHoisting) {
      this.flagHoistAnim = Math.min(1, this.flagHoistAnim + dt * 0.28);
      const winF: Faction = this.terrain.flagChileMesh?.visible ? 'chile' : 'peru';
      this.terrain.setSummitFlagOwner(winF, this.flagHoistAnim);
    }

    // Gradually clear morning camanchaca as sun rises during battle
    if (!isCutscene && !this.ended) {
      this.battleDuration += dt;
      const sunProgress = Math.min(1, this.battleDuration / 240);
      this.camanchacaFog.density = THREE.MathUtils.lerp(0.0085, 0.0046, sunProgress);
      this.sunLight.intensity = THREE.MathUtils.lerp(2.35, 3.05, sunProgress);
    }

    // Player update & respawn
    this.playerTargetProxy.isCrouching = this.player.isCrouching;
    if (!isCutscene) {
      this.player.update(dt, this.camera);
      if (this.player.dead && !this.ended) {
        if (!this.preset.playerRespawn) {
          // Realista: una sola vida. Si el jugador cae, la batalla termina.
          this.ended = true;
          this.playEndingCinematic(false);
        } else if (this.allyTickets > 0) {
          this.playerRespawnTimer -= dt;
          if (this.playerRespawnTimer <= 0) {
            const sp = this.getSpawnPoint(this.playerFaction, true);
            const yaw = this.playerFaction === 'chile' ? Math.PI * 0.52 : -Math.PI * 0.48;
            this.player.respawn(sp, yaw);
            this.playerTargetProxy.alive = true;
          }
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
        const readyCannon = this.terrain.cannons.find(
          (c, idx) => c.cooldown <= 0 && this.terrain.forts[Math.min(idx, 2)].owner === 'peru'
        );
        if (readyCannon) this.fireFortCannon(readyCannon, false);
      }
    }

    // Update AI soldiers & reinforcements
    const targets = this.getAllTargets();
    const allyObj = this.getObjectiveForFaction(this.playerFaction, targets);
    const enemyFaction: Faction = this.playerFaction === 'chile' ? 'peru' : 'chile';
    const enemyObj = this.getObjectiveForFaction(enemyFaction, targets);

    for (let i = 0; i < this.aiSoldiers.length; i++) {
      const s = this.aiSoldiers[i];
      const obj = s.faction === this.playerFaction ? allyObj : enemyObj;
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
        isCutscene
      );

      if (res.diedLongAgo && !isCutscene && !this.ended) {
        if (s.faction === this.playerFaction && this.allyTickets > 0) {
          this.allyTickets -= 1;
          s.respawn(this.getSpawnPoint(s.faction, false, i), s.faction === 'chile' ? Math.PI * 0.52 : -Math.PI * 0.48);
        } else if (s.faction !== this.playerFaction && this.enemyTickets > 0) {
          this.enemyTickets -= 1;
          s.respawn(this.getSpawnPoint(s.faction, false, i), s.faction === 'chile' ? Math.PI * 0.52 : -Math.PI * 0.48);
        }
      }
    }

    this.combat.update(dt, this.terrain, targets, this.vfx, this.audio, this.camera.position);
    this.vfx.update(dt, this.camera);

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
        stamina: Math.round(this.player.stamina),
        ammoState: this.player.ammoState,
        reloadProgress: this.player.reloadProgress,
        bandages: this.player.bandages,
        weaponName: this.playerFaction === 'chile' ? 'Comblain M1871' : 'Chassepot M1866',
        perspective: this.player.perspective,
        isAiming: this.player.isAiming,
        isCrouching: this.player.isCrouching,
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
          return {
            id: f.id,
            name: f.name,
            owner: f.owner,
            captureProgress: f.captureProgress,
            bearingDeg: Math.round(b),
            distanceMeters: Math.round(Math.hypot(dx, dz)),
            x: f.position.x,
            z: f.position.z,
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
    for (const s of this.aiSoldiers) {
      s.dispose();
    }
  }
}
