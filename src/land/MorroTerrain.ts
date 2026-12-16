import * as THREE from 'three';
import { AssetManager } from '../core/AssetManager';
import { Faction } from '../types/game';
import type {
  SandbagCollider,
  FortCannonMount,
  PolvorinMine,
  FortZone,
  LandTerrain,
  LandBounds,
} from './LandTerrain';
import { ARICA_TERRAIN, ARICA_WORLD_BOUNDS, ARICA_FORT_SITES, coastXAt } from './arica/AricaBlueprint';
import {
  ARICA_MAX_SLOPE,
  ARICA_MIN_LAND_Y,
  aricaHeightAt,
  aricaNormalAt,
  azapaDistAt,
  cityPadMaskAt,
  clamp,
  createAricaHeightGrid,
  llutaDistAt,
  sampleHeightGrid,
  smoothstep,
  type HeightfieldGrid,
} from './arica/AricaHeightfield';
import { ColliderSet } from './arica/AricaColliders';
import { buildAricaCity } from './arica/AricaCity';
import { buildAricaFortifications } from './arica/AricaFortifications';
import { buildAricaWater } from './arica/AricaWater';

// Re-export para compatibilidad: otros módulos siguen importándolos de MorroTerrain.
export type { SandbagCollider, FortCannonMount, PolvorinMine, FortZone };

/**
 * Teatro de Arica (7-jun-1880): orquesta el relieve analítico, el mar, la ciudad,
 * el ferrocarril, los fuertes y las colisiones. Implementa LandTerrain.
 */
export class MorroTerrain implements LandTerrain {
  public readonly terrainMesh: THREE.Mesh;
  public readonly cliffOceanMesh: THREE.Mesh;
  public readonly sandbags: SandbagCollider[];
  public readonly cannons: FortCannonMount[];
  public readonly polvorines: PolvorinMine[];
  public readonly forts: FortZone[];
  public readonly flagpoleRoot: THREE.Object3D;
  public readonly flagChileMesh: THREE.Object3D | null;
  public readonly flagPeruMesh: THREE.Object3D | null;
  public readonly seaLevelY = 0;
  public readonly worldBounds: LandBounds = { ...ARICA_WORLD_BOUNDS };

  private colliders = new ColliderSet();
  private clonedObjects: THREE.Object3D[] = [];
  private roots: THREE.Object3D[] = [];
  private disposables: { dispose(): void }[] = [];
  private scene: THREE.Scene;
  private readonly heightGrid: HeightfieldGrid;

  constructor(scene: THREE.Scene, assets: AssetManager) {
    this.scene = scene;
    this.heightGrid = createAricaHeightGrid();

    this.terrainMesh = this.buildTerrainMesh();
    scene.add(this.terrainMesh);

    const water = buildAricaWater(scene, assets);
    this.cliffOceanMesh = water.oceanMesh;
    this.roots.push(...water.roots);
    this.clonedObjects.push(...water.clonedObjects);
    this.disposables.push(...water.disposables);

    const city = buildAricaCity(scene, aricaHeightAt, this.colliders);
    this.roots.push(...city.roots);
    this.disposables.push(...city.disposables);

    const forts = buildAricaFortifications(scene, assets, aricaHeightAt, this.colliders);
    this.forts = forts.forts;
    this.cannons = forts.cannons;
    this.polvorines = forts.polvorines;
    this.sandbags = forts.sandbags;
    this.flagpoleRoot = forts.flagpoleRoot;
    this.flagChileMesh = forts.flagChileMesh;
    this.flagPeruMesh = forts.flagPeruMesh;
    this.roots.push(...forts.roots);
    this.clonedObjects.push(...forts.clonedObjects);
    this.disposables.push(...forts.disposables);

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
    return sampleHeightGrid(this.heightGrid, x, z);
  }

  public getNormalAt(x: number, z: number): THREE.Vector3 {
    const n = aricaNormalAt(x, z);
    return new THREE.Vector3(n.x, n.y, n.z);
  }

  /**
   * Resuelve el movimiento horizontal de un círculo (jugador o soldado):
   * límites del teatro, mar, acantilados, edificios, muros y sacos de arena.
   */
  public resolveMovement(from: THREE.Vector3, to: THREE.Vector3, radius = 0.45): void {
    const b = this.worldBounds;
    const hFrom = this.getHeightAt(from.x, from.z);
    const canStep = (tx: number, tz: number): boolean => {
      const ht = this.getHeightAt(tx, tz);
      if (ht < ARICA_MIN_LAND_Y) return false;
      const dist = Math.hypot(tx - from.x, tz - from.z);
      if (dist < 1e-4) return true;
      return Math.abs(ht - hFrom) <= dist * ARICA_MAX_SLOPE + 0.22;
    };

    const tx0 = clamp(to.x, b.minX, b.maxX);
    const tz0 = clamp(to.z, b.minZ, b.maxZ);
    let tx = tx0;
    let tz = tz0;
    if (!canStep(tx, tz)) {
      if (canStep(tx, from.z)) {
        tz = from.z;
      } else if (canStep(from.x, tz)) {
        tx = from.x;
      } else {
        tx = from.x;
        tz = from.z;
      }
    }
    to.x = tx;
    to.z = tz;

    this.colliders.resolveCircle(to, radius);

    // Si el empuje sacó al móvil del terreno pisable o de los límites, se revierte.
    const after = this.getHeightAt(to.x, to.z);
    if (
      after < ARICA_MIN_LAND_Y ||
      to.x < b.minX ||
      to.x > b.maxX ||
      to.z < b.minZ ||
      to.z > b.maxZ
    ) {
      to.x = from.x;
      to.z = from.z;
    }
  }

  public rayHitsObstacle(origin: THREE.Vector3, end: THREE.Vector3): THREE.Vector3 | null {
    return this.colliders.rayHit(origin, end);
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
    }
    for (const obj of this.clonedObjects) {
      obj.traverse((child) => {
        const skinned = child as THREE.SkinnedMesh;
        if (skinned.isSkinnedMesh && !child.userData.sharedSkeleton) {
          skinned.skeleton.dispose();
        }
      });
      this.scene.remove(obj);
    }
    for (const root of this.roots) {
      this.scene.remove(root);
    }
    this.scene.remove(this.terrainMesh);
    for (const d of this.disposables) d.dispose();
    const terrainMat = this.terrainMesh.material as THREE.MeshStandardMaterial;
    if (terrainMat.map) terrainMat.map.dispose();
    terrainMat.dispose();
    this.terrainMesh.geometry.dispose();
  }

  // -------------------------------------------------------------------------
  // Malla del terreno
  // -------------------------------------------------------------------------

  private buildTerrainMesh(): THREE.Mesh {
    const { minX, maxX, minZ, maxZ, segX, segZ } = ARICA_TERRAIN;
    const width = maxX - minX;
    const depth = maxZ - minZ;
    const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
    geo.rotateX(-Math.PI * 0.5);
    geo.translate((minX + maxX) / 2, 0, (minZ + maxZ) / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, aricaHeightAt(x, z));
    }
    geo.computeVertexNormals();
    const norm = geo.attributes.normal as THREE.BufferAttribute;

    const cSand = new THREE.Color('#c9a97c');
    const cEarth = new THREE.Color('#a5825b');
    const cBeach = new THREE.Color('#d6be95');
    const cTuff = new THREE.Color('#c49b6c');
    const cRock = new THREE.Color('#55483f');
    const cBasalt = new THREE.Color('#3f3732');
    const cPaleRock = new THREE.Color('#d5b98e');
    const cGreenA = new THREE.Color('#5e7a44');
    const cGreenB = new THREE.Color('#7f914e');
    const cUrban = new THREE.Color('#b39a77');
    const cPad = new THREE.Color('#cdb48d');
    const cSeaFloor = new THREE.Color('#2a4d58');
    const tmp = new THREE.Color();
    const tmp2 = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = pos.getY(i);
      const ny = norm.getY(i);
      const slope = 1 - ny;
      const inland = x - coastXAt(z);

      if (y < -0.2 && inland < 0.5) {
        tmp.copy(cSeaFloor);
      } else {
        // Desierto base con variación arenosa
        const sandMix = 0.5 + 0.32 * Math.sin(x * 0.12 + z * 0.08) + 0.18 * Math.sin(x * 0.29 - z * 0.21);
        tmp.copy(cSand).lerp(cEarth, clamp(sandMix, 0, 1) * 0.55);

        // Playa y borde costero
        const beach = 1 - smoothstep(inland, 0.4, 4.0);
        if (beach > 0) tmp.lerp(cBeach, beach * 0.8);

        // Acantilados y laderas rocosas: estratos de toba clara, roca oscura y basalto
        if (slope > 0.07) {
          const rockK = smoothstep(slope, 0.08, 0.3);
          const strata =
            0.5 + 0.5 * Math.sin(y * 0.85 + x * 0.19 + z * 0.14 + 1.2 * Math.sin(x * 0.31 + z * 0.27));
          const dark = smoothstep(strata, 0.28, 0.72);
          tmp2.copy(cTuff).lerp(cRock, dark);
          tmp2.lerp(cPaleRock, smoothstep(strata, 0.8, 0.98) * 0.5);
          const bandNoise = 0.5 + 0.5 * Math.sin(x * 1.7 + z * 0.9);
          tmp2.lerp(cBasalt, (x < 2 ? 0.42 : 0.16) * bandNoise + 0.12);
          tmp.lerp(tmp2, rockK);
        }

        // Cima y meseta del Morro: arena con manchas de roca
        if (y > 30 && x > -10 && x < 16 && z > -6 && z < 48) {
          const rockPatch = smoothstep(Math.sin(x * 0.5 + z * 0.4), 0.25, 0.8);
          tmp2.copy(cRock).lerp(cSand, 0.4);
          tmp.lerp(tmp2, rockPatch * 0.35 * smoothstep(y, 30, 38));
        }

        // Valle de Azapa / Lluta: campos verdes y riberas
        const az = azapaDistAt(x, z);
        const azGreen = 1 - smoothstep(az, 4.2, 15.5);
        if (azGreen > 0) {
          const stripe = 0.5 + 0.5 * Math.sin((x * 0.9 + z * 0.5) * 1.4);
          tmp2.copy(cGreenA).lerp(cGreenB, stripe);
          tmp.lerp(tmp2, azGreen * 0.82);
        }
        const ll = llutaDistAt(x, z);
        const llGreen = 1 - smoothstep(ll, 3.0, 11.0);
        if (llGreen > 0) {
          const stripe = 0.5 + 0.5 * Math.sin((x * 0.7 - z * 0.6) * 1.3);
          tmp2.copy(cGreenA).lerp(cGreenB, stripe);
          tmp.lerp(tmp2, llGreen * 0.78);
        }

        // Suelo urbano apisonado
        const pad = cityPadMaskAt(x, z);
        if (pad > 0) tmp.lerp(cUrban, pad * 0.72);

        // Terraplenes de los fuertes
        for (const f of ARICA_FORT_SITES) {
          if (f.id === 'morro') continue;
          const d = Math.hypot(x - f.x, z - f.z);
          if (d < 13) tmp.lerp(cPad, (1 - smoothstep(d, 6, 13)) * 0.55);
        }

        // Grano fino de terreno
        const grain = 0.93 + 0.1 * Math.sin(x * 0.71 + z * 0.53) * Math.sin(x * 1.37 - z * 0.91);
        tmp.multiplyScalar(grain);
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
      roughness: 0.97,
      metalness: 0.0,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'AricaTerrain';
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    return mesh;
  }

  private createDesertDetailTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    let seed = 18800607;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < img.data.length; i += 4) {
      const g = 205 + Math.floor(rnd() * 48);
      img.data[i] = g;
      img.data[i + 1] = g - 4;
      img.data[i + 2] = g - 10;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    for (let k = 0; k < 260; k++) {
      const px = rnd() * size;
      const py = rnd() * size;
      const r = 0.6 + rnd() * 2.2;
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(70,55,40,0.10)' : 'rgba(245,235,215,0.10)';
      ctx.beginPath();
      ctx.ellipse(px, py, r * 1.6, r, rnd() * 3.14, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(46, 44);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
}
