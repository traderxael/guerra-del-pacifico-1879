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
};

export interface FiredProjectileSpec {
  origin: THREE.Vector3;
  velocity: THREE.Vector3;
  caliber: 'light' | 'medium' | 'heavy300';
  damage: number;
  owner: ShipController;
}

export interface FireOptions {
  /**
   * Half-angle tolerance around the beam normal, in radians. Only the Esmeralda
   * uses it: without it the broadside fires exactly perpendicular to the hull,
   * which is the behaviour the AI relies on.
   */
  coneRad?: number;
  /** Multiplier for the random spread. 1 = normal, lower = tighter (aiming down). */
  spreadScale?: number;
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
  public gunElevationRad = 0.08;
  /** Difficulty scaling: damage this ship takes, reload speed and gun spread. */
  public incomingDamageScale = 1;
  public fireIntervalScale = 1;
  public spreadScale = 1;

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
      this.state.rudderDeg = THREE.MathUtils.clamp(this.state.rudderDeg + inputDir * 60 * dt, -35, 35);
    } else {
      // Self-centering when not actively turning. The old tau of 1.67 s made the
      // ship keep swinging long after the key was released.
      this.state.rudderDeg = THREE.MathUtils.lerp(this.state.rudderDeg, 0, Math.min(1, dt * 1.6));
    }
  }

  public aimTurretAtWorldPoint(target: THREE.Vector3): void {
    if (!this.cfg.hasTurret) return;
    const local = this.root.worldToLocal(target.clone());
    const desiredYaw = Math.atan2(-local.x, -local.z);
    this.targetTurretYaw = desiredYaw;
  }

  /** Muzzle velocity of the main battery, used to compute the lead. */
  public get mainProjectileSpeed(): number {
    return this.cfg.hasTurret ? 148 : 132;
  }

  /** How far the turret still has to traverse to reach its target, in radians. */
  public get turretAimErrorRad(): number {
    if (!this.cfg.hasTurret) return 0;
    let diff = this.targetTurretYaw - this.currentTurretYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return Math.abs(diff);
  }

  /**
   * How far the aim point sits from the beam normal, in radians. Zero for a
   * ship with a turret, which can fire in any direction.
   */
  public broadsideArcErrorRad(aimPoint: THREE.Vector3): number {
    if (this.cfg.hasTurret) return 0;
    const local = this.root.worldToLocal(aimPoint.clone());
    const sideSign = local.x >= 0 ? 1 : -1;
    return Math.abs(Math.atan2(local.z, local.x * sideSign));
  }

  /**
   * Low-arc elevation for a target `deltaY` above the muzzle. The old formula
   * assumed the shot started at sea level, but the muzzles sit 2.5-3.8 m up, so
   * shells landed 12-42 m beyond the aim point.
   */
  public static elevationFor(dist: number, isHeavy: boolean, deltaY: number): number {
    const v = isHeavy ? 148 : 132;
    const g = 18.0; // gameplay ballistic gravity
    if (dist < 1e-3) return 0.03;
    const disc = v * v * v * v - g * (g * dist * dist + 2 * deltaY * v * v);
    if (disc < 0) return 0.42; // out of range: fire at maximum elevation
    const tan = (v * v - Math.sqrt(disc)) / (g * dist);
    return THREE.MathUtils.clamp(Math.atan(tan), 0.03, 0.42);
  }

  public setGunElevationFromDistance(dist: number, isHeavy: boolean, deltaY = 0): void {
    this.gunElevationRad = ShipController.elevationFor(dist, isHeavy, deltaY);
  }

  public fireMainBattery(
    aimPoint: THREE.Vector3,
    vfx: VfxSystem,
    audio: AudioEngine,
    opts?: FireOptions
  ): FiredProjectileSpec[] {
    if (this.sunk || this.state.reloadMain < 1) return [];
    const specs: FiredProjectileSpec[] = [];

    if (this.cfg.hasTurret && this.turretNode) {
      this.state.reloadMain = 0;
      const turretWorldPos = new THREE.Vector3();
      this.turretNode.getWorldPosition(turretWorldPos);

      // Horizontal direction from heading + turret yaw. The turret's world
      // quaternion also carries the hull's pitch, which added to the gun
      // elevation and made the shot land high or short depending on the swell.
      const flatYaw = this.root.rotation.y + this.currentTurretYaw;
      const fwd = new THREE.Vector3(-Math.sin(flatYaw), 0, -Math.cos(flatYaw));
      const right = new THREE.Vector3(Math.cos(flatYaw), 0, -Math.sin(flatYaw));

      const muzzleY = turretWorldPos.y + 1.45;
      const horizDist = Math.hypot(aimPoint.x - turretWorldPos.x, aimPoint.z - turretWorldPos.z);
      this.setGunElevationFromDistance(horizDist, true, aimPoint.y - muzzleY);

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
        const spreadScale = (opts?.spreadScale ?? 1) * this.spreadScale;
        const spread = new THREE.Vector3(
          (Math.random() - 0.5) * 0.018 * spreadScale,
          (Math.random() - 0.5) * 0.012 * spreadScale,
          (Math.random() - 0.5) * 0.018 * spreadScale
        );
        dir.add(spread).normalize();

        specs.push({
          origin: muzzle,
          velocity: dir.multiplyScalar(148),
          caliber: 'heavy300',
          damage: this.cfg.broadsideDamage,
          owner: this,
        });
        vfx.spawnMuzzleSmoke(muzzle, fwd, true);
      }
      audio.playCannonBoom('heavy300', 0);
      return specs;
    }

    // Esmeralda / Cochrane / Blanco Encalada broadside
    const localTarget = this.root.worldToLocal(aimPoint.clone());
    const useStarboard = localTarget.x >= 0;
    const gunList = useStarboard ? this.stbdGuns : this.portGuns;
    const sideSign = useStarboard ? 1 : -1;
    const right = this.getRight();
    const astern = this.getForward().multiplyScalar(-1);
    const broadsideDir = right.clone().multiplyScalar(sideSign).normalize();
    const isHeavyArmoredBroadside = this.cfg.modelKey === 'cochrane';

    const cone = opts?.coneRad;
    if (cone !== undefined && this.broadsideArcErrorRad(aimPoint) > cone) {
      return []; // fuera del arco de tiro: no gastar la recarga
    }

    this.state.reloadMain = 0;

    const activeGuns = gunList.length > 0 ? gunList : [this.root];
    for (let i = 0; i < activeGuns.length; i++) {
      const gPos = new THREE.Vector3();
      activeGuns[i].getWorldPosition(gPos);
      if (gunList.length === 0) {
        gPos.addScaledVector(broadsideDir, 4.5).add(new THREE.Vector3(0, 2.3, 0));
      } else {
        gPos.addScaledVector(broadsideDir, 1.4);
      }

      // Each gun solves its own elevation from its own height and range.
      const horizDist = Math.hypot(aimPoint.x - gPos.x, aimPoint.z - gPos.z);
      const elev = ShipController.elevationFor(horizDist, isHeavyArmoredBroadside, aimPoint.y - gPos.y);

      // Without a cone the broadside fires exactly perpendicular to the hull,
      // which is what the AI relies on. With one, each gun turns toward the
      // aim point but never past the cone edge.
      let horizontal = broadsideDir;
      if (cone !== undefined) {
        const gLocal = this.root.worldToLocal(gPos.clone());
        const az = THREE.MathUtils.clamp(Math.atan2(gLocal.z, gLocal.x * sideSign), -cone, cone);
        horizontal = right
          .clone()
          .multiplyScalar(Math.cos(az) * sideSign)
          .addScaledVector(astern, Math.sin(az))
          .normalize();
      }

      const dir = horizontal.clone().add(new THREE.Vector3(0, Math.tan(elev), 0)).normalize();
      const spreadScale = (opts?.spreadScale ?? 1) * this.spreadScale;
      dir.x += (Math.random() - 0.5) * 0.026 * spreadScale;
      dir.y += (Math.random() - 0.5) * 0.014 * spreadScale;
      dir.z += (Math.random() - 0.5) * 0.026 * spreadScale;
      dir.normalize();

      specs.push({
        origin: gPos,
        velocity: dir.multiplyScalar(isHeavyArmoredBroadside ? 146 : 132),
        caliber: isHeavyArmoredBroadside ? 'heavy300' : 'medium',
        damage: this.cfg.broadsideDamage,
        owner: this,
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
    const horizDist = Math.hypot(aimPoint.x - muzzle.x, aimPoint.z - muzzle.z);
    this.setGunElevationFromDistance(horizDist, false, aimPoint.y - muzzle.y);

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
    listenerPos: THREE.Vector3
  ): { ricochet: boolean; damageDealt: number } {
    const fwd = this.getForward();
    const right = this.getRight();
    const hitOffset = impactPos.clone().sub(this.root.position).setY(0);
    const degenerate = hitOffset.lengthSq() < 1e-6;
    const hitVec = hitOffset.normalize();
    const sideDot = degenerate ? 1 : Math.abs(hitVec.dot(right));
    const bowDot = degenerate ? 1 : Math.abs(hitVec.dot(fwd));
    const incidenceCos = Math.max(Math.abs(incomingDir.dot(right)) * sideDot, Math.abs(incomingDir.dot(fwd)) * bowDot);

    const isRicochet = this.cfg.armorStrength > 0.5 && caliber !== 'heavy300' && incidenceCos < 0.72;
    const dist = impactPos.distanceTo(listenerPos);

    if (isRicochet) {
      vfx.spawnShipImpact(impactPos, true);
      audio.playExplosion('iron_ricochet', dist);
      const chipDmg = baseDamage * 0.12 * this.incomingDamageScale;
      this.state.hull = Math.max(0, this.state.hull - chipDmg);
      this.state.crew = Math.max(0, this.state.crew - chipDmg * 0.35);
      return { ricochet: true, damageDealt: chipDmg };
    }

    const armorMult = 1.0 - this.cfg.armorStrength * (caliber === 'heavy300' ? 0.35 : 0.65);
    const dmg = baseDamage * armorMult * this.incomingDamageScale;
    this.state.hull = Math.max(0, this.state.hull - dmg);
    this.state.crew = Math.max(0, this.state.crew - dmg * 0.55);

    if (Math.random() < (this.cfg.id === 'esmeralda' ? 0.35 : 0.14)) {
      this.state.fire = Math.min(100, this.state.fire + (caliber === 'heavy300' ? 24 : 12));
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
    this.state.hull = Math.max(0, this.state.hull - hullDmg);
    this.state.flooding = Math.min(100, this.state.flooding + floodDmg);
    this.state.crew = Math.max(0, this.state.crew - hullDmg * 0.4);
  }

  public update(dt: number, elapsed: number, vfx: VfxSystem, wake?: ShipWakeSystem): void {
    if (this.flagMixer) {
      this.flagMixer.update(dt);
    }
    if (this.ramCooldown > 0) this.ramCooldown = Math.max(0, this.ramCooldown - dt);

    const crewFactor = 0.65 + 0.35 * (this.state.crew / 100);
    const mainReloadTime = (this.cfg.hasTurret ? 8.5 : this.cfg.modelKey === 'cochrane' ? 7.6 : 6.2) * this.fireIntervalScale;
    const altReloadTime = 5.0 * this.fireIntervalScale;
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

    const pos = this.root.position;
    const waveC = getWaveHeight(pos.x, pos.z, elapsed);
    const bowP = pos.clone().addScaledVector(fwd, this.cfg.length * 0.36);
    const sternP = pos.clone().addScaledVector(fwd, -this.cfg.length * 0.36);
    const hBow = getWaveHeight(bowP.x, bowP.z, elapsed);
    const hStern = getWaveHeight(sternP.x, sternP.z, elapsed);

    const pitch = Math.atan2(hBow - hStern, this.cfg.length * 0.72) * 0.75;
    const right = this.getRight();
    const portP = pos.clone().addScaledVector(right, -this.cfg.beam * 0.42);
    const stbdP = pos.clone().addScaledVector(right, this.cfg.beam * 0.42);
    const hPort = getWaveHeight(portP.x, portP.z, elapsed);
    const hStbd = getWaveHeight(stbdP.x, stbdP.z, elapsed);
    const waveRoll = Math.atan2(hPort - hStbd, this.cfg.beam * 0.84) * 0.75;
    const floodList = (this.state.flooding / 100) * 0.24;

    if (this.sunk) {
      this.sinkProgress = Math.min(1, this.sinkProgress + dt * 0.085);
    }

    const baseDraftLift = this.cfg.id === 'huascar' ? 0.45 : 0.22;
    this.root.position.y = waveC + baseDraftLift - this.sinkProgress * 9.5 - (this.state.flooding / 100) * 1.1;
    this.model.rotation.x = pitch - this.sinkProgress * 0.28;
    this.model.rotation.z = waveRoll + floodList + this.sinkProgress * 0.38;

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
