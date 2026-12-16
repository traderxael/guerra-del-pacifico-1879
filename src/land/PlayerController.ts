import * as THREE from 'three';
import { AssetManager } from '../core/AssetManager';
import { AudioEngine } from '../core/AudioEngine';
import { VfxSystem } from '../core/VfxSystem';
import { CameraPerspective, Faction, SquadOrder } from '../types/game';
import type { LandTerrain } from './LandTerrain';
import { LandCombatSystem, type SoldierTarget } from './LandCombatSystem';
import { GAMEPLAY_BALANCE, loadAimAssistEnabled } from '../data/gameplayBalance';
import { correctAimDirection, selectAimTarget } from './AimAssist';
import { traceLandSegment } from './LandVisibility';

export interface PlayerFireEvent {
  origin: THREE.Vector3;
  dir: THREE.Vector3;
}

export class PlayerController {
  public readonly position: THREE.Vector3;
  public yaw = Math.PI * 0.5;
  public pitch = 0;

  public readonly maxHealth = GAMEPLAY_BALANCE.maxHealth;
  public health: number = this.maxHealth;
  public stamina = 100;
  public aimTarget: SoldierTarget | null = null;
  public aimTargets: readonly SoldierTarget[] = [];
  public aimAssistEnabled = loadAimAssistEnabled();
  public recoveryDelay = 0;
  public protectionRemaining = 0;
  public damageBearing = 0;
  public damageFeedbackRemaining = 0;
  public ammoState: 'loaded' | 'empty' | 'reloading' | 'jammed' = 'loaded';
  public reloadProgress = 0;
  public bandages = 3;
  public perspective: CameraPerspective = '1p';
  public isAiming = false;
  public isCrouching = false;
  public squadOrder: SquadOrder = 'advance';
  public suppression = 0;
  public dead = false;
  public speedNorm = 0;
  public isSprintingNow = false;

  private readonly faction: Faction;
  private readonly terrain: LandTerrain;
  private readonly audio: AudioEngine;
  private readonly vfx: VfxSystem;
  private readonly scene: THREE.Scene;
  private readonly gameplayCamera: THREE.PerspectiveCamera;

  // 1st-person viewmodel
  private viewModelGroup = new THREE.Group();
  private vmRifle: THREE.Object3D;
  private vmMixer: THREE.AnimationMixer;
  private vmActions: Record<string, THREE.AnimationAction> = {};
  private vmActiveAction: THREE.AnimationAction | null = null;

  // 3rd-person soldier avatar
  public readonly tpRoot = new THREE.Group();
  private tpSoldier: THREE.Object3D;
  private tpMixer: THREE.AnimationMixer;
  private tpActions: Record<string, THREE.AnimationAction> = {};
  private tpActiveAction: THREE.AnimationAction | null = null;

  private keys = new Set<string>();
  private verticalVel = 0;
  private onGround = true;
  private reloadTimer = 0;
  /** Duración base por facción (Comblain de bloque levadizo: más rápida que el cerrojo Chassepot). */
  private reloadDuration = 2.15;
  private activeReloadDuration = 2.15;
  /** Disparos acumulados sin limpiar el arma: el Chassepot de papel se trababa tras 50–100 tiros. */
  private foulingShots = 0;
  private jamClearing = false;
  private reloadStepAudio = 0;
  private bayonetCooldown = 0;
  private fireCooldown = 0;
  private bandageTimer = 0;
  private walkBob = 0;
  private recoilPitch = 0;
  private pointerLocked = false;
  private mouseActivated = false;

  // Sensación de movimiento FPS y vectores reutilizados por frame
  private readonly planarVel = new THREE.Vector3();
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private sprintExhausted = false;
  private landingDip = 0;
  private strafeLean = 0;
  private mouseDeltaX = 0;
  private mouseDeltaY = 0;
  private tpYaw = 0;
  private readonly eyeScratch = new THREE.Vector3();
  private readonly lookScratch = new THREE.Vector3();
  private readonly camScratch = new THREE.Vector3();
  private readonly camDirScratch = new THREE.Vector3();
  private readonly desiredVmPos = new THREE.Vector3();
  private readonly desiredPosScratch = new THREE.Vector3();
  private readonly fwdScratch = new THREE.Vector3();
  private readonly aimFarScratch = new THREE.Vector3();

  private onFireCb: (ev: PlayerFireEvent) => void;
  private onBayonetCb: (origin: THREE.Vector3, dir: THREE.Vector3) => void;
  private onInteractCb: () => void;
  private onOrderCb: (order: SquadOrder) => void;
  private onToggleMinimapCb?: () => void;

  private listeners: [EventTarget, string, EventListenerOrEventListenerObject][] = [];

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    assets: AssetManager,
    terrain: LandTerrain,
    audio: AudioEngine,
    vfx: VfxSystem,
    faction: Faction,
    startPos: THREE.Vector3,
    startYaw: number,
    callbacks: {
      onFire: (ev: PlayerFireEvent) => void;
      onBayonet: (origin: THREE.Vector3, dir: THREE.Vector3) => void;
      onInteract: () => void;
      onOrder: (order: SquadOrder) => void;
      onToggleMinimap?: () => void;
    }
  ) {
    this.faction = faction;
    this.reloadDuration = faction === 'chile' ? 1.95 : 2.6;
    this.activeReloadDuration = this.reloadDuration;
    this.terrain = terrain;
    this.audio = audio;
    this.vfx = vfx;
    this.scene = scene;
    this.gameplayCamera = camera;
    this.position = startPos.clone();
    this.yaw = startYaw;
    this.tpYaw = startYaw;
    this.onFireCb = callbacks.onFire;
    this.onBayonetCb = callbacks.onBayonet;
    this.onInteractCb = callbacks.onInteract;
    this.onOrderCb = callbacks.onOrder;
    this.onToggleMinimapCb = callbacks.onToggleMinimap;

    // 1st-person rifle viewmodel attached to camera
    const rifleKey = faction === 'chile' ? 'rifle_comblain' : 'rifle_chassepot';
    const vmLoaded = assets.cloneRigged(rifleKey);
    this.vmRifle = vmLoaded.scene;
    // El viewmodel 1P no proyecta ni recibe sombras del mundo
    this.vmRifle.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = false;
        m.receiveShadow = false;
      }
    });
    // Place hip/shoulder resting offset; ADS interpolates X->0, Y->-0.056 (iron sights aligned along Z!)
    this.vmRifle.position.set(0.16, -0.17, -0.34);
    this.viewModelGroup.add(this.vmRifle);
    camera.add(this.viewModelGroup);
    if (!camera.parent) scene.add(camera);

    this.vmMixer = new THREE.AnimationMixer(this.vmRifle);
    for (const clip of vmLoaded.animations) {
      const act = this.vmMixer.clipAction(clip);
      if (clip.name !== 'Idle') {
        act.setLoop(THREE.LoopOnce, 1);
        act.clampWhenFinished = false;
      }
      this.vmActions[clip.name] = act;
    }
    this.playVmClip('Idle');

    // 3rd-person full rigged soldier avatar
    const tpLoaded = assets.cloneRigged(faction === 'chile' ? 'soldier_chile' : 'soldier_peru');
    this.tpSoldier = tpLoaded.scene;
    this.tpRoot.add(this.tpSoldier);
    this.tpRoot.position.copy(this.position);
    this.tpRoot.visible = false;
    scene.add(this.tpRoot);

    this.tpMixer = new THREE.AnimationMixer(this.tpSoldier);
    for (const clip of tpLoaded.animations) {
      const act = this.tpMixer.clipAction(clip);
      if (clip.name === 'Fire' || clip.name === 'Reload' || clip.name === 'Death') {
        act.setLoop(THREE.LoopOnce, 1);
        act.clampWhenFinished = clip.name === 'Death';
      }
      this.tpActions[clip.name] = act;
    }
    this.playTpClip('Idle');

    this.bindInputs();
  }

  private playVmClip(name: string): void {
    const act = this.vmActions[name];
    if (!act) return;
    if (this.vmActiveAction === act && name === 'Idle') return;
    act.reset();
    act.play();
    if (this.vmActiveAction && this.vmActiveAction !== act) {
      this.vmActiveAction.crossFadeTo(act, 0.1, false);
    }
    this.vmActiveAction = act;
  }

  private playTpClip(name: string): void {
    const act = this.tpActions[name];
    if (!act) return;
    if (this.tpActiveAction === act && (name === 'Idle' || name === 'Walk' || name === 'Run' || name === 'Aim')) return;
    act.reset();
    act.play();
    if (this.tpActiveAction && this.tpActiveAction !== act) {
      this.tpActiveAction.crossFadeTo(act, 0.14, false);
    }
    this.tpActiveAction = act;
  }

  private addEv(t: EventTarget, e: string, fn: EventListenerOrEventListenerObject): void {
    t.addEventListener(e, fn);
    this.listeners.push([t, e, fn]);
  }

  public clearInput(): void {
    this.keys.clear();
    this.mouseActivated = false;
    this.isAiming = false;
    this.planarVel.set(0, 0, 0);
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    this.jumpBufferTimer = 0;
    this.speedNorm = 0;
    this.isSprintingNow = false;
  }

  private acceptsInput(): boolean {
    return !this.dead && document.body.dataset.gameState === 'playing' && !this.cutsceneActive;
  }

  private cutsceneActive = false;

  private bindInputs(): void {
    const canvas = document.getElementById('game-canvas')!;

    this.addEv(document, 'pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === canvas;
    });

    this.addEv(window, 'keydown', (ev) => {
      const e = ev as KeyboardEvent;
      if (!this.acceptsInput() || e.repeat) return;
      this.keys.add(e.code);

      if (e.code === 'KeyV') {
        this.togglePerspective();
      } else if (e.code === 'Space') {
        this.jumpBufferTimer = 0.12;
      } else if (e.code === 'KeyM') {
        this.onToggleMinimapCb?.();
      } else if (e.code === 'KeyC' || e.code === 'ControlLeft') {
        this.isCrouching = !this.isCrouching;
      } else if (e.code === 'KeyR') {
        this.startReload();
      } else if (e.code === 'KeyF') {
        this.performBayonetThrust();
      } else if (e.code === 'KeyH') {
        this.startBandage();
      } else if (e.code === 'KeyE') {
        this.onInteractCb();
      } else if (e.code === 'Digit1') {
        this.squadOrder = 'follow';
        this.audio.playBugleCall('assemble');
        this.onOrderCb('follow');
      } else if (e.code === 'Digit2') {
        this.squadOrder = 'advance';
        this.audio.playBugleCall('assemble');
        this.onOrderCb('advance');
      } else if (e.code === 'Digit3') {
        this.squadOrder = 'hold';
        this.onOrderCb('hold');
      } else if (e.code === 'Digit4') {
        this.squadOrder = 'charge';
        this.audio.playBugleCall('charge');
        this.onOrderCb('charge');
      }
    });

    this.addEv(window, 'keyup', (ev) => {
      this.keys.delete((ev as KeyboardEvent).code);
    });

    this.addEv(canvas, 'mousedown', (ev) => {
      const e = ev as MouseEvent;
      if (!this.acceptsInput()) return;
      if (!this.pointerLocked && !this.mouseActivated) {
        this.mouseActivated = true;
        try {
          void Promise.resolve(canvas.requestPointerLock()).catch(() => {});
        } catch {
          // Headless browsers may reject pointer lock
        }
        return;
      }
      if (e.button === 0) {
        this.tryFire();
      } else if (e.button === 2) {
        this.isAiming = true;
      }
    });

    this.addEv(window, 'mouseup', (ev) => {
      const e = ev as MouseEvent;
      if (e.button === 2) {
        this.isAiming = false;
      }
    });

    this.addEv(canvas, 'contextmenu', (ev) => ev.preventDefault());

    this.addEv(window, 'mousemove', (ev) => {
      const e = ev as MouseEvent;
      if (!this.acceptsInput()) return;
      if (this.pointerLocked || e.buttons === 1 || e.buttons === 2) {
        const targetDelta = this.aimTarget?.position.clone().add(new THREE.Vector3(0,1.2,0)).sub(this.getEyePosition());
        const slow = this.isAiming && this.aimAssistEnabled && this.aimTarget?.alive && targetDelta &&
          targetDelta.length() <= GAMEPLAY_BALANCE.assistRange && this.getLookDirection().angleTo(targetDelta) <= GAMEPLAY_BALANCE.assistCone ? 0.65 : 1;
        const sens = (this.isAiming ? 0.0014 : 0.0024) * slow;
        this.yaw -= e.movementX * sens;
        this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens, -1.25, 1.25);
        this.mouseDeltaX += e.movementX;
        this.mouseDeltaY += e.movementY;
      }
    });
  }

  public setCutsceneMode(active: boolean): void {
    this.cutsceneActive = active;
    if (active) this.clearInput();
    this.viewModelGroup.visible = !active && this.perspective === '1p' && !this.dead;
    this.tpRoot.visible = !active && (this.perspective === '3p' || this.dead);
  }

  public togglePerspective(): void {
    this.perspective = this.perspective === '1p' ? '3p' : '1p';
    this.viewModelGroup.visible = this.perspective === '1p' && !this.dead;
    this.tpRoot.visible = this.perspective === '3p' || this.dead;
  }

  public startReload(): void {
    if (!this.acceptsInput() || this.ammoState === 'reloading' || this.ammoState === 'loaded') return;
    // Con el arma trabada, [R] despeja el atasco: tarda más, pero limpia la mitad de los residuos.
    const clearingJam = this.ammoState === 'jammed';
    this.jamClearing = clearingJam;
    this.activeReloadDuration = this.reloadDuration * (clearingJam ? 1.7 : 1);
    this.ammoState = 'reloading';
    this.reloadTimer = 0;
    this.reloadStepAudio = 0;
    this.isAiming = false;
    this.playVmClip('Reload');
    this.playTpClip('Reload');
    this.audio.playReloadClick('open');
  }

  public tryFire(): void {
    if (!this.acceptsInput() || this.fireCooldown > 0) return;
    if (this.ammoState === 'empty') {
      this.startReload();
      return;
    }
    if (this.ammoState !== 'loaded') return;

    // Fiabilidad histórica: cartucho metálico Comblain (Chile) casi nunca falla;
    // Chassepot de papel (Perú) puede trabarse, más si lleva muchos disparos sin limpiar.
    const jamChance =
      this.faction === 'chile' ? 0.01 : Math.min(0.18, 0.04 + this.foulingShots * 0.0012);
    if (Math.random() < jamChance) {
      this.ammoState = 'jammed';
      this.fireCooldown = 0.7;
      this.audio.playReloadClick('close');
      return;
    }
    this.foulingShots += 1;

    const shotDirection = this.getAimDirection();
    this.ammoState = 'empty';
    this.fireCooldown = 0.35;
    this.recoilPitch += this.isCrouching ? 0.042 : 0.068;

    this.protectionRemaining = 0;
    let dir = shotDirection;
    if (this.isAiming && this.aimAssistEnabled && this.aimTarget?.alive &&
        selectAimTarget(this.getEyePosition(), dir, this.faction, [this.aimTarget], this.terrain)) {
      const target = this.aimTarget, height = target.isCrouching ? 1.15 : 1.74;
      const directHit = LandCombatSystem.segmentEnterT(this.getEyePosition(), this.getEyePosition().addScaledVector(dir,80),
        target.position.x,target.position.z,target.position.y-0.1,target.position.y+height);
      if (directHit === null) dir = correctAimDirection(dir, this.getEyePosition(), target);
    }
    const moveSpread = this.speedNorm > 0.55 ? 0.025 : this.speedNorm > 0.15 ? 0.012 : 0;
    const spread = this.isAiming ? (this.isCrouching ? 0.004 : 0.007) : 0.024 + moveSpread;
    dir.x += (Math.random() - 0.5) * spread;
    dir.y += (Math.random() - 0.5) * spread;
    dir.z += (Math.random() - 0.5) * spread;
    dir.normalize();

    const eyePos = this.getEyePosition();
    const muzzlePos = eyePos.clone().addScaledVector(dir, 1.1).add(new THREE.Vector3(0, -0.08, 0));

    this.vfx.spawnMuzzleSmoke(muzzlePos, dir, false);
    this.audio.playRifleShot(0, this.faction === 'chile');
    this.playVmClip('Fire');
    this.playTpClip('Fire');
    this.onFireCb({ origin: eyePos, dir });
  }

  private performBayonetThrust(): void {
    if (!this.acceptsInput() || this.bayonetCooldown > 0 || this.ammoState === 'reloading') return;
    this.protectionRemaining = 0;
    this.bayonetCooldown = 0.85;
    this.isAiming = false;
    this.audio.playBayonetWhoosh();
    this.playVmClip('BayonetThrust');
    this.playTpClip('BayonetCharge');
    this.onBayonetCb(this.getEyePosition(), this.getLookDirection());
  }

  private startBandage(): void {
    if (!this.acceptsInput() || this.bandages <= 0 || this.health >= this.maxHealth || this.bandageTimer > 0) return;
    this.bandages -= 1;
    this.bandageTimer = GAMEPLAY_BALANCE.bandageDuration;
  }

  public applyDamage(amount: number, source?: THREE.Vector3): void {
    if (this.dead || this.protectionRemaining > 0 || amount <= 0) return;
    this.recoveryDelay = GAMEPLAY_BALANCE.healDelay;
    this.damageFeedbackRemaining = 0.8;
    if (source) this.damageBearing = Math.atan2(source.x - this.position.x, -(source.z - this.position.z)) + this.yaw;
    this.health = Math.max(0, this.health - amount * GAMEPLAY_BALANCE.incomingDamage);
    this.suppression = Math.min(1, this.suppression + 0.45);
    if (this.health <= 0) {
      this.dead = true;
      this.viewModelGroup.visible = false;
      this.tpRoot.visible = true;
      this.playTpClip('Death');
    }
  }

  public respawn(pos: THREE.Vector3, yaw: number): void {
    this.position.copy(pos);
    this.yaw = yaw;
    this.pitch = 0;
    this.health = this.maxHealth;
    this.stamina = 100;
    this.protectionRemaining = GAMEPLAY_BALANCE.spawnProtection;
    this.recoveryDelay = 0;
    this.bandageTimer = 0;
    this.fireCooldown = 0;
    this.bayonetCooldown = 0;
    this.verticalVel = 0;
    this.onGround = true;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.landingDip = 0;
    this.strafeLean = 0;
    this.sprintExhausted = false;
    this.tpYaw = yaw;
    this.clearInput();
    this.aimTarget = null;
    this.ammoState = 'loaded';
    this.foulingShots = 0;
    this.jamClearing = false;
    this.bandages = 3;
    this.suppression = 0;
    this.dead = false;
    this.viewModelGroup.visible = this.perspective === '1p';
    this.tpRoot.visible = this.perspective === '3p';
    this.playVmClip('Idle');
    this.playTpClip('Idle');
  }

  public getEyePosition(): THREE.Vector3 {
    const h = this.isCrouching ? 1.08 : 1.62;
    return this.position.clone().add(new THREE.Vector3(0, h, 0));
  }

  public getEyePositionInto(out: THREE.Vector3): THREE.Vector3 {
    const h = this.isCrouching ? 1.08 : 1.62;
    return out.set(this.position.x, this.position.y + h, this.position.z);
  }

  public getLookDirection(out?: THREE.Vector3): THREE.Vector3 {
    const result = out ?? new THREE.Vector3();
    const effPitch = this.pitch + this.recoilPitch;
    const cp = Math.cos(effPitch);
    return result.set(-Math.sin(this.yaw) * cp, Math.sin(effPitch), -Math.cos(this.yaw) * cp).normalize();
  }

  public getAimDirection(): THREE.Vector3 {
    const direction = this.camDirScratch.set(0, 0, -1).applyQuaternion(this.gameplayCamera.quaternion);
    if (this.perspective === '1p') return this.getLookDirection();
    const origin = this.gameplayCamera.position;
    const far = this.aimFarScratch.copy(origin).addScaledVector(direction, 160);
    const hit = traceLandSegment(this.terrain, origin, far);
    let fraction = hit?.t ?? 1;
    let point = hit?.point ?? far;
    for (const target of this.aimTargets) {
      if (!target.alive || target.faction === this.faction) continue;
      const height = target.isCrouching ? 1.15 : 1.74;
      const t = LandCombatSystem.segmentEnterT(origin, far, target.position.x, target.position.z, target.position.y - 0.1, target.position.y + height);
      if (t !== null && t < fraction) {
        fraction = t;
        point = this.camScratch.copy(origin).lerp(far, t);
      }
    }
    return point.clone().sub(this.getEyePositionInto(this.eyeScratch)).normalize();
  }

  public update(dt: number, camera: THREE.PerspectiveCamera): void {
    this.vmMixer.update(dt);
    this.tpMixer.update(dt);

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.bayonetCooldown = Math.max(0, this.bayonetCooldown - dt);
    this.suppression = Math.max(0, this.suppression - dt * 0.35);
    this.recoilPitch = THREE.MathUtils.lerp(this.recoilPitch, 0, Math.min(1, dt * 9));

    this.protectionRemaining = Math.max(0, this.protectionRemaining - dt);
    this.damageFeedbackRemaining = Math.max(0, this.damageFeedbackRemaining - dt);
    const healingTime = Math.max(0, dt - this.recoveryDelay);
    this.recoveryDelay = Math.max(0, this.recoveryDelay - dt);
    if (!this.dead) {
      if (this.bandageTimer > 0) {
        const bandageTime = Math.min(dt, this.bandageTimer);
        this.bandageTimer -= bandageTime;
        this.health = Math.min(this.maxHealth, this.health + bandageTime * GAMEPLAY_BALANCE.bandageHealing / GAMEPLAY_BALANCE.bandageDuration);
      } else if (healingTime > 0) {
        this.health = Math.min(this.maxHealth, this.health + GAMEPLAY_BALANCE.healRate * healingTime);
      }
    }

    // Manual single-shot reload progression (con duración según arma/atasco)
    if (this.ammoState === 'reloading') {
      this.reloadTimer += dt;
      this.reloadProgress = Math.min(1, this.reloadTimer / this.activeReloadDuration);
      if (this.reloadStepAudio === 0 && this.reloadProgress > 0.38) {
        this.reloadStepAudio = 1;
        this.audio.playReloadClick('insert');
      } else if (this.reloadStepAudio === 1 && this.reloadProgress > 0.78) {
        this.reloadStepAudio = 2;
        this.audio.playReloadClick('close');
      }
      if (this.reloadTimer >= this.activeReloadDuration) {
        this.ammoState = 'loaded';
        this.reloadProgress = 1;
        if (this.jamClearing) {
          this.foulingShots = Math.floor(this.foulingShots / 2);
          this.jamClearing = false;
        }
        this.playVmClip('Idle');
      }
    }

    // Temporizadores de respuesta FPS
    this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    this.landingDip *= Math.exp(-7 * dt);

    // Movement
    let moveF = 0;
    let moveR = 0;
    if (!this.dead) {
      if (this.keys.has('KeyW')) moveF += 1;
      if (this.keys.has('KeyS')) moveF -= 1;
      if (this.keys.has('KeyD')) moveR += 1;
      if (this.keys.has('KeyA')) moveR -= 1;
    }

    const hasInput = moveF !== 0 || moveR !== 0;
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    const shiftHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const wantsSprint =
      shiftHeld &&
      hasInput &&
      moveF > 0 &&
      !this.isAiming &&
      !this.isCrouching &&
      !this.sprintExhausted &&
      this.stamina > 1;
    this.isSprintingNow = wantsSprint;
    if (wantsSprint) {
      this.stamina = Math.max(0, this.stamina - 14 * dt);
      if (this.stamina <= 0) this.sprintExhausted = true;
    } else {
      this.stamina = Math.min(100, this.stamina + (hasInput ? 12 : 20) * dt);
      if (this.sprintExhausted && this.stamina > 20) this.sprintExhausted = false;
    }

    let speed = this.isCrouching ? 2.5 : wantsSprint ? 6.6 : 4.2;
    if (this.isAiming) speed *= 0.62;
    if (this.health / this.maxHealth < 0.35) speed *= 0.82;

    let desX = 0;
    let desZ = 0;
    if (hasInput) {
      desX = fwdX * moveF + rightX * moveR;
      desZ = fwdZ * moveF + rightZ * moveR;
      const len = Math.hypot(desX, desZ) || 1;
      desX = (desX / len) * speed;
      desZ = (desZ / len) * speed;
    }
    const accelRate = this.onGround ? (hasInput ? 11 : 15) : 2.4;
    const k = 1 - Math.exp(-accelRate * dt);
    this.planarVel.x += (desX - this.planarVel.x) * k;
    this.planarVel.z += (desZ - this.planarVel.z) * k;
    if (!hasInput && Math.hypot(this.planarVel.x, this.planarVel.z) < 0.01) {
      this.planarVel.set(0, 0, 0);
    }

    if (this.planarVel.x !== 0 || this.planarVel.z !== 0) {
      const prevX = this.position.x;
      const prevZ = this.position.z;
      this.desiredPosScratch.set(prevX + this.planarVel.x * dt, 0, prevZ + this.planarVel.z * dt);
      this.terrain.resolveMovement(this.position, this.desiredPosScratch, 0.45);
      this.position.x = this.desiredPosScratch.x;
      this.position.z = this.desiredPosScratch.z;
      if (dt > 1e-4) {
        const actualVx = (this.position.x - prevX) / dt;
        const actualVz = (this.position.z - prevZ) / dt;
        if (Math.abs(actualVx) < Math.abs(this.planarVel.x) * 0.5) this.planarVel.x = actualVx;
        if (Math.abs(actualVz) < Math.abs(this.planarVel.z) * 0.5) this.planarVel.z = actualVz;
      }
    }

    const horizSpeed = Math.hypot(this.planarVel.x, this.planarVel.z);
    const isMoving = horizSpeed > 0.25;
    this.speedNorm = THREE.MathUtils.clamp(horizSpeed / 6.6, 0, 1);

    // Jump (coyote time + jump buffer + altura variable) & terrain height clamping
    if (this.onGround) this.coyoteTimer = 0.12;
    if (this.jumpBufferTimer > 0 && !this.dead && (this.onGround || this.coyoteTimer > 0)) {
      this.verticalVel = 6.2;
      this.onGround = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.isCrouching = false;
    }
    if (!this.keys.has('Space') && this.verticalVel > 3.0) this.verticalVel = 3.0;
    this.verticalVel = Math.max(-18, this.verticalVel - 18.5 * dt);
    this.position.y += this.verticalVel * dt;

    const groundY = this.terrain.getHeightAt(this.position.x, this.position.z);
    if (this.position.y <= groundY) {
      if (!this.onGround && this.verticalVel < -4) {
        this.landingDip = Math.min(0.18, -this.verticalVel * 0.015);
      }
      this.position.y = groundY;
      this.verticalVel = 0;
      this.onGround = true;
    } else if (this.position.y > groundY + 0.02) {
      this.onGround = false;
    }

    // Viewmodel bob, weapon sway & smooth ADS iron-sight alignment
    if (isMoving && this.onGround) {
      this.walkBob += dt * (wantsSprint ? 12 : 7.5);
    }
    const bobAmp = isMoving && this.onGround ? THREE.MathUtils.clamp(horizSpeed / 5, 0.2, 1.3) * 0.008 : 0;
    const bobX = isMoving ? Math.sin(this.walkBob) * bobAmp : 0;
    const bobY = isMoving ? Math.abs(Math.cos(this.walkBob)) * bobAmp * 1.25 : Math.sin(performance.now() * 0.002) * 0.002;
    const swayScale = this.isAiming ? 0.0006 : 0.0016;
    const swayYaw = THREE.MathUtils.clamp(-this.mouseDeltaX * swayScale, -0.07, 0.07);
    const swayPitch = THREE.MathUtils.clamp(this.mouseDeltaY * swayScale * 0.8, -0.05, 0.05);
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    this.vmRifle.rotation.y = THREE.MathUtils.lerp(this.vmRifle.rotation.y, swayYaw, Math.min(1, dt * 18));
    this.vmRifle.rotation.x = THREE.MathUtils.lerp(this.vmRifle.rotation.x, swayPitch, Math.min(1, dt * 18));

    if (this.isAiming && this.ammoState !== 'reloading') {
      this.desiredVmPos.set(0.0, -0.056, -0.24);
    } else {
      this.desiredVmPos.set(0.16 + bobX, -0.17 + bobY - this.landingDip * 0.6, -0.34);
    }
    this.vmRifle.position.lerp(this.desiredVmPos, Math.min(1, dt * 14));

    const targetFov = this.isAiming && this.perspective === '1p' ? 46 : wantsSprint && this.perspective === '1p' ? 73 : 68;
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 11));
      camera.updateProjectionMatrix();
    }

    // Update 3rd-person soldier avatar & animation state
    this.tpRoot.position.copy(this.position);
    const desiredTpYaw = this.isAiming || horizSpeed < 0.6 ? this.yaw : Math.atan2(-this.planarVel.x, -this.planarVel.z);
    let yawDiff = desiredTpYaw - this.tpYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.tpYaw += yawDiff * Math.min(1, dt * 10);
    this.tpRoot.rotation.y = this.tpYaw;
    if (!this.dead && this.ammoState !== 'reloading' && this.fireCooldown <= 0 && this.bayonetCooldown <= 0) {
      if (wantsSprint) this.playTpClip('Run');
      else if (isMoving) this.playTpClip('Walk');
      else if (this.isAiming) this.playTpClip('Aim');
      else this.playTpClip('Idle');
    }

    // Position active gameplay camera
    this.strafeLean = THREE.MathUtils.lerp(this.strafeLean, this.dead ? 0 : -moveR * 0.025, Math.min(1, dt * 8));
    const eye = this.getEyePositionInto(this.eyeScratch);
    const effectivePitch = THREE.MathUtils.clamp(this.pitch + this.recoilPitch, -1.25, 1.3);
    if (this.perspective === '1p' && !this.dead) {
      camera.position.set(eye.x, eye.y - this.landingDip, eye.z);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = this.yaw;
      camera.rotation.x = effectivePitch;
      camera.rotation.z = this.strafeLean;
    } else {
      const cp = Math.cos(effectivePitch * 0.7);
      this.camDirScratch.set(Math.sin(this.yaw) * cp, -Math.sin(effectivePitch * 0.7), Math.cos(this.yaw) * cp);
      this.camScratch.copy(eye);
      this.camScratch.y -= this.landingDip - 0.35;
      this.camScratch.x += rightX * 0.55;
      this.camScratch.z += rightZ * 0.55;
      this.camScratch.addScaledVector(this.camDirScratch, 3.2);
      const camGround = this.terrain.getHeightAt(this.camScratch.x, this.camScratch.z) + 0.5;
      if (this.camScratch.y < camGround) this.camScratch.y = camGround;
      if (camera.position.distanceToSquared(this.camScratch) > 900) {
        camera.position.copy(this.camScratch);
      } else {
        camera.position.lerp(this.camScratch, Math.min(1, dt * 20));
      }
      const obstruction = traceLandSegment(this.terrain, eye, camera.position);
      if (obstruction) {
        const dist = eye.distanceTo(camera.position);
        if (dist > 0.001) {
          camera.position.lerpVectors(eye, camera.position, Math.max(0, obstruction.t - 0.18 / dist));
        }
      }
      if (!this.dead) this.tpRoot.visible = camera.position.distanceToSquared(eye) > 0.81;
      const lookTarget = this.fwdScratch.copy(eye).addScaledVector(this.getLookDirection(this.lookScratch), 18);
      camera.lookAt(lookTarget);
    }
  }

  public dispose(camera: THREE.PerspectiveCamera): void {
    for (const [t, e, fn] of this.listeners) {
      t.removeEventListener(e, fn);
    }
    this.listeners = [];
    this.disposeRigged(this.vmMixer, this.vmRifle);
    this.disposeRigged(this.tpMixer, this.tpSoldier);
    camera.remove(this.viewModelGroup);
    this.scene.remove(this.tpRoot);
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // ignore
      }
    }
  }

  private disposeRigged(mixer: THREE.AnimationMixer, root: THREE.Object3D): void {
    mixer.stopAllAction();
    mixer.uncacheRoot(root);
    root.traverse((obj) => {
      const skinned = obj as THREE.SkinnedMesh;
      if (skinned.isSkinnedMesh && !obj.userData.sharedSkeleton) {
        skinned.skeleton.dispose();
      }
    });
    // Geometry and materials are shared with the AssetManager cache: never dispose them here.
  }
}
