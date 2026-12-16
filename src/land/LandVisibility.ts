import * as THREE from 'three';
import type { LandTerrain } from './LandTerrain';

export interface LandHit { point: THREE.Vector3; t: number }

export function traceLandSegment(terrain: LandTerrain, from: THREE.Vector3, to: THREE.Vector3): LandHit | null {
  const length = from.distanceTo(to);
  if (length < 1e-6) return null;
  const obstacle = terrain.rayHitsObstacle(from, to);
  let result: LandHit | null = obstacle ? { point: obstacle, t: from.distanceTo(obstacle) / length } : null;
  const steps = Math.ceil(length / 0.5);
  const limit = result?.t ?? 1;
  const point = new THREE.Vector3();
  let previous = 0;
  for (let i = 0; i <= steps; i++) {
    const t = Math.min(limit, i / steps);
    point.lerpVectors(from, to, t);
    if (point.y <= terrain.getHeightAt(point.x, point.z) + 0.005) {
      let lo = previous, hi = t;
      for (let j = 0; j < 8; j++) {
        const mid = (lo + hi) / 2;
        point.lerpVectors(from, to, mid);
        if (point.y <= terrain.getHeightAt(point.x, point.z) + 0.005) hi = mid;
        else lo = mid;
      }
      result = { point: new THREE.Vector3().lerpVectors(from, to, hi), t: hi };
      break;
    }
    if (t >= limit) break;
    previous = t;
  }
  return result;
}

export function hasLineOfSight(terrain: LandTerrain, from: THREE.Vector3, to: THREE.Vector3): boolean {
  const hit = traceLandSegment(terrain, from, to);
  return !hit || hit.t >= 0.995;
}
