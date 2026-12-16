import * as THREE from 'three';
import { AudioEngine } from '../core/AudioEngine';
import { VfxSystem } from '../core/VfxSystem';
import { Faction } from '../types/game';
import type { LandTerrain } from './LandTerrain';
import { traceLandSegment } from './LandVisibility';

const HIT_RADIUS_SQ = 0.24;

export interface SoldierTarget {
  id: string;
  faction: Faction;
  alive: boolean;
  position: THREE.Vector3;
  isCrouching: boolean;
  takeDamage: (dmg: number, isHeadshot: boolean, source?: THREE.Vector3) => void;
}

interface Bullet {
  mesh: THREE.Mesh;
  active: boolean;
  pos: THREE.Vector3;
  nextPos: THREE.Vector3;
  vel: THREE.Vector3;
  shooterFaction: Faction;
  fromPlayer: boolean;
  isCannonShell: boolean;
  damage: number;
  age: number;
  origin: THREE.Vector3;
}

export class LandCombatSystem {
  private bullets: Bullet[] = [];
  private scene: THREE.Scene;
  private bulletGeo = new THREE.SphereGeometry(0.055, 6, 4);
  private bulletMat = new THREE.MeshBasicMaterial({ color: 0xffe4a0 });
  private shellGeo = new THREE.SphereGeometry(0.18, 8, 6);
  private shellMat = new THREE.MeshBasicMaterial({ color: 0xff8c42 });
  private readonly impactScratch = new THREE.Vector3();

  public playerShots = 0;
  public playerHits = 0;
  public playerKills = 0;

  constructor(scene: THREE.Scene, private readonly onPlayerHit?: (killed: boolean, headshot: boolean) => void) {
    this.scene = scene;
    for (let i = 0; i < 48; i++) this.bullets.push(this.makeBullet());
  }

  private makeBullet(): Bullet {
    const mesh = new THREE.Mesh(this.bulletGeo, this.bulletMat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return {
      mesh,
      active: false,
      pos: new THREE.Vector3(),
      nextPos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      shooterFaction: 'chile',
      fromPlayer: false,
      isCannonShell: false,
      damage: 0,
      age: 0,
      origin: new THREE.Vector3(),
    };
  }

  public spawnBullet(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    shooterFaction: Faction,
    fromPlayer: boolean,
    isCannonShell = false
  ): void {
    const speed = isCannonShell ? 145 : 340;
    let b = this.bullets.find((x) => !x.active);
    if (!b) {
      b = this.makeBullet();
      this.bullets.push(b);
    }
    const targetGeo = isCannonShell ? this.shellGeo : this.bulletGeo;
    const targetMat = isCannonShell ? this.shellMat : this.bulletMat;
    if (b.mesh.geometry !== targetGeo) {
      b.mesh.geometry = targetGeo;
      b.mesh.material = targetMat;
    }
    b.active = true;
    b.mesh.visible = true;
    b.pos.copy(origin);
    b.nextPos.copy(origin);
    b.origin.copy(origin);
    b.vel.copy(dir).normalize().multiplyScalar(speed);
    b.mesh.position.copy(origin);
    b.shooterFaction = shooterFaction;
    b.fromPlayer = fromPlayer;
    b.isCannonShell = isCannonShell;
    b.damage = isCannonShell ? 95 : 58;
    b.age = 0;
    if (fromPlayer && !isCannonShell) {
      this.playerShots += 1;
    }
  }

  public triggerPolvorin(
    pos: THREE.Vector3,
    targets: SoldierTarget[],
    vfx: VfxSystem,
    audio: AudioEngine,
    listenerPos: THREE.Vector3
  ): void {
    vfx.spawnPolvorinExplosion(pos);
    audio.playExplosion('polvorin', pos.distanceTo(listenerPos));
    const blastRadius = 11.5;
    for (const t of targets) {
      if (!t.alive) continue;
      const d = t.position.distanceTo(pos);
      if (d <= blastRadius) {
        const dmg = (1 - d / blastRadius) * 140;
        t.takeDamage(dmg, false, pos);
      }
    }
  }

  public update(
    dt: number,
    terrain: LandTerrain,
    targets: SoldierTarget[],
    vfx: VfxSystem,
    audio: AudioEngine,
    listenerPos: THREE.Vector3
  ): void {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      if (!b.active) continue;
      b.age += dt;
      b.vel.y -= (b.isCannonShell ? 18.0 : 9.81) * dt;
      const nextPos = b.nextPos.copy(b.pos).addScaledVector(b.vel, dt);

      const solidHit = traceLandSegment(terrain, b.pos, nextPos);

      // 2. Check soldier hits
      // A bullet travels up to ~17 m per step (340 m/s at dt 0.05), so the
      // whole segment has to be swept: testing only the end point let most
      // shots pass straight through a soldier.
      let hitTarget: SoldierTarget | null = null;
      let hitT = Infinity;
      for (const t of targets) {
        if (!t.alive || t.faction === b.shooterFaction) continue;
        const height = t.isCrouching ? 1.15 : 1.74;
        const enter = LandCombatSystem.segmentEnterT(
          b.pos,
          nextPos,
          t.position.x,
          t.position.z,
          t.position.y - 0.1,
          t.position.y + height
        );
        if (enter !== null && enter < hitT && enter < (solidHit?.t ?? Infinity)) {
          hitT = enter;
          hitTarget = t;
        }
      }

      if (hitTarget) {
        const height = hitTarget.isCrouching ? 1.15 : 1.74;
        const impact = this.impactScratch.lerpVectors(b.pos, nextPos, hitT);
        const isHead = impact.y >= hitTarget.position.y + height - 0.26;
        const dmg = isHead ? b.damage * 2.0 : b.damage;
        const wasAlive = hitTarget.alive;
        hitTarget.takeDamage(dmg, isHead, b.origin);
        if (b.fromPlayer) {
          if (!b.isCannonShell) this.playerHits += 1;
          const killed = wasAlive && !hitTarget.alive;
          if (killed) this.playerKills += 1;
          this.onPlayerHit?.(killed, isHead);
        }
        if (b.isCannonShell) {
          vfx.spawnPolvorinExplosion(impact);
          audio.playExplosion('dirt', impact.distanceTo(listenerPos));
        }
        this.deactivate(b);
        continue;
      }

      // 3. Check terrain impact
      if (solidHit) {
        nextPos.copy(solidHit.point);
        if (b.isCannonShell) {
          vfx.spawnPolvorinExplosion(nextPos);
          audio.playExplosion('dirt', nextPos.distanceTo(listenerPos));
          // Splash damage
          for (const t of targets) {
            if (!t.alive) continue;
            const d = t.position.distanceTo(nextPos);
            if (d < 8.5) {
              t.takeDamage((1 - d / 8.5) * 85, false, nextPos);
            }
          }
        } else {
          vfx.spawnDirtImpact(nextPos);
        }
        this.deactivate(b);
        continue;
      }

      if (b.age > 3.5) {
        this.deactivate(b);
        continue;
      }

      b.pos.copy(nextPos);
      b.mesh.position.copy(nextPos);
    }
  }

  public static segmentEnterT(
    from: THREE.Vector3,
    to: THREE.Vector3,
    cx: number,
    cz: number,
    yMin: number,
    yMax: number
  ): number | null {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const fx = from.x - cx;
    const fz = from.z - cz;
    const a = dx * dx + dz * dz;
    const c = fx * fx + fz * fz - HIT_RADIUS_SQ;

    let t0 = 0;
    let t1 = 1;
    if (a < 1e-10) {
      if (c > 0) return null;
    } else {
      const b = 2 * (fx * dx + fz * dz);
      const disc = b * b - 4 * a * c;
      if (disc < 0) return null;
      const sq = Math.sqrt(disc);
      t0 = Math.max(0, (-b - sq) / (2 * a));
      t1 = Math.min(1, (-b + sq) / (2 * a));
      if (t0 > t1) return null;
    }

    const yA = from.y + (to.y - from.y) * t0;
    const yB = from.y + (to.y - from.y) * t1;
    if ((yA < yMin && yB < yMin) || (yA > yMax && yB > yMax)) return null;
    if (yA >= yMin && yA <= yMax) return t0;

    const dy = yB - yA;
    if (Math.abs(dy) < 1e-10) return t0;
    const boundary = yA < yMin ? yMin : yMax;
    return t0 + ((t1 - t0) * (boundary - yA)) / dy;
  }

  private deactivate(b: Bullet): void {
    b.active = false;
    b.mesh.visible = false;
  }

  public dispose(): void {
    for (const b of this.bullets) {
      this.scene.remove(b.mesh);
    }
    this.bullets = [];
    this.bulletGeo.dispose();
    this.bulletMat.dispose();
    this.shellGeo.dispose();
    this.shellMat.dispose();
  }
}
