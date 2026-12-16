import type * as THREE from 'three';
import type { Faction } from '../types/game';

// Tipos de terreno compartidos (antes vivían en MorroTerrain.ts).

export interface LandBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface SandbagCollider {
  center: THREE.Vector3;
  halfExtents: THREE.Vector3;
  rotY: number;
}

export interface FortCannonMount {
  id: string;
  fortId: 'ciudadela' | 'este' | 'morro';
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

/**
 * Superficie de terreno que consumen los sistemas de combate terrestre
 * (PlayerController, SquadAI, LandCombatSystem). Extraída para poder
 * reutilizarlos con terrenos distintos al Morro de Arica (nuevas batallas
 * jugables). MorroTerrain la implementa; futuras terrainas también podrán.
 */
export interface LandTerrain {
  readonly terrainMesh: THREE.Mesh;
  readonly sandbags: SandbagCollider[];
  readonly cannons: FortCannonMount[];
  readonly polvorines: PolvorinMine[];
  readonly forts: FortZone[];
  readonly flagpoleRoot: THREE.Object3D;
  readonly flagChileMesh: THREE.Object3D | null;
  readonly seaLevelY: number;
  readonly worldBounds: LandBounds;
  getHeightAt(x: number, z: number): number;
  /** Mueve 'to' a una posición válida (límites, agua, acantilados, edificios/muros). */
  resolveMovement(from: THREE.Vector3, to: THREE.Vector3, radius?: number): void;
  /** Intersección segmento-obstáculo (muros, edificios, sacos) para balas. */
  rayHitsObstacle(origin: THREE.Vector3, end: THREE.Vector3): THREE.Vector3 | null;
  updateCannons(dt: number): void;
  setSummitFlagOwner(owner: Faction, hoistFraction?: number): void;
  dispose(): void;
}
