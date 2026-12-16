import * as THREE from 'three';
import { QualityPreset } from '../types/game';

export type EnvPreset = 'iquique_morning' | 'arica_dawn';

export interface ActiveScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update(dt: number, elapsed: number): void;
  dispose(): void;
  applyQuality?(q: QualityPreset): void;
}

export class Engine {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly canvas: HTMLCanvasElement;
  private activeScene: ActiveScene | null = null;
  private rafId: number | null = null;
  private lastTime = 0;
  private elapsed = 0;
  private timeScale = 1.0;
  private paused = false;
  private quality: QualityPreset = 'high';
  private fps = 60;
  private autoQualityDisabled = false;
  private slowFramesTimer = 0;
  private autoQualityCooldown = 0;
  private envCache = new Map<EnvPreset, THREE.Texture>();
  private resizeHandler: () => void;
  private tickHook: ((rawDt: number, camera: THREE.PerspectiveCamera) => void) | null = null;
  private needsRender = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.applyQuality('high', true);

    this.resizeHandler = () => this.onResize();
    window.addEventListener('resize', this.resizeHandler);
    this.onResize();
  }

  /**
   * Versión automática (del bucle de frames) solo baja un escalón tras ~2,5 s
   * bajo 38 FPS, con enfriamiento para no oscilar. Si el jugador cambia la
   * calidad a mano en el menú, el automático se desactiva (respeta su elección).
   */
  public applyQuality(q: QualityPreset, automatic = false): void {
    if (!automatic) this.autoQualityDisabled = true;
    this.quality = q;
    const maxDpr = q === 'high' ? 2 : q === 'medium' ? 1.25 : 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.shadowMap.enabled = q !== 'low';
    this.activeScene?.applyQuality?.(q);
  }

  public getQuality(): QualityPreset {
    return this.quality;
  }

  public getFps(): number {
    return Math.round(this.fps);
  }

  public setTimeScale(scale: number): void {
    this.timeScale = Math.max(0.05, Math.min(2.0, scale));
  }

  public setTickHook(hook: ((rawDt: number, camera: THREE.PerspectiveCamera) => void) | null): void {
    this.tickHook = hook;
  }

  public setPaused(p: boolean): void {
    this.paused = p;
  }

  public getEnvMap(preset: EnvPreset): THREE.Texture {
    const cached = this.envCache.get(preset);
    if (cached) return cached;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const skyScene = new THREE.Scene();

    const topColor = preset === 'iquique_morning' ? new THREE.Color('#3b6fa0') : new THREE.Color('#273752');
    const horizonColor = preset === 'iquique_morning' ? new THREE.Color('#c8dce8') : new THREE.Color('#d49a6a');
    const groundColor = preset === 'iquique_morning' ? new THREE.Color('#14354d') : new THREE.Color('#4a3c2c');

    const domeGeo = new THREE.SphereGeometry(50, 24, 16);
    const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uTop: { value: topColor },
        uHorizon: { value: horizonColor },
        uGround: { value: groundColor },
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uHorizon;
        uniform vec3 uGround;
        varying vec3 vPos;
        void main() {
          float h = normalize(vPos).y;
          vec3 col = h >= 0.0
            ? mix(uHorizon, uTop, pow(h, 0.55))
            : mix(uHorizon, uGround, pow(-h, 0.5));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    skyScene.add(new THREE.Mesh(domeGeo, domeMat));

    const sun = new THREE.DirectionalLight(preset === 'iquique_morning' ? 0xfff3d6 : 0xffb36b, 4.0);
    sun.position.set(18, preset === 'iquique_morning' ? 14 : 6, -12);
    skyScene.add(sun);

    const rt = pmrem.fromScene(skyScene, 0.04);
    domeGeo.dispose();
    domeMat.dispose();
    pmrem.dispose();

    this.envCache.set(preset, rt.texture);
    return rt.texture;
  }

  public setScene(next: ActiveScene): void {
    if (this.activeScene) {
      this.activeScene.dispose();
    }
    this.activeScene = next;
    next.applyQuality?.(this.quality);
    this.onResize();
  }

  public getActiveScene(): ActiveScene | null {
    return this.activeScene;
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastTime = performance.now();
    const loop = (now: number) => {
      this.rafId = requestAnimationFrame(loop);
      const rawDt = Math.min((now - this.lastTime) * 0.001, 0.05);
      this.lastTime = now;

      if (rawDt > 0.0001) {
        const instFps = 1.0 / rawDt;
        this.fps = this.fps * 0.9 + instFps * 0.1;
      }

      // Escalado automático de calidad ante caídas sostenidas de FPS.
      if (!this.autoQualityDisabled && !this.paused) {
        this.autoQualityCooldown -= rawDt;
        if (this.fps < 38 && this.quality !== 'low' && this.autoQualityCooldown <= 0) {
          this.slowFramesTimer += rawDt;
          if (this.slowFramesTimer > 2.5) {
            this.applyQuality(this.quality === 'high' ? 'medium' : 'low', true);
            this.autoQualityCooldown = 4;
            this.slowFramesTimer = 0;
          }
        } else {
          this.slowFramesTimer = 0;
        }
      }

      if (this.activeScene) {
        if (!this.paused) {
          const dt = rawDt * this.timeScale;
          this.elapsed += dt;
          this.activeScene.update(dt, this.elapsed);
          if (this.tickHook) {
            this.tickHook(rawDt, this.activeScene.camera);
          }
          this.renderer.render(this.activeScene.scene, this.activeScene.camera);
        } else if (this.needsRender) {
          this.renderer.render(this.activeScene.scene, this.activeScene.camera);
        }
        this.needsRender = false;
      }
    };
    this.rafId = requestAnimationFrame(loop);
  }

  private onResize(): void {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    this.renderer.setSize(w, h, false);
    if (this.activeScene) {
      this.activeScene.camera.aspect = w / h;
      this.activeScene.camera.updateProjectionMatrix();
      this.needsRender = true;
    }
  }

  public dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.resizeHandler);
    this.activeScene?.dispose();
    this.envCache.forEach((tex) => tex.dispose());
    this.renderer.dispose();
  }
}
