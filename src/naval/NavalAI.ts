import * as THREE from 'three';
import { AudioEngine } from '../core/AudioEngine';
import { VfxSystem } from '../core/VfxSystem';
import { NavalBallistics } from './NavalBallistics';
import { ShipController } from './ShipController';

export class NavalAI {
  private decisionTimer = 0;
  private ramMode = false;

  public update(
    dt: number,
    aiShip: ShipController,
    targetShip: ShipController,
    ballistics: NavalBallistics,
    vfx: VfxSystem,
    audio: AudioEngine,
    listenerPos: THREE.Vector3
  ): void {
    if (aiShip.sunk || targetShip.sunk) return;

    this.decisionTimer += dt;
    const toTarget = targetShip.root.position.clone().sub(aiShip.root.position);
    const dist = toTarget.length();
    const dirToTarget = toTarget.clone().setY(0).normalize();
    const fwd = aiShip.getForward();
    const right = aiShip.getRight();

    const forwardDot = fwd.dot(dirToTarget);
    const rightDot = right.dot(dirToTarget);

    if (aiShip.cfg.id === 'huascar') {
      if (this.decisionTimer > 12) {
        this.decisionTimer = 0;
        this.ramMode = dist > 75 && dist < 340 && aiShip.ramCooldown <= 0;
      }

      if (this.ramMode && aiShip.ramCooldown <= 0) {
        aiShip.setTelegraph(3);
        const steer = THREE.MathUtils.clamp(rightDot * 45, -35, 35);
        aiShip.state.rudderDeg = THREE.MathUtils.lerp(aiShip.state.rudderDeg, steer, dt * 1.5);
      } else {
        aiShip.setTelegraph(dist > 260 ? 3 : 2);
        const desiredAngle = dist < 130 ? -0.45 : 0.05;
        const steerErr = (rightDot >= 0 ? 1 : -1) * (Math.abs(forwardDot) - desiredAngle);
        aiShip.state.rudderDeg = THREE.MathUtils.lerp(aiShip.state.rudderDeg, THREE.MathUtils.clamp(steerErr * 28, -28, 28), dt * 1.2);
      }

      const leadPos = targetShip.root.position.clone().addScaledVector(targetShip.velocity, dist / 145);
      aiShip.aimTurretAtWorldPoint(leadPos);

      if (aiShip.state.reloadMain >= 1 && dist < 640) {
        const salvo = aiShip.fireMainBattery(leadPos, vfx, audio);
        if (salvo.length > 0) {
          audio.playCannonBoom('heavy300', aiShip.root.position.distanceTo(listenerPos));
          ballistics.spawnSalvo(salvo, false);
        }
      }
      if (aiShip.state.reloadAlt >= 1 && dist < 420) {
        const salvo = aiShip.fireSecondaryGuns(leadPos, vfx, audio);
        if (salvo.length > 0) ballistics.spawnSalvo(salvo, false);
      }
    } else if (aiShip.cfg.modelKey === 'cochrane') {
      // Cochrane / Blanco Encalada AI: close range with fast ironclad speed and deliver 250-lb broadsides
      aiShip.setTelegraph(dist > 190 ? 3 : 2);
      if (dist > 210) {
        const chaseSteer = THREE.MathUtils.clamp(rightDot * 40, -34, 34);
        aiShip.state.rudderDeg = THREE.MathUtils.lerp(aiShip.state.rudderDeg, chaseSteer, dt * 1.4);
      } else {
        // Broadside orbit at ~160 m
        const steer = THREE.MathUtils.clamp(forwardDot * (rightDot >= 0 ? -36 : 36), -32, 32);
        aiShip.state.rudderDeg = THREE.MathUtils.lerp(aiShip.state.rudderDeg, steer, dt * 1.3);
      }

      const leadPos = targetShip.root.position.clone().addScaledVector(targetShip.velocity, dist / 146);
      if (aiShip.state.reloadMain >= 1 && Math.abs(rightDot) > 0.45 && dist < 620) {
        const salvo = aiShip.fireMainBattery(leadPos, vfx, audio);
        if (salvo.length > 0) {
          audio.playCannonBoom('heavy300', aiShip.root.position.distanceTo(listenerPos));
          ballistics.spawnSalvo(salvo, false);
        }
      }
      if (aiShip.state.reloadAlt >= 1 && dist < 440) {
        const salvo = aiShip.fireSecondaryGuns(leadPos, vfx, audio);
        if (salvo.length > 0) ballistics.spawnSalvo(salvo, false);
      }
    } else {
      // Esmeralda AI: evade Huáscar's bow ram and present full broadsides
      const enemyFwd = targetShip.getForward();
      const enemyAimingAtUs = enemyFwd.dot(dirToTarget.clone().negate()) > 0.78 && dist < 210;

      aiShip.setTelegraph(2);
      if (enemyAimingAtUs) {
        const evadeSign = rightDot >= 0 ? -1 : 1;
        aiShip.state.rudderDeg = THREE.MathUtils.lerp(aiShip.state.rudderDeg, evadeSign * 34, dt * 1.8);
      } else {
        const steer = THREE.MathUtils.clamp(forwardDot * (rightDot >= 0 ? -35 : 35), -30, 30);
        aiShip.state.rudderDeg = THREE.MathUtils.lerp(aiShip.state.rudderDeg, steer, dt * 1.1);
      }

      const leadPos = targetShip.root.position.clone().addScaledVector(targetShip.velocity, dist / 130);
      if (aiShip.state.reloadMain >= 1 && Math.abs(rightDot) > 0.52 && dist < 540) {
        const salvo = aiShip.fireMainBattery(leadPos, vfx, audio);
        if (salvo.length > 0) {
          audio.playCannonBoom('medium', aiShip.root.position.distanceTo(listenerPos));
          ballistics.spawnSalvo(salvo, false);
        }
      }
    }

    if ((aiShip.state.fire > 35 || aiShip.state.flooding > 45) && aiShip.state.damageControlCooldown <= 0) {
      aiShip.triggerDamageControl();
    }
  }
}
