import * as THREE from 'three';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Where the target will be when the shell arrives. The AI uses a single linear
 * estimate (distance / 145), which drifts badly on a crossing target at long
 * range; three fixed-point iterations converge well enough.
 */
export function computeLeadPoint(
  muzzle: THREE.Vector3,
  targetPos: THREE.Vector3,
  targetVel: THREE.Vector3,
  projectileSpeed: number,
  out: THREE.Vector3
): THREE.Vector3 {
  let t = muzzle.distanceTo(targetPos) / projectileSpeed;
  for (let i = 0; i < 3; i++) {
    out.copy(targetPos).addScaledVector(targetVel, t);
    t = Math.hypot(out.x - muzzle.x, out.z - muzzle.z) / projectileSpeed;
  }
  out.copy(targetPos).addScaledVector(targetVel, t);
  return out;
}

/**
 * How much the player is aiming at the target, in [0, 1].
 *
 * Measured in screen space: the angular distance between the reticle and the
 * lead point, relative to the target's own projected size. Outside the radius
 * the weight is 0, so the player keeps full manual control.
 */
export function computeAssistWeight(
  camera: THREE.PerspectiveCamera,
  leadPoint: THREE.Vector3,
  targetCenter: THREE.Vector3,
  targetHalfLength: number,
  scratch: THREE.Vector3
): number {
  scratch.copy(leadPoint).project(camera);
  if (scratch.z > 1 || scratch.z < -1) return 0; // behind the camera
  const d = Math.hypot(scratch.x, scratch.y);

  const dist = camera.position.distanceTo(targetCenter);
  if (dist < 1) return 0;
  const halfNdc = targetHalfLength / (dist * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  const radius = Math.max(0.16, 0.6 * halfNdc);
  return 1 - smoothstep(0.6 * radius, radius, d);
}
