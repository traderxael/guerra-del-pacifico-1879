// Fortificaciones de Arica (7-jun-1880): obras de tierra, baterías, guarniciones,
// minas, asta del Morro, línea chilena y fuertes escénicos del norte / Morro Gordo.

import * as THREE from 'three';
import { AssetManager } from '../../core/AssetManager';
import type { FortCannonMount, FortZone, PolvorinMine, SandbagCollider } from '../LandTerrain';
import {
  ARICA_CHILE_BATTERY,
  ARICA_CHILE_CAMP,
  ARICA_FORT_SITES,
  ARICA_MORRO,
  MINES,
  NORTH_FORT_SITES,
  type FortId,
  type Vec2,
} from './AricaBlueprint';
import type { ColliderSet } from './AricaColliders';
import { PartsBuilder } from './AricaGeometry';

export interface BuiltAricaFortifications {
  forts: FortZone[];
  cannons: FortCannonMount[];
  polvorines: PolvorinMine[];
  flagpoleRoot: THREE.Object3D;
  flagChileMesh: THREE.Object3D | null;
  flagPeruMesh: THREE.Object3D | null;
  sandbags: SandbagCollider[];
  roots: THREE.Object3D[];
  clonedObjects: THREE.Object3D[];
  disposables: { dispose(): void }[];
  staticGunCount: number;
}

const WALL_COLOR = '#8e7150';
const WALL_TOP = '#a98c64';

function localToWorld(cx: number, cz: number, rot: number, lx: number, lz: number): { x: number; z: number } {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return { x: cx + lx * c + lz * s, z: cz - lx * s + lz * c };
}

interface WorkSpec {
  key: string;
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  rot: number;
  wallH: number;
  gateSide: '-z' | '+z' | '-x' | '+x';
  gateW: number;
  fortId?: FortId;
}

export function buildAricaFortifications(
  scene: THREE.Scene,
  assets: AssetManager,
  heightAt: (x: number, z: number) => number,
  colliders: ColliderSet
): BuiltAricaFortifications {
  const works = new PartsBuilder();
  const forts: FortZone[] = ARICA_FORT_SITES.map((f) => ({
    id: f.id,
    name: f.name,
    position: new THREE.Vector3(f.x, heightAt(f.x, f.z), f.z),
    radius: f.radius,
    owner: 'peru',
    captureProgress: 0,
  }));
  const cannons: FortCannonMount[] = [];
  const polvorines: PolvorinMine[] = [];
  const sandbags: SandbagCollider[] = [];
  const clonedObjects: THREE.Object3D[] = [];
  const disposables: { dispose(): void }[] = [];
  let staticGunCount = 0;

  // --- Muros de tierra con entrada ----------------------------------------
  const addWallSegment = (a: Vec2, b: Vec2, wallH: number, wallT: number, color: string) => {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.25) return;
    const mx = (a.x + b.x) / 2;
    const mz = (a.z + b.z) / 2;
    const g = heightAt(mx, mz);
    const segRot = Math.atan2(-dz, dx);
    works.addBoxBase(mx, g - 0.18, mz, len + 0.05, wallH + 0.18, wallT, segRot, color);
    works.addBoxBase(mx, g + wallH, mz, len, 0.16, wallT * 0.72, segRot, WALL_TOP);
    colliders.addBox(mx, mz, len / 2, wallT / 2 + 0.07, segRot, g - 0.3, g + wallH + 0.16, 'wall');
  };

  const addRedoubtWalls = (spec: WorkSpec, wallT = 1.15) => {
    const { cx, cz, halfW: hw, halfD: hd, rot, gateSide, gateW } = spec;
    const toWorld = (p: Vec2): Vec2 => localToWorld(cx, cz, rot, p.x, p.z);
    const corners: Record<string, Vec2> = {
      A: toWorld({ x: -hw, z: -hd }),
      B: toWorld({ x: hw, z: -hd }),
      C: toWorld({ x: hw, z: hd }),
      D: toWorld({ x: -hw, z: hd }),
    };
    const sides: { key: WorkSpec['gateSide']; a: Vec2; b: Vec2 }[] = [
      { key: '-z', a: corners.A, b: corners.B },
      { key: '+x', a: corners.B, b: corners.C },
      { key: '+z', a: corners.C, b: corners.D },
      { key: '-x', a: corners.D, b: corners.A },
    ];
    for (const side of sides) {
      const dx = side.b.x - side.a.x;
      const dz = side.b.z - side.a.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.3) continue;
      if (side.key !== gateSide || len <= gateW + 1.1) {
        addWallSegment(side.a, side.b, spec.wallH, wallT, WALL_COLOR);
        continue;
      }
      const ux = dx / len;
      const uz = dz / len;
      const half = gateW / 2;
      const mx = (side.a.x + side.b.x) / 2;
      const mz = (side.a.z + side.b.z) / 2;
      addWallSegment(side.a, { x: mx - ux * half, z: mz - uz * half }, spec.wallH, wallT, WALL_COLOR);
      addWallSegment({ x: mx + ux * half, z: mz + uz * half }, side.b, spec.wallH, wallT, WALL_COLOR);
    }
  };

  const addHut = (cx: number, cz: number, rot: number, lx: number, lz: number, w: number, d: number, h: number) => {
    const p = localToWorld(cx, cz, rot, lx, lz);
    const g = heightAt(p.x, p.z);
    works.addBoxBase(p.x, g - 0.12, p.z, w, h + 0.12, d, rot, '#c3ad8c');
    works.addBoxBase(p.x, g + h, p.z, w + 0.22, 0.16, d + 0.22, rot, '#9c8668');
    colliders.addBox(p.x, p.z, w / 2 + 0.05, d / 2 + 0.05, rot, g - 0.3, g + h + 0.2, 'building');
  };

  // --- Piezas estáticas procedurales (sin coste de modelos animados) ------
  const addStaticGun = (x: number, z: number, yaw: number) => {
    const g = heightAt(x, z);
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const P = (lx: number, ly: number, lz: number) => ({ x: x + lx * c + lz * s, y: g + ly, z: z - lx * s + lz * c });
    const carriage = P(0, 0.43, 0.12);
    works.addBoxEuler(carriage.x, carriage.y, carriage.z, 0.56, 0.48, 1.12, 0, yaw, 0, '#5b4636');
    const barrel = P(0, 0.93, -0.55);
    works.addCylinderEuler(barrel.x, barrel.y, barrel.z, 0.08, 0.13, 1.72, 8, '#2e3235', Math.PI / 2, yaw, 0);
    for (const side of [-0.45, 0.45]) {
      const wheel = P(side, 0.38, 0.1);
      works.addCylinderEuler(wheel.x, wheel.y, wheel.z, 0.38, 0.38, 0.16, 10, '#4a3729', 0, yaw, Math.PI / 2);
    }
    staticGunCount += 1;
  };

  const addGameplayCannon = (id: string, fortId: FortId, x: number, z: number, yaw: number) => {
    const loaded = assets.cloneRigged('cannon_parrott');
    const y = heightAt(x, z);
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
    cannons.push({
      id,
      fortId,
      position: new THREE.Vector3(x, y, z),
      yaw,
      mesh: loaded.scene,
      mixer,
      fireClip,
      cooldown: 0,
    });
    clonedObjects.push(loaded.scene);
  };

  const placeProp = (name: string, x: number, z: number, rotY = 0, scale = 1): THREE.Object3D => {
    const obj = assets.extractNamedProp(name);
    obj.position.set(x, heightAt(x, z) - 0.04, z);
    obj.rotation.y = rotY;
    obj.scale.setScalar(scale);
    scene.add(obj);
    clonedObjects.push(obj);
    return obj;
  };

  const placeSandbag = (x: number, z: number, rotY: number) => {
    const g = heightAt(x, z);
    placeProp('Sandbag_Wall', x, z, rotY);
    sandbags.push({
      center: new THREE.Vector3(x, g + 0.65, z),
      halfExtents: new THREE.Vector3(2.1, 0.85, 0.45),
      rotY,
    });
    colliders.addBox(x, z, 2.05, 0.42, rotY, g - 0.1, g + 1.45, 'sandbag');
  };

  // --- Ciudadela (cerro Chuño, flanco oriental del Morro) ------------------
  {
    const spec: WorkSpec = {
      key: 'ciudadela', cx: 99, cz: 61, halfW: 6.4, halfD: 4.6, rot: 0.22,
      wallH: 1.1, gateSide: '+x', gateW: 3.0, fortId: 'ciudadela',
    };
    addRedoubtWalls(spec);
    addHut(spec.cx, spec.cz, spec.rot, -2.4, -0.3, 2.4, 1.8, 1.9);
    const g1 = localToWorld(spec.cx, spec.cz, spec.rot, 2.4, 0.4);
    addGameplayCannon('parrott_ciudadela', 'ciudadela', g1.x, g1.z, spec.rot - Math.PI / 2 + 0.12);
    const s1 = localToWorld(spec.cx, spec.cz, spec.rot, -3.8, -2.0);
    addStaticGun(s1.x, s1.z, spec.rot - Math.PI / 2 - 0.15);
    const s2 = localToWorld(spec.cx, spec.cz, spec.rot, -3.6, 2.2);
    addStaticGun(s2.x, s2.z, spec.rot - Math.PI / 2 + 0.22);
    const crate = localToWorld(spec.cx, spec.cz, spec.rot, -4.6, 0.4);
    placeProp('Ammo_Crate', crate.x, crate.z, spec.rot);
    const barrel = localToWorld(spec.cx, spec.cz, spec.rot, -4.8, 1.7);
    placeProp('Powder_Barrel', barrel.x, barrel.z, 0);
    placeProp('Gabion_Cluster', 92.4, 66.2, 0.4);
    placeProp('Trench_Revetment', 108.4, 55.2, 0.55);
    placeProp('Cheval_De_Frise', 109.8, 65.0, 0.5);
  }

  // --- Fuerte del Este (cerro Aniani, SSE de Ciudadela) --------------------
  {
    const spec: WorkSpec = {
      key: 'este', cx: 88, cz: 96, halfW: 5.8, halfD: 4.3, rot: -0.35,
      wallH: 1.1, gateSide: '+x', gateW: 3.0, fortId: 'este',
    };
    addRedoubtWalls(spec);
    addHut(spec.cx, spec.cz, spec.rot, -2.2, -0.3, 2.2, 1.7, 1.9);
    const g1 = localToWorld(spec.cx, spec.cz, spec.rot, 1.6, 0.5);
    addGameplayCannon('parrott_este', 'este', g1.x, g1.z, spec.rot - Math.PI / 2 + 0.05);
    const s1 = localToWorld(spec.cx, spec.cz, spec.rot, -2.9, 1.9);
    addStaticGun(s1.x, s1.z, spec.rot - Math.PI / 2 + 0.22);
    const s2 = localToWorld(spec.cx, spec.cz, spec.rot, -2.7, -1.8);
    addStaticGun(s2.x, s2.z, spec.rot - Math.PI / 2 - 0.2);
    const crate = localToWorld(spec.cx, spec.cz, spec.rot, -3.8, 0.9);
    placeProp('Ammo_Crate', crate.x, crate.z, spec.rot);
    const barrel = localToWorld(spec.cx, spec.cz, spec.rot, -4.1, -0.5);
    placeProp('Powder_Barrel', barrel.x, barrel.z, 0);
    placeProp('Gabion_Cluster', 82.0, 100.6, -0.4);
    placeProp('Trench_Revetment', 100.2, 88.0, -0.3);
    placeProp('Cheval_De_Frise', 98.6, 102.0, -0.25);
  }

  // --- Batería del Morro (cima fortificada) --------------------------------
  {
    const spec: WorkSpec = {
      key: 'morro', cx: 1, cz: 8, halfW: 5.8, halfD: 4.2, rot: 0.04,
      wallH: 1.1, gateSide: '+x', gateW: 2.8, fortId: 'morro',
    };
    addRedoubtWalls(spec);
    addHut(spec.cx, spec.cz, spec.rot, -0.3, -2.7, 2.0, 1.4, 1.7);
    // Parrott de la batería alta mirando al Pacífico (NO)
    const g1 = localToWorld(spec.cx, spec.cz, spec.rot, -3.3, 0.5);
    addGameplayCannon('parrott_morro_1', 'morro', g1.x, g1.z, 1.37);
    // Pieza que cubre la ladera oriental por donde sube el asalto final
    const g2 = localToWorld(spec.cx, spec.cz, spec.rot, 3.5, 1.4);
    addGameplayCannon('parrott_morro_2', 'morro', g2.x, g2.z, -1.92);
    const s1 = localToWorld(spec.cx, spec.cz, spec.rot, 2.5, -2.4);
    addStaticGun(s1.x, s1.z, 1.45);
    const s2 = localToWorld(spec.cx, spec.cz, spec.rot, -3.2, 2.4);
    addStaticGun(s2.x, s2.z, 1.75);
    const crate = localToWorld(spec.cx, spec.cz, spec.rot, 1.9, 0.2);
    placeProp('Ammo_Crate', crate.x, crate.z, 0.2);
    const barrel = localToWorld(spec.cx, spec.cz, spec.rot, 0.4, 2.6);
    placeProp('Powder_Barrel', barrel.x, barrel.z, 0);
    placeProp('Gabion_Cluster', -1.6, 4.5, 0.2, 0.9);
    // Batería Baja: dos piezas más en el borde occidental de la meseta
    const baja = ARICA_MORRO.baja;
    addStaticGun(baja.x - 0.2, baja.z - 1.2, 1.72);
    addStaticGun(baja.x - 0.1, baja.z + 1.1, 1.95);
  }

  // --- Reducto Morro Gordo (posición intermedia, escénica) -----------------
  {
    const spec: WorkSpec = {
      key: 'morro_gordo', cx: ARICA_MORRO.gordo.x, cz: ARICA_MORRO.gordo.z,
      halfW: 4.3, halfD: 3.1, rot: 0.16, wallH: 1.35, gateSide: '+x', gateW: 2.6,
    };
    addRedoubtWalls(spec, 1.05);
    addHut(spec.cx, spec.cz, spec.rot, -1.6, -1.0, 2.0, 1.6, 1.65);
    const s1 = localToWorld(spec.cx, spec.cz, spec.rot, 1.7, 0.8);
    addStaticGun(s1.x, s1.z, spec.rot - Math.PI / 2 + 0.1);
    const s2 = localToWorld(spec.cx, spec.cz, spec.rot, -1.8, 1.8);
    addStaticGun(s2.x, s2.z, spec.rot - Math.PI / 2 + 0.25);
    placeProp('Trench_Revetment', 13.6, 39.4, 0.5);
    placeProp('Gabion_Cluster', 5.0, 47.2, 0.2);
  }

  // --- Fuertes del norte (San José, Santa Rosa, Dos de Mayo) ---------------
  for (const nf of NORTH_FORT_SITES) {
    const spec: WorkSpec = {
      key: nf.id, cx: nf.x, cz: nf.z, halfW: 4.2, halfD: 3.2, rot: nf.rot,
      wallH: 1.25, gateSide: '+x', gateW: 2.4,
    };
    addRedoubtWalls(spec, 1.0);
    addHut(spec.cx, spec.cz, spec.rot, -1.8, -0.8, 1.9, 1.5, 1.55);
    const gunPos = localToWorld(spec.cx, spec.cz, spec.rot, 0.8, 0.9);
    addStaticGun(gunPos.x, gunPos.z, 0.95);
    placeProp('Gabion_Cluster', nf.x - 4.4, nf.z - 1.6, 0.3);
  }

  // --- Minas / polvorines en los accesos -----------------------------------
  for (const mine of MINES) {
    const obj = placeProp('Landmine_Polvorin', mine.x, mine.z, 0.3);
    polvorines.push({
      id: mine.id,
      position: new THREE.Vector3(mine.x, heightAt(mine.x, mine.z), mine.z),
      mesh: obj,
      detonated: false,
    });
  }

  // --- Línea de cobertura chilena y campamento -----------------------------
  const chileBattery = ARICA_CHILE_BATTERY;
  const addBerm = (x: number, z: number, len: number, rotY: number, h = 1.05) => {
    const g = heightAt(x, z);
    works.addBoxBase(x, g - 0.15, z, len, h + 0.15, 1.15, rotY, '#8a6e4e');
    works.addBoxBase(x, g + h, z, len, 0.15, 0.8, rotY, '#a48762');
    colliders.addBox(x, z, len / 2, 0.6, rotY, g - 0.3, g + h + 0.2, 'wall');
  };
  addBerm(chileBattery.x, chileBattery.z - 2.4, 5.4, 0.05);
  addBerm(chileBattery.x - 2.5, chileBattery.z, 5.8, Math.PI / 2 - 0.05);
  addBerm(chileBattery.x, chileBattery.z + 2.4, 5.4, -0.05);
  addStaticGun(chileBattery.x - 1.1, chileBattery.z - 0.9, Math.PI / 2);
  addStaticGun(chileBattery.x - 1.1, chileBattery.z + 0.9, Math.PI / 2);
  // Reserva de Buin tras Cerro Sombrero
  const camp = ARICA_CHILE_CAMP;
  for (const [ox, oz] of [[-2.6, 1.2], [0, -1.4], [2.8, 0.9], [0.4, 1.8]] as const) {
    const tx = camp.x + ox;
    const tz = camp.z + oz;
    const g = heightAt(tx, tz);
    works.addCone(tx, g - 0.05, tz, 1.5, 1.45, 8, '#b7a586');
    works.addBoxBase(tx, g, tz + 1.35, 0.55, 0.95, 0.1, 0, '#3a2a20');
  }

  // Líneas de sacos para los asaltantes (cobertura real y pasos hacia los fuertes)
  const sandbagLines: [number, number, number][] = [
    // acceso a Ciudadela
    [114.5, 55.0, Math.PI / 2 + 0.15],
    [112.0, 67.4, Math.PI / 2 - 0.2],
    [122.5, 62.8, Math.PI / 2 - 0.35],
    // acceso al Este
    [103.6, 90.0, Math.PI / 2 - 0.1],
    [101.8, 100.6, Math.PI / 2 + 0.2],
    [109.6, 96.2, Math.PI / 2 - 0.3],
    // ladera este del Morro / Morro Gordo
    [34.0, 48.2, 1.15],
    [28.2, 36.2, 1.35],
    [19.8, 28.0, 1.5],
    // línea de partida chilena
    [134.0, 60.2, Math.PI / 2],
    [132.4, 94.0, Math.PI / 2 + 0.1],
    [137.0, 78.0, Math.PI / 2 - 0.2],
  ];
  for (const [sx, sz, srot] of sandbagLines) placeSandbag(sx, sz, srot);
  placeProp('Ammo_Crate', chileBattery.x - 0.4, chileBattery.z + 1.2, 0.3);

  // --- Asta del Morro -------------------------------------------------------
  const flagPos = ARICA_MORRO.flagpole;
  const flagpoleRoot = assets.extractNamedProp('Flagpole_Morro');
  flagpoleRoot.position.set(flagPos.x, heightAt(flagPos.x, flagPos.z) + 0.15, flagPos.z);
  scene.add(flagpoleRoot);
  clonedObjects.push(flagpoleRoot);
  const flagChileMesh = flagpoleRoot.getObjectByName('Flag_Chile_Mesh') ?? null;
  const flagPeruMesh = flagpoleRoot.getObjectByName('Flag_Peru_Mesh') ?? null;

  // --- Malla fusionada de obras, piezas estáticas y tiendas ---------------
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.0 });
  const mesh = works.build(mat, true, true);
  const roots: THREE.Object3D[] = [];
  if (mesh) {
    mesh.name = 'AricaFortWorks';
    scene.add(mesh);
    roots.push(mesh);
    disposables.push(mesh.geometry, mat);
  } else {
    disposables.push(mat);
  }

  return {
    forts,
    cannons,
    polvorines,
    flagpoleRoot,
    flagChileMesh,
    flagPeruMesh,
    sandbags,
    roots,
    clonedObjects,
    disposables,
    staticGunCount,
  };
}
