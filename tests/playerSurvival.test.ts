import { describe, expect, it, vi } from 'vitest';
import { makePlayer, key } from './fixtures';
import { ColliderSet } from '../src/land/arica/AricaColliders';

describe('supervivencia terrestre', () => {
  it('la cámara 3P no atraviesa un muro detrás del jugador', () => {
    const {player,camera,terrain}=makePlayer();
    const boxes=new ColliderSet();boxes.addBox(0,1.5,5,0.15,0,0,3);
    terrain.rayHitsObstacle=(a,b)=>boxes.rayHit(a,b);
    player.togglePerspective();player.update(0.05,camera);
    expect(camera.position.z).toBeLessThan(1.35);
  });
  it('protege la reaparición hasta que el jugador abre fuego', () => {
    vi.spyOn(Math,'random').mockReturnValue(0.5);
    const {player}=makePlayer();
    player.respawn(player.position.clone(),0);
    player.applyDamage(58);expect(player.health).toBe(150);
    player.tryFire();player.applyDamage(58);expect(player.health).toBe(121);
  });
  it('la recuperación nunca supera la salud máxima', () => {
    const {player,camera}=makePlayer();
    player.applyDamage(10);player.update(10,camera);
    expect(player.health).toBe(150);
  });
  it('la mira 3P converge al primer soldado y no al fondo', () => {
    const {player,camera}=makePlayer();
    player.togglePerspective();
    camera.position.set(1,2,3);
    const target={id:'enemy',faction:'peru' as const,alive:true,isCrouching:false,position:player.position.clone().set(0,0,-5),takeDamage(){}};
    player.aimTargets=[target];
    camera.lookAt(0,1.2,-5);
    const direction=player.getAimDirection(),eye=player.getEyePosition();
    const t=(-5-eye.z)/direction.z;
    expect(Math.abs(eye.x+direction.x*t)).toBeLessThan(0.15);
  });
  it('descarta un blanco adquirido antes de girar fuera del cono', () => {
    vi.spyOn(Math,'random').mockReturnValue(0.5);
    const {player,shots}=makePlayer();
    player.isAiming=true;
    player.aimTarget={id:'enemy',faction:'peru',alive:true,isCrouching:false,position:player.position.clone().set(0,0,-20),takeDamage(){}};
    player.yaw=Math.PI/2;
    player.tryFire();
    expect(shots[0].dir.z).toBeCloseTo(0,6);
  });
  it('permite un segundo clic tras rechazarse la captura del ratón', () => {
    vi.spyOn(Math,'random').mockReturnValue(0.5);
    const { shots, get } = makePlayer();
    get('game-canvas').requestPointerLock = () => { throw new Error('unsupported'); };
    get('game-canvas').dispatchEvent(Object.assign(new Event('mousedown'), {button:0}));
    expect(shots).toHaveLength(0);
    get('game-canvas').dispatchEvent(Object.assign(new Event('mousedown'), {button:0}));
    expect(shots).toHaveLength(1);
  });
  it('sobrevive cinco impactos normales y cae al sexto sin recuperación', () => {
    const { player } = makePlayer();
    for (let i = 0; i < 5; i++) player.applyDamage(58);
    expect(player.health).toBe(5);
    expect(player.dead).toBe(false);
    player.applyDamage(58);
    expect(player.dead).toBe(true);
  });
  it('recupera después de tres segundos sin daño y reinicia la espera con otro impacto', () => {
    const { player, camera } = makePlayer();
    player.applyDamage(100);
    player.update(2, camera);
    expect(player.health).toBe(100);
    player.applyDamage(20);
    player.update(3, camera);
    expect(player.health).toBe(90);
    player.update(1, camera);
    expect(player.health).toBe(115);
  });
  it('un vendaje pendiente no revive un jugador muerto', () => {
    const { player, camera, win } = makePlayer();
    player.applyDamage(20);
    key(win, 'KeyH');
    player.applyDamage(1000);
    player.update(1, camera);
    expect(player.health).toBe(0);
  });
  it('el primer clic captura el ratón sin gastar el cartucho', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const { player, shots, get } = makePlayer();
    get('game-canvas').dispatchEvent(Object.assign(new Event('mousedown'), { button: 0 }));
    expect(player.ammoState).toBe('loaded');
    expect(shots).toHaveLength(0);
    get('game-canvas').dispatchEvent(Object.assign(new Event('mousedown'), { button: 0 }));
    expect(shots).toHaveLength(1);
  });
  it('soporta jump buffer/coyote time y reinicia velocidad planar al soltar o reaparecer', () => {
    const { player, camera, win } = makePlayer();
    key(win, 'KeyW', 'keydown');
    player.update(0.1, camera);
    expect(player.speedNorm).toBeGreaterThan(0);

    key(win, 'Space', 'keydown');
    key(win, 'Space', 'keyup');
    player.update(0.05, camera);
    expect(player.position.y).toBeGreaterThan(0);

    key(win, 'KeyW', 'keyup');
    for (let i = 0; i < 15; i++) player.update(0.1, camera);
    expect(player.speedNorm).toBe(0);

    key(win, 'KeyW', 'keydown');
    player.update(0.1, camera);
    expect(player.speedNorm).toBeGreaterThan(0);
    player.respawn(player.position.clone(), 0);
    expect(player.speedNorm).toBe(0);
  });
});
