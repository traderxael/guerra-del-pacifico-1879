import { describe, it, expect, vi } from 'vitest';
import { CinematicDirector } from '../src/cinematics/CinematicDirector';
import * as THREE from 'three';
import { key, makePlayer, setupDom, assetStub, vfxStub } from './fixtures';
import { ShipController, ESMERALDA_CFG } from '../src/naval/ShipController';

describe('entrada y cinematica', () => {
  it('ignora repeticiones de movimiento tras reanudar sin una pulsación nueva', () => {
    const {player,camera,win,doc}=makePlayer();
    doc.body.dataset.gameState='paused'; key(win,'KeyW');
    doc.body.dataset.gameState='playing';
    win.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyW',repeat:true}));
    player.update(0.1,camera);
    expect(player.position.z).toBe(0);
  });
  it('el epílogo conserva el hundimiento visual sin consumir salud', () => {
    const ship=new ShipController(ESMERALDA_CFG,assetStub as never,new THREE.Vector3(),0);
    ship.sunk=true;
    ship.update(1,0,vfxStub as never,undefined,false);
    expect(ship.sinkProgress).toBeGreaterThan(0);
    expect(ship.state.hull).toBe(100);
  });
  it('la presentación naval no consume casco ni temporizadores tácticos', () => {
    const ship = new ShipController(ESMERALDA_CFG, assetStub as never, new THREE.Vector3(), 0);
    ship.state.fire = 80;
    ship.state.damageControlCooldown = 10;
    ship.update(1, 0, vfxStub as never, undefined, false);
    expect(ship.state.hull).toBe(100);
    expect(ship.state.damageControlCooldown).toBe(10);
  });
  it('no cambia munición u orden en pausa ni deja teclas de menú encoladas', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const { player, shots, win, doc, camera } = makePlayer();
    doc.body.dataset.gameState = 'paused';
    key(win, 'KeyR'); key(win, 'Digit4'); key(win, 'KeyW');
    player.tryFire();
    expect(shots).toHaveLength(0);
    expect(player.squadOrder).toBe('advance');
    doc.body.dataset.gameState = 'playing';
    player.update(0.1, camera);
    expect(player.position.z).toBe(0);
  });
  it('saltar ejecuta eventos de estado pero omite efectos pendientes', () => {
    const { get } = setupDom('cutscene');
    const director = new CinematicDirector(() => {});
    let flashes = 0; let flag = false; let done = false;
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(), new THREE.Vector3(1, 2, 3)]);
    director.play({ id: 'test', dateLabel: '', locationLabel: '', subtitles: [], shots: [{ durationSec: 4, posCurve: curve, lookCurve: curve }],
      events: [{ atSec: 2, action: () => flashes++, skipPolicy: 'omit' }, { atSec: 3, action: () => { flag = true; } }],
      onComplete: () => { done = true; } });
    expect(get('hud-root').classList.contains('hidden')).toBe(true);
    director.skip();
    expect(flashes).toBe(0); expect(flag).toBe(true); expect(done).toBe(true);
    director.dispose();
  });
});
