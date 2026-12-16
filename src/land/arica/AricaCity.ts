// Ciudad de Arica en 1880: casas de adobe/teja, Catedral San Marcos, Casa Bolognesi,
// Aduana, estación, hospital, molinos, puerto, ferrocarril, caminos, campos y árboles.
// Geometría fusionada / instanciada para mantener bajos los draw calls.

import * as THREE from 'three';
import {
  ARICA_CHILE_BATTERY,
  ARICA_CHILE_CAMP,
  ARICA_CITY as CITY,
  ARICA_FORT_SITES,
  ARICA_ROADS,
  AZAPA_PATH,
  LLUTA_PATH,
  NORTH_FORT_SITES,
  RAIL_POINTS,
  RAIL_SPUR,
  getCityBlockCenters,
  type Vec2,
} from './AricaBlueprint';
import { PartsBuilder } from './AricaGeometry';
import type { ColliderSet } from './AricaColliders';
import { azapaDistAt, distToPolyline, llutaDistAt } from './AricaHeightfield';

export interface BuiltAricaCity {
  disposables: { dispose(): void }[];
  roots: THREE.Object3D[];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function chaikin(pts: readonly Vec2[], iterations = 2): Vec2[] {
  let out: Vec2[] = pts.map((p) => ({ x: p.x, z: p.z }));
  for (let it = 0; it < iterations; it++) {
    const next: Vec2[] = [out[0]];
    for (let i = 0; i < out.length - 1; i++) {
      const a = out[i];
      const b = out[i + 1];
      next.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 });
      next.push({ x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 });
    }
    next.push(out[out.length - 1]);
    out = next;
  }
  return out;
}

function offsetPolyline(pts: readonly Vec2[], dist: number): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    out.push({ x: pts[i].x - tz * dist, z: pts[i].z + tx * dist });
  }
  return out;
}

function samplePolyline(pts: readonly Vec2[], step: number): { x: number; z: number; tx: number; tz: number; nx: number; nz: number }[] {
  const out: { x: number; z: number; tx: number; tz: number; nx: number; nz: number }[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) continue;
    const tx = dx / len;
    const tz = dz / len;
    const count = Math.max(1, Math.round(len / step));
    for (let k = 0; k < count; k++) {
      const t = (k + 0.5) / count;
      out.push({ x: a.x + dx * t, z: a.z + dz * t, tx, tz, nx: -tz, nz: tx });
    }
  }
  return out;
}

const RESERVED: { x: number; z: number; r: number }[] = [
  { x: CITY.plaza.x, z: CITY.plaza.z, r: 6.2 },
  { x: CITY.cathedral.x, z: CITY.cathedral.z, r: 5.6 },
  { x: CITY.casaBolognesi.x, z: CITY.casaBolognesi.z, r: 4.8 },
  { x: CITY.hospital.x, z: CITY.hospital.z, r: 5.2 },
  { x: CITY.aduana.x, z: CITY.aduana.z, r: 5.8 },
  { x: CITY.station.x, z: CITY.station.z, r: 5.2 },
  { x: 30.5, z: -45.8, r: 4.2 },
  { x: CITY.pierStart.x, z: CITY.pierStart.z, r: 4.5 },
  ...CITY.windmills.map((w) => ({ x: w.x, z: w.z, r: 2.6 })),
];

function isReserved(x: number, z: number, extra = 0): boolean {
  for (const r of RESERVED) {
    if (Math.hypot(x - r.x, z - r.z) < r.r + extra) return true;
  }
  return false;
}

function localToWorld(cx: number, cz: number, rot: number, lx: number, lz: number): { x: number; z: number } {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return { x: cx + lx * c + lz * s, z: cz - lx * s + lz * c };
}

function addHouse(
  town: PartsBuilder,
  colliders: ColliderSet,
  heightAt: (x: number, z: number) => number,
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  rot: number,
  wallColor: string,
  rnd: () => number
): void {
  const g = heightAt(x, z);
  town.addBoxBase(x, g - 0.12, z, w, h + 0.12, d, rot, wallColor);
  const tileRoof = rnd() < 0.62;
  let roofTop = 0.25;
  if (tileRoof) {
    const roofH = 0.7 + rnd() * 0.32;
    const roofColor = rnd() < 0.5 ? '#8a4530' : '#9a5237';
    town.addGable(x, g + h, z, w + 0.42, roofH, d + 0.42, rot, roofColor);
    roofTop = roofH;
  } else {
    town.addBoxBase(x, g + h, z, w + 0.28, 0.2, d + 0.28, rot, rnd() < 0.5 ? '#8f795f' : '#9b8569');
    roofTop = 0.24;
  }
  // Puerta hacia el frente local (+z) y una ventana oscura.
  const door = localToWorld(x, z, rot, (rnd() - 0.5) * w * 0.4, d / 2 + 0.055);
  town.addBoxBase(door.x, g, door.z, 0.72, 1.18, 0.12, rot, '#3a2a20');
  if (rnd() < 0.6) {
    const win = localToWorld(x, z, rot, w * 0.28, d / 2 + 0.05);
    town.addBoxBase(win.x, g + 0.72, win.z, 0.45, 0.5, 0.1, rot, '#3a2f27');
  }
  colliders.addBox(x, z, w / 2 + 0.08, d / 2 + 0.08, rot, g - 0.3, g + h + roofTop, 'building');
}

function addBuilding(
  b: PartsBuilder,
  colliders: ColliderSet,
  heightAt: (x: number, z: number) => number,
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  rot: number,
  wallColor: string,
  roof: { type: 'gable'; height: number; color: string } | { type: 'flat'; color: string },
  door = true
): number {
  const g = heightAt(x, z);
  b.addBoxBase(x, g - 0.15, z, w, h + 0.15, d, rot, wallColor);
  let roofTop = 0.25;
  if (roof.type === 'gable') {
    b.addGable(x, g + h, z, w + 0.45, roof.height, d + 0.45, rot, roof.color);
    roofTop = roof.height;
  } else {
    b.addBoxBase(x, g + h, z, w + 0.32, 0.2, d + 0.32, rot, roof.color);
  }
  if (door) {
    const dp = localToWorld(x, z, rot, 0, d / 2 + 0.06);
    b.addBoxBase(dp.x, g, dp.z, 0.95, 1.35, 0.12, rot, '#3a2a20');
  }
  colliders.addBox(x, z, w / 2 + 0.1, d / 2 + 0.1, rot, g - 0.3, g + h + roofTop, 'building');
  return g;
}

export function buildAricaCity(
  scene: THREE.Scene,
  heightAt: (x: number, z: number) => number,
  colliders: ColliderSet
): BuiltAricaCity {
  const town = new PartsBuilder();
  const landmark = new PartsBuilder();
  const rnd = mulberry32(1880);

  // --- Trama urbana de adobe ------------------------------------------------
  const wallColors = ['#c7ae8a', '#b99c78', '#d4c19f', '#c2a480', '#b3936d', '#d9cbb0'];
  for (const block of getCityBlockCenters()) {
    const gx = block.x;
    const gz = block.z;
    if (isReserved(gx, gz, 0.4)) continue;
    if (heightAt(gx, gz) > 4.8) continue;
    if (azapaDistAt(gx, gz) < 11.5) continue;
    if (rnd() < 0.14) continue;

    const twoHouses = rnd() < 0.48;
    if (twoHouses) {
      for (const side of [-1.05, 1.05]) {
        const p = localToWorld(gx, gz, block.rot, side, (rnd() - 0.5) * 0.5);
        if (heightAt(p.x, p.z) > 4.9) continue;
        if (azapaDistAt(p.x, p.z) < 11) continue;
        addHouse(
          town,
          colliders,
          heightAt,
          p.x,
          p.z,
          1.72 + rnd() * 0.28,
          2.8 + rnd() * 0.55,
          1.5 + rnd() * 0.6,
          block.rot + (rnd() - 0.5) * 0.08,
          wallColors[Math.floor(rnd() * wallColors.length)],
          rnd
        );
      }
    } else {
      const p = localToWorld(gx, gz, block.rot, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.4);
      if (heightAt(p.x, p.z) > 4.8) continue;
      addHouse(
        town,
        colliders,
        heightAt,
        p.x,
        p.z,
        2.85 + rnd() * 0.5,
        3.0 + rnd() * 0.55,
        1.65 + rnd() * 0.65,
        block.rot + (rnd() - 0.5) * 0.07,
        wallColors[Math.floor(rnd() * wallColors.length)],
        rnd
      );
    }
  }

  // --- Hitos urbanos -------------------------------------------------------
  {
    const c = CITY.cathedral;
    const g = heightAt(c.x, c.z);
    const rot = c.rot;
    // Nave principal
    landmark.addBoxBase(c.x, g - 0.15, c.z, 2.9, 2.9, 4.4, rot, '#d9d2c2');
    landmark.addGable(c.x, g + 2.75, c.z, 3.3, 1.15, 4.8, rot, '#6d6760');
    colliders.addBox(c.x, c.z, 1.55, 2.3, rot, g - 0.3, g + 4.0, 'building');
    // Torres gemelas neogóticas (San Marcos, 1876)
    for (const sx of [-1.18, 1.18]) {
      const tp = localToWorld(c.x, c.z, rot, sx, 2.35);
      landmark.addBoxBase(tp.x, g - 0.15, tp.z, 1.12, 4.9, 1.12, rot, '#ddd6c6');
      landmark.addPyramid(tp.x, g + 4.75, tp.z, 0.72, 1.7, 0.72, rot, '#5f5a55');
      colliders.addBox(tp.x, tp.z, 0.6, 0.6, rot, g - 0.3, g + 6.4, 'building');
      const win = localToWorld(tp.x, tp.z, rot, 0, 0.58);
      landmark.addBoxBase(win.x, g + 3.1, win.z, 0.34, 0.62, 0.08, rot, '#3a322c');
    }
    const port = localToWorld(c.x, c.z, rot, 0, 2.26);
    landmark.addBoxBase(port.x, g, port.z, 1.1, 1.75, 0.12, rot, '#3a2a20');
    const rose = localToWorld(c.x, c.z, rot, 0, 2.24);
    landmark.addBoxBase(rose.x, g + 1.95, rose.z, 0.45, 0.45, 0.08, rot, '#4a3f37');
  }
  {
    const b = CITY.casaBolognesi;
    addBuilding(landmark, colliders, heightAt, b.x, b.z, 5.0, 4.1, 2.0, b.rot, '#e3dccd', {
      type: 'gable',
      height: 1.0,
      color: '#8c4632',
    });
    // Ala lateral
    const wing = localToWorld(b.x, b.z, b.rot, 3.15, 0.7);
    addBuilding(landmark, colliders, heightAt, wing.x, wing.z, 1.6, 2.6, 1.55, b.rot, '#d8d0bf', {
      type: 'flat',
      color: '#a89070',
    }, false);
  }
  {
    const h = CITY.hospital;
    addBuilding(landmark, colliders, heightAt, h.x, h.z, 6.2, 3.2, 1.85, h.rot, '#d6c9ad', {
      type: 'flat',
      color: '#a7906f',
    });
  }
  {
    const a = CITY.aduana;
    addBuilding(landmark, colliders, heightAt, a.x, a.z, 6.8, 4.0, 2.25, a.rot, '#c7a877', {
      type: 'gable',
      height: 0.95,
      color: '#7c6a58',
    });
    addBuilding(landmark, colliders, heightAt, 30.5, -45.8, 4.2, 3.4, 1.9, 0.02, '#c2a273', {
      type: 'gable',
      height: 0.8,
      color: '#776655',
    });
  }
  {
    const s = CITY.station;
    addBuilding(landmark, colliders, heightAt, s.x, s.z, 4.2, 2.6, 1.8, s.rot, '#d5c7ab', {
      type: 'gable',
      height: 0.8,
      color: '#765f4c',
    });
    const g = heightAt(s.x, s.z);
    // Andén
    landmark.addBoxBase(s.x + 0.4, g - 0.05, s.z - 1.8, 6.2, 0.22, 1.5, s.rot, '#b3a58e');
    // Torre de agua
    const wt = localToWorld(s.x, s.z, s.rot, 3.4, 0.9);
    const wg = heightAt(wt.x, wt.z);
    landmark.addCylinder(wt.x, wg, wt.z, 0.82, 0.92, 2.5, 8, '#8b7a68');
    landmark.addCone(wt.x, wg + 2.5, wt.z, 0.95, 0.7, 8, '#5a5047');
    colliders.addBox(wt.x, wt.z, 0.9, 0.9, 0, wg - 0.2, wg + 3.2, 'building');
  }

  // Molinos de viento (visibles en la fotografía de 1879 y la litografía de 1880)
  for (const w of CITY.windmills) {
    const g = heightAt(w.x, w.z);
    if (g < 0.9) continue;
    const faceRot = -Math.PI / 2 + (w.x - 55) * 0.04;
    landmark.addCylinder(w.x, g, w.z, 0.28, 0.55, 2.55, 8, '#c8b99c');
    landmark.addCone(w.x, g + 2.55, w.z, 0.5, 0.5, 8, '#5b5045');
    landmark.addBox(w.x, g + 2.92, w.z, 0.34, 0.34, 0.55, faceRot, '#4a3d32');
    const hubY = g + 2.92;
    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) / 4;
      const lx = -Math.sin(ang) * 1.05;
      const ly = Math.cos(ang) * 1.05;
      const c = Math.cos(faceRot);
      const s = Math.sin(faceRot);
      const wx = w.x + lx * c;
      const wz = w.z - lx * s;
      landmark.addBoxEuler(wx, hubY + ly, wz, 0.26, 2.1, 0.08, 0, faceRot, ang, '#473a2f');
    }
    colliders.addBox(w.x, w.z, 0.5, 0.5, 0, g - 0.2, g + 2.7, 'prop');
  }

  // --- Puerto, muelle y tren ----------------------------------------------
  {
    const a = CITY.pierStart;
    const b = CITY.pierEnd;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    const rot = Math.atan2(-dz, dx); // el eje local X sigue la dirección del muelle
    const deckY = 1.32;
    const segLen = 3.2;
    const segs = Math.ceil(len / segLen);
    for (let i = 0; i < segs; i++) {
      const t = (i + 0.5) / segs;
      const px = a.x + dx * t;
      const pz = a.z + dz * t;
      town.addBox(px, deckY, pz, len / segs + 0.08, 0.2, 2.2, rot, '#7a6248');
      const sideX = -dz / len;
      const sideZ = dx / len;
      for (const side of [-0.82, 0.82]) {
        const hx = px + sideX * side;
        const hz = pz + sideZ * side;
        town.addCylinder(hx, -0.7, hz, 0.11, 0.14, 2.0, 6, '#4f3f31');
      }
    }
    town.addBox(b.x, deckY, b.z, 2.8, 0.2, 4.4, rot, '#735c44');
    for (const sideX of [-1.2, 0.8]) {
      for (const sideZ of [-1.7, 1.7]) {
        const hx = b.x + (dx / len) * sideX + (-dz / len) * sideZ;
        const hz = b.z + (dz / len) * sideX + (dx / len) * sideZ;
        town.addCylinder(hx, -0.7, hz, 0.11, 0.14, 2.0, 6, '#4f3f31');
      }
    }
  }
  {
    // Tren estacionado junto al andén (locomotora y dos carros)
    const trainPoses: { x: number; z: number; rot: number; kind: 'loco' | 'car' }[] = [
      { x: 42.2, z: -46.6, rot: 0.95, kind: 'loco' },
      { x: 46.1, z: -50.7, rot: 0.93, kind: 'car' },
      { x: 49.7, z: -54.4, rot: 0.9, kind: 'car' },
    ];
    for (const tp of trainPoses) {
      const g = heightAt(tp.x, tp.z);
      const y = Math.max(g, 0.6) + 0.35;
      if (tp.kind === 'loco') {
        town.addBox(tp.x, y + 0.55, tp.z, 3.4, 1.1, 1.5, tp.rot, '#33383b');
        town.addCylinder(tp.x + 0.7, y + 1.1, tp.z - 0.2, 0.42, 0.42, 1.5, 8, '#3d4246', tp.rot);
        town.addCylinder(tp.x + 1.0, y + 1.15, tp.z - 0.1, 0.16, 0.2, 1.2, 6, '#26292c');
        town.addBox(tp.x - 1.0, y + 1.0, tp.z, 1.1, 0.95, 1.35, tp.rot, '#3a3f43');
      } else {
        town.addBox(tp.x, y + 0.8, tp.z, 3.1, 1.25, 1.45, tp.rot, '#6b5a45');
        town.addBox(tp.x, y + 1.48, tp.z, 3.2, 0.14, 1.55, tp.rot, '#4f4136');
      }
    }
  }

  // --- Ferrocarril Tacna-Arica --------------------------------------------
  const addTrack = (pts: readonly Vec2[]) => {
    const smooth = chaikin(pts, 1);
    town.addRibbon(smooth, 1.7, 0.07, '#6a5e52', heightAt);
    town.addRibbon(offsetPolyline(smooth, 0.45), 0.14, 0.12, '#2f2b26', heightAt);
    town.addRibbon(offsetPolyline(smooth, -0.45), 0.14, 0.12, '#2f2b26', heightAt);
  };
  addTrack(RAIL_POINTS);
  addTrack(RAIL_SPUR);
  {
    // Puente del Lluta en Chacalluta (tramo sobre el cauce)
    const bx = 69;
    const bz = -121;
    const g = heightAt(bx, bz);
    const rot = 0.3;
    town.addBox(bx, g + 0.55, bz, 5.6, 0.28, 2.1, rot, '#5d4d3e');
    for (const sx of [-2.2, 2.2]) {
      for (const sz of [-0.85, 0.85]) {
        const px = bx + sx * Math.cos(rot) + sz * Math.sin(rot);
        const pz = bz - sx * Math.sin(rot) + sz * Math.cos(rot);
        town.addCylinder(px, g - 0.6, pz, 0.13, 0.16, 1.4, 6, '#43372d');
      }
    }
  }

  // --- Caminos y cauces ----------------------------------------------------
  for (const road of ARICA_ROADS) {
    town.addRibbon(chaikin(road.points, 2), road.width, 0.06, '#c9b48e', heightAt);
  }
  town.addRibbon(chaikin(AZAPA_PATH, 2), 2.0, 0.085, '#48707a', heightAt);
  town.addRibbon(chaikin(LLUTA_PATH, 2), 2.2, 0.085, '#4a6f78', heightAt);

  // --- Campos de cultivo en Azapa y Lluta --------------------------------
  const fieldColors = ['#6f7f45', '#7f8b4d', '#8a9150', '#657843', '#8f9357'];
  {
    const samples = samplePolyline(AZAPA_PATH.slice(1), 7.5);
    for (const s of samples) {
      for (const side of [-1, 1]) {
        if (rnd() < 0.28) continue;
        const off = 6.4 + rnd() * 5.2;
        const fx = s.x + s.nx * off * side;
        const fz = s.z + s.nz * off * side;
        if (heightAt(fx, fz) < 2) continue;
        if (distToPolyline(fx, fz, ARICA_ROADS[1].points) < 2.2) continue;
        const rot = Math.atan2(-s.tz, s.tx);
        const g = heightAt(fx, fz);
        town.addBox(fx, g + 0.035, fz, 4.8 + rnd() * 1.8, 0.07, 2.1 + rnd() * 0.7, rot, fieldColors[Math.floor(rnd() * fieldColors.length)]);
      }
    }
    const llSamples = samplePolyline(LLUTA_PATH, 11);
    for (const s of llSamples) {
      if (rnd() < 0.4) continue;
      const off = (4.2 + rnd() * 2.6) * (rnd() < 0.5 ? -1 : 1);
      const fx = s.x + s.nx * off;
      const fz = s.z + s.nz * off;
      if (heightAt(fx, fz) < 2) continue;
      const rot = Math.atan2(-s.tz, s.tx);
      town.addBox(fx, heightAt(fx, fz) + 0.035, fz, 4.2, 0.07, 1.9, rot, fieldColors[Math.floor(rnd() * fieldColors.length)]);
    }
  }

  // --- Árboles instanciados (álamos/sauces de los valles) -----------------
  const treePos: { x: number; y: number; z: number; h: number; w: number; tint: THREE.Color }[] = [];
  const treeRnd = mulberry32(4242);
  const canPlaceTree = (x: number, z: number): number => {
    const h = heightAt(x, z);
    if (h < 0.95 || h > 11) return -1;
    if (azapaDistAt(x, z) < 2.4 || llutaDistAt(x, z) < 2.4) return -1;
    for (const f of ARICA_FORT_SITES) if (Math.hypot(x - f.x, z - f.z) < 21) return -1;
    for (const f of NORTH_FORT_SITES) if (Math.hypot(x - f.x, z - f.z) < 11) return -1;
    for (const r of ARICA_ROADS) if (distToPolyline(x, z, r.points) < 1.8) return -1;
    if (distToPolyline(x, z, RAIL_POINTS) < 2.3 || distToPolyline(x, z, RAIL_SPUR) < 2.3) return -1;
    if (Math.hypot(x - ARICA_CHILE_BATTERY.x, z - ARICA_CHILE_BATTERY.z) < 9) return -1;
    if (Math.hypot(x - ARICA_CHILE_CAMP.x, z - ARICA_CHILE_CAMP.z) < 10) return -1;
    if (isReserved(x, z, -0.6)) return -1;
    for (const t of treePos) if (Math.hypot(x - t.x, z - t.z) < 1.5) return -1;
    return h;
  };
  const pushTree = (x: number, z: number) => {
    if (treePos.length >= 170) return;
    const h = canPlaceTree(x, z);
    if (h < 0) return;
    const tone = 0.24 + treeRnd() * 0.12;
    treePos.push({
      x,
      y: h,
      z,
      h: 2.0 + treeRnd() * 1.4,
      w: 0.62 + treeRnd() * 0.4,
      tint: new THREE.Color().setHSL(0.25 + treeRnd() * 0.05, 0.4 + treeRnd() * 0.12, tone),
    });
  };
  for (const s of samplePolyline(AZAPA_PATH.slice(1), 2.6)) {
    const side = treeRnd() < 0.5 ? -1 : 1;
    const off = 3.4 + treeRnd() * 11.5;
    pushTree(s.x + s.nx * off * side, s.z + s.nz * off * side);
    if (treeRnd() < 0.35) {
      const off2 = 3.2 + treeRnd() * 9;
      pushTree(s.x - s.nx * off2 * side, s.z - s.nz * off2 * side);
    }
  }
  for (const s of samplePolyline(LLUTA_PATH, 4)) {
    const side = treeRnd() < 0.5 ? -1 : 1;
    const off = 3.3 + treeRnd() * 5.5;
    pushTree(s.x + s.nx * off * side, s.z + s.nz * off * side);
  }
  // Algunos árboles junto a la plaza y huertas urbanas
  for (const [tx, tz] of [
    [CITY.plaza.x - 3.3, CITY.plaza.z - 2.4],
    [CITY.plaza.x + 3.2, CITY.plaza.z + 2.5],
    [CITY.plaza.x + 0.2, CITY.plaza.z - 3.4],
    [56, -8],
  ]) {
    pushTree(tx, tz);
  }

  const treeGeoTrunk = new THREE.CylinderGeometry(0.1, 0.16, 1, 5);
  const treeMatTrunk = new THREE.MeshStandardMaterial({ color: 0x5a4634, roughness: 0.95 });
  const treeGeoCanopy = new THREE.IcosahedronGeometry(1, 1);
  const treeMatCanopy = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  const trunks = new THREE.InstancedMesh(treeGeoTrunk, treeMatTrunk, treePos.length);
  const canopies = new THREE.InstancedMesh(treeGeoCanopy, treeMatCanopy, treePos.length);
  trunks.castShadow = false;
  trunks.receiveShadow = false;
  canopies.castShadow = false;
  canopies.receiveShadow = false;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < treePos.length; i++) {
    const t = treePos[i];
    dummy.position.set(t.x, t.y + 0.1 + 0.55, t.z);
    dummy.rotation.set(0, treeRnd() * 6.28, 0);
    dummy.scale.set(1, 1.1, 1);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.set(t.x, t.y + 0.35 + t.h * 0.55, t.z);
    dummy.scale.set(t.w, t.h * 0.55, t.w);
    dummy.updateMatrix();
    canopies.setMatrixAt(i, dummy.matrix);
    canopies.setColorAt(i, t.tint);
  }
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;

  // --- Materiales y mallas ------------------------------------------------
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.0 });
  const townMesh = town.build(mat, false, true);
  const landmarkMesh = landmark.build(mat, true, true);
  const roots: THREE.Object3D[] = [];
  if (townMesh) {
    townMesh.name = 'AricaTown';
    scene.add(townMesh);
    roots.push(townMesh);
  }
  if (landmarkMesh) {
    landmarkMesh.name = 'AricaLandmarks';
    scene.add(landmarkMesh);
    roots.push(landmarkMesh);
  }
  scene.add(trunks, canopies);
  roots.push(trunks, canopies);

  const disposables: { dispose(): void }[] = [];
  if (townMesh) disposables.push(townMesh.geometry);
  if (landmarkMesh) disposables.push(landmarkMesh.geometry);
  disposables.push(mat, treeGeoTrunk, treeMatTrunk, treeGeoCanopy, treeMatCanopy);

  return { disposables, roots };
}
