import * as THREE from 'three';

interface WakeParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
}

export class ShipWakeSystem {
  private readonly maxNodes = 260;
  private particles: WakeParticle[] = [];
  private mesh: THREE.InstancedMesh;
  private scene: THREE.Scene;
  private dummy = new THREE.Object3D();
  private zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  private texture: THREE.CanvasTexture;
  private material: THREE.MeshBasicMaterial;
  private colorScratch = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.texture = this.buildFoamTexture();
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI * 0.5);
    this.material = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
      color: 0xdff1f8,
    });
    this.mesh = new THREE.InstancedMesh(geo, this.material, this.maxNodes);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    const white = new THREE.Color(1, 1, 1);
    for (let i = 0; i < this.maxNodes; i++) {
      this.mesh.setMatrixAt(i, this.zeroMatrix);
      this.mesh.setColorAt(i, white);
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        maxAge: 1,
        startScale: 1,
        endScale: 3,
      });
    }
    this.scene.add(this.mesh);
  }

  private buildFoamTexture(): THREE.CanvasTexture {
    const s = 96;
    const canvas = document.createElement('canvas');
    canvas.width = s;
    canvas.height = s;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.85)');
    grad.addColorStop(0.55, 'rgba(220,242,250,0.38)');
    grad.addColorStop(1.0, 'rgba(180,220,238,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public emitShipWake(
    shipPos: THREE.Vector3,
    forward: THREE.Vector3,
    right: THREE.Vector3,
    length: number,
    beam: number,
    speedMps: number
  ): void {
    if (Math.abs(speedMps) < 1.2) return;
    // Bow cut-water foam (left & right shoulder)
    const bowCenter = shipPos.clone().addScaledVector(forward, length * 0.42);
    for (const side of [-1, 1]) {
      const p = bowCenter.clone().addScaledVector(right, side * beam * 0.28);
      p.y = 0.22;
      const drift = right.clone().multiplyScalar(side * 1.4).addScaledVector(forward, -0.6);
      this.spawn(p, drift, 4.2, 2.8, 10.5);
    }
    // Stern propeller wash
    const stern = shipPos.clone().addScaledVector(forward, -length * 0.48);
    stern.y = 0.24;
    this.spawn(stern, forward.clone().multiplyScalar(-1.2), 5.0, beam * 0.45, beam * 1.45);
  }

  private spawn(pos: THREE.Vector3, vel: THREE.Vector3, maxAge: number, startScale: number, endScale: number): void {
    let slot = this.particles.find((p) => !p.active);
    if (!slot) {
      slot = this.particles.reduce((a, b) => (a.age / a.maxAge > b.age / b.maxAge ? a : b));
    }
    slot.active = true;
    slot.pos.copy(pos);
    slot.vel.copy(vel);
    slot.age = 0;
    slot.maxAge = maxAge;
    slot.startScale = startScale;
    slot.endScale = endScale;
  }

  public update(dt: number): void {
    for (let i = 0; i < this.maxNodes; i++) {
      const p = this.particles[i];
      if (!p.active) {
        this.mesh.setMatrixAt(i, this.zeroMatrix);
        continue;
      }
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.mesh.setMatrixAt(i, this.zeroMatrix);
        continue;
      }
      const t = p.age / p.maxAge;
      p.pos.addScaledVector(p.vel, dt);
      const scale = THREE.MathUtils.lerp(p.startScale, p.endScale, t) * (1.0 - t * 0.35);
      this.dummy.position.copy(p.pos);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(scale, scale, scale);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);

      this.colorScratch.setRGB(1.0 - t * 0.45, 1.0 - t * 0.35, 1.0 - t * 0.25);
      this.mesh.setColorAt(i, this.colorScratch);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public dispose(): void {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.texture.dispose();
    this.material.dispose();
  }
}
