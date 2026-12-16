// Campo de altura analítico de Arica (7-jun-1880).
// Reproduce la cresta costera del Morro, la bahía, la ciudad, Azapa, Lluta,
// los cerros de los fuertes y la pampa oriental. Norte = -z, este = +x.

import {
  ALACRAN_ISLAND,
  ARICA_CITY,
  ARICA_TERRAIN,
  AZAPA_PATH,
  FORT_HILLS,
  LLUTA_PATH,
  NORTH_FORT_SITES,
  coastXAt,
  type Vec2,
} from './AricaBlueprint';

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** smoothstep con valor primero: 0 en x<=a, 1 en x>=b (también admite a>b). */
export function smoothstep(x: number, a: number, b: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const abx = bx - ax;
  const abz = bz - az;
  const apx = px - ax;
  const apz = pz - az;
  const len2 = abx * abx + abz * abz;
  const t = len2 > 1e-6 ? clamp((apx * abx + apz * abz) / len2, 0, 1) : 0;
  const cx = ax + abx * t;
  const cz = az + abz * t;
  return Math.hypot(px - cx, pz - cz);
}

export function distToPolyline(x: number, z: number, pts: readonly Vec2[]): number {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distToSegment(x, z, pts[i].x, pts[i].z, pts[i + 1].x, pts[i + 1].z);
    if (d < best) best = d;
  }
  return best;
}

export function rectMask(x: number, z: number, minX: number, maxX: number, minZ: number, maxZ: number, feather: number): number {
  const dx = Math.min(x - minX, maxX - x);
  const dz = Math.min(z - minZ, maxZ - z);
  return smoothstep(Math.min(dx, dz), 0, feather);
}

export function cityPadMaskAt(x: number, z: number): number {
  const { bounds } = ARICA_CITY;
  const city = rectMask(x, z, bounds.minX - 4, bounds.maxX + 2, bounds.minZ - 7, bounds.maxZ, 5.5);
  const port = rectMask(x, z, 11, 46, -57, -42, 4);
  return Math.max(city, port);
}

export function azapaDistAt(x: number, z: number): number {
  return distToPolyline(x, z, AZAPA_PATH);
}

export function llutaDistAt(x: number, z: number): number {
  return distToPolyline(x, z, LLUTA_PATH);
}

function ellipseQ(x: number, z: number, cx: number, cz: number, rx: number, rz: number, rot: number): number {
  const dx = x - cx;
  const dz = z - cz;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  return Math.sqrt((lx / rx) * (lx / rx) + (lz / rz) * (lz / rz));
}

function hillMask(x: number, z: number, cx: number, cz: number, rx: number, rz: number, rot: number): number {
  const q = ellipseQ(x, z, cx, cz, rx, rz, rot);
  return 1 - smoothstep(q, 0.82, 2.05);
}

function islandHeight(x: number, z: number): number {
  const q = ellipseQ(x, z, ALACRAN_ISLAND.x, ALACRAN_ISLAND.z, ALACRAN_ISLAND.rx, ALACRAN_ISLAND.rz, ALACRAN_ISLAND.rot);
  if (q > 2.1) return -Infinity;
  const top = ALACRAN_ISLAND.top * (0.82 + 0.18 * Math.sin(x * 1.7 + z * 1.1));
  return lerp(top, -2.5, smoothstep(q, 0.55, 2.0));
}

// ---------------------------------------------------------------------------
// Cresta del Morro: cima norte fortificada (~42 u), hombro Morro Gordo (~37 u)
// y cresta sur más alta y deshabitada (~46 u). Perfil por tramos suaves.
// ---------------------------------------------------------------------------

const RIDGE_KNOTS: [number, number][] = [
  [-13.5, 0],
  [-10.5, 2.6],
  [-8.8, 9],
  [-7.4, 22],
  [-5.6, 34],
  [-3, 40.5],
  [4, 42.4],
  [18, 41.6],
  [30, 36.5],
  [42, 37.6],
  [56, 36.2],
  [74, 42.5],
  [90, 28],
  [106, 9],
  [125, 3],
];

function ridgeTop(z: number): number {
  const k = RIDGE_KNOTS;
  if (z < k[0][0] || z > k[k.length - 1][0]) return -Infinity;
  for (let i = 0; i < k.length - 1; i++) {
    if (z >= k[i][0] && z <= k[i + 1][0]) {
      const t = smoothstep(z, k[i][0], k[i + 1][0]);
      return lerp(k[i][1], k[i + 1][1], t);
    }
  }
  return 0;
}

function ridgeCenter(z: number): number {
  return 1 + 6.5 * smoothstep(z, 0, 70) + 1.5 * smoothstep(z, 70, 105);
}

function basePlain(x: number, z: number): number {
  let h = 3.0;
  h += 9.5 * smoothstep(x, 55, 185);
  h += 2.6 * smoothstep(z, 20, 130);
  h += 1.8 * smoothstep(-z, 55, 125);
  h += 0.42 * Math.sin(x * 0.11 + z * 0.07) + 0.26 * Math.sin(x * 0.23 - z * 0.19);

  const cm = cityPadMaskAt(x, z);
  if (cm > 0) {
    const pad = 3.2 + 0.05 * Math.sin(x * 0.3) * Math.cos(z * 0.25);
    h = lerp(h, pad, cm);
  }

  const az = azapaDistAt(x, z);
  const azMask = 1 - smoothstep(az, 4.5, 16.5);
  if (azMask > 0) {
    const floor = 3.7 + 0.6 * smoothstep(x, 60, 185);
    h = lerp(h, floor, azMask * 0.82);
  }

  const ll = llutaDistAt(x, z);
  const llMask = 1 - smoothstep(ll, 3.0, 11.5);
  if (llMask > 0) {
    const floor = 3.9 + 0.4 * smoothstep(x, 80, 170);
    h = lerp(h, floor, llMask * 0.8);
  }

  const cs = hillMask(x, z, 180, 114, 26, 20, -0.25);
  h += 13.5 * cs * cs;
  return h;
}

function applyPlateauHills(x: number, z: number, h: number): number {
  for (const f of FORT_HILLS) {
    const q = ellipseQ(x, z, f.x, f.z, f.rx, f.rz, f.rot);
    if (q < 2.05) {
      const m = 1 - smoothstep(q, 0.82, 2.05);
      h = lerp(h, f.top, m);
    }
  }
  for (const f of NORTH_FORT_SITES) {
    const q = ellipseQ(x, z, f.x, f.z, f.rx, f.rz, f.rot);
    if (q < 2.05) {
      const m = 1 - smoothstep(q, 0.82, 2.05);
      h = lerp(h, f.top, m);
    }
  }
  return h;
}

function ridgeAbs(x: number, z: number, plain: number): number {
  const top = ridgeTop(z);
  if (top === -Infinity) return -Infinity;

  const c = ridgeCenter(z);
  const westEdge = c - 6.8 + 0.5 * Math.sin(z * 0.35);
  const eastEdge = c + 7.8 + 0.6 * Math.sin(z * 0.22 + 1.0);

  if (x <= westEdge) {
    const drop = 5.2;
    const t = smoothstep(x, westEdge - drop, westEdge);
    const rock = Math.sin(x * 1.1 + z * 0.7) * 0.25 * (1 - t) * t;
    return lerp(-4.5, top, t) + rock;
  }

  if (x <= eastEdge) {
    return top + 0.14 * Math.sin(x * 0.9 + z * 0.5);
  }

  const ee = eastEdge + 0.8 * Math.sin(z * 0.5 + 0.4);
  const runBase = lerp(18, 27, smoothstep(z, 16, 48));
  const run = runBase * (1 + 0.12 * Math.sin(z * 0.42 + 0.7));
  if (x >= ee + run) return -Infinity;
  const t = smoothstep(x, ee, ee + run);
  // Ladera este en dos tramos con banco intermedio + cárcavas y espolones
  const mid = plain + (top - plain) * 0.44;
  const tUpper = smoothstep(x, ee, ee + run * 0.55);
  const tLower = smoothstep(x, ee + run * 0.45, ee + run);
  let h = lerp(lerp(top, mid, tUpper), plain, tLower);
  const gully = Math.sin(z * 0.55 + 0.8) * 0.6 + Math.sin(z * 0.23 - 1.1) * 0.4;
  const spurWave = 0.5 * Math.sin(z * 0.45 + x * 0.15) + 0.5 * gully;
  h += spurWave * 1.15 * Math.sin(Math.PI * t);
  return h;
}

export const ARICA_MIN_LAND_Y = 0.7;
export const ARICA_MAX_SLOPE = 3.8;

/** Altura del terreno en unidades de mundo (nivel del mar = 0). */
export function aricaHeightAt(x: number, z: number): number {
  const inland = x - coastXAt(z);

  if (inland <= 0) {
    const sea = Math.max(-8.5, -0.15 + inland * 0.32 + 0.12 * Math.sin(x * 0.3 + z * 0.21));
    return Math.max(sea, islandHeight(x, z));
  }

  const plain = basePlain(x, z);
  const shore = smoothstep(inland, 0.4, 4.2);
  let h = lerp(0.55, plain, shore);
  h = applyPlateauHills(x, z, h);

  const ridge = ridgeAbs(x, z, plain);
  if (ridge > h) h = ridge;

  const micro = 0.1 * Math.sin(x * 0.55 + z * 0.41) * Math.sin(z * 0.37 - x * 0.29);
  return h + micro * smoothstep(inland, 0.5, 5);
}

export function aricaNormalAt(x: number, z: number): { x: number; y: number; z: number } {
  const e = 0.6;
  const hL = aricaHeightAt(x - e, z);
  const hR = aricaHeightAt(x + e, z);
  const hD = aricaHeightAt(x, z - e);
  const hU = aricaHeightAt(x, z + e);
  const nx = hL - hR;
  const ny = 2 * e;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

export interface HeightfieldGrid {
  readonly minX: number;
  readonly minZ: number;
  readonly stepX: number;
  readonly stepZ: number;
  readonly nx: number;
  readonly nz: number;
  readonly data: Float32Array;
}

/** Precalcula una grilla regular sobre ARICA_TERRAIN para muestreo O(1) bilineal. */
export function createAricaHeightGrid(): HeightfieldGrid {
  const { minX, maxX, minZ, maxZ, segX, segZ } = ARICA_TERRAIN;
  const nx = segX + 1;
  const nz = segZ + 1;
  const stepX = (maxX - minX) / segX;
  const stepZ = (maxZ - minZ) / segZ;
  const data = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    const z = minZ + j * stepZ;
    const row = j * nx;
    for (let i = 0; i < nx; i++) {
      data[row + i] = aricaHeightAt(minX + i * stepX, z);
    }
  }
  return { minX, minZ, stepX, stepZ, nx, nz, data };
}

export function sampleHeightGrid(grid: HeightfieldGrid, x: number, z: number): number {
  const fx = clamp((x - grid.minX) / grid.stepX, 0, grid.nx - 1.0001);
  const fz = clamp((z - grid.minZ) / grid.stepZ, 0, grid.nz - 1.0001);
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const i00 = iz * grid.nx + ix;
  const h00 = grid.data[i00];
  const h10 = grid.data[i00 + 1];
  const h01 = grid.data[i00 + grid.nx];
  const h11 = grid.data[i00 + grid.nx + 1];
  return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
}
