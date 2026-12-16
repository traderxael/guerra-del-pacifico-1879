import * as THREE from 'three';
import { GAMEPLAY_BALANCE } from '../data/gameplayBalance';
import type { Faction } from '../types/game';
import type { SoldierTarget } from './LandCombatSystem';
import type { LandTerrain } from './LandTerrain';
import { hasLineOfSight } from './LandVisibility';

export function aimPoint(target: SoldierTarget): THREE.Vector3 {
  return target.position.clone().add(new THREE.Vector3(0, target.isCrouching ? 0.75 : 1.2, 0));
}

export function selectAimTarget(origin: THREE.Vector3, direction: THREE.Vector3, faction: Faction,
  targets: readonly SoldierTarget[], terrain: LandTerrain): SoldierTarget | null {
  let best: SoldierTarget | null = null;
  let angle = GAMEPLAY_BALANCE.assistCone as number;
  for (const target of targets) {
    if (!target.alive || target.faction === faction) continue;
    const point = aimPoint(target);
    const delta = point.clone().sub(origin);
    const distance = delta.length();
    if (distance < 0.1 || distance > GAMEPLAY_BALANCE.assistRange) continue;
    const candidateAngle = direction.angleTo(delta);
    if (candidateAngle > angle || !hasLineOfSight(terrain, origin, point)) continue;
    angle = candidateAngle;
    best = target;
  }
  return best;
}

export function correctAimDirection(direction: THREE.Vector3, origin: THREE.Vector3, target: SoldierTarget): THREE.Vector3 {
  const desired = aimPoint(target).sub(origin).normalize();
  const angle = direction.angleTo(desired);
  if (angle < 1e-6) return desired;
  const axis = new THREE.Vector3().crossVectors(direction, desired).normalize();
  return direction.clone().applyAxisAngle(axis, Math.min(angle, GAMEPLAY_BALANCE.assistCorrection)).normalize();
}
