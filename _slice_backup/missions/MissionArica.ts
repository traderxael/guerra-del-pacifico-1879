import * as THREE from 'three'
import { MissionBase } from './MissionBase'
import { Soldier } from '../ai/Soldier'
import { SoldierAppearance } from '../ai/SoldierModel'
import { GameState } from '../state/GameState'

export interface MissionAricaDeps {
  scene: THREE.Scene
  gameState: GameState
  heightAt: (x: number, z: number) => number
  getPlayerPos: () => THREE.Vector3
  onFireTracer: (from: THREE.Vector3, to: THREE.Vector3) => void
  registerTarget: (root: THREE.Object3D) => void
  unregisterTarget: (root: THREE.Object3D) => void
}

// Placeholder: azul oscuro para el bando chileno (uniformes reales: verificar).
const CHILEAN: SoldierAppearance = { uniformColor: 0x1a3a6b, skinColor: 0xc8a080, hatColor: 0x222233 }

const WAVES = 3
const WAVE_SIZES = [4, 5, 6]

/**
 * Batalla de Arica (7 de junio de 1880): el jugador defiende el Morro
 * repeliendo oleadas del asalto chileno. Victoria: repeler las 3 oleadas.
 * Derrota: morir el jugador.
 */
export class MissionArica extends MissionBase {
  title = 'Batalla de Arica'
  historicalDate = '7 de junio de 1880'
  location = 'Morro de Arica, Perú'
  faction = 'Ejército Perú-Boliviano (defensa)'

  briefing =
    'Arica, 7 de junio de 1880. Las fuerzas chilenas bajo el mando de Cornelio Baquedano ' +
    'asaltan la plaza de Arica, defendida por pocos hombres al mando de Francisco Bolognesi. ' +
    'Ante la rendición propuesta, Bolognesi responde: «Tengo deberes sagrados que cumplir; ' +
    'los cumpliré hasta quemar el último cartucho». La defensa del Morro es simbólica: ' +
    'la ciudad cae, pero la resistencia de Bolognesi entra a la historia como epítome del honor.'

  epilogue =
    'Tras la caída de Arica, Bolognesi muere combatiendo. Bolivia abandona la guerra ' +
    'militarmente. Chile consolida su dominio del litoral del Pacífico y continua su ' +
    'ofensiva hacia el interior del Perú.'

  private deps: MissionAricaDeps
  private soldiers: Soldier[] = []
  private wave = 0
  private waveActive = false
  private betweenWavesTimer = 0
  private morro?: THREE.Group

  constructor(deps: MissionAricaDeps) {
    super()
    this.deps = deps
    this.objectives = [{ text: '', done: false }]
  }

  start(): void {
    this.buildMorro()
    this.wave = 0
    this.waveActive = false
    this.betweenWavesTimer = 2.5
    this.refreshObjective()
  }

  private buildMorro(): void {
    const group = new THREE.Group()
    const mat = new THREE.MeshStandardMaterial({ color: 0x7a6a55, roughness: 1 })
    for (let i = 0; i < 9; i++) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(2 + Math.random() * 2, 0), mat)
      const a = Math.random() * Math.PI * 2
      const d = Math.random() * 6
      rock.position.set(Math.cos(a) * d, Math.random() * 3, Math.sin(a) * d)
      rock.scale.y = 0.7 + Math.random() * 0.5
      rock.castShadow = true
      group.add(rock)
    }
    group.position.set(0, this.deps.heightAt(0, -14), -14)
    this.deps.scene.add(group)
    this.morro = group
  }

  private beginWave(): void {
    if (this.wave >= WAVES) {
      this.deps.gameState.missionComplete = true
      this.refreshObjective()
      return
    }
    this.wave++
    const size = WAVE_SIZES[this.wave - 1]
    for (let i = 0; i < size; i++) this.spawnSoldier()
    this.waveActive = true
    this.refreshObjective()
  }

  private spawnSoldier(): void {
    const angle = Math.random() * Math.PI * 2
    const dist = 45 + Math.random() * 20
    const x = Math.cos(angle) * dist
    const z = Math.sin(angle) * dist
    const y = this.deps.heightAt(x, z)
    const soldier = new Soldier({
      position: new THREE.Vector3(x, y, z),
      appearance: CHILEAN,
      gameState: this.deps.gameState,
      heightAt: this.deps.heightAt,
      onFire: this.deps.onFireTracer,
      speed: 3 + Math.random(),
      fireInterval: 1.0 + Math.random() * 0.8,
      damage: 6 + Math.floor(Math.random() * 4),
      accuracy: 0.35,
      detectionRange: 150,
      attackRange: 24,
    })
    this.deps.scene.add(soldier.root)
    this.deps.registerTarget(soldier.root)
    this.soldiers.push(soldier)
  }

  update(dt: number): void {
    const playerPos = this.deps.getPlayerPos()
    let alive = 0
    for (const s of this.soldiers) {
      s.update(dt, playerPos)
      if (!s.isDead()) alive++
    }

    if (this.waveActive && alive === 0) {
      this.waveActive = false
      this.betweenWavesTimer = 3
    }

    if (!this.waveActive && this.wave < WAVES && !this.deps.gameState.isDead()) {
      this.betweenWavesTimer -= dt
      if (this.betweenWavesTimer <= 0) this.beginWave()
    }

    this.refreshObjective(alive)

    if (this.deps.gameState.isDead()) this.deps.gameState.failed = true
  }

  private refreshObjective(alive?: number): void {
    const remaining =
      alive ?? this.soldiers.filter((s) => !s.isDead()).length
    if (this.deps.gameState.missionComplete) {
      this.setObjective(0, true, '¡Defensa del Morro exitosa!')
    } else {
      this.setObjective(0, false, `Oleada ${this.wave}/${WAVES} — enemigos: ${remaining}`)
    }
  }

  isComplete(): boolean {
    return this.deps.gameState.missionComplete
  }

  isFailed(): boolean {
    return this.deps.gameState.isDead()
  }

  cleanup(): void {
    for (const s of this.soldiers) {
      this.deps.scene.remove(s.root)
      this.deps.unregisterTarget(s.root)
    }
    this.soldiers = []
    if (this.morro) {
      this.deps.scene.remove(this.morro)
      this.morro = undefined
    }
  }
}