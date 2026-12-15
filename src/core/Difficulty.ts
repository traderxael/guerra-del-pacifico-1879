export type Difficulty = 'easy' | 'medium' | 'hard' | 'realistic';

export interface DifficultyPreset {
  id: Difficulty;
  label: string;
  desc: string;
  /** Multiplier on damage the player receives. */
  damageTaken: number;
  /** Multiplier on damage the player deals. */
  damageDealt: number;
  /** Multiplier on enemy weapon spread. Lower = more accurate. */
  enemySpread: number;
  /** Multiplier on enemy fire interval and naval reload. Higher = slower. */
  enemyCadence: number;
  /** Starting tickets per side in the land battle. */
  tickets: number;
  /** Whether the player comes back after dying. */
  playerRespawn: boolean;
}

export const DIFFICULTIES: Record<Difficulty, DifficultyPreset> = {
  easy: {
    id: 'easy',
    label: 'Fácil',
    desc: 'Recibís menos daño, la IA dispara más lento y con más dispersión, y hay más refuerzos.',
    damageTaken: 0.6,
    damageDealt: 1.4,
    enemySpread: 1.8,
    enemyCadence: 1.5,
    tickets: 50,
    playerRespawn: true,
  },
  medium: {
    id: 'medium',
    label: 'Medio',
    desc: 'La experiencia estándar del simulador.',
    damageTaken: 1.0,
    damageDealt: 1.0,
    enemySpread: 1.0,
    enemyCadence: 1.0,
    tickets: 36,
    playerRespawn: true,
  },
  hard: {
    id: 'hard',
    label: 'Difícil',
    desc: 'Recibís más daño, la IA apunta mejor y dispara más seguido, y quedan menos refuerzos.',
    damageTaken: 1.5,
    damageDealt: 0.8,
    enemySpread: 0.55,
    enemyCadence: 0.75,
    tickets: 24,
    playerRespawn: true,
  },
  realistic: {
    id: 'realistic',
    label: 'Realista',
    desc: 'Una sola vida: si caés, perdés la batalla. Un disparo enemigo es letal y la IA apunta como en 1879.',
    damageTaken: 2.5,
    damageDealt: 1.5,
    enemySpread: 0.35,
    enemyCadence: 0.7,
    tickets: 36,
    playerRespawn: false,
  },
};

export const DIFFICULTY_ORDER: Difficulty[] = ['easy', 'medium', 'hard', 'realistic'];
