/**
 * Estado puro del jugador (lógica testeable, sin dependencias de render).
 * Lo consumen WeaponSystem, la IA y el HUD.
 */
export interface GameStateOptions {
  magSize?: number
  reserveAmmo?: number
  maxHealth?: number
}

export class GameState {
  health: number
  readonly maxHealth: number
  ammo: number
  readonly magSize: number
  reserveAmmo: number
  missionComplete = false
  failed = false
  private readonly initialReserve: number

  constructor(opts: GameStateOptions = {}) {
    this.maxHealth = opts.maxHealth ?? 100
    this.health = this.maxHealth
    this.magSize = opts.magSize ?? 6
    this.ammo = this.magSize
    this.reserveAmmo = opts.reserveAmmo ?? 24
    this.initialReserve = this.reserveAmmo
  }

  takeDamage(amount: number): void {
    if (this.failed) return
    this.health = Math.max(0, this.health - amount)
    if (this.health <= 0) this.failed = true
  }

  heal(amount: number): void {
    this.health = Math.min(this.maxHealth, this.health + amount)
  }

  /** Dispara un round. Devuelve false si el cargador está vacío. */
  fire(): boolean {
    if (this.ammo <= 0) return false
    this.ammo -= 1
    return true
  }

  /** Recarga desde la reserva. False si ya está lleno o no hay reserva. */
  reload(): boolean {
    if (this.ammo >= this.magSize || this.reserveAmmo <= 0) return false
    const needed = this.magSize - this.ammo
    const taken = Math.min(needed, this.reserveAmmo)
    this.ammo += taken
    this.reserveAmmo -= taken
    return true
  }

  isDead(): boolean {
    return this.health <= 0
  }

  reset(): void {
    this.health = this.maxHealth
    this.ammo = this.magSize
    this.reserveAmmo = this.initialReserve
    this.missionComplete = false
    this.failed = false
  }
}