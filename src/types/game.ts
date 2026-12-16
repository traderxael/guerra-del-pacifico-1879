export type BattleId = 'iquique' | 'angamos' | 'arica';
export type Faction = 'chile' | 'peru';
export type GameState =
  | 'loading'
  | 'menu'
  | 'dossier'
  | 'gallery'
  | 'cutscene'
  | 'playing'
  | 'ready'
  | 'paused'
  | 'victory'
  | 'defeat';

export type SquadOrder = 'follow' | 'advance' | 'hold' | 'charge';
export type CameraPerspective = '1p' | '3p';
export type QualityPreset = 'low' | 'medium' | 'high';

export interface MinimapShip {
  name: string;
  faction: Faction;
  x: number;
  z: number;
  headingDeg: number;
  isPlayer: boolean;
  sunk: boolean;
}

export interface MinimapSoldier {
  x: number;
  z: number;
  faction: Faction;
  isPlayerSquad: boolean;
}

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
  battle: 'iquique' | 'angamos';
  playerShip: ShipDamageState;
  enemyShip: ShipDamageState;
  allShips: MinimapShip[];
  distanceMeters: number;
  bearingDeg: number;
  ramReady: boolean;
  boardingReady: boolean;
  canDamageControl: boolean;
  cameraMode: 'tactical' | 'bridge';
  statusBanner: string;
  eventFeed: string[];
  minimapVisible: boolean;
}

export interface FortSectorState {
  id: 'ciudadela' | 'este' | 'morro';
  name: string;
  owner: Faction;
  captureProgress: number; // 0 (peru) .. 1 (chile)
  bearingDeg: number;
  distanceMeters: number;
  x: number;
  z: number;
  screenX: number;
  screenY: number;
  onScreen: boolean;
  offAngleDeg: number;
}

export interface LandHudState {
  faction: Faction;
  health: number;
  maxHealth: number;
  recoveryDelay: number;
  protectionRemaining: number;
  respawnRemaining: number;
  hitFeedback: '' | 'hit' | 'kill';
  damageBearing: number | null;
  objectiveText: string;
  objectiveId: FortSectorState['id'];
  objectiveDistance: number;
  captureStatus: string;
  aimAssistEnabled: boolean;
  aimTargetVisible: boolean;
  stamina: number;       // 0..100
  ammoState: 'loaded' | 'empty' | 'reloading' | 'jammed';
  reloadProgress: number;
  bandages: number;
  weaponName: string;
  perspective: CameraPerspective;
  isAiming: boolean;
  isCrouching: boolean;
  isSprinting: boolean;
  speedNorm: number;
  squadOrder: SquadOrder;
  squadAlive: number;
  allyTickets: number;
  enemyTickets: number;
  headingDeg: number;
  playerX: number;
  playerZ: number;
  forts: FortSectorState[];
  soldiers: MinimapSoldier[];
  polvorines: { x: number; z: number; detonated: boolean }[];
  interactPrompt: string;
  suppression: number; // 0..1
  eventFeed: string[];
  minimapVisible: boolean;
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
