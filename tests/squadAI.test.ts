import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { AISoldier } from '../src/land/SquadAI';
import { LandCombatSystem } from '../src/land/LandCombatSystem';
import { assetStub, audioStub, vfxStub, flatTerrain } from './fixtures';

it('intenta un desvío si se desliza sin acercarse al objetivo', () => {
  vi.spyOn(Math,'random').mockReturnValue(0.5);
  const terrain=flatTerrain();
  const requests:{dx:number;dz:number}[]=[];
  terrain.resolveMovement=(from,to)=>{
    const dx=to.x-from.x,dz=to.z-from.z;requests.push({dx,dz});
    if(dx>0.1){to.x=from.x;to.z=from.z+0.1;}
  };
  const scene=new THREE.Scene(),combat=new LandCombatSystem(scene);
  const soldier=new AISoldier('ally','chile',true,assetStub as never,scene,new THREE.Vector3(),0);
  for(let i=0;i<30;i++) soldier.update(0.1,terrain,[],new THREE.Vector3(),'advance',new THREE.Vector3(100,0,0),combat,vfxStub as never,audioStub as never,new THREE.Vector3(),false);
  expect(requests.some(r=>Math.abs(r.dx)<0.05&&Math.abs(r.dz)>0.2)).toBe(true);
});
it('Mantener no persigue un enemigo cercano ni causa daño tras cobertura', () => {
  vi.spyOn(Math,'random').mockReturnValue(0.5);
  const terrain=flatTerrain(); terrain.rayHitsObstacle=()=>new THREE.Vector3(1,1,0);
  const scene=new THREE.Scene();
  const soldier=new AISoldier('ally','chile',true,assetStub as never,scene,new THREE.Vector3(),0);
  let health=100;
  const enemy={id:'enemy',faction:'peru' as const,alive:true,isCrouching:false,position:new THREE.Vector3(3,0,0),takeDamage(d:number){health-=d;}};
  const combat=new LandCombatSystem(scene);
  for(let i=0;i<50;i++) soldier.update(0.1,terrain,[enemy],new THREE.Vector3(),'hold',new THREE.Vector3(10,0,0),combat,vfxStub as never,audioStub as never,new THREE.Vector3(),false);
  expect(soldier.position.length()).toBe(0); expect(health).toBe(100);
});
