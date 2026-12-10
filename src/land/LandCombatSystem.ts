import * as THREE from 'three';
import { AudioEngine } from '../core/AudioEngine';
import { VfxSystem } from '../core/VfxSystem';
import { Faction } from '../types/game';
import { MorroTerrain } from './MorroTerrain';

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
      let hitTarget = false;
      for (const t of targets) {
        if (!t.alive || t.faction === b.shooterFaction) continue;
        const height = t.isCrouching ? 1.15 : 1.74;
        const dx = nextPos.x - t.position.x;
        const dz = nextPos.z - t.position.z;
        const horizDistSq = dx * dx + dz * dz;
        if (horizDistSq <= 0.24 && nextPos.y >= t.position.y - 0.1 && nextPos.y <= t.position.y + height) {
          const isHead = nextPos.y >= t.position.y + height - 0.26;
          const dmg = isHead ? b.damage * 2.0 : b.damage;
          const wasAlive = t.alive;
          t.takeDamage(dmg, isHead);
          if (b.fromPlayer) {
            this.playerHits += 1;
            if (wasAlive && !t.alive) this.playerKills += 1;
          }
          hitTarget = true;
          break;
        }
      }

      if (hitTarget) {
        if (b.isCannonShell) {
          vfx.spawnPolvorinExplosion(nextPos);
          audio.playExplosion('dirt', nextPos.distanceTo(listenerPos));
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
