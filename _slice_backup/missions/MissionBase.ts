/**
 * Base de misión: objetivos, ciclo de vida y condiciones victoria/derrota.
 */
export interface Objective {
  text: string
  done: boolean
}

export abstract class MissionBase {
  objectives: Objective[] = []
  abstract title: string
  abstract historicalDate: string
  abstract location: string
  abstract faction: string
  /** Texto histórico del briefing (contexto real). */
  abstract briefing: string
  /** Resultado histórico mostrado al terminar. */
  abstract epilogue: string

  abstract start(): void
  abstract update(dt: number): void
  abstract isComplete(): boolean
  abstract isFailed(): boolean
  /** Libera entidades de la escena (llamar al salir). */
  abstract cleanup(): void

  protected setObjective(index: number, done: boolean, text?: string): void {
    const o = this.objectives[index]
    if (!o) return
    o.done = done
    if (text !== undefined) o.text = text
  }
}