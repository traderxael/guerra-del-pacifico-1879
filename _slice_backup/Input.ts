/**
 * Entrada: pointer lock, teclado y ratón. Solo DOM, sin dependencias de render.
 */
export class Input {
  private keys = new Set<string>()
  private mouseDX = 0
  private mouseDY = 0
  private mouseDownNow = false
  private mouseDownPrev = false
  locked = false
  sensitivity = 0.0022
  readonly domElement: HTMLElement

  constructor(domElement: HTMLElement) {
    this.domElement = domElement

    domElement.addEventListener('click', () => {
      if (!this.locked) this.requestLock()
    })

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === domElement
    })

    document.addEventListener('mousemove', (e) => {
      if (this.locked) {
        this.mouseDX += e.movementX
        this.mouseDY += e.movementY
      }
    })

    document.addEventListener('mousedown', (e) => {
      if (e.button === 0) this.mouseDownNow = true
    })
    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseDownNow = false
    })

    document.addEventListener('keydown', (e) => {
      this.keys.add(e.code)
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault()
      }
    })
    document.addEventListener('keyup', (e) => this.keys.delete(e.code))

    domElement.addEventListener('contextmenu', (e) => e.preventDefault())
  }

  /** Solicita el pointer lock (debe llamarse desde un gesto del usuario). */
  requestLock(): void {
    if (!this.locked) this.domElement.requestPointerLock()
  }

  isKeyDown(code: string): boolean {
    return this.keys.has(code)
  }

  /** True solo en el frame en que se presionó el botón (flanco). */
  firePressed(): boolean {
    const edge = this.mouseDownNow && !this.mouseDownPrev
    this.mouseDownPrev = this.mouseDownNow
    return edge
  }

  /** True mientras el botón izquierdo está presionado. */
  isFireHeld(): boolean {
    return this.mouseDownNow
  }

  consumeMouseDelta(): { x: number; y: number } {
    const d = { x: this.mouseDX, y: this.mouseDY }
    this.mouseDX = 0
    this.mouseDY = 0
    return d
  }
}