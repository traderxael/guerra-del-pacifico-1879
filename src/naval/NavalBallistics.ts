import * as THREE from 'three';
import { AudioEngine } from '../core/AudioEngine';
import { VfxSystem } from '../core/VfxSystem';
import { FiredProjectileSpec, ShipController } from './ShipController';
import { getWaveHeight } from './OceanShader';

interface ActiveShell {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  caliber: 'light' | 'medium' | 'heavy300';
  damage: number;
  owner: ShipController;
  age: number;
}

export class NavalBallistics {
  private shells: ActiveShell[] = [];
  private scene: THREE.Scene;
  private shellGeo = new THREE.SphereGeometry(0.32, 8, 6);
  private shellMat = new THREE.MeshBasicMaterial({ color: 0xffc66b });
  private readonly gravity = 18.0;

  public totalPlayerShots = 0;
  public totalPlayerHits = 0;
  public onPlayerHit: ((ricochet: boolean) => void) | null = null;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  public spawnSalvo(specs: FiredProjectileSpec[], isPlayerOwner: boolean): void {
    for (const s of specs) {
      const mesh = new THREE.Mesh(this.shellGeo, this.shellMat);
      mesh.position.copy(s.origin);
      const scale = s.caliber === 'heavy300' ? 1.55 : 0.95;
      mesh.scale.setScalar(scale);
      this.scene.add(mesh);
      this.shells.push({
        mesh,
        pos: s.origin.clone(),
        vel: s.velocity.clone(),
        caliber: s.caliber,
        damage: s.damage,
        owner: s.owner,
        age: 0,
      });
      if (isPlayerOwner) this.totalPlayerShots += 1;
    }
  }

  public update(
    dt: number,
    elapsed: number,
    ships: ShipController[],
    playerShip: ShipController,
    vfx: VfxSystem,
    audio: AudioEngine,
    listenerPos: THREE.Vector3
  ): void {
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const sh = this.shells[i];
      sh.age += dt;
      sh.vel.y -= this.gravity * dt;
      const nextPos = sh.pos.clone().addScaledVector(sh.vel, dt);

      // Check ship OBB collision
      let hit = false;
      for (const ship of ships) {
        if (ship === sh.owner || ship.sunk) continue;
        // Transform midpoint to ship local space
        const mid = sh.pos.clone().lerp(nextPos, 0.5);
        const local = ship.root.worldToLocal(mid.clone());
        const halfL = ship.cfg.length * 0.48;
        const halfB = ship.cfg.beam * 0.52;
        if (Math.abs(local.z) <= halfL && Math.abs(local.x) <= halfB && local.y >= -1.5 && local.y <= 5.5) {
          const dir = sh.vel.clone().normalize();
          const resultado = ship.applyHit(mid, dir, sh.damage, sh.caliber, vfx, audio, listenerPos);
          if (sh.owner === playerShip) {
            this.totalPlayerHits += 1;
            if (this.onPlayerHit) this.onPlayerHit(resultado.ricochet);
          }
          hit = true;
          break;
        }
      }

      if (hit) {
        this.removeShell(i);
        continue;
      }

      // Check water impact
      const waterY = getWaveHeight(nextPos.x, nextPos.z, elapsed);
      if (nextPos.y <= waterY) {
        nextPos.y = waterY;
        vfx.spawnWaterSplash(nextPos, sh.caliber === 'heavy300');
        audio.playExplosion('water', nextPos.distanceTo(listenerPos));
        this.removeShell(i);
        continue;
      }

      if (sh.age > 14) {
        this.removeShell(i);
        continue;
      }

      sh.pos.copy(nextPos);
      sh.mesh.position.copy(nextPos);
    }
  }

  private removeShell(idx: number): void {
    this.scene.remove(this.shells[idx].mesh);
    this.shells.splice(idx, 1);
  }

  public dispose(): void {
    for (const s of this.shells) {
      this.scene.remove(s.mesh);
    }
    this.shells = [];
    this.shellGeo.dispose();
    this.shellMat.dispose();
  }
}
