import { ensureStyles } from './styles'
import { MissionBase } from '../missions/MissionBase'

export interface OverlayCallbacks {
  onPlay: () => void
  onStart: () => void
  onRestart: () => void
  onMenu: () => void
}

/**
 * Pantallas superpuestas: menú principal, briefing histórico y resultados.
 */
export class Overlay {
  private menu: HTMLElement
  private briefing: HTMLElement
  private result: HTMLElement

  constructor(container: HTMLElement, cb: OverlayCallbacks) {
    ensureStyles()

    this.menu = document.createElement('div')
    this.menu.className = 'overlay-screen'
    this.menu.innerHTML = `
      <div class="overlay-title">GUERRA DEL PACÍFICO</div>
      <div class="overlay-subtitle">1879 – 1884 · Chile vs. Perú y Bolivia</div>
      <button class="overlay-btn" data-action="play">Jugar campaña</button>
      <div class="overlay-hint">Ratón + WASD · Clic para apuntar y disparar · R recargar · Shift correr · Espacio saltar</div>
    `

    this.briefing = document.createElement('div')
    this.briefing.className = 'overlay-screen hidden'

    this.result = document.createElement('div')
    this.result.className = 'overlay-screen hidden'

    container.appendChild(this.menu)
    container.appendChild(this.briefing)
    container.appendChild(this.result)

    this.menu.addEventListener('click', (e) => {
      const t = e.target as HTMLElement
      if (t.dataset.action === 'play') cb.onPlay()
    })
    this.briefing.addEventListener('click', (e) => {
      const t = e.target as HTMLElement
      if (t.dataset.action === 'start') cb.onStart()
    })
    this.result.addEventListener('click', (e) => {
      const t = e.target as HTMLElement
      if (t.dataset.action === 'restart') cb.onRestart()
      if (t.dataset.action === 'menu') cb.onMenu()
    })
  }

  showMenu(): void {
    this.briefing.classList.add('hidden')
    this.result.classList.add('hidden')
    this.menu.classList.remove('hidden')
  }

  showBriefing(mission: MissionBase): void {
    this.menu.classList.add('hidden')
    this.result.classList.add('hidden')
    this.briefing.innerHTML = `
      <div class="overlay-title">${mission.title}</div>
      <div class="overlay-briefing">
        <div class="brief-meta">${mission.historicalDate} · ${mission.location} · ${mission.faction}</div>
        ${mission.briefing}
      </div>
      <button class="overlay-btn" data-action="start">Iniciar misión</button>
    `
    this.briefing.classList.remove('hidden')
  }

  showResult(win: boolean, mission: MissionBase): void {
    this.menu.classList.add('hidden')
    this.briefing.classList.add('hidden')
    this.result.innerHTML = `
      <div class="overlay-result-title ${win ? 'overlay-result-win' : 'overlay-result-lose'}">
        ${win ? 'VICTORIA' : 'DERROTA'}
      </div>
      <div class="overlay-subtitle">${mission.title} · ${mission.historicalDate}</div>
      <div class="overlay-epilogue">${mission.epilogue}</div>
      <button class="overlay-btn" data-action="restart">Reintentar</button>
      <button class="overlay-btn secondary" data-action="menu">Menú principal</button>
    `
    this.result.classList.remove('hidden')
  }

  hideAll(): void {
    this.menu.classList.add('hidden')
    this.briefing.classList.add('hidden')
    this.result.classList.add('hidden')
  }
}