import { expect, it } from 'vitest';
import * as THREE from 'three';
import { buildAricaFortifications } from '../src/land/arica/AricaFortifications';
import { aricaHeightAt } from '../src/land/arica/AricaHeightfield';
import { ColliderSet } from '../src/land/arica/AricaColliders';
import { assetStub } from './fixtures';

it('el parapeto protege el cuerpo pero deja visibles las cabezas de soldados de pie', () => {
  const colliders=new ColliderSet();
  const assets={...assetStub,extractNamedProp:()=>new THREE.Group()};
  const fort=buildAricaFortifications(new THREE.Scene(),assets as never,aricaHeightAt,colliders);
  const from=new THREE.Vector3(99,aricaHeightAt(99,55)+1.62,55);
  const head=new THREE.Vector3(99,aricaHeightAt(99,61)+1.65,61);
  expect(colliders.rayHit(from,head)).toBeNull();
  const lowFrom=new THREE.Vector3(99,aricaHeightAt(99,55)+0.5,55);
  const lowTarget=new THREE.Vector3(99,aricaHeightAt(99,61)+0.5,61);
  expect(colliders.rayHit(lowFrom,lowTarget)).not.toBeNull();
  fort.disposables.forEach(d=>d.dispose());
});
