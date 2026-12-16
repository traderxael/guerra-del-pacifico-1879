import * as THREE from 'three';
import { AssetManager } from '../core/AssetManager';
import { AudioEngine } from '../core/AudioEngine';
import { VfxSystem } from '../core/VfxSystem';
import { Faction, ShipDamageState } from '../types/game';
import { getWaveHeight } from './OceanShader';
import { ShipWakeSystem } from './ShipWake';

export interface ShipConfig {
  id: 'huascar' | 'esmeralda' | 'cochrane' | 'blanco';
  modelKey: 'huascar' | 'esmeralda' | 'cochrane';
  name: string;
  faction: Faction;
  maxSpeedKnots: number;
  turnRateDegPerSec: number;
  length: number;
  beam: number;
  armorStrength: number; // 0.15 for wood, 0.78 Huáscar, 0.86 Cochrane/Blanco
  hasTurret: boolean;
  broadsideDamage: number;
  /** Palliser antiblindaje (Chile en Angamos) vs. granada ordinaria (Huáscar/Esmeralda). */
  apShells: boolean;
  shellLabel: string;
}

export const HUASCAR_CFG: ShipConfig = {
  id: 'huascar',
  modelKey: 'huascar',
  name: 'Monitor Huáscar',
  faction: 'peru',
  maxSpeedKnots: 12.25,
  turnRateDegPerSec: 12.5,
  length: 59.4,
  beam: 10.7,
  armorStrength: 0.78,
  hasTurret: true,
  broadsideDamage: 24,
  // Histórico: los Palliser antiblindaje peruanos no llegaron a tiempo para Angamos.
  apShells: false,
  shellLabel: 'Granada ordinaria de 300 lb',
};

export const ESMERALDA_CFG: ShipConfig = {
  id: 'esmeralda',
  modelKey: 'esmeralda',
  name: 'Corbeta Esmeralda',
  faction: 'chile',
  maxSpeedKnots: 4.8,
  turnRateDegPerSec: 10.5,
  length: 61.0,
  beam: 9.4,
  armorStrength: 0.15,
  hasTurret: false,
  broadsideDamage: 7.5,
  apShells: false,
  shellLabel: 'Bala maciza de 40 lb (ánima lisa)',
};

export const COCHRANE_CFG: ShipConfig = {
  id: 'cochrane',
  modelKey: 'cochrane',
  name: 'Blindado Almirante Cochrane',
  faction: 'chile',
  maxSpeedKnots: 12.8,
  turnRateDegPerSec: 11.5,
  length: 64.0,
  beam: 14.0,
  armorStrength: 0.86,
  hasTurret: false,
  broadsideDamage: 15.5,
  apShells: true,
  shellLabel: 'Palliser antiblindaje de 250 lb',
};

export const BLANCO_CFG: ShipConfig = {
  id: 'blanco',
  modelKey: 'cochrane',
  name: 'Blindado Blanco Encalada',
  faction: 'chile',
  maxSpeedKnots: 11.0,
  turnRateDegPerSec: 10.8,
  length: 64.0,
  beam: 14.0,
  armorStrength: 0.84,
  hasTurret: false,
  broadsideDamage: 14.0,
  apShells: true,
  shellLabel: 'Palliser antiblindaje de 250 lb',
};

export interface FiredProjectileSpec {
  origin: THREE.Vector3;
  velocity: THREE.Vector3;
  caliber: 'light' | 'medium' | 'heavy300';
  damage: number;
  owner: ShipController;
  apShell: boolean;
}

export class ShipController {
  public readonly cfg: ShipConfig;
  public readonly root = new THREE.Group();
  public readonly model: THREE.Object3D;

  private turretNode: THREE.Object3D | null = null;
  private gunsNode: THREE.Object3D | null = null;
  private rudderNode: THREE.Object3D | null = null;
  private propellerNode: THREE.Object3D | null = null;
  private smokestackTip: THREE.Object3D | null = null;
  private portGuns: THREE.Object3D[] = [];
  private stbdGuns: THREE.Object3D[] = [];
  private flagMixer: THREE.AnimationMixer | null = null;

  public state: ShipDamageState;
  public velocity = new THREE.Vector3();
  private speedMetersPerSec = 0;
  private targetTurretYaw = 0;
  private currentTurretYaw = 0;
  private smokeTimer = 0;
  private wakeTimer = 0;
  private fireVfxTimer = 0;
  public sunk = false;
  public sinkProgress = 0;
  public ramCooldown = 0;
  public protectionRemaining = 0;
  public gunElevationRad = 0.08;

  private fwdVec = new THREE.Vector3();
  private rightVec = new THREE.Vector3();

  constructor(cfg: ShipConfig, assets: AssetManager, startPos: THREE.Vector3, startHeadingRad: number) {
    this.cfg = cfg;
    const loaded = assets.cloneRigged(cfg.modelKey);
    this.model = loaded.scene;
    this.root.add(this.model);
    this.root.position.copy(startPos);
    this.root.rotation.y = startHeadingRad;

    this.turretNode = this.model.getObjectByName('Turret_Coles') ?? null;
    this.gunsNode = this.model.getObjectByName('Guns_Elevation') ?? null;
    this.rudderNode = this.model.getObjectByName('Rudder') ?? null;
    this.propellerNode = this.model.getObjectByName('Propeller') ?? null;
    this.smokestackTip = this.model.getObjectByName('Smokestack_Tip') ?? null;

    this.model.traverse((obj) => {
      if (obj.name.startsWith('Port_Gun_')) this.portGuns.push(obj);
      if (obj.name.startsWith('Stbd_Gun_')) this.stbdGuns.push(obj);
    });

    if (loaded.animations.length > 0) {
      this.flagMixer = new THREE.AnimationMixer(this.model);
      for (const clip of loaded.animations) {
        const act = this.flagMixer.clipAction(clip);
        act.play();
      }
    }

    this.state = {
      name: cfg.name,
      faction: cfg.faction,
      hull: 100,
      flooding: 0,
      boilers: cfg.id === 'esmeralda' ? 52 : 100,
      rudder: 100,
      fire: 0,
      crew: 100,
      speedKnots: 0,
      telegraph: 1,
      rudderDeg: 0,
      headingDeg: THREE.MathUtils.radToDeg(-startHeadingRad) % 360,
      reloadMain: 1,
      reloadAlt: 1,
      damageControlCooldown: 0,
    };
  }

  public getForward(): THREE.Vector3 {
    return this.fwdVec.set(0, 0, -1).applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.root.rotation.y).normalize();
  }

  public getRight(): THREE.Vector3 {
    return this.rightVec.set(1, 0, 0).applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.root.rotation.y).normalize();
  }

  public getBowPosition(): THREE.Vector3 {
    return this.root.position.clone().addScaledVector(this.getForward(), this.cfg.length * 0.48);
  }

  public getSpeedMPS(): number {
    return this.speedMetersPerSec;
  }

  public adjustTelegraph(delta: number): void {
    this.state.telegraph = Math.max(-1, Math.min(3, this.state.telegraph + delta));
  }

  public setTelegraph(val: number): void {
    this.state.telegraph = Math.max(-1, Math.min(3, Math.round(val)));
  }

  public steerRudder(inputDir: number, dt: number): void {
    if (Math.abs(inputDir) > 0.01) {
      this.state.rudderDeg = THREE.MathUtils.clamp(this.state.rudderDeg + inputDir * 36 * dt, -35, 35);
    } else {
      this.state.rudderDeg = THREE.MathUtils.lerp(this.state.rudderDeg, 0, Math.min(1, dt * 0.6));
    }
  }

  public aimTurretAtWorldPoint(target: THREE.Vector3): void {
    if (!this.cfg.hasTurret) return;
    const local = this.root.worldToLocal(target.clone());
    const desiredYaw = Math.atan2(-local.x, -local.z);
    this.targetTurretYaw = desiredYaw;
  }

  public setGunElevationFromDistance(dist: number, isHeavy: boolean): void {
    const v = isHeavy ? 148 : 132;
    const g = 18.0;
    const sin2 = Math.min(0.92, (dist * g) / (v * v));
    this.gunElevationRad = Math.max(0.03, Math.min(0.42, 0.5 * Math.asin(sin2)));
  }

  public fireMainBattery(aimPoint: THREE.Vector3, vfx: VfxSystem, audio: AudioEngine): FiredProjectileSpec[] {
    if (this.sunk || this.state.reloadMain < 1) return [];
    const specs: FiredProjectileSpec[] = [];

    if (this.cfg.hasTurret && this.turretNode) {
      this.state.reloadMain = 0;
      const turretWorldPos = new THREE.Vector3();
      this.turretNode.getWorldPosition(turretWorldPos);
      const turretWorldQuat = new THREE.Quaternion();
      this.turretNode.getWorldQuaternion(turretWorldQuat);

      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(turretWorldQuat).normalize();
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(turretWorldQuat).normalize();

      const dist = turretWorldPos.distanceTo(aimPoint);
      this.setGunElevationFromDistance(dist, true);

      for (const sideOffset of [-0.85, 0.85]) {
        const muzzle = turretWorldPos
          .clone()
          .add(new THREE.Vector3(0, 1.45, 0))
          .addScaledVector(fwd, 5.2)
          .addScaledVector(right, sideOffset);

        const dir = fwd
          .clone()
          .add(new THREE.Vector3(0, Math.tan(this.gunElevationRad), 0))
          .normalize();
        const spread = new THREE.Vector3((Math.random() - 0.5) * 0.018, (Math.random() - 0.5) * 0.012, (Math.random() - 0.5) * 0.018);
        dir.add(spread).normalize();

        specs.push({
          origin: muzzle,
          velocity: dir.multiplyScalar(148),
          caliber: 'heavy300',
          damage: this.cfg.broadsideDamage,
          owner: this,
          apShell: this.cfg.apShells,
        });
        vfx.spawnMuzzleSmoke(muzzle, fwd, true);
      }
      audio.playCannonBoom('heavy300', 0);
      return specs;
    }

    // Esmeralda / Cochrane / Blanco Encalada broadside
    this.state.reloadMain = 0;
    const localTarget = this.root.worldToLocal(aimPoint.clone());
    const useStarboard = localTarget.x >= 0;
    const gunList = useStarboard ? this.stbdGuns : this.portGuns;
    const sideSign = useStarboard ? 1 : -1;
    const broadsideDir = this.getRight().clone().multiplyScalar(sideSign).normalize();
    const dist = this.root.position.distanceTo(aimPoint);
    const isHeavyArmoredBroadside = this.cfg.modelKey === 'cochrane';
    this.setGunElevationFromDistance(dist, isHeavyArmoredBroadside);

    const activeGuns = gunList.length > 0 ? gunList : [this.root];
    for (let i = 0; i < activeGuns.length; i++) {
      const gPos = new THREE.Vector3();
      activeGuns[i].getWorldPosition(gPos);
      if (gunList.length === 0) {
        gPos.addScaledVector(broadsideDir, 4.5).add(new THREE.Vector3(0, 2.3, 0));
      } else {
        gPos.addScaledVector(broadsideDir, 1.4);
      }

      const dir = broadsideDir
        .clone()
        .add(new THREE.Vector3(0, Math.tan(this.gunElevationRad), 0))
        .normalize();
      dir.x += (Math.random() - 0.5) * 0.026;
      dir.y += (Math.random() - 0.5) * 0.014;
      dir.z += (Math.random() - 0.5) * 0.026;
      dir.normalize();

      specs.push({
        origin: gPos,
        velocity: dir.multiplyScalar(isHeavyArmoredBroadside ? 146 : 132),
        caliber: isHeavyArmoredBroadside ? 'heavy300' : 'medium',
        damage: this.cfg.broadsideDamage,
        owner: this,
        apShell: this.cfg.apShells,
      });
      if (i % 2 === 0 || isHeavyArmoredBroadside) {
        vfx.spawnMuzzleSmoke(gPos, broadsideDir, true);
      }
    }
    audio.playCannonBoom(isHeavyArmoredBroadside ? 'heavy300' : 'medium', 0);
    return specs;
  }

  public fireSecondaryGuns(aimPoint: THREE.Vector3, vfx: VfxSystem, audio: AudioEngine): FiredProjectileSpec[] {
    if (this.sunk || this.state.reloadAlt < 1) return [];
    this.state.reloadAlt = 0;

    const toTarget = aimPoint.clone().sub(this.root.position).setY(0).normalize();
    const muzzle = this.root.position.clone().add(new THREE.Vector3(0, 2.7, 0)).addScaledVector(toTarget, 5.2);
    const dist = this.root.position.distanceTo(aimPoint);
    this.setGunElevationFromDistance(dist, false);

    const dir = toTarget.clone().add(new THREE.Vector3(0, Math.tan(this.gunElevationRad), 0)).normalize();
    dir.x += (Math.random() - 0.5) * 0.025;
    dir.z += (Math.random() - 0.5) * 0.025;
    dir.normalize();

    vfx.spawnMuzzleSmoke(muzzle, toTarget, true);
    audio.playCannonBoom('light', 0);
    return [
      {
        origin: muzzle,
        velocity: dir.multiplyScalar(132),
        caliber: 'light',
        damage: 9,
        owner: this,
        apShell: false,
      },
    ];
  }

  public triggerDamageControl(): boolean {
    if (this.sunk || this.state.damageControlCooldown > 0) return false;
    this.state.damageControlCooldown = 14;
    this.state.fire = Math.max(0, this.state.fire - 55);
    this.state.flooding = Math.max(0, this.state.flooding - 30);
    this.state.rudder = Math.min(100, this.state.rudder + 20);
    return true;
  }

  public applyHit(
    impactPos: THREE.Vector3,
    incomingDir: THREE.Vector3,
    baseDamage: number,
    caliber: 'light' | 'medium' | 'heavy300',
    vfx: VfxSystem,
    audio: AudioEngine,
    listenerPos: THREE.Vector3,
    apShell = false
  ): { ricochet: boolean; damageDealt: number } {
    if (this.protectionRemaining > 0) return { ricochet: false, damageDealt: 0 };
    const fwd = this.getForward();
    const right = this.getRight();
    const hitOffset = impactPos.clone().sub(this.root.position).setY(0);
    const degenerate = hitOffset.lengthSq() < 1e-6;
    const hitVec = hitOffset.normalize();
    const sideDot = degenerate ? 1 : Math.abs(hitVec.dot(right));
    const bowDot = degenerate ? 1 : Math.abs(hitVec.dot(fwd));
    const incidenceCos = Math.max(Math.abs(incomingDir.dot(right)) * sideDot, Math.abs(incomingDir.dot(fwd)) * bowDot);

    // Granada ordinaria de 300 lb rebotando en casamata gruesa (9") con ángulo desfavorable;
    // la Palliser antiblindaje perfora en su lugar. El resto de calibres ligeros rebota siempre.
    const isRicochet =
      (this.cfg.armorStrength > 0.5 && caliber !== 'heavy300' && incidenceCos < 0.72) ||
      (!apShell && caliber === 'heavy300' && this.cfg.armorStrength > 0.83 && incidenceCos < 0.55);
    const dist = impactPos.distanceTo(listenerPos);

    if (isRicochet) {
      vfx.spawnShipImpact(impactPos, true);
      audio.playExplosion('iron_ricochet', dist);
      const chipDmg = baseDamage * 0.12;
      this.state.hull = Math.max(0, this.state.hull - chipDmg);
      this.state.crew = Math.max(0, this.state.crew - chipDmg * 0.35);
      return { ricochet: true, damageDealt: chipDmg };
    }

    // Palliser: penetra (resiste menos el blindaje) pero incendia menos.
    // Granadas ordinarias: gran daño explosivo, peor contra casamata de 9".
    const armorResist =
      caliber === 'heavy300' ? (apShell ? 0.18 : 0.48) : caliber === 'medium' ? 0.65 : 0.8;
    const armorMult = 1.0 - this.cfg.armorStrength * armorResist;
    const dmg = baseDamage * armorMult;
    this.state.hull = Math.max(0, this.state.hull - dmg);
    this.state.crew = Math.max(0, this.state.crew - dmg * 0.55);

    if (Math.random() < (this.cfg.id === 'esmeralda' ? 0.35 : 0.14)) {
      this.state.fire = Math.min(100, this.state.fire + (caliber === 'heavy300' ? (apShell ? 10 : 24) : 12));
    }
    if (impactPos.y < 1.3 || caliber === 'heavy300') {
      this.state.flooding = Math.min(100, this.state.flooding + (this.cfg.id === 'esmeralda' ? 11 : 4.5));
    }
    if (Math.random() < 0.22) {
      this.state.boilers = Math.max(25, this.state.boilers - 8);
    }
    if (Math.random() < 0.18) {
      this.state.rudder = Math.max(35, this.state.rudder - 10);
    }

    vfx.spawnShipImpact(impactPos, false);
    audio.playExplosion('wood', dist);
    return { ricochet: false, damageDealt: dmg };
  }

  public applyRamDamage(hullDmg: number, floodDmg: number): void {
    if (this.protectionRemaining > 0) return;
    this.state.hull = Math.max(0, this.state.hull - hullDmg);
    this.state.flooding = Math.min(100, this.state.flooding + floodDmg);
    this.state.crew = Math.max(0, this.state.crew - hullDmg * 0.4);
  }

  private updateBuoyancy(dt: number, elapsed: number): void {
    const pos = this.root.position, fwd = this.getForward(), right = this.getRight();
    const waveC = getWaveHeight(pos.x,pos.z,elapsed);
    const bow = pos.clone().addScaledVector(fwd,this.cfg.length*0.36);
    const stern = pos.clone().addScaledVector(fwd,-this.cfg.length*0.36);
    const port = pos.clone().addScaledVector(right,-this.cfg.beam*0.42);
    const starboard = pos.clone().addScaledVector(right,this.cfg.beam*0.42);
    const pitch = Math.atan2(getWaveHeight(bow.x,bow.z,elapsed)-getWaveHeight(stern.x,stern.z,elapsed),this.cfg.length*0.72)*0.75;
    const roll = Math.atan2(getWaveHeight(port.x,port.z,elapsed)-getWaveHeight(starboard.x,starboard.z,elapsed),this.cfg.beam*0.84)*0.75;
    if (this.sunk) this.sinkProgress = Math.min(1,this.sinkProgress+dt*0.085);
    this.root.position.y = waveC+(this.cfg.id === 'huascar' ? 0.45 : 0.22)-this.sinkProgress*9.5-this.state.flooding/100*1.1;
    this.model.rotation.x = pitch-this.sinkProgress*0.28;
    this.model.rotation.z = roll+this.state.flooding/100*0.24+this.sinkProgress*0.38;
  }

  public update(dt: number, elapsed: number, vfx: VfxSystem, wake: ShipWakeSystem | undefined, simulateCombat: boolean): void {
    if (this.flagMixer) {
      this.flagMixer.update(dt);
    }
    if (!simulateCombat) { this.updateBuoyancy(dt,elapsed); return; }
    this.protectionRemaining = Math.max(0, this.protectionRemaining-dt);
    if (this.ramCooldown > 0) this.ramCooldown = Math.max(0, this.ramCooldown - dt);

    const crewFactor = 0.65 + 0.35 * (this.state.crew / 100);
    const mainReloadTime = this.cfg.hasTurret ? 8.5 : this.cfg.modelKey === 'cochrane' ? 7.6 : 6.2;
    const altReloadTime = 5.0;
    this.state.reloadMain = Math.min(1, this.state.reloadMain + (dt / mainReloadTime) * crewFactor);
    this.state.reloadAlt = Math.min(1, this.state.reloadAlt + (dt / altReloadTime) * crewFactor);
    this.state.damageControlCooldown = Math.max(0, this.state.damageControlCooldown - dt);

    if (!this.sunk) {
      if (this.state.fire > 0) {
        this.state.hull = Math.max(0, this.state.hull - (this.state.fire * 0.025) * dt);
        this.fireVfxTimer += dt;
        if (this.fireVfxTimer > 0.28) {
          this.fireVfxTimer = 0;
          const firePos = this.root.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 4, 2.6, (Math.random() - 0.5) * 18));
          vfx.spawnFireEmber(firePos);
        }
      }
      if (this.state.flooding > 45) {
        this.state.hull = Math.max(0, this.state.hull - ((this.state.flooding - 45) * 0.03) * dt);
      }
      if (this.state.hull <= 0 || this.state.flooding >= 100 || this.state.crew <= 0) {
        this.sunk = true;
      }
    }

    const maxMPS = this.cfg.maxSpeedKnots * 1.35 * (0.35 + 0.65 * (this.state.boilers / 100));
    const telegraphFrac = this.state.telegraph === -1 ? -0.35 : this.state.telegraph / 3.0;
    const targetSpeed = this.sunk ? 0 : maxMPS * telegraphFrac;
    const accel = this.cfg.id === 'esmeralda' ? 1.1 : 2.3;
    this.speedMetersPerSec = THREE.MathUtils.lerp(this.speedMetersPerSec, targetSpeed, Math.min(1, dt * accel * 0.35));
    this.state.speedKnots = Math.abs(this.speedMetersPerSec / 1.35);

    const rudderEffectiveness = (0.35 + 0.65 * (this.state.rudder / 100)) * Math.min(1.0, Math.abs(this.speedMetersPerSec) / 4.5 + 0.2);
    const turnSign = this.speedMetersPerSec >= -0.2 ? 1 : -1;
    const yawDelta =
      -THREE.MathUtils.degToRad(this.cfg.turnRateDegPerSec) *
      (this.state.rudderDeg / 35.0) *
      rudderEffectiveness *
      turnSign *
      dt;
    if (!this.sunk) {
      this.root.rotation.y += yawDelta;
    }

    const fwd = this.getForward();
    this.velocity.copy(fwd).multiplyScalar(this.speedMetersPerSec);
    this.root.position.addScaledVector(this.velocity, dt);

    const rawHeading = THREE.MathUtils.radToDeg(-this.root.rotation.y);
    this.state.headingDeg = ((rawHeading % 360) + 360) % 360;

    this.updateBuoyancy(dt,elapsed);
    const right = this.getRight();

    if (this.turretNode) {
      let diff = this.targetTurretYaw - this.currentTurretYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const maxStep = THREE.MathUtils.degToRad(22) * dt;
      this.currentTurretYaw += THREE.MathUtils.clamp(diff, -maxStep, maxStep);
      this.turretNode.rotation.y = this.currentTurretYaw;
      if (this.gunsNode) {
        this.gunsNode.rotation.x = this.gunElevationRad;
      }
    }
    if (this.rudderNode) {
      this.rudderNode.rotation.y = THREE.MathUtils.degToRad(this.state.rudderDeg);
    }
    if (this.propellerNode && !this.sunk) {
      this.propellerNode.rotation.z += this.speedMetersPerSec * dt * 2.5;
    }

    if (!this.sunk && this.smokestackTip && this.state.telegraph !== 0) {
      this.smokeTimer += dt;
      const interval = this.state.telegraph >= 2 ? 0.14 : 0.24;
      if (this.smokeTimer >= interval) {
        this.smokeTimer = 0;
        const tipPos = new THREE.Vector3();
        this.smokestackTip.getWorldPosition(tipPos);
        vfx.spawnCoalSmoke(tipPos);
      }
    }

    if (wake && !this.sunk && Math.abs(this.speedMetersPerSec) > 1.2) {
      this.wakeTimer += dt;
      if (this.wakeTimer >= 0.16) {
        this.wakeTimer = 0;
        wake.emitShipWake(this.root.position, fwd, right, this.cfg.length, this.cfg.beam, this.speedMetersPerSec);
      }
    }
  }

  public dispose(scene: THREE.Scene): void {
    if (this.flagMixer) {
      this.flagMixer.stopAllAction();
      this.flagMixer.uncacheRoot(this.model);
    }
    this.root.traverse((obj) => {
      const skinned = obj as THREE.SkinnedMesh;
      if (skinned.isSkinnedMesh && !obj.userData.sharedSkeleton) {
        skinned.skeleton.dispose();
      }
    });
    scene.remove(this.root);
  }
}
