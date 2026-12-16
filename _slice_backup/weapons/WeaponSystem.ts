import * as THREE from 'three'
import { GameState } from '../state/GameState'
import { Input } from '../core/Input'

/**
 * arma del jugador: viewmodel placeholder, disparo por raycast, fogonazo,
 * retroceso y recarga. Los objetivos a impactar se registran en `targets`.
 */
export class WeaponSystem {
  private camera: THREE.PerspectiveCamera
  private scene: THREE.Scene
  private gameState: GameState
  private input: Input
  private raycaster = new THREE.Raycaster()
  private viewmodel: THREE.Object3D
  private muzzleFlash: THREE.PointLight
  private flashTime = 0
  private recoil = 0
  private fireCooldown = 0
  private reloadTime = 0
  private viewmodelBaseZ = -0.55

  fireRate = 0.16 // segundos entre disparos
  reloadDuration = 1.4
  damage = 34
  range = 220

  /** Mallas raíz de soldados impactables (las registra la misión). */
  targets: THREE.Object3D[] = []

  constructor(
    camera: THREE.PerspectiveCamera,
    scene: THREE.Scene,
    gameState: GameState,
    input: Input
  ) {
    this.camera = camera
    this.scene = scene
    this.gameState = gameState
    this.input = input

    this.viewmodel = this.buildRifle()
    this.viewmodel.position.set(0.28, -0.26, this.viewmodelBaseZ)
    camera.add(this.viewmodel)

    this.muzzleFlash = new THREE.PointLight(0xffaa33, 0, 8)
    this.muzzleFlash.position.set(0.28, -0.2, -1.1)
    camera.add(this.muzzleFlash)
  }

  private buildRifle(): THREE.Object3D {
    const group = new THREE.Group()
    const wood = new THREE.MeshStandardMaterial({ color: 0x5a3a1a, roughness: 0.8 })
    const metal = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.4, metalness: 0.8 })

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.7), wood)
    stock.position.set(0, 0, 0.1)
    group.add(stock)

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.6, 8), metal)
    barrel.rotation.x = Math.PI / 2
    barrel.position.set(0, 0.02, -0.35)
    group.add(barrel)

    const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.12), metal)
    bolt.position.set(0.045, 0.03, 0.0)
    group.add(bolt)

    return group
  }

  isReloading(): boolean {
    return this.reloadTime > 0
  }

  update(dt: number): void {
    if (this.fireCooldown > 0) this.fireCooldown -= dt

    if (this.reloadTime > 0) {
      this.reloadTime -= dt
      if (this.reloadTime <= 0) this.gameState.reload()
      this.updateFlash(dt)
      this.applyRecoil()
      return
    }

    if (this.input.isKeyDown('KeyR')) {
      this.startReload()
      this.updateFlash(dt)
      this.applyRecoil()
      return
    }

    if (this.input.isFireHeld() && this.fireCooldown <= 0) {
      this.tryFire()
    }

    this.updateFlash(dt)
    this.applyRecoil()
  }

  private startReload(): void {
    if (this.gameState.ammo >= this.gameState.magSize || this.gameState.reserveAmmo <= 0) return
    this.reloadTime = this.reloadDuration
  }

  private tryFire(): void {
    if (!this.gameState.fire()) {
      this.fireCooldown = 0.25
      return
    }
    this.fireCooldown = this.fireRate
    this.flashTime = 0.05
    this.recoil = 1

    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera)
    this.raycaster.far = this.range
    const hits = this.raycaster.intersectObjects(this.targets, true)
    if (hits.length > 0) {
      const hit = hits[0]
      let obj: THREE.Object3D | null = hit.object
      while (obj && !obj.userData.isSoldier) obj = obj.parent
      if (obj && typeof obj.userData.onHit === 'function') {
        obj.userData.onHit(this.damage, hit.point)
      }
    }
  }

  private updateFlash(dt: number): void {
    if (this.flashTime > 0) {
      this.flashTime -= dt
      this.muzzleFlash.intensity = Math.max(0, this.flashTime / 0.05) * 3
    } else {
      this.muzzleFlash.intensity = 0
    }
  }

  private applyRecoil(): void {
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - 0.016 * 6)
    this.viewmodel.position.z = this.viewmodelBaseZ + this.recoil * 0.12
  }
}