import { expect, it } from 'vitest';
import * as THREE from 'three';
import { AricaMissionFlow, getSafeSpawn, getPeruReinforcementPoint } from '../src/land/AricaMissionFlow';
import { flatTerrain } from './fixtures';
import type { FortZone } from '../src/land/LandTerrain';

function forts(): FortZone[] {
  return [['ciudadela',99,61],['este',88,96],['morro',1,8]].map(([id,x,z]) => ({ id: id as FortZone['id'], name: String(id), position: new THREE.Vector3(x as number,0,z as number), radius:18, owner:'peru', captureProgress:0 }));
}
it('los refuerzos peruanos no reaparecen en fuertes perdidos', () => {
  const fs=forts();fs[0].owner='chile';
  const p=getPeruReinforcementPoint(fs,0);
  expect(Math.hypot(p.x-88,p.z-96)).toBeLessThan(20);
  fs[1].owner='chile';
  const q=getPeruReinforcementPoint(fs,0);
  expect(Math.hypot(q.x-1,q.z-8)).toBeLessThan(40);
});
it('permite exteriores en cualquier orden y Morro Gordo es tránsito, no otra captura', () => {
  const flow = new AricaMissionFlow(), fs = forts();
  expect(flow.update(fs, 'chile', new THREE.Vector3(146,0,110)).objectiveId).toBe('este');
  fs[1].owner='chile'; expect(flow.update(fs,'chile',new THREE.Vector3(146,0,88)).objectiveId).toBe('ciudadela');
  fs[0].owner='chile'; expect(flow.update(fs,'chile',new THREE.Vector3(99,0,61)).stage).toBe('approach');
  expect(flow.update(fs,'chile',new THREE.Vector3(22,0,37)).stage).toBe('summit');
  expect(fs).toHaveLength(3);
});
it('descarta un fuerte aliado amenazado para la reaparición', () => {
  const fs=forts();fs[0].owner='chile';
  const initial=new THREE.Vector3(146,0,88);
  const attackers=[{id:'enemy',faction:'peru' as const,alive:true,isCrouching:false,position:fs[0].position.clone(),takeDamage(){}}];
  expect(getSafeSpawn(fs,'chile',initial,flatTerrain(),attackers,[]).distanceTo(initial)).toBe(0);
});
it('reaparece cerca de un fuerte aliado y no en agua', () => {
  const fs = forts(); fs[0].owner='chile';
  const spawn=getSafeSpawn(fs,'chile',new THREE.Vector3(146,0,88),flatTerrain(),[],[]);
  expect(spawn.distanceTo(fs[0].position)).toBeLessThan(24);
});
