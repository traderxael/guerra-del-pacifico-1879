// Colisiones estáticas del teatro de Arica: edificios, parapetos, sacos y obras de tierra.
// Cajas orientadas (OBB) en el plano XZ con rango vertical para bloquear balas.

import * as THREE from 'three';

export type ObstacleKind = 'building' | 'wall' | 'sandbag' | 'prop';

export interface Obstacle {
  cx: number;
  cz: number;
  halfX: number;
  halfZ: number;
  cos: number;
  sin: number;
  bottom: number;
  top: number;
  kind: ObstacleKind;
}

export class ColliderSet {
  public readonly obstacles: Obstacle[] = [];

  public addBox(
    cx: number,
    cz: number,
    halfX: number,
    halfZ: number,
    rot: number,
    bottom: number,
    top: number,
    kind: ObstacleKind = 'building'
  ): void {
    this.obstacles.push({
      cx,
      cz,
      halfX,
      halfZ,
      cos: Math.cos(rot),
      sin: Math.sin(rot),
      bottom,
      top,
      kind,
    });
  }

  /** Empuja un círculo (pos.x, pos.z, radius) fuera de todos los obstáculos. */
  public resolveCircle(pos: THREE.Vector3, radius = 0.45): boolean {
    let collided = false;
    for (let pass = 0; pass < 2; pass++) {
      for (const ob of this.obstacles) {
        const dx = pos.x - ob.cx;
        const dz = pos.z - ob.cz;
        const lx = dx * ob.cos - dz * ob.sin;
        const lz = dx * ob.sin + dz * ob.cos;
        const px = Math.max(-ob.halfX, Math.min(ob.halfX, lx));
        const pz = Math.max(-ob.halfZ, Math.min(ob.halfZ, lz));
        let ox = lx - px;
        let oz = lz - pz;
        const dist = Math.hypot(ox, oz);
        if (dist >= radius) continue;
        collided = true;
        let nlx: number;
        let nlz: number;
        if (dist > 1e-5) {
          const push = radius - dist;
          nlx = lx + (ox / dist) * push;
          nlz = lz + (oz / dist) * push;
        } else {
          const penX = ob.halfX - Math.abs(lx);
          const penZ = ob.halfZ - Math.abs(lz);
          if (penX < penZ) {
            nlx = (lx >= 0 ? 1 : -1) * (ob.halfX + radius);
            nlz = lz;
          } else {
            nlx = lx;
            nlz = (lz >= 0 ? 1 : -1) * (ob.halfZ + radius);
          }
        }
        pos.x = ob.cx + nlx * ob.cos + nlz * ob.sin;
        pos.z = ob.cz - nlx * ob.sin + nlz * ob.cos;
      }
    }
    return collided;
  }

  /** Impacto de segmento (bala) contra obstáculos, muestreando el tramo una vez. */
  public rayHit(origin: THREE.Vector3, end: THREE.Vector3): THREE.Vector3 | null {
    const dx = end.x - origin.x;
    const dy = end.y - origin.y;
    const dz = end.z - origin.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.001) return null;
    const segMinX = Math.min(origin.x, end.x);
    const segMaxX = Math.max(origin.x, end.x);
    const segMinZ = Math.min(origin.z, end.z);
    const segMaxZ = Math.max(origin.z, end.z);
    const segMinY = Math.min(origin.y, end.y);
    const segMaxY = Math.max(origin.y, end.y);

    const candidates: Obstacle[] = [];
    for (const ob of this.obstacles) {
      if (segMaxY < ob.bottom || segMinY > ob.top) continue;
      const rad = Math.hypot(ob.halfX, ob.halfZ);
      if (segMaxX < ob.cx - rad || segMinX > ob.cx + rad) continue;
      if (segMaxZ < ob.cz - rad || segMinZ > ob.cz + rad) continue;
      candidates.push(ob);
    }
    if (candidates.length === 0) return null;

    let bestT = Infinity;
    for (const ob of candidates) {
      const starts = [(origin.x - ob.cx) * ob.cos - (origin.z - ob.cz) * ob.sin, origin.y,
        (origin.x - ob.cx) * ob.sin + (origin.z - ob.cz) * ob.cos];
      const deltas = [dx * ob.cos - dz * ob.sin, dy, dx * ob.sin + dz * ob.cos];
      const lows = [-ob.halfX, ob.bottom, -ob.halfZ];
      const highs = [ob.halfX, ob.top, ob.halfZ];
      let enter = 0, exit = 1;
      for (let axis = 0; axis < 3; axis++) {
        if (Math.abs(deltas[axis]) < 1e-10) {
          if (starts[axis] < lows[axis] || starts[axis] > highs[axis]) { exit = -1; break; }
        } else {
          const t1 = (lows[axis] - starts[axis]) / deltas[axis];
          const t2 = (highs[axis] - starts[axis]) / deltas[axis];
          enter = Math.max(enter, Math.min(t1, t2));
          exit = Math.min(exit, Math.max(t1, t2));
        }
      }
      if (enter <= exit && enter < bestT) bestT = enter;
    }
    return Number.isFinite(bestT) ? new THREE.Vector3().lerpVectors(origin, end, bestT) : null;
  }
}
