import * as THREE from 'three';
import { AssetManager } from '../core/AssetManager';
import { Faction } from '../types/game';

export interface SandbagCollider {
  center: THREE.Vector3;
  halfExtents: THREE.Vector3;
  rotY: number;
}

export interface FortCannonMount {
  id: string;
  position: THREE.Vector3;
  yaw: number;
  mesh: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  fireClip: THREE.AnimationAction | null;
  cooldown: number;
}

export interface PolvorinMine {
  id: string;
  position: THREE.Vector3;
  mesh: THREE.Object3D;
  detonated: boolean;
}

export interface FortZone {
  id: 'ciudadela' | 'este' | 'morro';
  name: string;
  position: THREE.Vector3;
  radius: number;
  owner: Faction;
  captureProgress: number; // 0 = peru, 1 = chile
}

export class MorroTerrain {
  public readonly terrainMesh: THREE.Mesh;
  public readonly cliffOceanMesh: THREE.Mesh;
  public readonly sandbags: SandbagCollider[] = [];
  public readonly cannons: FortCannonMount[] = [];
  public readonly polvorines: PolvorinMine[] = [];
  public readonly forts: FortZone[];
  public readonly flagpoleRoot: THREE.Object3D;
  public readonly flagChileMesh: THREE.Object3D | null;
  public readonly flagPeruMesh: THREE.Object3D | null;
  public readonly seaLevelY = -85;

  private disposables: { dispose(): void }[] = [];
  private blockadeShips: THREE.Object3D[] = [];
  private scene: THREE.Scene;

  constructor(scene: THREE.Scene, assets: AssetManager) {
    this.scene = scene;
    this.forts = [
      {
        id: 'ciudadela',
        name: 'Fuerte Ciudadela',
        position: new THREE.Vector3(-12, this.getHeightAt(-12, 82), 82),
        radius: 22,
        owner: 'peru',
        captureProgress: 0,
      },
      {
        id: 'este',
        name: 'Fuerte del Este',
        position: new THREE.Vector3(38, this.getHeightAt(38, -22), -22),
        radius: 22,
        owner: 'peru',
        captureProgress: 0,
      },
      {
        id: 'morro',
        name: 'Batería del Morro',
        position: new THREE.Vector3(-34, this.getHeightAt(-34, -46), -46),
        radius: 24,
        owner: 'peru',
        captureProgress: 0,
      },
    ];

    this.terrainMesh = this.buildTerrainMesh();
    scene.add(this.terrainMesh);

    this.cliffOceanMesh = this.buildPacificBelow();
    scene.add(this.cliffOceanMesh);

    this.populateDesertRocks(scene);
    this.populateFortifications(scene, assets);

    // Summit flagpole at Batería del Morro
    const morro = this.forts[2];
    this.flagpoleRoot = assets.extractNamedProp('Flagpole_Morro');
    this.flagpoleRoot.position.set(morro.position.x - 6, morro.position.y, morro.position.z - 4);
    scene.add(this.flagpoleRoot);

    this.flagChileMesh = this.flagpoleRoot.getObjectByName('Flag_Chile_Mesh') ?? null;
    this.flagPeruMesh = this.flagpoleRoot.getObjectByName('Flag_Peru_Mesh') ?? null;
    this.setSummitFlagOwner('peru', 1.0);
  }

  public setSummitFlagOwner(owner: Faction, hoistFraction = 1.0): void {
    const zPos = THREE.MathUtils.lerp(2.2, 7.45, hoistFraction);
    if (this.flagChileMesh) {
      this.flagChileMesh.visible = owner === 'chile';
      this.flagChileMesh.position.y = zPos; // GLTF Y-up
    }
    if (this.flagPeruMesh) {
      this.flagPeruMesh.visible = owner === 'peru';
      this.flagPeruMesh.position.y = zPos;
    }
  }

  public getHeightAt(x: number, z: number): number {
    // West side (x < -55) plunges 130m down to Pacific ocean (-85m)
    const cliffFactor = THREE.MathUtils.smoothstep(x, -92, -48);
    // North edge (z < -95) also drops toward Arica bay
    const northDrop = THREE.MathUtils.smoothstep(z, -140, -82);
    const plateauMask = cliffFactor * northDrop;

    // Gentle upward slope from East (x=+170 -> +4m) up to Morro ridge (x=-35 -> +44m)
    const eastT = THREE.MathUtils.clamp((170 - x) / 215, 0, 1);
    const baseSlope = 4.0 + Math.pow(eastT, 1.15) * 40.0;

    // Natural Atacama desert gullies, craters, and cover berms
    const ridgeNoise =
      Math.sin(x * 0.042 + z * 0.031) * 2.2 +
      Math.cos(x * 0.088 - z * 0.064) * 1.15 +
      Math.sin(x * 0.19 + z * 0.17) * 0.35;

    // Flatten slightly around the 3 historical forts for playable emplacements
    let rawH = baseSlope + ridgeNoise;
    const flattenPoints: [number, number, number, number][] = [
      [-12, 82, 20, 29.0],
      [38, -22, 20, 29.5],
      [-34, -46, 22, 43.5],
      [128, 12, 24, 11.0], // Chilean staging ridge
    ];
    for (const [fx, fz, rad, targetH] of flattenPoints) {
      const d = Math.hypot(x - fx, z - fz);
      if (d < rad) {
        const w = 1 - THREE.MathUtils.smoothstep(d, rad * 0.45, rad);
        rawH = THREE.MathUtils.lerp(rawH, targetH, w * 0.85);
      }
    }

    return THREE.MathUtils.lerp(this.seaLevelY - 4, rawH, plateauMask);
  }

  public getNormalAt(x: number, z: number): THREE.Vector3 {
    const e = 0.6;
    const hL = this.getHeightAt(x - e, z);
    const hR = this.getHeightAt(x + e, z);
    const hD = this.getHeightAt(x, z - e);
    const hU = this.getHeightAt(x, z + e);
    return new THREE.Vector3(hL - hR, 2 * e, hD - hU).normalize();
  }

  private createDesertDetailTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    for (let i = 0; i < img.data.length; i += 4) {
      const g = 185 + Math.floor(Math.random() * 60);
      img.data[i] = g;
      img.data[i + 1] = g - 6;
      img.data[i + 2] = g - 16;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(36, 36);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildTerrainMesh(): THREE.Mesh {
    const size = 440;
    const segs = 160;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI * 0.5);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = this.getHeightAt(x, z);
      pos.setY(i, y);
    }
    geo.computeVertexNormals();
    const norm = geo.attributes.normal as THREE.BufferAttribute;

    const cSand = new THREE.Color('#b69162');
    const cEarth = new THREE.Color('#8f6f4c');
    const cRock = new THREE.Color('#5a5047');
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const ny = norm.getY(i);
      const y = pos.getY(i);
      const slope = 1.0 - ny;
      if (slope > 0.25 || y < 2) {
        tmp.copy(cRock).lerp(cEarth, Math.max(0, 1 - slope * 2.2));
      } else {
        const patch = 0.5 + 0.5 * Math.sin(pos.getX(i) * 0.08 + pos.getZ(i) * 0.06);
        tmp.copy(cSand).lerp(cEarth, patch * 0.45);
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const detailTex = this.createDesertDetailTexture();
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: detailTex,
      roughness: 0.95,
      metalness: 0.0,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.disposables.push(geo, mat, detailTex);
    return mesh;
  }

  private buildPacificBelow(): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(2400, 2400, 1, 1);
    geo.rotateX(-Math.PI * 0.5);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x103349,
      roughness: 0.28,
      metalness: 0.2,
    });
    const ocean = new THREE.Mesh(geo, mat);
    ocean.position.set(-450, this.seaLevelY, 0);
    this.disposables.push(geo, mat);
    return ocean;
  }

  private populateDesertRocks(scene: THREE.Scene): void {
    const rockGeo = new THREE.DodecahedronGeometry(1.0, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x6f5e4d, roughness: 0.92, metalness: 0.02 });
    const count = 85;
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, count);
    rocks.castShadow = true;
    rocks.receiveShadow = true;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      // Deterministic pseudo-random scatter across eastern slope, clear of spawn & fort cores
      const rx = -35 + ((i * 73) % 140);
      const rz = -95 + ((i * 137) % 210);
      const ry = this.getHeightAt(rx, rz);
      const nearFort = this.forts.some((f) => Math.hypot(rx - f.position.x, rz - f.position.z) < 16);
      if (ry < 2 || nearFort || rx > 105) {
        dummy.scale.set(0, 0, 0);
      } else {
        const s = 0.55 + ((i * 29) % 12) * 0.11;
        dummy.position.set(rx, ry + s * 0.22, rz);
        dummy.rotation.set((i * 0.7) % 3, (i * 1.3) % 6, (i * 0.4) % 3);
        dummy.scale.set(s * 1.35, s * 0.72, s);
      }
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
    }
    scene.add(rocks);
    this.disposables.push(rockGeo, rockMat);
  }

  private populateFortifications(scene: THREE.Scene, assets: AssetManager): void {
    const placeSandbag = (x: number, z: number, rotY: number) => {
      const wall = assets.extractNamedProp('Sandbag_Wall');
      const y = this.getHeightAt(x, z);
      wall.position.set(x, y - 0.08, z);
      wall.rotation.y = rotY;
      scene.add(wall);
      this.sandbags.push({
        center: new THREE.Vector3(x, y + 0.65, z),
        halfExtents: new THREE.Vector3(2.1, 0.85, 0.45),
        rotY,
      });
    };

    const placeProp = (propName: string, x: number, z: number, rotY = 0) => {
      const p = assets.extractNamedProp(propName);
      p.position.set(x, this.getHeightAt(x, z) - 0.03, z);
      p.rotation.y = rotY;
      scene.add(p);
      return p;
    };

    const placeCannon = (id: string, x: number, z: number, yaw: number) => {
      const loaded = assets.cloneRigged('cannon_parrott');
      const y = this.getHeightAt(x, z);
      loaded.scene.position.set(x, y - 0.02, z);
      loaded.scene.rotation.y = yaw;
      scene.add(loaded.scene);
      const mixer = new THREE.AnimationMixer(loaded.scene);
      const clip = loaded.animations.find((a) => a.name === 'FireRecoil') ?? loaded.animations[0];
      const fireClip = clip ? mixer.clipAction(clip) : null;
      if (fireClip) {
        fireClip.setLoop(THREE.LoopOnce, 1);
        fireClip.clampWhenFinished = false;
      }
      this.cannons.push({
        id,
        position: new THREE.Vector3(x, y, z),
        yaw,
        mesh: loaded.scene,
        mixer,
        fireClip,
        cooldown: 0,
      });
    };

    // 1. Fuerte Ciudadela (-12, 82)
    placeSandbag(-2, 82, Math.PI * 0.5);
    placeSandbag(-4, 76, Math.PI * 0.3);
    placeSandbag(-6, 88, -Math.PI * 0.3);
    placeSandbag(-14, 72, 0.15);
    placeProp('Trench_Revetment', 2, 82, -Math.PI * 0.5);
    placeProp('Gabion_Cluster', -4, 86, 0.4);
    placeProp('Cheval_De_Frise', 8, 78, Math.PI * 0.45);
    placeProp('Ammo_Crate', -10, 80, 0.4);
    placeProp('Powder_Barrel', -13, 84, 0.0);
    placeCannon('parrott_ciudadela', -5, 82, -Math.PI * 0.5);

    // 2. Fuerte del Este (38, -22)
    placeSandbag(48, -22, Math.PI * 0.5);
    placeSandbag(46, -28, Math.PI * 0.35);
    placeSandbag(45, -16, -Math.PI * 0.35);
    placeSandbag(36, -32, 0.05);
    placeProp('Trench_Revetment', 51, -22, -Math.PI * 0.5);
    placeProp('Gabion_Cluster', 42, -16, -0.35);
    placeProp('Cheval_De_Frise', 55, -18, Math.PI * 0.5);
    placeProp('Cheval_De_Frise', 54, -27, Math.PI * 0.4);
    placeProp('Ammo_Crate', 40, -24, 0.2);
    placeProp('Powder_Barrel', 36, -19, 0.0);
    placeCannon('parrott_este', 44, -22, -Math.PI * 0.52);

    // 3. Batería del Morro (-34, -46)
    placeSandbag(-23, -44, Math.PI * 0.5);
    placeSandbag(-24, -51, Math.PI * 0.42);
    placeSandbag(-27, -37, -Math.PI * 0.32);
    placeSandbag(-34, -56, 0.1);
    placeProp('Trench_Revetment', -20, -45, -Math.PI * 0.48);
    placeProp('Gabion_Cluster', -25, -35, 0.25);
    placeProp('Cheval_De_Frise', -16, -42, Math.PI * 0.52);
    placeProp('Ammo_Crate', -31, -43, 0.5);
    placeProp('Powder_Barrel', -36, -49, 0.0);
    placeCannon('parrott_morro_1', -26, -46, -Math.PI * 0.48);
    placeCannon('parrott_morro_2', -28, -39, -Math.PI * 0.35);

    // Distant Chilean blockade warships visible off the 130m Morro cliff
    const blockade1 = assets.cloneRigged('cochrane').scene;
    blockade1.position.set(-245, this.seaLevelY + 0.5, -35);
    blockade1.rotation.y = 0.35;
    blockade1.scale.setScalar(0.65);
    scene.add(blockade1);
    this.blockadeShips.push(blockade1);

    const blockade2 = assets.cloneRigged('esmeralda').scene;
    blockade2.position.set(-295, this.seaLevelY + 0.5, 48);
    blockade2.rotation.y = -0.22;
    blockade2.scale.setScalar(0.65);
    scene.add(blockade2);
    this.blockadeShips.push(blockade2);

    // Chilean eastern forward cover line (so attacker has natural sandbag/berm stepping stones)
    placeSandbag(110, 8, Math.PI * 0.52);
    placeSandbag(106, -4, Math.PI * 0.45);
    placeSandbag(82, 24, Math.PI * 0.48);
    placeSandbag(74, -8, Math.PI * 0.55);

    // Historical Polvorines (minefields guarding Ciudadela and Fuerte del Este approaches)
    const mineCoords: [string, number, number][] = [
      ['polvorin_1', 26, 62],
      ['polvorin_2', 18, 76],
      ['polvorin_3', 66, -16],
      ['polvorin_4', 58, -32],
      ['polvorin_5', -2, -26],
    ];
    for (const [id, mx, mz] of mineCoords) {
      const m = placeProp('Landmine_Polvorin', mx, mz, 0.3);
      this.polvorines.push({
        id,
        position: new THREE.Vector3(mx, this.getHeightAt(mx, mz), mz),
        mesh: m,
        detonated: false,
      });
    }
  }

  public checkSandbagCollision(pos: THREE.Vector3, radius = 0.45): void {
    for (const sb of this.sandbags) {
      const dx = pos.x - sb.center.x;
      const dz = pos.z - sb.center.z;
      const cos = Math.cos(-sb.rotY);
      const sin = Math.sin(-sb.rotY);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      const hx = sb.halfExtents.x + radius;
      const hz = sb.halfExtents.z + radius;
      if (Math.abs(lx) < hx && Math.abs(lz) < hz && pos.y < sb.center.y + 0.9) {
        const penX = hx - Math.abs(lx);
        const penZ = hz - Math.abs(lz);
        let pushLx = 0;
        let pushLz = 0;
        if (penX < penZ) {
          pushLx = (lx >= 0 ? 1 : -1) * penX;
        } else {
          pushLz = (lz >= 0 ? 1 : -1) * penZ;
        }
        const invCos = Math.cos(sb.rotY);
        const invSin = Math.sin(sb.rotY);
        pos.x += pushLx * invCos - pushLz * invSin;
        pos.z += pushLx * invSin + pushLz * invCos;
      }
    }
  }

  public rayHitsSandbag(origin: THREE.Vector3, end: THREE.Vector3): THREE.Vector3 | null {
    const dir = end.clone().sub(origin);
    const len = dir.length();
    if (len < 0.01) return null;
    dir.normalize();
    const steps = Math.min(20, Math.ceil(len / 0.8));
    for (let s = 1; s <= steps; s++) {
      const pt = origin.clone().addScaledVector(dir, (s / steps) * len);
      for (const sb of this.sandbags) {
        if (Math.abs(pt.y - sb.center.y) > sb.halfExtents.y) continue;
        const dx = pt.x - sb.center.x;
        const dz = pt.z - sb.center.z;
        const cos = Math.cos(-sb.rotY);
        const sin = Math.sin(-sb.rotY);
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        if (Math.abs(lx) <= sb.halfExtents.x && Math.abs(lz) <= sb.halfExtents.z) {
          return pt;
        }
      }
    }
    return null;
  }

  public updateCannons(dt: number): void {
    for (const c of this.cannons) {
      c.mixer.update(dt);
      if (c.cooldown > 0) c.cooldown = Math.max(0, c.cooldown - dt);
    }
  }

  public dispose(): void {
    for (const c of this.cannons) {
      c.mixer.stopAllAction();
      c.mixer.uncacheRoot(c.mesh);
      c.mesh.traverse((obj) => {
        const skinned = obj as THREE.SkinnedMesh;
        if (skinned.isSkinnedMesh) {
          skinned.skeleton.dispose();
        }
      });
      // Geometry and materials are shared with the AssetManager cache: never dispose them here.
      this.scene.remove(c.mesh);
    }
    for (const sh of this.blockadeShips) {
      sh.traverse((obj) => {
        const skinned = obj as THREE.SkinnedMesh;
        if (skinned.isSkinnedMesh && !obj.userData.sharedSkeleton) {
          skinned.skeleton.dispose();
        }
      });
      this.scene.remove(sh);
    }
    this.disposables.forEach((d) => d.dispose());
  }
}
