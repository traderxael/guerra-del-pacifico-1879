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
      // Huáscar alternates between circling fire & deliberate ramming runs (like Grau)
      if (this.decisionTimer > 12) {
        this.decisionTimer = 0;
        this.ramMode = dist > 75 && dist < 340 && aiShip.ramCooldown <= 0;
      }

      if (this.ramMode && aiShip.ramCooldown <= 0) {
        aiShip.setTelegraph(3);
        const steer = THREE.MathUtils.clamp(rightDot * 45, -35, 35);
        aiShip.state.rudderDeg = THREE.MathUtils.lerp(aiShip.state.rudderDeg, steer, dt * 1.5);
      } else {
        // Broadside orbit at ~170m
        aiShip.setTelegraph(dist > 260 ? 3 : 2);
        const desiredAngle = dist < 130 ? -0.45 : 0.05;
        const steerErr = (rightDot >= 0 ? 1 : -1) * (Math.abs(forwardDot) - desiredAngle);
        aiShip.state.rudderDeg = THREE.MathUtils.lerp(aiShip.state.rudderDeg, THREE.MathUtils.clamp(steerErr * 28, -28, 28), dt * 1.2);
      }

      // Lead target slightly with Coles turret
      const leadPos = targetShip.root.position.clone().addScaledVector(targetShip.velocity, dist / 145);
      aiShip.aimTurretAtWorldPoint(leadPos);

      if (aiShip.state.reloadMain >= 1 && dist < 620) {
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
    } else {
      // Esmeralda AI: evade Huáscar's bow ram and present full broadsides
      const enemyFwd = targetShip.getForward();
      const enemyAimingAtUs = enemyFwd.dot(dirToTarget.clone().negate()) > 0.78 && dist < 210;

      aiShip.setTelegraph(2);
      if (enemyAimingAtUs) {
        // Turn sharply perpendicular to evade ram
        const evadeSign = rightDot >= 0 ? -1 : 1;
        aiShip.state.rudderDeg = THREE.MathUtils.lerp(aiShip.state.rudderDeg, evadeSign * 34, dt * 1.8);
      } else {
        // Keep broadside perpendicular to Huáscar (forwardDot ~ 0)
        const steer = THREE.MathUtils.clamp(forwardDot * (rightDot >= 0 ? -35 : 35), -30, 30);
        aiShip.state.rudderDeg = THREE.MathUtils.lerp(aiShip.state.rudderDeg, steer, dt * 1.1);
      }

      const leadPos = targetShip.root.position.clone().addScaledVector(targetShip.velocity, dist / 130);
      // Fire broadside only when enemy is reasonably abeam (|rightDot| > 0.52)
      if (aiShip.state.reloadMain >= 1 && Math.abs(rightDot) > 0.52 && dist < 540) {
        const salvo = aiShip.fireMainBattery(leadPos, vfx, audio);
        if (salvo.length > 0) {
          audio.playCannonBoom('medium', aiShip.root.position.distanceTo(listenerPos));
          ballistics.spawnSalvo(salvo, false);
        }
      }
    }

    // AI emergency damage control when burning or heavily flooded
    if ((aiShip.state.fire > 35 || aiShip.state.flooding > 45) && aiShip.state.damageControlCooldown <= 0) {
      aiShip.triggerDamageControl();
    }
  }
}
