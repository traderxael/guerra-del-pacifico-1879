export const GAMEPLAY_BALANCE = {
  maxHealth: 150,
  incomingDamage: 0.5,
  healDelay: 3,
  healRate: 25,
  bandageDuration: 1.5,
  bandageHealing: 60,
  spawnProtection: 2,
  initialProtection: 8,
  assistRange: 80,
  assistCone: 4 * Math.PI / 180,
  assistCorrection: 2 * Math.PI / 180,
} as const;

const ASSIST_KEY = 'gp_aim_assist_v1';

export function loadAimAssistEnabled(): boolean {
  try { return window.localStorage.getItem(ASSIST_KEY) !== 'false'; }
  catch { return true; }
}

export function saveAimAssistEnabled(enabled: boolean): boolean {
  try { window.localStorage.setItem(ASSIST_KEY, String(enabled)); return true; }
  catch { return false; }
}
