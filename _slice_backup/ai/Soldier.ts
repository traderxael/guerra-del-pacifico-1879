import * as THREE from 'three'
import { buildSoldierModel, SoldierAppearance } from './SoldierModel'
import { GameState } from '../state/GameState'

export type SoldierState = 'idle' | 'chase' | 'attack' | 'dead'

export interface SoldierConfig {
  position: THREE.Vector3
  appearance: SoldierAppearance
  gameState: GameState // estado del jugador (los soldados le hacen daño)
  heightAt: (x: number, z: number) => number
  onFire?: (from: THREE.Vector3, to: THREE.Vector3) => void
  speed?: number
  attackRange?: number
  detectionRange?: number
  fireInterval?: number
  damage?: number
  accuracy?: number
  health?: number
}

/**
 * Soldado con máquina de estados simple: idle → chase → attack → dead.
 * Persigue al jugador, dispara a distancia y muere al recibir daño.
 */
export class Soldier {
  readonly root: THREE.Group
  state: SoldierState = 'idle'
  health: number
  private cfg: SoldierConfig
  private fireTimer = 0
  private deadTime = 0
  private strafeDir = 1
  private strafeTimer = 0

  constructor(cfg: SoldierConfig) {
    this.cfg = cfg
    this.health = cfg.health ?? 100
    this.root = buildSoldierModel(cfg.appearance)
    this.root.position.copy(cfg.position)
    this.root.userData.isSoldier = true
    this.root.userData.soldier = this
    this.root.userData.onHit = (dmg: number) => this.takeDamage(dmg)
  }

  isDead(): boolean {
    return this.state === 'dead'
  }

  takeDamage(dmg: number): void {
    if (this.state === 'dead') return
    this.health -= dmg
    if (this.health <= 0) {
      this.health = 0
      this.state = 'dead'
      this.deadTime = 0
    } else if (this.state === 'idle') {
      this.state = 'chase' // herido: se alerta
    }
  }

  update(dt: number, playerPos: THREE.Vector3): void {
    if (this.state === 'dead') {
      this.deadTime += dt
      const tilt = Math.min(1, this.deadTime * 3)
      this.root.rotation.x = -tilt * (Math.PI / 2)
      this.root.position.y =
        this.cfg.heightAt(this.root.position.x, this.root.position.z) + tilt * 0.2
      return
    }

    const pos = this.root.position
    const toPlayer = new THREE.Vector3().subVectors(playerPos, pos)
    toPlayer.y = 0
    const dist = toPlayer.length()

    const detection = this.cfg.detectionRange ?? 150
    const attackRange = this.cfg.attackRange ?? 24
    const speed = this.cfg.speed ?? 3.2

    if (this.state === 'idle' && dist < detection) this.state = 'chase'
    if (this.state === 'chase' && dist <= attackRange) this.state = 'attack'
    if (this.state === 'attack' && dist > attackRange * 1.4) this.state = 'chase'

    if (this.state === 'chase') {
      const dir = toPlayer.clone().normalize()
      pos.x += dir.x * speed * dt
      pos.z += dir.z * speed * dt
      this.faceTowards(dir)
    } else if (this.state === 'attack') {
      const dir = toPlayer.clone().normalize()
      this.faceTowards(dir)
      // Pequeño desplazamiento lateral para no quedar quieto
      this.strafeTimer -= dt
      if (this.strafeTimer <= 0) {
        this.strafeDir *= -1
        this.strafeTimer = 1 + Math.random() * 1.5
      }
      const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(this.strafeDir)
      pos.x += side.x * speed * 0.4 * dt
      pos.z += side.z * speed * 0.4 * dt

      this.fireTimer -= dt
      if (this.fireTimer <= 0) {
        this.fireTimer = this.cfg.fireInterval ?? 1.2
        this.shootAtPlayer(playerPos)
      }
    }

    pos.y = this.cfg.heightAt(pos.x, pos.z)
  }

  private faceTowards(dir: THREE.Vector3): void {
    // El modelo apunta a -Z por defecto; giramos para alinear -Z con `dir`.
    this.root.rotation.y = Math.atan2(-dir.x, -dir.z)
  }

  private shootAtPlayer(playerPos: THREE.Vector3): void {
    const from = this.root.position.clone()
    from.y += 1.4
    const hit = Math.random() < (this.cfg.accuracy ?? 0.4)
    const to = playerPos.clone()
    if (hit) {
      to.y += 1.0
    } else {
      to.x += (Math.random() - 0.5) * 5
      to.y += Math.random() * 2.5
      to.z += (Math.random() - 0.5) * 5
    }
    this.cfg.onFire?.(from, to)
    if (hit) this.cfg.gameState.takeDamage(this.cfg.damage ?? 7)
  }
}