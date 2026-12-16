import './styles/main.css';
import * as THREE from 'three';
import { CinematicDirector } from './cinematics/CinematicDirector';
import { AssetManager } from './core/AssetManager';
import { AudioEngine } from './core/AudioEngine';
import { ActiveScene, Engine } from './core/Engine';
import { VfxSystem } from './core/VfxSystem';
import { LandScene } from './land/LandScene';
import { NavalScene } from './naval/NavalScene';
import { OceanSurface, getWaveHeight } from './naval/OceanShader';
import { ShipWakeSystem } from './naval/ShipWake';
import { BattleId, BattleStats, Faction, GameState, QualityPreset } from './types/game';
import { HudController } from './ui/HudController';
import { MenuSystem } from './ui/MenuSystem';
import { markBattleCompleted } from './data/campaignData';
import { loadAimAssistEnabled, saveAimAssistEnabled } from './data/gameplayBalance';

class MenuDioramaScene implements ActiveScene {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;
  private ocean: OceanSurface;
  private wakes: ShipWakeSystem;
  private vfx: VfxSystem;
  private ships: THREE.Object3D[] = [];
  private mixers: THREE.AnimationMixer[] = [];
  private smokeTimer = 0;
  private wakeTimer = 0;

  constructor(engine: Engine, assets: AssetManager) {
    this.camera = new THREE.PerspectiveCamera(46, window.innerWidth / Math.max(1, window.innerHeight), 0.5, 2500);
    this.scene.background = new THREE.Color('#7f9bb5');
    this.scene.fog = new THREE.FogExp2('#7f9bb5', 0.0014);
    this.scene.environment = engine.getEnvMap('iquique_morning');

    this.scene.add(new THREE.HemisphereLight(0xdbeeff, 0x2a455a, 0.9));
    const sun = new THREE.DirectionalLight(0xffdcb0, 2.8);
    sun.position.set(160, 75, -140);
    this.scene.add(sun);

    this.ocean = new OceanSurface(2200, 128, new THREE.Color('#7f9bb5'), 0.0014);
    this.scene.add(this.ocean.mesh);
    this.wakes = new ShipWakeSystem(this.scene);
    this.vfx = new VfxSystem(this.scene);

    const setups: [ 'huascar' | 'esmeralda' | 'cochrane', [number, number, number], number ][] = [
      ['huascar', [-26, 0, -18], -0.35],
      ['esmeralda', [26, 0, 14], 0.28],
      ['cochrane', [2, 0, -52], 0.12],
    ];
    for (const [key, pos, rot] of setups) {
      const loaded = assets.cloneRigged(key);
      loaded.scene.position.set(pos[0], pos[1], pos[2]);
      loaded.scene.rotation.y = rot;
      this.scene.add(loaded.scene);
      this.ships.push(loaded.scene);
      if (loaded.animations.length > 0) {
        const m = new THREE.AnimationMixer(loaded.scene);
        loaded.animations.forEach((c) => m.clipAction(c).play());
        this.mixers.push(m);
      }
    }
  }

  public update(dt: number, elapsed: number): void {
    this.ocean.update(elapsed);
    this.wakes.update(dt);
    this.mixers.forEach((m) => m.update(dt));

    this.ships.forEach((s, idx) => {
      s.position.y = getWaveHeight(s.position.x, s.position.z, elapsed) + 0.25;
      s.rotation.z = Math.sin(elapsed * 0.9 + idx) * 0.03;
    });

    this.smokeTimer += dt;
    if (this.smokeTimer > 0.28) {
      this.smokeTimer = 0;
      for (const s of this.ships) {
        const tip = s.getObjectByName('Smokestack_Tip');
        if (tip) {
          const p = new THREE.Vector3();
          tip.getWorldPosition(p);
          this.vfx.spawnCoalSmoke(p);
        }
      }
    }

    this.wakeTimer += dt;
    if (this.wakeTimer > 0.24) {
      this.wakeTimer = 0;
      for (const s of this.ships) {
        const fwd = new THREE.Vector3(0, 0, -1).applyAxisAngle(THREE.Object3D.DEFAULT_UP, s.rotation.y);
        const right = new THREE.Vector3(1, 0, 0).applyAxisAngle(THREE.Object3D.DEFAULT_UP, s.rotation.y);
        this.wakes.emitShipWake(s.position, fwd, right, 60, 11, 5.5);
      }
    }

    const ang = elapsed * 0.07;
    this.camera.position.set(Math.sin(ang) * 86, 20 + Math.sin(elapsed * 0.2) * 2.5, Math.cos(ang) * 86);
    this.camera.lookAt(0, 4, -12);
    this.vfx.update(dt, this.camera);
  }

  public dispose(): void {
    this.mixers.forEach((m) => m.stopAllAction());
    for (const s of this.ships) {
      s.traverse((obj) => {
        const skinned = obj as THREE.SkinnedMesh;
        if (skinned.isSkinnedMesh && !obj.userData.sharedSkeleton) {
          skinned.skeleton.dispose();
        }
      });
      this.scene.remove(s);
    }
    this.wakes.dispose();
    this.vfx.dispose();
    this.ocean.dispose();
  }
}

class GameApp {
  private engine: Engine;
  private assets = new AssetManager();
  private audio = new AudioEngine();
  private hud = new HudController();
  private cinematics: CinematicDirector;
  private menu: MenuSystem;

  private gameState: GameState = 'loading';
  private activeBattle: BattleId = 'iquique';
  private activeFaction: Faction = 'chile';
  private navalScene: NavalScene | null = null;
  private landScene: LandScene | null = null;
  private activeCampaignChapter: string | null = null;
  private aimAssistEnabled = loadAimAssistEnabled();

  constructor() {
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.engine = new Engine(canvas);
    this.cinematics = new CinematicDirector((scale) => this.engine.setTimeScale(scale));
    this.engine.setTickHook((rawDt, camera) => this.cinematics.update(rawDt, camera));

    this.menu = new MenuSystem({
      onStartBattle: (battle, faction, skipIntro) => {
        if (!skipIntro) this.activeCampaignChapter = null;
        this.startBattle(battle, faction, false, skipIntro);
      },
      onCampaignBattle: (chapter, battle, faction, skipIntro) => {
        this.activeCampaignChapter = chapter;
        this.startBattle(battle,faction,false,skipIntro);
      },
      onOpenCampaign: () => { this.returnToMenu(); this.menu.showCampaignList(); },
      onSetAimAssist: (enabled) => {
        this.aimAssistEnabled = enabled;
        if (this.landScene) this.landScene.player.aimAssistEnabled = enabled;
        return saveAimAssistEnabled(enabled);
      },
      onPreviewCinematic: (battle, faction) => this.startBattle(battle, faction, true),
      onResume: () => this.resumeGame(),
      onReturnToMenu: () => this.returnToMenu(),
      onReplayCinematic: () => this.replayCurrentIntro(),
      onToggleMute: () => {
        this.audio.unlock();
        this.audio.setMuted(!this.audio.isMuted());
        return this.audio.isMuted();
      },
      onToggleQuality: () => {
        const order: QualityPreset[] = ['high', 'medium', 'low'];
        const next = order[(order.indexOf(this.engine.getQuality()) + 1) % order.length];
        this.engine.applyQuality(next);
        return next;
      },
    });

    const unlockOnce = () => {
      this.audio.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce);
    window.addEventListener('keydown', unlockOnce);

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'Escape') {
        if (this.gameState === 'playing') this.pauseGame();
        else if (this.gameState === 'paused') this.resumeGame();
      }
    });

    window.addEventListener('blur', () => {
      if (this.gameState === 'playing') this.pauseGame();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.gameState === 'playing') {
        this.pauseGame();
      }
    });

    this.exposeDebugApi();
    void this.boot();
  }

  private setState(state: GameState): void {
    if (state !== 'playing') {
      this.landScene?.player.clearInput();
      this.navalScene?.clearInput();
    }
    this.gameState = state;
    document.body.dataset.gameState = state;
  }

  private async boot(): Promise<void> {
    this.setState('loading');
    const bar = document.getElementById('loading-bar-fill') as HTMLElement;
    const status = document.getElementById('loading-status') as HTMLElement;
    const overlay = document.getElementById('loading-overlay') as HTMLElement;

    try {
      await this.assets.preloadAll((loaded, total, label) => {
        const pct = Math.round((loaded / Math.max(1, total)) * 100);
        bar.style.width = `${pct}%`;
        status.textContent = `Cargando ${label} (${loaded}/${total})...`;
      });
    } catch (err) {
      status.textContent = err instanceof Error ? err.message : 'Error al cargar los modelos 3D.';
      return;
    }

    overlay.classList.add('hidden');
    this.engine.start();
    this.returnToMenu();
  }

  public returnToMenu(): void {
    this.activeCampaignChapter = null;
    this.cinematics.cancel();
    this.hud.hide();
    this.engine.setPaused(false);
    this.navalScene = null;
    this.landScene = null;
    this.engine.setScene(new MenuDioramaScene(this.engine, this.assets));
    this.setState('menu');
    this.menu.showMainMenu();
  }

  public startBattle(battle: BattleId, faction: Faction, previewOnly = false, skipIntro = false): void {
    this.audio.unlock();
    this.cinematics.cancel();
    this.menu.hide();
    this.hud.hide();
    this.engine.setPaused(false);
    this.activeBattle = battle;
    this.activeFaction = faction;
    this.navalScene = null;
    this.landScene = null;

    const onDone = previewOnly
      ? () => {
          this.returnToMenu();
          this.setState('gallery');
          this.menu.showCinematicsGallery();
        }
      : () => {
          this.setState('ready');
          this.engine.setPaused(true);
          this.menu.showReady(battle, faction, () => {
            this.menu.hide();
            this.setState('playing');
            this.landScene?.beginGameplay();
            this.navalScene?.beginGameplay();
            this.engine.setPaused(false);
          });
        };

    if (battle === 'iquique' || battle === 'angamos') {
      const scene = new NavalScene(this.engine, this.assets, this.audio, this.cinematics, battle, faction, {
        onHudUpdate: (s) => {
          if (this.gameState === 'playing') this.hud.updateNaval(s);
        },
        onBattleEnd: (stats) => this.handleBattleEnd(stats),
      });
      this.navalScene = scene;
      this.engine.setScene(scene);
      this.setState('cutscene');
      if (skipIntro && !previewOnly) onDone();
      else scene.startIntroCinematic(onDone);
    } else {
      const scene = new LandScene(this.engine, this.assets, this.audio, this.cinematics, faction, {
        onHudUpdate: (s) => {
          if (this.gameState === 'playing') this.hud.updateLand(s);
        },
        onBattleEnd: (stats) => this.handleBattleEnd(stats),
      });
      this.landScene = scene;
      scene.player.aimAssistEnabled = this.aimAssistEnabled;
      this.engine.setScene(scene);
      this.setState('cutscene');
      if (skipIntro && !previewOnly) onDone();
      else scene.startIntroCinematic(onDone);
    }
  }

  private replayCurrentIntro(): void {
    this.startBattle(this.activeBattle, this.activeFaction, false);
  }

  private pauseGame(): void {
    this.setState('paused');
    this.engine.setPaused(true);
    this.hud.hide();
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // ignore
      }
    }
    this.menu.showPause();
  }

  private resumeGame(): void {
    this.menu.hide();
    this.engine.setPaused(false);
    this.setState('playing');
  }

  private handleBattleEnd(stats: BattleStats): void {
    const persisted = stats.victory ? markBattleCompleted(stats.battle,stats.faction) : null;
    this.hud.hide();
    this.setState(stats.victory ? 'victory' : 'defeat');
    this.engine.setPaused(true);
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // ignore
      }
    }
    this.menu.showResult(stats, this.activeCampaignChapter, persisted?.saved !== false);
  }

  private exposeDebugApi(): void {
    const debugRequested = new URLSearchParams(window.location.search).has('debug');
    if (!import.meta.env.DEV && !debugRequested) return;
    (window as unknown as { __GAME__: unknown }).__GAME__ = {
      getState: () => this.gameState,
      getFps: () => this.engine.getFps(),
      getLoadedModels: () => this.assets.getLoadedKeys(),
      getRendererInfo: () => ({
        geometries: this.engine.renderer.info.memory.geometries,
        textures: this.engine.renderer.info.memory.textures,
        programs: this.engine.renderer.info.programs?.length ?? 0,
        frame: this.engine.renderer.info.render.frame,
        calls: this.engine.renderer.info.render.calls,
        triangles: this.engine.renderer.info.render.triangles,
      }),
      getSceneStats: () => {
        const scene = this.engine.getActiveScene()?.scene;
        if (!scene) return null;
        let skinnedMeshes = 0;
        const skeletons = new Set<THREE.Skeleton>();
        let boneTextures = 0;
        scene.traverse((obj) => {
          const sm = obj as THREE.SkinnedMesh;
          if (!sm.isSkinnedMesh) return;
          skinnedMeshes++;
          if (!skeletons.has(sm.skeleton)) {
            skeletons.add(sm.skeleton);
            if (sm.skeleton.boneTexture) boneTextures++;
          }
        });
        return { skinnedMeshes, skeletons: skeletons.size, boneTextures };
      },
      startBattle: (battle: BattleId, faction: Faction) => this.startBattle(battle, faction, false),
      openGallery: () => {
        this.setState('gallery');
        this.menu.showCinematicsGallery();
      },
      previewCinematic: (battle: BattleId, faction: Faction) => this.startBattle(battle, faction, true),
      skipCinematic: () => this.cinematics.skip(),
      togglePerspective: () => {
        if (this.landScene) this.landScene.player.togglePerspective();
      },
      toggleMinimap: () => {
        if (this.navalScene) this.navalScene.minimapVisible = !this.navalScene.minimapVisible;
        if (this.landScene) this.landScene.minimapVisible = !this.landScene.minimapVisible;
      },
      triggerFire: () => {
        if (this.navalScene && this.gameState === 'playing') this.navalScene.firePlayerMain();
        if (this.landScene && this.gameState === 'playing') this.landScene.player.tryFire();
      },
      teleportLand: (x: number, z: number, yaw?: number, pitch?: number) => {
        const scene = this.landScene;
        if (!scene) return false;
        const y = scene.terrain.getHeightAt(x, z);
        scene.player.position.set(x, y, z);
        if (yaw !== undefined) scene.player.yaw = yaw;
        if (pitch !== undefined) scene.player.pitch = pitch;
        return true;
      },
      getLandSnapshot: () => {
        const scene = this.landScene;
        if (!scene) return null;
        return {
          state: this.gameState,
          player: { x: scene.player.position.x, y: scene.player.position.y, z: scene.player.position.z, yaw: scene.player.yaw, pitch: scene.player.pitch },
          ammo: scene.player.ammoState,
          stamina: scene.player.stamina,
          squadOrder: scene.player.squadOrder,
          aimTarget: scene.player.aimTarget?.id ?? null,
          perspective: scene.player.perspective,
          health: scene.player.health,
          forts: scene.terrain.forts.map((f) => ({
            id: f.id,
            owner: f.owner,
            progress: f.captureProgress,
            x: f.position.x,
            y: f.position.y,
            z: f.position.z,
          })),
          cannons: scene.terrain.cannons.map((c) => ({ id: c.id, fortId: c.fortId, x: c.position.x, y: c.position.y, z: c.position.z })),
          polvorines: scene.terrain.polvorines.map((m) => ({ id: m.id, x: m.position.x, z: m.position.z, detonated: m.detonated })),
          units: scene.debugUnits(),
        };
      },
      returnToMenu: () => this.returnToMenu(),
    };
  }
}

new GameApp();
