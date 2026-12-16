import { expect, it } from 'vitest';
import * as THREE from 'three';
import { selectAimTarget, correctAimDirection } from '../src/land/AimAssist';
import { flatTerrain } from './fixtures';

const origin = new THREE.Vector3(0, 1.2, 0), direction = new THREE.Vector3(0, 0, -1);
const enemy = (x: number, z: number, faction = 'peru') => ({ id: 'e', faction: faction as 'peru', alive: true, isCrouching: false, position: new THREE.Vector3(x, 0, z), takeDamage() {} });
it('elige al enemigo visible cercano al centro sin atraer aliados o blancos traseros', () => {
  const visible = enemy(0.5, -30);
  expect(selectAimTarget(origin, direction, 'chile', [enemy(0, 5), enemy(0, -20, 'chile'), visible], flatTerrain())?.id).toBe('e');
  expect(selectAimTarget(origin, direction, 'chile', [enemy(0, 5), enemy(0, -20, 'chile')], flatTerrain())).toBeNull();
});
it('no engancha al blanco tras una pared o fuera de alcance', () => {
  const terrain = flatTerrain(); terrain.rayHitsObstacle = () => new THREE.Vector3(0, 1, -4);
  expect(selectAimTarget(origin, direction, 'chile', [enemy(0, -20)], terrain)).toBeNull();
  expect(selectAimTarget(origin, direction, 'chile', [enemy(0, -81)], flatTerrain())).toBeNull();
});
it('la corrección no supera dos grados y sigue siendo un vector unitario', () => {
  const corrected = correctAimDirection(direction, origin, enemy(2, -30));
  expect(direction.angleTo(corrected)).toBeLessThanOrEqual(2 * Math.PI / 180 + 1e-8);
  expect(corrected.x).toBeGreaterThan(0); expect(corrected.length()).toBeCloseTo(1);
});
