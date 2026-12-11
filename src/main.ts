import './styles/main.css';
import * as THREE from 'three';
import { CinematicDirector } from './cinematics/CinematicDirector';
import { AssetManager } from './core/AssetManager';
import { AudioEngine } from './core/AudioEngine';
import { ActiveScene, Engine } from './core/Engine';
import { VfxSystem } from './core/VfxSystem';
import { LandScene } from './land/LandScene';
import { NavalScene } from './naval/NavalScene';
import { OceanSurface, getWaveHeightAndNormal } from './naval/OceanShader';
import { BattleId, BattleStats, Faction, GameState, QualityPreset } from './types/game';
import { HudController } from './ui/HudController';
import { MenuSystem } from './ui/MenuSystem';

class MenuDioramaScene implements ActiveScene {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;
  private ocean: OceanSurface;
  private vfx: VfxSystem;
  private huascar: THREE.Object3D;
  private esmeralda: THREE.Object3D;
  private mixers: THREE.AnimationMixer[] = [];
  private smokeTimer = 0;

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
    this.vfx = new VfxSystem(this.scene);

    const hLoaded = assets.cloneStatic('huascar');
    this.huascar = hLoaded.scene;
    this.huascar.position.set(-22, 0, -18);
    this.huascar.rotation.y = -0.35;
    this.scene.add(this.huascar);
    if (hLoaded.animations.length > 0) {
      const m = new THREE.AnimationMixer(this.huascar);
      hLoaded.animations.forEach((c) => m.clipAction(c).play());
      this.mixers.push(m);
    }

    const eLoaded = assets.cloneStatic('esmeralda');
    this.esmeralda = eLoaded.scene;
    this.esmeralda.position.set(28, 0, 14);
    this.esmeralda.rotation.y = 0.28;
    this.scene.add(this.esmeralda);
    if (eLoaded.animations.length > 0) {
      const m = new THREE.AnimationMixer(this.esmeralda);
      eLoaded.animations.forEach((c) => m.clipAction(c).play());
      this.mixers.push(m);
    }
  }

  public update(dt: number, elapsed: number): void {
    this.ocean.update(elapsed);
    this.mixers.forEach((m) => m.update(dt));

    const wH = getWaveHeightAndNormal(this.huascar.position.x, this.huascar.position.z, elapsed);
    this.huascar.position.y = wH.height;
    this.huascar.rotation.z = Math.sin(elapsed * 0.9) * 0.03;

    const wE = getWaveHeightAndNormal(this.esmeralda.position.x, this.esmeralda.position.z, elapsed);
    this.esmeralda.position.y = wE.height;
    this.esmeralda.rotation.z = Math.cos(elapsed * 0.85) * 0.035;

    this.smokeTimer += dt;
    if (this.smokeTimer > 0.25) {
      this.smokeTimer = 0;
      const tipH = this.huascar.getObjectByName('Smokestack_Tip');
      if (tipH) {
        const p = new THREE.Vector3();
        tipH.getWorldPosition(p);
        this.vfx.spawnCoalSmoke(p);
      }
      const tipE = this.esmeralda.getObjectByName('Smokestack_Tip');
      if (tipE) {
        const p = new THREE.Vector3();
        tipE.getWorldPosition(p);
        this.vfx.spawnCoalSmoke(p);
      }
    }

    const ang = elapsed * 0.07;
    this.camera.position.set(Math.sin(ang) * 78, 18 + Math.sin(elapsed * 0.2) * 2.5, Math.cos(ang) * 78);
    this.camera.lookAt(0, 4, 0);
    this.vfx.update(dt, this.camera);
  }

  public dispose(): void {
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

  constructor() {
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.engine = new Engine(canvas);
    this.cinematics = new CinematicDirector((scale) => this.engine.setTimeScale(scale));
    this.engine.setTickHook((rawDt, camera) => this.cinematics.update(rawDt, camera));

    this.menu = new MenuSystem({
      onStartBattle: (battle, faction) => this.startBattle(battle, faction),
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
      if (e.code === 'Escape') {
        if (this.gameState === 'playing') this.pauseGame();
        else if (this.gameState === 'paused') this.resumeGame();
      }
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
    this.cinematics.cancel();
    this.hud.hide();
    this.engine.setPaused(false);
    this.navalScene = null;
    this.landScene = null;
    this.engine.setScene(new MenuDioramaScene(this.engine, this.assets));
    this.setState('menu');
    this.menu.showMainMenu();
  }

  public startBattle(battle: BattleId, faction: Faction): void {
    this.audio.unlock();
    this.cinematics.cancel();
    this.menu.hide();
    this.hud.hide();
    this.engine.setPaused(false);
    this.activeBattle = battle;
    this.activeFaction = faction;
    this.navalScene = null;
    this.landScene = null;

    if (battle === 'iquique') {
      const scene = new NavalScene(this.engine, this.assets, this.audio, this.cinematics, faction, {
        onHudUpdate: (s) => {
          if (this.gameState === 'playing') this.hud.updateNaval(s);
        },
        onBattleEnd: (stats) => this.handleBattleEnd(stats),
      });
      this.navalScene = scene;
      this.engine.setScene(scene);
      this.setState('cutscene');
      scene.startIntroCinematic(() => {
        this.setState('playing');
      });
    } else {
      const scene = new LandScene(this.engine, this.assets, this.audio, this.cinematics, faction, {
        onHudUpdate: (s) => {
          if (this.gameState === 'playing') this.hud.updateLand(s);
        },
        onBattleEnd: (stats) => this.handleBattleEnd(stats),
      });
      this.landScene = scene;
      this.engine.setScene(scene);
      this.setState('cutscene');
      scene.startIntroCinematic(() => {
        this.setState('playing');
      });
    }
  }

  private replayCurrentIntro(): void {
    this.startBattle(this.activeBattle, this.activeFaction);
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
    this.menu.showResult(stats);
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
      startBattle: (battle: BattleId, faction: Faction) => this.startBattle(battle, faction),
      skipCinematic: () => this.cinematics.skip(),
      togglePerspective: () => {
        if (this.landScene) this.landScene.player.togglePerspective();
      },
      triggerFire: () => {
        if (this.navalScene && this.gameState === 'playing') this.navalScene.firePlayerMain();
        if (this.landScene && this.gameState === 'playing') this.landScene.player.tryFire();
      },
      returnToMenu: () => this.returnToMenu(),
    };
  }
}

new GameApp();
