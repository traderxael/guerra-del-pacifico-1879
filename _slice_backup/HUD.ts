import { ensureStyles } from './styles'

/**
 * HUD en primera persona: vida, munición, objetivo y cabecera histórica
 * (fecha, título de la misión, bando). Se superpone al canvas.
 */
export class HUD {
  private root: HTMLElement
  private titleEl: HTMLElement
  private dateEl: HTMLElement
  private factionEl: HTMLElement
  private objectiveEl: HTMLElement
  private healthFill: HTMLElement
  private healthText: HTMLElement
  private ammoEl: HTMLElement
  private reloadEl: HTMLElement

  constructor(container: HTMLElement) {
    ensureStyles()
    this.root = document.createElement('div')
    this.root.id = 'hud'
    this.root.innerHTML = `
      <div id="hud-header">
        <div class="hud-date"></div>
        <div class="hud-title"></div>
        <div class="hud-faction"></div>
      </div>
      <div id="hud-objective"></div>
      <div id="hud-crosshair"></div>
      <div id="hud-reload"></div>
      <div id="hud-bottom">
        <div id="hud-health">
          <div id="hud-health-bar"><div id="hud-health-fill"></div></div>
          <div id="hud-health-text"></div>
        </div>
        <div id="hud-ammo"></div>
      </div>
    `
    container.appendChild(this.root)

    this.dateEl = this.root.querySelector('.hud-date')!
    this.titleEl = this.root.querySelector('.hud-title')!
    this.factionEl = this.root.querySelector('.hud-faction')!
    this.objectiveEl = this.root.querySelector('#hud-objective')!
    this.healthFill = this.root.querySelector('#hud-health-fill')!
    this.healthText = this.root.querySelector('#hud-health-text')!
    this.ammoEl = this.root.querySelector('#hud-ammo')!
    this.reloadEl = this.root.querySelector('#hud-reload')!

    this.setVisible(false)
  }

  setHeader(date: string, title: string, faction: string): void {
    this.dateEl.textContent = date
    this.titleEl.textContent = title
    this.factionEl.textContent = faction
  }

  update(
    health: number,
    maxHealth: number,
    ammo: number,
    magSize: number,
    reserve: number,
    objectiveText: string,
    reloading: boolean
  ): void {
    const pct = Math.max(0, Math.min(100, (health / maxHealth) * 100))
    this.healthFill.style.width = `${pct}%`
    this.healthText.textContent = `Vida ${Math.ceil(health)}`
    this.ammoEl.innerHTML = `${ammo} <span class="reserve">/ ${reserve}</span>`
    this.objectiveEl.textContent = objectiveText
    this.reloadEl.textContent = reloading ? 'RECARGANDO…' : ammo === 0 ? 'PULSA R PARA RECARGAR' : ''
  }

  setVisible(v: boolean): void {
    this.root.style.display = v ? 'block' : 'none'
  }
}