import * as THREE from 'three';

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  color: THREE.Color;
  gravity: number;
  opacity: number;
}

interface FlashLight {
  light: THREE.PointLight;
  age: number;
  maxAge: number;
  active: boolean;
  peakIntensity: number;
}

// Adding or removing a light changes NUM_POINT_LIGHTS, which is part of every
// lit material's shader program key. A fixed pool keeps that count constant, so
// muzzle flashes and explosions never trigger a program switch mid-combat.
const FLASH_POOL_SIZE = 3;

export class VfxSystem {
  private readonly maxParticles = 420;
  private particles: Particle[] = [];
  private mesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private flashes: FlashLight[] = [];
  private scene: THREE.Scene;
  private wind = new THREE.Vector3(2.4, 0.35, -1.1);
  private zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  private mistColor = new THREE.Color(0x9aa5b0);
  private scratchColor = new THREE.Color();
  private readonly scratchVec = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    const tex = this.createSoftSmokeTexture();
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.maxParticles);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    for (let i = 0; i < FLASH_POOL_SIZE; i++) {
      const light = new THREE.PointLight(0xffaa44, 0, 10);
      this.scene.add(light);
      this.flashes.push({ light, age: 0, maxAge: 0, active: false, peakIntensity: 0 });
    }

    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    const white = new THREE.Color(1, 1, 1);
    for (let i = 0; i < this.maxParticles; i++) {
      this.mesh.setMatrixAt(i, zero);
      this.mesh.setColorAt(i, white);
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        maxAge: 1,
        startScale: 1,
        endScale: 2,
        color: new THREE.Color(1, 1, 1),
        gravity: 0,
        opacity: 1,
      });
    }
    this.scene.add(this.mesh);
  }

  private createSoftSmokeTexture(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.38, 'rgba(238,238,238,0.62)');
    grad.addColorStop(0.75, 'rgba(200,200,200,0.20)');
    grad.addColorStop(1.0, 'rgba(180,180,180,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public setWind(w: THREE.Vector3): void {
    this.wind.copy(w);
  }

  private spawnFlash(
    pos: THREE.Vector3,
    colorHex: number,
    intensity: number,
    distance: number,
    maxAge: number
  ): void {
    let slot = this.flashes.find((f) => !f.active);
    if (!slot) {
      slot = this.flashes.reduce((a, b) => (a.age / a.maxAge > b.age / b.maxAge ? a : b));
    }
    slot.active = true;
    slot.age = 0;
    slot.maxAge = maxAge;
    slot.peakIntensity = intensity;
    slot.light.color.setHex(colorHex);
    slot.light.intensity = intensity;
    slot.light.distance = distance;
    slot.light.position.copy(pos);
  }

  private spawn(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    maxAge: number,
    startScale: number,
    endScale: number,
    colorHex: number,
    gravity = 0
  ): void {
    let slot = this.particles.find((p) => !p.active);
    if (!slot) {
      // Recycle oldest particle
      slot = this.particles.reduce((a, b) => (a.age / a.maxAge > b.age / b.maxAge ? a : b));
    }
    slot.active = true;
    slot.pos.copy(pos);
    slot.vel.copy(vel);
    slot.age = 0;
    slot.maxAge = maxAge;
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.color.setHex(colorHex);
    slot.gravity = gravity;
    slot.opacity = 1;
  }

  public spawnMuzzleSmoke(pos: THREE.Vector3, dir: THREE.Vector3, isCannon = false): void {
    // Bright flash light
    this.spawnFlash(
      this.scratchVec.copy(pos).addScaledVector(dir, 0.35),
      0xffaa44,
      isCannon ? 18 : 6,
      isCannon ? 35 : 10,
      isCannon ? 0.18 : 0.08
    );

    // Flash sprite (kept compact for 1P rifles so it doesn't white-out the camera)
    this.spawn(
      pos.clone().addScaledVector(dir, 0.25),
      dir.clone().multiplyScalar(1.5),
      isCannon ? 0.14 : 0.06,
      isCannon ? 1.3 : 0.2,
      isCannon ? 2.4 : 0.38,
      0xffb84d,
      0
    );

    // Dense lingering black-powder smoke cloud
    const count = isCannon ? 9 : 4;
    for (let i = 0; i < count; i++) {
      const spread = new THREE.Vector3(
        (Math.random() - 0.5) * (isCannon ? 3.2 : 0.85),
        Math.random() * (isCannon ? 1.8 : 0.45),
        (Math.random() - 0.5) * (isCannon ? 3.2 : 0.85)
      );
      const vel = dir.clone().multiplyScalar(isCannon ? 9.0 - i * 0.7 : 3.2 - i * 0.4).add(spread);
      this.spawn(
        pos.clone().addScaledVector(dir, 0.25 * i),
        vel,
        isCannon ? 7.5 + Math.random() * 3.5 : 4.5 + Math.random() * 2.5,
        isCannon ? 1.2 : 0.35,
        isCannon ? 9.5 + Math.random() * 4.0 : 2.6 + Math.random() * 1.4,
        0xd6d3cb,
        -0.12
      );
    }
  }

  public spawnCoalSmoke(pos: THREE.Vector3): void {
    const vel = new THREE.Vector3(
      (Math.random() - 0.5) * 0.8,
      2.4 + Math.random() * 1.1,
      (Math.random() - 0.5) * 0.8
    );
    this.spawn(pos, vel, 6.0 + Math.random() * 2.5, 1.4, 7.5, 0x2e2e30, -0.08);
  }

  public spawnWaterSplash(pos: THREE.Vector3, big = false): void {
    const count = big ? 16 : 8;
    for (let i = 0; i < count; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * (big ? 9 : 4.5),
        (big ? 14 : 7) + Math.random() * (big ? 12 : 5),
        (Math.random() - 0.5) * (big ? 9 : 4.5)
      );
      this.spawn(
        pos.clone().add(new THREE.Vector3(0, 0.3, 0)),
        vel,
        1.5 + Math.random() * 0.8,
        big ? 1.8 : 0.8,
        big ? 6.2 : 2.8,
        0xd9eef7,
        9.8
      );
    }
  }

  public spawnShipImpact(pos: THREE.Vector3, isArmorRicochet: boolean): void {
    const col = isArmorRicochet ? 0xffbb55 : 0x5c422a;
    const count = isArmorRicochet ? 8 : 10;
    for (let i = 0; i < count; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 10,
        2 + Math.random() * 8,
        (Math.random() - 0.5) * 10
      );
      this.spawn(pos, vel, isArmorRicochet ? 0.45 : 1.4, 0.5, isArmorRicochet ? 1.1 : 3.2, col, 9.8);
    }
    this.spawn(pos, new THREE.Vector3(0, 1.5, 0), 3.0, 1.5, 5.5, 0x3b3835, -0.2);
  }

  public spawnPolvorinExplosion(pos: THREE.Vector3): void {
    this.spawnFlash(this.scratchVec.set(pos.x, pos.y + 2, pos.z), 0xff7722, 30, 65, 0.45);

    for (let i = 0; i < 24; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 18,
        8 + Math.random() * 14,
        (Math.random() - 0.5) * 18
      );
      this.spawn(
        pos.clone(),
        vel,
        i < 8 ? 0.55 : 4.8 + Math.random() * 2.5,
        i < 8 ? 2.2 : 1.6,
        i < 8 ? 6.5 : 8.5,
        i < 8 ? 0xff9436 : 0x4b4238,
        i < 8 ? 0 : 3.8
      );
    }
  }

  public spawnDirtImpact(pos: THREE.Vector3): void {
    for (let i = 0; i < 4; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 3.5,
        2.0 + Math.random() * 2.5,
        (Math.random() - 0.5) * 3.5
      );
      this.spawn(pos, vel, 0.8 + Math.random() * 0.5, 0.25, 1.3, 0xa88f6d, 8.5);
    }
  }

  public spawnFireEmber(pos: THREE.Vector3): void {
    const vel = new THREE.Vector3((Math.random() - 0.5) * 1.4, 2.2 + Math.random() * 1.8, (Math.random() - 0.5) * 1.4);
    this.spawn(pos, vel, 1.2 + Math.random() * 0.6, 0.9, 2.8, Math.random() > 0.35 ? 0xff6e24 : 0x2a2624, -0.3);
  }

  public update(dt: number, camera: THREE.Camera): void {
    for (const fl of this.flashes) {
      if (!fl.active) continue;
      fl.age += dt;
      if (fl.age >= fl.maxAge) {
        fl.active = false;
        fl.light.intensity = 0;
      } else {
        fl.light.intensity = fl.peakIntensity * Math.max(0, 1 - fl.age / fl.maxAge);
      }
    }

    const camQuat = camera.quaternion;
    const zero = this.zeroMatrix;
    let dirty = false;

    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (!p.active) {
        continue;
      }

      dirty = true;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.mesh.setMatrixAt(i, zero);
        continue;
      }

      const t = p.age / p.maxAge;
      // Air drag + wind drift
      p.vel.x += (this.wind.x - p.vel.x) * Math.min(1, dt * 0.65);
      p.vel.z += (this.wind.z - p.vel.z) * Math.min(1, dt * 0.65);
      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);

      const scale = THREE.MathUtils.lerp(p.startScale, p.endScale, Math.pow(t, 0.65)) * (t > 0.72 ? (1.0 - (t - 0.72) / 0.28) : 1.0);
      this.dummy.position.copy(p.pos);
      this.dummy.quaternion.copy(camQuat);
      this.dummy.scale.set(scale, scale, scale);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);

      // Blend gently toward atmospheric mist instead of darkening into black blobs
      this.scratchColor.copy(p.color).lerp(this.mistColor, t * 0.65);
      this.mesh.setColorAt(i, this.scratchColor);
    }

    if (dirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) {
        this.mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  public dispose(): void {
    this.flashes.forEach((f) => this.scene.remove(f.light));
    this.flashes = [];
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    const mat = this.mesh.material as THREE.MeshBasicMaterial;
    mat.map?.dispose();
    mat.dispose();
  }
}
