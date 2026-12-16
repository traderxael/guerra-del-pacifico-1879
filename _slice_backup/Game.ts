import * as THREE from 'three'
import { World } from '../engine/World'
import { FPSController } from '../engine/FPSController'
import { Input } from './Input'
import { GameState } from '../state/GameState'
import { WeaponSystem } from '../weapons/WeaponSystem'
import { MissionBase } from '../missions/MissionBase'
import { MissionArica } from '../missions/MissionArica'
import { HUD } from '../ui/HUD'
import { Overlay } from '../ui/Overlay'

type Phase = 'menu' | 'briefing' | 'playing' | 'result'

interface Tracer {
  line: THREE.Line
  geo: THREE.BufferGeometry
  mat: THREE.LineBasicMaterial
  ttl: number
}

/**
 * Orquesta el juego: renderer, escena, fases (menú → briefing → jugando →
 * resultados), bucle, regeneración de vida y trazadoras de disparo enemigas.
 */
export class Game {
  private renderer: THREE.WebGLRenderer
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private clock = new THREE.Clock()

  private world: World
  private input: Input
  private controller: FPSController
  private gameState: GameState
  private weapon: WeaponSystem
  private hud: HUD
  private overlay: Overlay

  private phase: Phase = 'menu'
  private mission: MissionArica | null = null
  private tracers: Tracer[] = []
  private lastHealth = 100
  private timeSinceDamage = 0
  private regenDelay = 3
  private regenRate = 16

  constructor(container: HTMLElement) {
    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.renderer.setSize(window.innerWidth, window.innerHeight)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    container.appendChild(this.renderer.domElement)

    // Escena y cámara
    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(
      75,
      window.innerWidth / window.innerHeight,
      0.1,
      1000
    )
    this.scene.add(this.camera) // necesario para que el viewmodel (hijo) se renderice
    this.camera.rotation.order = 'YXZ' // antes de lookAt, para evitar reinterpretación del euler
    this.camera.position.set(12, 7, 26)
    this.camera.lookAt(0, 2, -14)

    // Sistemas
    this.world = new World(this.scene)
    this.input = new Input(this.renderer.domElement)
    this.controller = new FPSController(this.camera, this.input)
    this.gameState = new GameState({ magSize: 6, reserveAmmo: 24, maxHealth: 100 })
    this.weapon = new WeaponSystem(this.camera, this.scene, this.gameState, this.input)
    this.hud = new HUD(container)
    this.overlay = new Overlay(container, {
      onPlay: () => this.showBriefing(),
      onStart: () => this.startPlaying(),
      onRestart: () => this.startPlaying(),
      onMenu: () => this.showMenu(),
    })

    window.addEventListener('resize', this.onResize)
    this.showMenu()
  }

  start(): void {
    this.clock.start()
    this.loop()
  }

  private loop = (): void => {
    requestAnimationFrame(this.loop)
    const dt = Math.min(this.clock.getDelta(), 0.1)
    this.update(dt)
    this.renderer.render(this.scene, this.camera)
  }

  private update(dt: number): void {
    if (this.phase !== 'playing' || !this.mission) return

    this.controller.update(dt, this.world.heightAt)
    this.weapon.update(dt)
    this.mission.update(dt)
    this.updateRegen(dt)
    this.updateTracers(dt)
    this.updateHUD()

    if (this.mission.isComplete()) this.endMission(true)
    else if (this.mission.isFailed()) this.endMission(false)
  }

  // --- Fases ---

  private showMenu(): void {
    this.phase = 'menu'
    this.hud.setVisible(false)
    this.overlay.showMenu()
    if (document.pointerLockElement) document.exitPointerLock()
  }

  private showBriefing(): void {
    this.phase = 'briefing'
    this.hud.setVisible(false)
    this.mission = this.createMission()
    this.overlay.showBriefing(this.mission)
  }

  private startPlaying(): void {
    if (!this.mission) this.mission = this.createMission()
    this.overlay.hideAll()
    this.gameState.reset()
    this.weapon.targets.length = 0
    this.lastHealth = this.gameState.health
    this.timeSinceDamage = 0

    this.controller.setPosition(0, 2, this.world.heightAt)
    this.mission.start()
    this.hud.setHeader(
      this.mission.historicalDate,
      this.mission.title,
      this.mission.faction
    )
    this.hud.setVisible(true)
    this.input.requestLock()
    this.phase = 'playing'
  }

  private endMission(win: boolean): void {
    if (!this.mission) return
    this.phase = 'result'
    if (document.pointerLockElement) document.exitPointerLock()
    this.hud.setVisible(false)
    this.clearTracers()
    this.mission.cleanup()
    this.overlay.showResult(win, this.mission)
  }

  private clearTracers(): void {
    for (const t of this.tracers) {
      this.scene.remove(t.line)
      t.geo.dispose()
      t.mat.dispose()
    }
    this.tracers = []
  }

  private createMission(): MissionArica {
    return new MissionArica({
      scene: this.scene,
      gameState: this.gameState,
      heightAt: this.world.heightAt,
      getPlayerPos: () => this.controller.getPosition(),
      onFireTracer: (from, to) => this.spawnTracer(from, to),
      registerTarget: (root) => {
        this.weapon.targets.push(root)
      },
      unregisterTarget: (root) => {
        const i = this.weapon.targets.indexOf(root)
        if (i >= 0) this.weapon.targets.splice(i, 1)
      },
    })
  }

  // --- Sistemas de apoyo ---

  private updateRegen(dt: number): void {
    if (this.gameState.health < this.lastHealth) this.timeSinceDamage = 0
    else this.timeSinceDamage += dt
    this.lastHealth = this.gameState.health
    if (this.timeSinceDamage > this.regenDelay && !this.gameState.isDead()) {
      this.gameState.heal(this.regenRate * dt)
    }
  }

  private spawnTracer(from: THREE.Vector3, to: THREE.Vector3): void {
    const geo = new THREE.BufferGeometry().setFromPoints([from, to])
    const mat = new THREE.LineBasicMaterial({
      color: 0xffcc44,
      transparent: true,
      opacity: 0.9,
    })
    const line = new THREE.Line(geo, mat)
    this.scene.add(line)
    this.tracers.push({ line, geo, mat, ttl: 0.08 })
  }

  private updateTracers(dt: number): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i]
      t.ttl -= dt
      t.mat.opacity = Math.max(0, t.ttl / 0.08) * 0.9
      if (t.ttl <= 0) {
        this.scene.remove(t.line)
        t.geo.dispose()
        t.mat.dispose()
        this.tracers.splice(i, 1)
      }
    }
  }

  private updateHUD(): void {
    if (!this.mission) return
    const obj = this.mission.objectives[0]
    this.hud.update(
      this.gameState.health,
      this.gameState.maxHealth,
      this.gameState.ammo,
      this.gameState.magSize,
      this.gameState.reserveAmmo,
      obj ? obj.text : '',
      this.weapon.isReloading()
    )
  }

  private onResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(window.innerWidth, window.innerHeight)
  }
}