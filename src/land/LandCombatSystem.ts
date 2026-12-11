import * as THREE from 'three';
import { AudioEngine } from '../core/AudioEngine';
import { VfxSystem } from '../core/VfxSystem';
import { Faction } from '../types/game';
import { MorroTerrain } from './MorroTerrain';

const HIT_RADIUS_SQ = 0.24;

export interface SoldierTarget {
  id: string;
  faction: Faction;
  alive: boolean;
  position: THREE.Vector3;
  isCrouching: boolean;
  takeDamage: (dmg: number, isHeadshot: boolean) => void;
}

interface Bullet {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  shooterFaction: Faction;
  fromPlayer: boolean;
  isCannonShell: boolean;
  damage: number;
  age: number;
}

export class LandCombatSystem {
  private bullets: Bullet[] = [];
  private scene: THREE.Scene;
  private bulletGeo = new THREE.SphereGeometry(0.055, 6, 4);
  private bulletMat = new THREE.MeshBasicMaterial({ color: 0xffe4a0 });
  private shellGeo = new THREE.SphereGeometry(0.18, 8, 6);
  private shellMat = new THREE.MeshBasicMaterial({ color: 0xff8c42 });

  public playerShots = 0;
  public playerHits = 0;
  public playerKills = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  public spawnBullet(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    shooterFaction: Faction,
    fromPlayer: boolean,
    isCannonShell = false
  ): void {
    const speed = isCannonShell ? 145 : 340;
    const mesh = new THREE.Mesh(
      isCannonShell ? this.shellGeo : this.bulletGeo,
      isCannonShell ? this.shellMat : this.bulletMat
    );
    mesh.position.copy(origin);
    this.scene.add(mesh);

    this.bullets.push({
      mesh,
      pos: origin.clone(),
      vel: dir.clone().normalize().multiplyScalar(speed),
      shooterFaction,
      fromPlayer,
      isCannonShell,
      damage: isCannonShell ? 95 : 58,
      age: 0,
    });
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
        t.takeDamage(dmg, false);
      }
    }
  }

  public update(
    dt: number,
    terrain: MorroTerrain,
    targets: SoldierTarget[],
    vfx: VfxSystem,
    audio: AudioEngine,
    listenerPos: THREE.Vector3
  ): void {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.age += dt;
      b.vel.y -= (b.isCannonShell ? 18.0 : 9.81) * dt;
      const nextPos = b.pos.clone().addScaledVector(b.vel, dt);

      // 1. Check sandbag cover
      const sbHit = terrain.rayHitsSandbag(b.pos, nextPos);
      if (sbHit) {
        if (b.isCannonShell) {
          vfx.spawnPolvorinExplosion(sbHit);
          audio.playExplosion('dirt', sbHit.distanceTo(listenerPos));
        } else {
          vfx.spawnDirtImpact(sbHit);
        }
        this.remove(i);
        continue;
      }

      // 2. Check soldier hits
      // A bullet travels up to ~17 m per step (340 m/s at dt 0.05), so the
      // whole segment has to be swept: testing only the end point let most
      // shots pass straight through a soldier.
      let hitTarget: SoldierTarget | null = null;
      let hitT = Infinity;
      for (const t of targets) {
        if (!t.alive || t.faction === b.shooterFaction) continue;
        const height = t.isCrouching ? 1.15 : 1.74;
        const enter = this.segmentEnterT(
          b.pos,
          nextPos,
          t.position.x,
          t.position.z,
          t.position.y - 0.1,
          t.position.y + height
        );
        if (enter !== null && enter < hitT) {
          hitT = enter;
          hitTarget = t;
        }
      }

      if (hitTarget) {
        const height = hitTarget.isCrouching ? 1.15 : 1.74;
        const impact = b.pos.clone().lerp(nextPos, hitT);
        const isHead = impact.y >= hitTarget.position.y + height - 0.26;
        const dmg = isHead ? b.damage * 2.0 : b.damage;
        const wasAlive = hitTarget.alive;
        hitTarget.takeDamage(dmg, isHead);
        if (b.fromPlayer) {
          this.playerHits += 1;
          if (wasAlive && !hitTarget.alive) this.playerKills += 1;
        }
        if (b.isCannonShell) {
          vfx.spawnPolvorinExplosion(impact);
          audio.playExplosion('dirt', impact.distanceTo(listenerPos));
        }
        this.remove(i);
        continue;
      }

      // 3. Check terrain impact
      const groundY = terrain.getHeightAt(nextPos.x, nextPos.z);
      if (nextPos.y <= groundY) {
        nextPos.y = groundY;
        if (b.isCannonShell) {
          vfx.spawnPolvorinExplosion(nextPos);
          audio.playExplosion('dirt', nextPos.distanceTo(listenerPos));
          // Splash damage
          for (const t of targets) {
            if (!t.alive) continue;
            const d = t.position.distanceTo(nextPos);
            if (d < 8.5) {
              t.takeDamage((1 - d / 8.5) * 85, false);
            }
          }
        } else {
          vfx.spawnDirtImpact(nextPos);
        }
        this.remove(i);
        continue;
      }

      if (b.age > 3.5) {
        this.remove(i);
        continue;
      }

      b.pos.copy(nextPos);
      b.mesh.position.copy(nextPos);
    }
  }

  private segmentEnterT(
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

  private remove(idx: number): void {
    this.scene.remove(this.bullets[idx].mesh);
    this.bullets.splice(idx, 1);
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
