import * as THREE from 'three';
import { AssetManager } from '../core/AssetManager';
import { AudioEngine } from '../core/AudioEngine';
import { VfxSystem } from '../core/VfxSystem';
import { Faction, SquadOrder } from '../types/game';
import { LandCombatSystem, SoldierTarget } from './LandCombatSystem';
import type { LandTerrain } from './LandTerrain';
import { hasLineOfSight } from './LandVisibility';

export class AISoldier implements SoldierTarget {
  public readonly id: string;
  public readonly faction: Faction;
  public readonly isPlayerSquad: boolean;
  public readonly root = new THREE.Group();
  public position = new THREE.Vector3();
  public alive = true;
  public isCrouching = false;
  public health = 100;

  private mixer: THREE.AnimationMixer;
  private mixerRoot: THREE.Object3D;
  private scene: THREE.Scene;
  private actions: Record<string, THREE.AnimationAction> = {};
  private activeAction: THREE.AnimationAction | null = null;
  private currentClip = '';
  private yaw = 0;
  private fireCooldown = 1.5 + Math.random() * 2.0;
  private meleeCooldown = 0;
  private deathTimer = 0;
  private actionLockTimer = 0;
  private offsetSeed: number;
  private routeKey = '';
  private routeIndex = 0;
  private sightTimer = 0;
  private visibleEnemy: SoldierTarget | null = null;
  private reactionTimer = 0;
  private holdAnchor: THREE.Vector3 | null = null;
  private blockedTimer = 0;

  constructor(
    id: string,
    faction: Faction,
    isPlayerSquad: boolean,
    assets: AssetManager,
    scene: THREE.Scene,
    spawnPos: THREE.Vector3,
    yaw: number
  ) {
    this.id = id;
    this.faction = faction;
    this.isPlayerSquad = isPlayerSquad;
    this.offsetSeed = Math.random() * 100;
    this.sightTimer = (this.offsetSeed % 20) / 100;
    this.position.copy(spawnPos);
    this.yaw = yaw;

    const loaded = assets.cloneRigged(faction === 'chile' ? 'soldier_chile' : 'soldier_peru');
    this.root.add(loaded.scene);
    this.root.position.copy(spawnPos);
    this.root.rotation.y = yaw;
    scene.add(this.root);

    this.mixer = new THREE.AnimationMixer(loaded.scene);
    this.mixerRoot = loaded.scene;
    this.scene = scene;
    for (const clip of loaded.animations) {
      const act = this.mixer.clipAction(clip);
      if (clip.name === 'Fire' || clip.name === 'Reload' || clip.name === 'Death') {
        act.setLoop(THREE.LoopOnce, 1);
        act.clampWhenFinished = clip.name === 'Death';
      }
      this.actions[clip.name] = act;
    }
    this.playClip('Idle');
  }

  public playClip(name: string): void {
    const act = this.actions[name];
    if (!act || this.activeAction === act) return;
    const prev = this.activeAction;
    this.activeAction = act;
    this.currentClip = name;
    if (prev) prev.fadeOut(0.16);
    act.reset().setEffectiveWeight(1).fadeIn(0.16).play();
  }

  public takeDamage(dmg: number): void {
    if (!this.alive) return;
    this.health -= dmg;
    if (this.health <= 0) {
      this.alive = false;
      this.deathTimer = 0;
      this.playClip('Death');
    }
  }

  public respawn(pos: THREE.Vector3, yaw: number): void {
    this.position.copy(pos);
    this.yaw = yaw;
    this.health = 100;
    this.alive = true;
    this.deathTimer = 0;
    this.fireCooldown = 1.2 + Math.random() * 1.5;
    this.actionLockTimer = 0;
    this.routeKey = '';
    this.routeIndex = 0;
    this.holdAnchor = null;
    this.visibleEnemy = null;
    this.blockedTimer = 0;
    this.root.visible = true;
    this.playClip('Idle');
  }

  public celebrate(): void {
    if (!this.alive) return;
    this.actionLockTimer = 8.0;
    this.playClip('Salute');
  }

  public update(
    dt: number,
    terrain: LandTerrain,
    allTargets: SoldierTarget[],
    playerPos: THREE.Vector3,
    squadOrder: SquadOrder,
    activeObjective: THREE.Vector3,
    combat: LandCombatSystem,
    vfx: VfxSystem,
    audio: AudioEngine,
    listenerPos: THREE.Vector3,
    isCutscene: boolean,
    approachRoute?: readonly { x: number; z: number }[]
  ): { diedLongAgo: boolean } {
    this.mixer.update(dt);

    if (!this.alive) {
      this.deathTimer += dt;
      return { diedLongAgo: this.deathTimer > 9.5 };
    }

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.meleeCooldown = Math.max(0, this.meleeCooldown - dt);
    this.actionLockTimer = Math.max(0, this.actionLockTimer - dt);

    if (isCutscene) {
      // During opening cutscene, advancing Chileans march/charge forward naturally
      if (this.faction === 'chile' && this.actionLockTimer <= 0) {
        const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
        this.position.addScaledVector(fwd, 2.8 * dt);
        this.position.y = terrain.getHeightAt(this.position.x, this.position.z);
        this.root.position.copy(this.position);
        this.playClip('Walk');
      }
      return { diedLongAgo: false };
    }

    this.sightTimer -= dt;
    this.reactionTimer = Math.max(0, this.reactionTimer - dt);
    const eyePosition = this.position.clone().add(new THREE.Vector3(0, 1.48, 0));
    if (this.sightTimer <= 0) {
      this.sightTimer = 0.2;
      const candidates = allTargets.filter(t => t.alive && t.faction !== this.faction && this.position.distanceToSquared(t.position) < 115 * 115)
        .sort((a,b) => this.position.distanceToSquared(a.position) - this.position.distanceToSquared(b.position));
      const visible = candidates.slice(0,3).find(t => hasLineOfSight(terrain, eyePosition, t.position.clone().add(new THREE.Vector3(0,1.15,0)))) ?? null;
      if (visible !== this.visibleEnemy) this.reactionTimer = 0.3;
      this.visibleEnemy = visible;
    }
    const nearestEnemy = this.visibleEnemy?.alive ? this.visibleEnemy : null;
    const nearestDist = nearestEnemy ? this.position.distanceTo(nearestEnemy.position) : Infinity;

    // Determine tactical goal position
    let goal = activeObjective.clone();
    const angleSpread = (this.offsetSeed % 6.28);
    const ringRadius = this.isPlayerSquad && squadOrder === 'follow' ? 4.5 : 8.5;

    // Ruta de aproximación por waypoints (columnas chilenas): evita muros y
    // escalones del relieve sin necesidad de pathfinding.
    const route = approachRoute && approachRoute.length > 0 ? approachRoute : undefined;
    if (route) {
      const key = route.map((p) => `${Math.round(p.x)},${Math.round(p.z)}`).join(';');
      if (key !== this.routeKey) {
        this.routeKey = key;
        this.routeIndex = route.reduce((best,p,index) => Math.hypot(p.x-this.position.x,p.z-this.position.z) < Math.hypot(route[best].x-this.position.x,route[best].z-this.position.z) ? index : best, 0);
      }
    } else if (this.routeKey !== '') {
      this.routeKey = '';
      this.routeIndex = 0;
    }
    let routeGoal: THREE.Vector3 | null = null;
    if (route && this.routeIndex < route.length) {
      const wp = new THREE.Vector3(route[this.routeIndex].x, 0, route[this.routeIndex].z);
      const flatDist = Math.hypot(wp.x - this.position.x, wp.z - this.position.z);
      if (flatDist < 5.0) this.routeIndex += 1;
      if (this.routeIndex < route.length) {
        routeGoal = new THREE.Vector3(route[this.routeIndex].x, 0, route[this.routeIndex].z);
        routeGoal.x += Math.cos(angleSpread) * 2.6;
        routeGoal.z += Math.sin(angleSpread) * 2.6;
      }
    }

    if (squadOrder !== 'hold') this.holdAnchor = null;
    if (this.isPlayerSquad) {
      if (squadOrder === 'follow') {
        goal = playerPos.clone().add(new THREE.Vector3(Math.cos(angleSpread) * ringRadius, 0, Math.sin(angleSpread) * ringRadius));
      } else if (squadOrder === 'hold') {
        this.holdAnchor ??= this.position.clone();
        goal = this.holdAnchor.clone();
      } else if (squadOrder === 'charge' && nearestEnemy) {
        goal = nearestEnemy.position.clone();
      } else {
        goal = routeGoal ?? activeObjective.clone().add(new THREE.Vector3(Math.cos(angleSpread) * ringRadius, 0, Math.sin(angleSpread) * ringRadius));
      }
    } else if (this.faction === 'chile') {
      goal = routeGoal ?? activeObjective.clone().add(new THREE.Vector3(Math.cos(angleSpread) * 9, 0, Math.sin(angleSpread) * 9));
    } else {
      // Peru defenders hold fort positions unless charging nearby attackers
      if (nearestEnemy && nearestDist < 16) {
        goal = nearestEnemy.position.clone();
      } else {
        goal = activeObjective.clone().add(new THREE.Vector3(Math.cos(angleSpread) * 11, 0, Math.sin(angleSpread) * 11));
      }
    }

    const toGoal = goal.clone().sub(this.position);
    toGoal.y = 0;
    const distGoal = toGoal.length();

    const holdPosition = this.isPlayerSquad && (squadOrder === 'hold' || squadOrder === 'follow');
    const wantBayonet = nearestEnemy !== null && !holdPosition &&
      ((this.isPlayerSquad && squadOrder === 'charge' && nearestDist < 32) || nearestDist < 9.5);

    let moving = false;
    let sprinting = false;
    if (this.actionLockTimer <= 0 && (wantBayonet || distGoal > 2.6)) {
      const moveTarget = wantBayonet && nearestEnemy ? nearestEnemy.position : goal;
      const dir = moveTarget.clone().sub(this.position).setY(0);
      if (dir.lengthSq() > 0.1) {
        dir.normalize();
        sprinting = wantBayonet || (this.isPlayerSquad && squadOrder === 'charge') || distGoal > 22;
        const speed = wantBayonet ? 5.4 : sprinting ? 4.6 : 2.9;
        const desired = new THREE.Vector3(
          this.position.x + dir.x * speed * dt,
          0,
          this.position.z + dir.z * speed * dt
        );
        terrain.resolveMovement(this.position, desired, 0.42);
        const progress = Math.hypot(moveTarget.x-this.position.x,moveTarget.z-this.position.z) -
          Math.hypot(moveTarget.x-desired.x,moveTarget.z-desired.z);
        this.blockedTimer = progress < speed * dt * 0.15 ? this.blockedTimer + dt : Math.max(0, this.blockedTimer-dt);
        if (this.blockedTimer > 1.5) {
          for (const side of [1,-1]) {
            const detour = this.position.clone().add(new THREE.Vector3(-dir.z*side,0,dir.x*side).multiplyScalar(speed*dt));
            terrain.resolveMovement(this.position,detour,0.42);
            if (detour.distanceToSquared(this.position) > 0.00001) { desired.copy(detour); break; }
          }
        }
        moving = Math.hypot(desired.x-this.position.x,desired.z-this.position.z) > 0.0001;
        this.position.x = desired.x;
        this.position.z = desired.z;
        const targetYaw = Math.atan2(-dir.x, -dir.z);
        this.yaw = lerpAngle(this.yaw, targetYaw, dt * 6);
      }
    } else if (nearestEnemy) {
      const lookDir = nearestEnemy.position.clone().sub(this.position).setY(0);
      if (lookDir.lengthSq() > 0.01) {
        this.yaw = lerpAngle(this.yaw, Math.atan2(-lookDir.x, -lookDir.z), dt * 7);
      }
    }

    this.position.y = terrain.getHeightAt(this.position.x, this.position.z);

    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;

    // Combat actions
    const canSeeEnemy = nearestEnemy && this.visibleEnemy === nearestEnemy;
    if (nearestEnemy && canSeeEnemy && nearestDist < 2.2 && this.meleeCooldown <= 0 && hasLineOfSight(terrain,eyePosition,nearestEnemy.position.clone().add(new THREE.Vector3(0,1.15,0)))) {
      this.meleeCooldown = 1.1;
      nearestEnemy.takeDamage(65, false, this.position);
      audio.playBayonetWhoosh();
    } else if (nearestEnemy && canSeeEnemy && this.reactionTimer <= 0 && !wantBayonet && nearestDist < 115 && this.fireCooldown <= 0 && this.actionLockTimer <= 0 && hasLineOfSight(terrain,eyePosition,nearestEnemy.position.clone().add(new THREE.Vector3(0,1.15,0)))) {
      this.fireCooldown = 2.6 + Math.random() * 1.8;
      this.actionLockTimer = 1.8; // Fire + Reload duration
      const eye = this.position.clone().add(new THREE.Vector3(0, 1.48, 0));
      const enemyCenter = nearestEnemy.position.clone().add(new THREE.Vector3(0, 1.15, 0));
      const shotDir = enemyCenter.sub(eye).normalize();
      // Realistic 19th-century musket/rifle dispersion in smoke
      shotDir.x += (Math.random() - 0.5) * 0.065;
      shotDir.y += (Math.random() - 0.5) * 0.045 + 0.012;
      shotDir.z += (Math.random() - 0.5) * 0.065;
      shotDir.normalize();

      const muzzle = eye.clone().addScaledVector(shotDir, 1.0);
      vfx.spawnMuzzleSmoke(muzzle, shotDir, false);
      audio.playRifleShot(this.position.distanceTo(listenerPos), this.faction === 'chile');
      combat.spawnBullet(eye, shotDir, this.faction, false, false);
      this.playClip('Fire');
    }

    if (this.actionLockTimer <= 0) {
      if (wantBayonet && moving) this.playClip('BayonetCharge');
      else if (sprinting && moving) this.playClip('Run');
      else if (moving) this.playClip('Walk');
      else if (nearestEnemy && nearestDist < 115) this.playClip('Aim');
      else this.playClip('Idle');
    } else if (this.actionLockTimer < 1.15 && this.currentClip === 'Fire') {
      this.playClip('Reload');
    }

    return { diedLongAgo: false };
  }

  public dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixerRoot);
    this.root.traverse((obj) => {
      const skinned = obj as THREE.SkinnedMesh;
      if (skinned.isSkinnedMesh && !obj.userData.sharedSkeleton) {
        skinned.skeleton.dispose();
      }
    });
    // Geometry and materials are shared with the AssetManager cache: never dispose them here.
    // The attached rifle is a plain clone, so its skeleton belongs to the cache too.
    this.scene.remove(this.root);
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * Math.min(1, t);
}
