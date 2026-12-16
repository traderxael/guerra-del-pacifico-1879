import { expect, it } from 'vitest';
import * as THREE from 'three';
import { ColliderSet } from '../src/land/arica/AricaColliders';
import { traceLandSegment, hasLineOfSight } from '../src/land/LandVisibility';
import { LandCombatSystem } from '../src/land/LandCombatSystem';
import { flatTerrain, audioStub, vfxStub } from './fixtures';

it('intercepta paredes delgadas rotadas sin saltarlas por muestreo', () => {
  const boxes = new ColliderSet();
  boxes.addBox(0, 0, 6, 0.02, Math.PI / 4, 0, 3);
  const hit = boxes.rayHit(new THREE.Vector3(-10, 1, 0), new THREE.Vector3(10, 1, 0));
  expect(hit).not.toBeNull();
  expect(hit!.x).toBeCloseTo(-0.02828, 3);
});
it('una loma bloquea al enemigo aunque no haya edificio', () => {
  const terrain = flatTerrain();
  terrain.getHeightAt = x => x > 4 && x < 6 ? 3 : 0;
  const a = new THREE.Vector3(0, 1.6, 0), b = new THREE.Vector3(10, 1.6, 0);
  expect(hasLineOfSight(terrain, a, b)).toBe(false);
  expect(traceLandSegment(terrain, a, b)!.point.x).toBeGreaterThanOrEqual(4);
});
it('un obstaculo detras del soldado no borra un impacto anterior', () => {
  const terrain = flatTerrain();
  const boxes = new ColliderSet(); boxes.addBox(0, -12, 3, 0.1, 0, 0, 3);
  terrain.rayHitsObstacle = (a, b) => boxes.rayHit(a, b);
  let health = 100;
  const target = { id: 'enemy', faction: 'peru' as const, alive: true, isCrouching: false, position: new THREE.Vector3(0, 0, -5), takeDamage: (d: number) => { health -= d; } };
  const combat = new LandCombatSystem(new THREE.Scene());
  combat.spawnBullet(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), 'chile', true);
  combat.update(0.05, terrain, [target], vfxStub as never, audioStub as never, new THREE.Vector3());
  expect(health).toBe(42); expect(combat.playerHits).toBe(1);
});
it('reutiliza balas del pool sin fugas ni arrastrar origen previo', () => {
  const scene = new THREE.Scene();
  const terrain = flatTerrain();
  const combat = new LandCombatSystem(scene);
  const initialMeshes = scene.children.length;
  expect(initialMeshes).toBe(48);

  const origins: THREE.Vector3[] = [];
  const target = {
    id: 'enemy',
    faction: 'peru' as const,
    alive: true,
    isCrouching: false,
    position: new THREE.Vector3(0, 0, -5),
    takeDamage: (_d: number, _head: boolean, src?: THREE.Vector3) => {
      if (src) origins.push(src.clone());
    },
  };

  for (let i = 0; i < 60; i++) {
    combat.spawnBullet(new THREE.Vector3(i * 0.001, 1, 0), new THREE.Vector3(0, 0, -1), 'chile', true);
    combat.update(0.05, terrain, [target], vfxStub as never, audioStub as never, new THREE.Vector3());
  }

  expect(scene.children.length).toBe(initialMeshes);
  expect(origins).toHaveLength(60);
  expect(origins[59].x).toBeCloseTo(0.059, 6);
  combat.dispose();
  expect(scene.children.length).toBe(0);
});
