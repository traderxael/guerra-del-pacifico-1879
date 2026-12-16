import * as THREE from 'three';
import { vi } from 'vitest';
import { PlayerController } from '../src/land/PlayerController';
import type { LandTerrain } from '../src/land/LandTerrain';
import type { Faction } from '../src/types/game';

export function setupDom(state = 'playing') {
  const elements = new Map<string, EventTarget & Record<string, any>>();
  const get = (id: string) => {
    if (!elements.has(id)) {
      const classes = new Set<string>();
      elements.set(id, Object.assign(new EventTarget(), {
        style: {}, textContent: '',
        classList: { add: (...s: string[]) => s.forEach(x => classes.add(x)), remove: (...s: string[]) => s.forEach(x => classes.delete(x)), contains: (s: string) => classes.has(s) },
        requestPointerLock: () => { doc.pointerLockElement = get(id); doc.dispatchEvent(new Event('pointerlockchange')); },
      }));
    }
    return elements.get(id)!;
  };
  const doc = Object.assign(new EventTarget(), { body: { dataset: { gameState: state } }, pointerLockElement: null as any, hidden: false, getElementById: get });
  const win = Object.assign(new EventTarget(), { innerWidth: 1280, innerHeight: 720 });
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', win);
  return { doc, win, get };
}

export const audioStub = {
  playBugleCall() {}, playReloadClick() {}, playRifleShot() {}, playBayonetWhoosh() {}, playExplosion() {},
};
export const vfxStub = { spawnMuzzleSmoke() {}, spawnDirtImpact() {}, spawnPolvorinExplosion() {}, spawnFireEmber() {}, spawnCoalSmoke() {}, spawnShipImpact() {} };
export const assetStub = { cloneRigged: () => ({ scene: new THREE.Group(), animations: [] }) };

export function flatTerrain(): LandTerrain {
  return {
    terrainMesh: new THREE.Mesh(), sandbags: [], cannons: [], polvorines: [], forts: [], flagpoleRoot: new THREE.Group(), flagChileMesh: null,
    seaLevelY: -5, worldBounds: { minX: -200, maxX: 200, minZ: -200, maxZ: 200 },
    getHeightAt: () => 0, resolveMovement() {}, rayHitsObstacle: () => null,
    updateCannons() {}, setSummitFlagOwner() {}, dispose() {},
  };
}

export function makePlayer(faction: Faction = 'chile') {
  const dom = setupDom();
  const camera = new THREE.PerspectiveCamera(68, 1, 0.1, 1000);
  const shots: any[] = [];
  const terrain = flatTerrain();
  const player = new PlayerController(new THREE.Scene(), camera, assetStub as never, terrain, audioStub as never, vfxStub as never, faction,
    new THREE.Vector3(), 0, { onFire: ev => shots.push(ev), onBayonet() {}, onInteract() {}, onOrder() {} });
  return { player, camera, shots, terrain, ...dom };
}

export function key(target: EventTarget, code: string, type = 'keydown') {
  target.dispatchEvent(Object.assign(new Event(type), { code, repeat: false }));
}
