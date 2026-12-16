// Plano maestro de Arica (7 de junio de 1880).
// Convención: este = +x, norte = -z, nivel del mar y = 0. Escala territorial 1 u ≈ 18 m.
// Sin dependencias de three.js: lo consumen tanto la escena 3D como la carta 2D.

export interface Vec2 {
  x: number;
  z: number;
}

export interface LandBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const ARICA_SCALE_METERS_PER_UNIT = 18;

export const ARICA_WORLD_BOUNDS: LandBounds = {
  minX: -30,
  maxX: 192,
  minZ: -130,
  maxZ: 140,
};

export const ARICA_TERRAIN = {
  minX: -170,
  maxX: 290,
  minZ: -210,
  maxZ: 230,
  segX: 220,
  segZ: 210,
} as const;

// Carta 2D: el oeste abierto (Pacífico) equilibra la composición con el este terrestre.
export const ARICA_CHART = {
  minX: -112,
  maxX: 202,
  minZ: -134,
  maxZ: 140,
  width: 256,
  height: 224,
  pixelRatio: 2,
} as const;

export function projectToChart(x: number, z: number): { x: number; y: number } {
  return {
    x: ((x - ARICA_CHART.minX) / (ARICA_CHART.maxX - ARICA_CHART.minX)) * ARICA_CHART.width,
    y: ((z - ARICA_CHART.minZ) / (ARICA_CHART.maxZ - ARICA_CHART.minZ)) * ARICA_CHART.height,
  };
}

// Costa de sur a norte (x, z), según la bahía de Arica y la cresta del Morro.
// El tramo norte (Chacalluta/Lluta) está comprimido para caber en el teatro jugable.
export const ARICA_COAST_POINTS: Vec2[] = [
  { x: -2, z: 150 },
  { x: -4, z: 122 },
  { x: -2.5, z: 100 },
  { x: -6, z: 84 },
  { x: -9.5, z: 66 },
  { x: -11, z: 40 },
  { x: -11, z: 18 },
  { x: -10, z: 6 },
  { x: -7, z: -2 },
  { x: -3, z: -10 },
  { x: 2, z: -20 },
  { x: 7, z: -30 },
  { x: 12, z: -40 },
  { x: 15, z: -48 },
  { x: 19, z: -56 },
  { x: 25, z: -64 },
  { x: 32, z: -74 },
  { x: 39, z: -84 },
  { x: 45, z: -94 },
  { x: 50, z: -104 },
  { x: 53, z: -116 },
  { x: 55, z: -128 },
  { x: 53, z: -146 },
  { x: 50, z: -166 },
  { x: 48, z: -186 },
  { x: 46, z: -210 },
];

function coastWobble(z: number): number {
  return 0.75 * Math.sin(z * 0.105) + 0.4 * Math.sin(z * 0.27 + 1.3);
}

export function coastXAt(z: number): number {
  const pts = ARICA_COAST_POINTS;
  // La lista va de sur (z máximo) a norte (z mínimo).
  if (z >= pts[0].z) return pts[0].x + coastWobble(z);
  const last = pts[pts.length - 1];
  if (z <= last.z) return last.x + coastWobble(z);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (z <= a.z && z >= b.z) {
      const t = (a.z - z) / (a.z - b.z);
      const s = t * t * (3 - 2 * t);
      return a.x + (b.x - a.x) * s + coastWobble(z);
    }
  }
  return last.x + coastWobble(z);
}

export const ALACRAN_ISLAND = { x: -57, z: 0, rx: 4.2, rz: 2.4, rot: 0.22, top: 2.0 } as const;

export type FortId = 'ciudadela' | 'este' | 'morro';

export interface FortSite {
  id: FortId;
  name: string;
  x: number;
  z: number;
  radius: number;
}

export const ARICA_FORT_SITES: FortSite[] = [
  { id: 'ciudadela', name: 'Fuerte Ciudadela', x: 99, z: 61, radius: 18 },
  { id: 'este', name: 'Fuerte del Este', x: 88, z: 96, radius: 18 },
  { id: 'morro', name: 'Batería del Morro', x: 1, z: 8, radius: 20 },
];

// Colinas chatas donde se asientan Ciudadela y Este (cerros Chuño y Aniani).
export const FORT_HILLS: { x: number; z: number; rx: number; rz: number; rot: number; top: number }[] = [
  { x: 99, z: 61, rx: 8.6, rz: 6.4, rot: 0.22, top: 15.2 },
  { x: 88, z: 96, rx: 7.8, rz: 5.8, rot: -0.35, top: 14.6 },
];

export const ARICA_MORRO = {
  summit: { x: 0, z: 0 },
  fortCenter: { x: 1, z: 8 },
  flagpole: { x: -3.6, z: 2.2 },
  gordo: { x: 8, z: 42 },
  baja: { x: -4.2, z: 16.4 },
} as const;

export const NORTH_FORT_SITES: {
  id: 'san_jose' | 'santa_rosa' | 'dos_mayo';
  name: string;
  x: number;
  z: number;
  rx: number;
  rz: number;
  rot: number;
  top: number;
}[] = [
  { id: 'san_jose', name: 'Batería San José', x: 34, z: -66, rx: 5.8, rz: 4.4, rot: 0.1, top: 10.6 },
  { id: 'santa_rosa', name: 'Batería Santa Rosa', x: 45, z: -82, rx: 5.6, rz: 4.2, rot: 0.1, top: 11.2 },
  { id: 'dos_mayo', name: 'Batería Dos de Mayo', x: 55, z: -98, rx: 5.4, rz: 4.0, rot: 0.15, top: 11.6 },
];

export const MINES: { id: string; x: number; z: number }[] = [
  { id: 'polvorin_1', x: 119, z: 57 },
  { id: 'polvorin_2', x: 111, z: 70 },
  { id: 'polvorin_3', x: 106, z: 93 },
  { id: 'polvorin_4', x: 98, z: 108 },
  { id: 'polvorin_5', x: 22, z: 34 },
];

export const ARICA_SPAWNS = {
  chilePlayer: { x: 146, z: 88 } as Vec2,
  peruPlayer: { x: 95, z: 93 } as Vec2,
  chileAllies: [
    { x: 138, z: 94 },
    { x: 141, z: 86 },
    { x: 135, z: 99 },
    { x: 144, z: 97 },
    { x: 134, z: 90 },
    { x: 140, z: 104 },
    { x: 149, z: 96 },
    { x: 136, z: 84 },
    { x: 143, z: 91 },
    { x: 150, z: 102 },
    { x: 139, z: 82 },
    { x: 146, z: 100 },
  ] as Vec2[],
  // Guarniciones: 5 en Ciudadela, 4 en Este y 5 en el sector Morro/Morro Gordo/Batería Baja.
  peruGarrisons: [
    { x: 108.5, z: 59 },
    { x: 106, z: 66 },
    { x: 100, z: 53 },
    { x: 93, z: 58 },
    { x: 96, z: 69 },
    { x: 97, z: 94 },
    { x: 95, z: 102 },
    { x: 88, z: 105 },
    { x: 83, z: 90 },
    { x: 8, z: 37 },
    { x: 12, z: 45 },
    { x: 11, z: 21 },
    { x: 16, z: 28 },
    { x: -5.5, z: 19 },
  ] as Vec2[],
};

// Rutas de aproximación chilenas (3.º a Ciudadela, 4.º a Este, asalto final por la ladera este).
export const ARICA_ASSAULT_ROUTES: Record<FortId, Vec2[]> = {
  ciudadela: [
    { x: 128, z: 60 },
    { x: 119, z: 58 },
    { x: 112, z: 61 },
  ],
  este: [
    { x: 128, z: 91 },
    { x: 114, z: 94 },
    { x: 103, z: 95 },
  ],
  morro: [
    { x: 60, z: 70 },
    { x: 36, z: 53 },
    { x: 22, z: 37 },
    { x: 15, z: 25 },
    { x: 8, z: 15 },
  ],
};

export function yawToFace(fromX: number, fromZ: number, toX: number, toZ: number): number {
  // El controlador usa forward = (-sin yaw, 0, -cos yaw).
  return Math.atan2(-(toX - fromX), -(toZ - fromZ));
}

// ---------------------------------------------------------------------------
// Ciudad de Arica (1880): llanura al norte/noreste del Morro, puerto al NO.
// ---------------------------------------------------------------------------

export const ARICA_CITY = {
  center: { x: 34, z: -25.5 },
  rotation: -0.12,
  bounds: { minX: 6, maxX: 66, minZ: -42, maxZ: -8 },
  plaza: { x: 27, z: -25.5, r: 4.8 },
  cathedral: { x: 23, z: -30.5, rot: -0.12 },
  casaBolognesi: { x: 20, z: -12.8, rot: -0.12 },
  hospital: { x: 42, z: -18, rot: -0.12 },
  aduana: { x: 22, z: -45, rot: 0.02 },
  station: { x: 38, z: -44, rot: 0.05 },
  pierStart: { x: 17, z: -47.5 },
  pierEnd: { x: 4, z: -56 },
  windmills: [
    { x: 57, z: -17 },
    { x: 62, z: -31 },
    { x: 66, z: -11 },
  ] as Vec2[],
} as const;

// Manzanas de la trama urbana (misma fuente para casas 3D y trama de la carta 2D).
export function getCityBlockCenters(): { x: number; z: number; w: number; d: number; rot: number }[] {
  const blocks: { x: number; z: number; w: number; d: number; rot: number }[] = [];
  const { center, rotation, bounds } = ARICA_CITY;
  const c = Math.cos(rotation);
  const s = Math.sin(rotation);
  const step = 6.6;
  for (let i = -4; i <= 4; i++) {
    for (let j = -3; j <= 3; j++) {
      const lx = i * step;
      const lz = j * step;
      const x = center.x + lx * c + lz * s;
      const z = center.z - lx * s + lz * c;
      if (x < bounds.minX + 1 || x > bounds.maxX - 1 || z < bounds.minZ - 1 || z > bounds.maxZ + 1) continue;
      blocks.push({ x, z, w: 4.4, d: 4.2, rot: rotation });
    }
  }
  return blocks;
}

export const AZAPA_PATH: Vec2[] = [
  { x: 55, z: -8 },
  { x: 66, z: 2 },
  { x: 80, z: 14 },
  { x: 98, z: 24 },
  { x: 120, z: 31 },
  { x: 148, z: 32 },
  { x: 172, z: 37 },
  { x: 196, z: 44 },
];

export const LLUTA_PATH: Vec2[] = [
  { x: 53, z: -118 },
  { x: 63, z: -119.5 },
  { x: 78, z: -118 },
  { x: 96, z: -121 },
  { x: 120, z: -126 },
  { x: 150, z: -132 },
  { x: 190, z: -136 },
];

export const RAIL_POINTS: Vec2[] = [
  { x: 76, z: -150 },
  { x: 73, z: -134 },
  { x: 69, z: -121 },
  { x: 65, z: -109 },
  { x: 61, z: -98 },
  { x: 57, z: -84 },
  { x: 52, z: -70 },
  { x: 48, z: -58 },
  { x: 45, z: -51 },
  { x: 41, z: -46 },
  { x: 38, z: -44 },
];

export const RAIL_SPUR: Vec2[] = [
  { x: 38, z: -44 },
  { x: 30, z: -45.2 },
  { x: 22, z: -46.8 },
  { x: 16.5, z: -48.5 },
];

export const ARICA_ROADS: { name: string; width: number; points: Vec2[] }[] = [
  {
    name: 'Camino a Tacna',
    width: 1.5,
    points: [
      { x: 40, z: -43 },
      { x: 48, z: -50 },
      { x: 57, z: -58 },
      { x: 66, z: -68 },
      { x: 74, z: -82 },
      { x: 82, z: -98 },
      { x: 88, z: -116 },
      { x: 96, z: -132 },
    ],
  },
  {
    name: 'Camino de Azapa',
    width: 1.5,
    points: [
      { x: 62, z: -16 },
      { x: 72, z: -4 },
      { x: 88, z: 9 },
      { x: 108, z: 17 },
      { x: 134, z: 22 },
      { x: 162, z: 27 },
      { x: 194, z: 35 },
    ],
  },
  {
    name: 'Camino al Morro',
    width: 1.4,
    points: [
      { x: 30, z: -10 },
      { x: 44, z: -2 },
      { x: 62, z: 14 },
      { x: 82, z: 36 },
      { x: 96, z: 49 },
    ],
  },
];

// ---------------------------------------------------------------------------
// Mar, buques y campamentos
// ---------------------------------------------------------------------------

export const ARICA_SHIPS = {
  cochrane: { x: -46, z: -52, rot: 1.05, scale: 0.3 },
  mancoCapac: { x: -14, z: -34, rot: 0.9 },
  silhouettes: [
    { x: -80, z: -34, rot: 1.2, len: 11 },
    { x: -74, z: -78, rot: 0.8, len: 12 },
  ],
} as const;

export const ARICA_CHILE_BATTERY = { x: 150, z: 62 } as const;
export const ARICA_CHILE_CAMP = { x: 165, z: 98 } as const;

// ---------------------------------------------------------------------------
// Rótulos de la carta 2D (coordenadas de mundo)
// ---------------------------------------------------------------------------

export type ChartLabelKind = 'sea' | 'place' | 'fort' | 'minor' | 'river';

export interface ChartLabel {
  text: string;
  x: number;
  z: number;
  kind: ChartLabelKind;
  align?: 'center' | 'left' | 'right';
  dx?: number;
  dy?: number;
}

export const ARICA_CHART_LABELS: ChartLabel[] = [
  { text: 'OCÉANO PACÍFICO', x: -68, z: -62, kind: 'sea', dx: 0, dy: 0 },
  { text: 'BAHÍA DE ARICA', x: -18, z: -48, kind: 'sea', dx: -4, dy: 2 },
  { text: 'ISLA DEL ALACRÁN', x: -57, z: 3, kind: 'minor', dx: 0, dy: -10 },
  { text: 'MORRO DE ARICA', x: 0, z: 2, kind: 'place', dx: -10, dy: 3, align: 'right' },
  { text: 'MORRO GORDO', x: 8, z: 42, kind: 'minor', dx: 9, dy: 1, align: 'left' },
  { text: 'ARICA', x: 34, z: -25, kind: 'place', dx: 13, dy: -3, align: 'left' },
  { text: 'CIUDADELA', x: 99, z: 61, kind: 'fort', dx: 12, dy: 1, align: 'left' },
  { text: 'ESTE', x: 88, z: 96, kind: 'fort', dx: 9, dy: 2, align: 'left' },
  { text: 'Q. SAN JOSÉ', x: 112, z: 26, kind: 'river', dx: 0, dy: 8 },
  { text: 'VALLE DE AZAPA', x: 146, z: 34, kind: 'minor', dx: 0, dy: 11 },
  { text: 'Q. LLUTA', x: 132, z: -124, kind: 'river', dx: 0, dy: 9 },
  { text: 'CHACALLUTA', x: 72, z: -110, kind: 'minor', dx: -4, dy: -3 },
  { text: 'S. JOSÉ', x: 34, z: -66, kind: 'minor', dx: -7, dy: 1, align: 'right' },
  { text: 'STA. ROSA', x: 45, z: -82, kind: 'minor', dx: -7, dy: 1, align: 'right' },
  { text: 'DOS DE MAYO', x: 55, z: -98, kind: 'minor', dx: 8, dy: 1, align: 'left' },
  { text: 'C. SOMBRERO', x: 180, z: 114, kind: 'minor', dx: -12, dy: 6, align: 'right' },
];

export const ARICA_CHART_SCALE_METERS = 500;
