import { describe, it, expect, beforeEach } from 'vitest'
import { GameState } from './GameState'

describe('GameState', () => {
  let gs: GameState
  beforeEach(() => {
    gs = new GameState({ magSize: 6, reserveAmmo: 12, maxHealth: 100 })
  })

  it('empieza con vida llena y cargador completo', () => {
    expect(gs.health).toBe(100)
    expect(gs.ammo).toBe(6)
    expect(gs.reserveAmmo).toBe(12)
    expect(gs.isDead()).toBe(false)
  })

  it('takeDamage resta vida y marca muerto en 0', () => {
    gs.takeDamage(30)
    expect(gs.health).toBe(70)
    gs.takeDamage(70)
    expect(gs.health).toBe(0)
    expect(gs.isDead()).toBe(true)
    expect(gs.failed).toBe(true)
  })

  it('la vida no baja de 0', () => {
    gs.takeDamage(999)
    expect(gs.health).toBe(0)
  })

  it('heal no excede la vida máxima', () => {
    gs.takeDamage(50)
    gs.heal(20)
    expect(gs.health).toBe(70)
    gs.heal(100)
    expect(gs.health).toBe(100)
  })

  it('fire consume munición y falla cuando está vacío', () => {
    expect(gs.fire()).toBe(true)
    expect(gs.ammo).toBe(5)
    for (let i = 0; i < 5; i++) gs.fire()
    expect(gs.ammo).toBe(0)
    expect(gs.fire()).toBe(false)
  })

  it('reload recarga el cargador desde la reserva', () => {
    gs.fire()
    gs.fire()
    gs.fire() // ammo 3
    gs.reload()
    expect(gs.ammo).toBe(6)
    expect(gs.reserveAmmo).toBe(9)
  })

  it('reload no hace nada si está lleno o sin reserva', () => {
    expect(gs.reload()).toBe(false) // cargador lleno
    gs.ammo = 0
    gs.reserveAmmo = 0
    expect(gs.reload()).toBe(false)
  })

  it('reload solo toma lo disponible', () => {
    gs.ammo = 0
    gs.reserveAmmo = 2
    gs.reload()
    expect(gs.ammo).toBe(2)
    expect(gs.reserveAmmo).toBe(0)
  })

  it('reset restaura el estado', () => {
    gs.takeDamage(50)
    gs.fire()
    gs.reset()
    expect(gs.health).toBe(100)
    expect(gs.ammo).toBe(6)
    expect(gs.failed).toBe(false)
    expect(gs.missionComplete).toBe(false)
  })
})