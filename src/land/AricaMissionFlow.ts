import * as THREE from 'three';
import type { Faction } from '../types/game';
import type { FortZone, LandTerrain, PolvorinMine } from './LandTerrain';
import type { SoldierTarget } from './LandCombatSystem';
import { ARICA_SPAWNS } from './arica/AricaBlueprint';

export interface AricaObjective {
  stage: 'outer' | 'approach' | 'summit';
  objectiveId: FortZone['id'];
  objectiveText: string;
  completedOuter: number;
  waypoint: { x: number; z: number };
}

export class AricaMissionFlow {
  private passedGordo = false;

  public update(forts: readonly FortZone[], faction: Faction, position: THREE.Vector3): AricaObjective {
    const outer = forts.filter(f => f.id !== 'morro');
    const pending = outer.filter(f => f.owner !== 'chile');
    const completedOuter = outer.length - pending.length;
    let target = [...pending].sort((a,b) => position.distanceTo(a.position)-position.distanceTo(b.position))[0] ?? forts[2];
    const stage = pending.length > 0 ? 'outer' : this.passedGordo ? 'summit' : 'approach';
    const gordo = { x: 22, z: 37 };
    if (pending.length === 0 && (Math.hypot(position.x-gordo.x, position.z-gordo.z) < 12 || position.x < 18 && position.z < 30)) this.passedGordo = true;
    if (faction === 'peru') {
      target = forts.find(f => f.id === target.id && f.owner === 'peru') ?? forts.find(f => f.owner === 'peru') ?? forts[2];
    }
    const effectiveStage = pending.length > 0 ? 'outer' : this.passedGordo ? 'summit' : stage;
    const objectiveText = faction === 'chile'
      ? effectiveStage === 'outer' ? `ASEGURA ${target.name.toUpperCase()} · EXTERIORES ${completedOuter}/2`
        : effectiveStage === 'approach' ? 'AVANZA POR MORRO GORDO · CUIDADO CON LAS MINAS' : '¡AL MORRO! · TOMA LA BATERÍA DE LA CIMA'
      : effectiveStage === 'outer' ? `DEFIENDE ${target.name.toUpperCase()} · USA COBERTURA Y TU ESCUADRA` : 'REAGRÚPATE EN EL MORRO · RECHAZA EL ASALTO FINAL';
    return { stage: effectiveStage, objectiveId: target.id, objectiveText, completedOuter,
      waypoint: faction === 'chile' && effectiveStage === 'approach' ? gordo : { x: target.position.x, z: target.position.z } };
  }
}

export function getPeruReinforcementPoint(forts: readonly FortZone[], index: number): { x: number; z: number } {
  const points = ARICA_SPAWNS.peruGarrisons;
  const original = points[index % points.length];
  const nearest = [...forts].sort((a,b) => Math.hypot(a.position.x-original.x,a.position.z-original.z)-Math.hypot(b.position.x-original.x,b.position.z-original.z));
  if (nearest[0].owner === 'peru') return original;
  const owned = nearest.find(f => f.owner === 'peru') ?? forts[2];
  const group = owned.id === 'ciudadela' ? points.slice(0,5) : owned.id === 'este' ? points.slice(5,9) : points.slice(9);
  return group[index % group.length];
}

export function getSafeSpawn(forts: readonly FortZone[], faction: Faction, initial: THREE.Vector3, terrain: LandTerrain,
  targets: readonly SoldierTarget[], mines: readonly PolvorinMine[]): THREE.Vector3 {
  const enemies = targets.filter(t => t.alive && t.faction !== faction);
  const secured = forts.filter(f => f.owner === faction && !enemies.some(t => t.position.distanceTo(f.position) < f.radius+6));
  for (const fort of [...secured].reverse()) {
    for (const [dx,dz] of [[12,8],[14,-8],[10,14],[-8,10]]) {
      const p = new THREE.Vector3(fort.position.x+dx,0,fort.position.z+dz);
      p.y = terrain.getHeightAt(p.x,p.z);
      if (p.y < terrain.seaLevelY + 0.7 || enemies.some(t => t.position.distanceTo(p) < 22) ||
          mines.some(m => !m.detonated && m.position.distanceTo(p) < 12.5)) continue;
      const resolved=p.clone(); terrain.resolveMovement(p,resolved,0.45);
      if (Math.hypot(p.x-resolved.x,p.z-resolved.z) >= 0.1) continue;
      const exit=p.clone().add(new THREE.Vector3(2,0,0));terrain.resolveMovement(p,exit,0.45);
      if (exit.distanceTo(p) > 1.8) return p;
    }
  }
  return initial.clone();
}
