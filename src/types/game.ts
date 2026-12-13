export type BattleId = 'iquique' | 'arica';
export type Faction = 'chile' | 'peru';
export type GameState =
  | 'loading'
  | 'menu'
  | 'dossier'
  | 'cutscene'
  | 'playing'
  | 'paused'
  | 'victory'
  | 'defeat';

export type SquadOrder = 'follow' | 'advance' | 'hold' | 'charge';
export type CameraPerspective = '1p' | '3p';
export type QualityPreset = 'low' | 'medium' | 'high';

export interface ShipDamageState {
  name: string;
  faction: Faction;
  hull: number;       // 0..100
  flooding: number;   // 0..100
  boilers: number;    // 0..100
  rudder: number;     // 0..100
  fire: number;       // 0..100
  crew: number;       // 0..100
  speedKnots: number;
  telegraph: number;  // -1..3
  rudderDeg: number;  // -35..+35
  headingDeg: number;
  reloadMain: number; // 0..1 (1 = ready)
  reloadAlt: number;  // 0..1
  damageControlCooldown: number;
}

export interface NavalHudState {
  playerShip: ShipDamageState;
  enemyShip: ShipDamageState;
  distanceMeters: number;
  bearingDeg: number;
  ramReady: boolean;
  boardingReady: boolean;
  canDamageControl: boolean;
  cameraMode: 'tactical' | 'bridge';
  statusBanner: string;
}

export interface FortSectorState {
  id: 'ciudadela' | 'este' | 'morro';
  name: string;
  owner: Faction;
  captureProgress: number; // 0 (peru) .. 1 (chile)
  bearingDeg: number;
  distanceMeters: number;
}

export interface LandHudState {
  faction: Faction;
  health: number;        // 0..100
  stamina: number;       // 0..100
  ammoState: 'loaded' | 'empty' | 'reloading';
  reloadProgress: number;
  bandages: number;
  weaponName: string;
  perspective: CameraPerspective;
  isAiming: boolean;
  isCrouching: boolean;
  squadOrder: SquadOrder;
  squadAlive: number;
  allyTickets: number;
  enemyTickets: number;
  headingDeg: number;
  forts: FortSectorState[];
  interactPrompt: string;
  suppression: number; // 0..1
}

export interface BattleStats {
  battle: BattleId;
  faction: Faction;
  victory: boolean;
  durationSec: number;
  shotsFired: number;
  hitsLanded: number;
  enemiesDefeated: number;
  objectivesText: string;
  historicalOutcome: string;
}

export interface SubtitleCue {
  startSec: number;
  endSec: number;
  speaker: string;
  text: string;
}

export interface HistoricalDossier {
  battle: BattleId;
  faction: Faction;
  title: string;
  datePlace: string;
  commander: string;
  unitOrShip: string;
  enemyCommander: string;
  enemyUnit: string;
  summary: string;
  objectives: string[];
  controls: { key: string; action: string }[];
  weaponSpecs: string;
}
