// Mar, litoral, isla del Alacrán y buques presentes en Arica (6-7 de junio de 1880):
// Cochrane (modelo existente), monitor Manco Cápac y siluetas de la escuadra.
// La corbeta Esmeralda (hundida en Iquique el 21-may-1879) no aparece.

import * as THREE from 'three';
import { AssetManager } from '../../core/AssetManager';
import { ALACRAN_ISLAND, ARICA_SHIPS, coastXAt } from './AricaBlueprint';
import { PartsBuilder } from './AricaGeometry';

export interface BuiltAricaWater {
  oceanMesh: THREE.Mesh;
  roots: THREE.Object3D[];
  clonedObjects: THREE.Object3D[];
  disposables: { dispose(): void }[];
}

export function buildAricaWater(scene: THREE.Scene, assets: AssetManager): BuiltAricaWater {
  const roots: THREE.Object3D[] = [];
  const clonedObjects: THREE.Object3D[] = [];
  const disposables: { dispose(): void }[] = [];

  // --- Océano Pacífico (nivel del mar y = 0) --------------------------------
  const oceanGeo = new THREE.PlaneGeometry(1700, 1400, 1, 1);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = new THREE.MeshStandardMaterial({
    color: 0x17455a,
    roughness: 0.62,
    metalness: 0.04,
    envMapIntensity: 0.4,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.position.set(-170, 0, -20);
  ocean.receiveShadow = false;
  ocean.name = 'AricaOcean';
  scene.add(ocean);
  roots.push(ocean);
  disposables.push(oceanGeo, oceanMat);

  // --- Franjas de poca profundidad y espuma siguiendo la costa -------------
  const coast = new PartsBuilder();
  const zStart = -204;
  const zEnd = 226;
  const step = 4;
  for (let z0 = zStart; z0 < zEnd; z0 += step) {
    const z1 = z0 + step;
    const c0 = coastXAt(z0);
    const c1 = coastXAt(z1);
    // agua somera
    coast.addFlatQuad(c0 - 13, z0, c0 + 0.7, z0, c1 + 0.7, z1, c1 - 13, z1, 0.035, '#1e5264');
    coast.addFlatQuad(c0 - 6.5, z0, c0 + 0.7, z0, c1 + 0.7, z1, c1 - 6.5, z1, 0.05, '#2a6472');
    // espuma
    coast.addFlatQuad(c0 - 1.15, z0, c0 + 0.55, z0, c1 + 0.55, z1, c1 - 1.15, z1, 0.075, '#c9d2c8');
  }
  // Anillos de espuma alrededor de la isla del Alacrán
  const coastMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.34,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const coastMesh = coast.build(coastMat, false, false);
  if (coastMesh) {
    coastMesh.name = 'AricaShore';
    scene.add(coastMesh);
    roots.push(coastMesh);
    disposables.push(coastMesh.geometry);
  }
  disposables.push(coastMat);

  const ringConfigs = [
    { inner: 1.02, outer: 1.62, color: 0x2a6472, y: 0.05, opacity: 1 },
    { inner: 0.9, outer: 1.1, color: 0xc9d2c8, y: 0.078, opacity: 1 },
  ];
  for (const rc of ringConfigs) {
    const geo = new THREE.RingGeometry(rc.inner, rc.outer, 36);
    const mat = new THREE.MeshStandardMaterial({
      color: rc.color,
      roughness: 0.4,
      metalness: 0.05,
      transparent: true,
      opacity: rc.opacity,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const ring = new THREE.Mesh(geo, mat);
    ring.rotation.set(-Math.PI / 2, 0, ALACRAN_ISLAND.rot);
    ring.scale.set(ALACRAN_ISLAND.rx, ALACRAN_ISLAND.rz, 1);
    ring.position.set(ALACRAN_ISLAND.x, rc.y, ALACRAN_ISLAND.z);
    scene.add(ring);
    roots.push(ring);
    disposables.push(geo, mat);
  }

  // --- Fragata blindada Cochrane (presente en el bombardeo del 6-jun) ------
  {
    const loaded = assets.cloneRigged('cochrane');
    const ship = loaded.scene;
    ship.position.set(ARICA_SHIPS.cochrane.x, 0.12, ARICA_SHIPS.cochrane.z);
    ship.rotation.y = ARICA_SHIPS.cochrane.rot;
    ship.scale.setScalar(ARICA_SHIPS.cochrane.scale);
    ship.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = false;
        obj.receiveShadow = false;
      }
    });
    scene.add(ship);
    roots.push(ship);
    clonedObjects.push(ship);
  }

  // --- Monitor peruano Manco Cápac (batería flotante) ----------------------
  {
    const b = new PartsBuilder();
    // Casco de poco francobordo, torreta con dos piezas y chimenea (eslora ~16.4 u)
    b.addBox(0, 0.3, 0, 5.2, 0.6, 16.4, 0, '#22272b');
    b.addBox(0, 0.78, 0, 4.4, 0.55, 14.6, 0, '#2e353a');
    b.addBox(0, 1.08, 0, 4.0, 0.1, 13.6, 0, '#6b5a48');
    b.addBox(-1.85, 1.26, -1.5, 0.24, 0.34, 6.6, 0, '#2a3035');
    b.addBox(1.85, 1.26, -1.5, 0.24, 0.34, 6.6, 0, '#2a3035');
    b.addCylinder(0, 1.12, 0.4, 1.55, 1.72, 1.05, 12, '#343b40');
    b.addCylinder(0, 2.17, 0.4, 1.48, 1.58, 0.24, 12, '#292f33');
    for (const bx of [-0.58, 0.58]) {
      b.addCylinderEuler(bx, 1.68, 2.75, 0.13, 0.18, 2.7, 8, '#1d2124', Math.PI / 2, 0, 0);
    }
    b.addBox(0, 1.75, -3.6, 1.55, 1.15, 1.35, 0, '#394146');
    b.addBox(0, 1.82, -3.55, 1.7, 0.12, 1.5, 0, '#4a5258');
    b.addCylinder(0, 1.15, -2.2, 0.42, 0.52, 1.95, 10, '#1e2225');
    b.addCylinder(0, 1.15, 3.0, 0.055, 0.075, 3.3, 5, '#3a3632');
    b.addCylinder(0, 1.15, -5.5, 0.05, 0.07, 2.6, 5, '#3a3632');
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.25 });
    const mesh = b.build(mat, false, false);
    if (mesh) {
      mesh.name = 'MancoCapac';
      mesh.position.set(ARICA_SHIPS.mancoCapac.x, 0.03, ARICA_SHIPS.mancoCapac.z);
      mesh.rotation.y = ARICA_SHIPS.mancoCapac.rot;
      mesh.scale.setScalar(1.35);
      scene.add(mesh);
      roots.push(mesh);
      disposables.push(mesh.geometry, mat);
    } else {
      disposables.push(mat);
    }
  }

  // --- Siluetas lejanas de la escuadra (Loa / Covadonga / Magallanes) ------
  {
    const b = new PartsBuilder();
    for (const s of ARICA_SHIPS.silhouettes) {
      const c = Math.cos(s.rot);
      const sn = Math.sin(s.rot);
      b.addBox(s.x, 0.42, s.z, 2.5, 0.84, s.len, s.rot, '#33424c');
      b.addBox(s.x, 0.95, s.z - 0.4, 1.8, 0.35, s.len * 0.55, s.rot, '#3d4c55');
      for (const off of [-s.len * 0.22, s.len * 0.18]) {
        const px = s.x + off * sn;
        const pz = s.z + off * c;
        b.addCylinder(px, 0.8, pz, 0.05, 0.08, 4.2, 5, '#3c3a37');
      }
      b.addCylinder(s.x - 0.3 * c, 0.9, s.z + 0.9 * sn, 0.22, 0.28, 1.4, 6, '#2b3034');
    }
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 });
    const mesh = b.build(mat, false, false);
    if (mesh) {
      mesh.name = 'AricaSquadronSilhouettes';
      scene.add(mesh);
      roots.push(mesh);
      disposables.push(mesh.geometry, mat);
    } else {
      disposables.push(mat);
    }
  }

  return { oceanMesh: ocean, roots, clonedObjects, disposables };
}
