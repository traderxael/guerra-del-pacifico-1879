import * as THREE from 'three'
import { Input } from '../core/Input'

/**
 * Controlador en primera persona: movimiento WASD, sprint, agacharse, salto,
 * mira con el ratón (pointer lock) y gravedad simple sobre el terreno.
 */
export class FPSController {
  readonly camera: THREE.PerspectiveCamera
  private input: Input
  private position = new THREE.Vector3(0, 0, 0) // posición de los pies
  private verticalVelocity = 0
  private yaw = 0
  private pitch = 0
  private onGround = true
  private currentEyeHeight = 1.7

  eyeHeight = 1.7
  crouchEyeHeight = 1.0
  walkSpeed = 5.5
  sprintSpeed = 9.0
  gravity = 22
  jumpSpeed = 7.5
  private bound = 190

  constructor(camera: THREE.PerspectiveCamera, input: Input) {
    this.camera = camera
    this.input = input
    camera.rotation.order = 'YXZ'
  }

  getPosition(): THREE.Vector3 {
    return this.position
  }

  setPosition(x: number, z: number, heightAt: (x: number, z: number) => number): void {
    this.position.set(x, heightAt(x, z), z)
    this.verticalVelocity = 0
    this.onGround = true
  }

  update(dt: number, heightAt: (x: number, z: number) => number): void {
    // --- Mira ---
    const delta = this.input.consumeMouseDelta()
    this.yaw -= delta.x * this.input.sensitivity
    this.pitch -= delta.y * this.input.sensitivity
    const lim = Math.PI / 2 - 0.05
    this.pitch = Math.max(-lim, Math.min(lim, this.pitch))
    this.camera.rotation.set(this.pitch, this.yaw, 0)

    // --- Movimiento horizontal ---
    const forward = (this.input.isKeyDown('KeyW') ? 1 : 0) - (this.input.isKeyDown('KeyS') ? 1 : 0)
    const strafe = (this.input.isKeyDown('KeyD') ? 1 : 0) - (this.input.isKeyDown('KeyA') ? 1 : 0)
    const sprinting = this.input.isKeyDown('ShiftLeft') || this.input.isKeyDown('ShiftRight')
    const crouching = this.input.isKeyDown('KeyC') || this.input.isKeyDown('ControlLeft')

    const targetEye = crouching ? this.crouchEyeHeight : this.eyeHeight
    this.currentEyeHeight += (targetEye - this.currentEyeHeight) * Math.min(1, dt * 12)

    let dx = 0
    let dz = 0
    if (forward !== 0 || strafe !== 0) {
      const sin = Math.sin(this.yaw)
      const cos = Math.cos(this.yaw)
      // forward = (-sin(yaw), 0, -cos(yaw)); right = (cos(yaw), 0, -sin(yaw))
      const fx = -sin
      const fz = -cos
      const rx = cos
      const rz = -sin
      dx = fx * forward + rx * strafe
      dz = fz * forward + rz * strafe
      const len = Math.hypot(dx, dz)
      if (len > 0) {
        dx /= len
        dz /= len
      }
    }

    const speed = crouching ? this.walkSpeed * 0.5 : sprinting ? this.sprintSpeed : this.walkSpeed
    this.position.x += dx * speed * dt
    this.position.z += dz * speed * dt

    // --- Vertical: salto + gravedad ---
    if (this.onGround && this.input.isKeyDown('Space')) {
      this.verticalVelocity = this.jumpSpeed
      this.onGround = false
    }
    this.verticalVelocity -= this.gravity * dt
    this.position.y += this.verticalVelocity * dt

    const groundY = heightAt(this.position.x, this.position.z)
    if (this.position.y <= groundY) {
      this.position.y = groundY
      this.verticalVelocity = 0
      this.onGround = true
    }

    // --- Límites del mapa ---
    this.position.x = Math.max(-this.bound, Math.min(this.bound, this.position.x))
    this.position.z = Math.max(-this.bound, Math.min(this.bound, this.position.z))

    // --- Aplicar a la cámara ---
    this.camera.position.set(this.position.x, this.position.y + this.currentEyeHeight, this.position.z)
  }
}