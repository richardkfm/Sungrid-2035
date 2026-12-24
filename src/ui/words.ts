// Words and keys the interface uses.
import { rules } from '../data/index.ts';
import type { AlertKind } from '../sim/world.ts';

/** In the order of the build panel. The Headquarters cannot be built and pipelines are laid from their outpost. */
export const BUILD_ORDER = ['solarField', 'batteryHall', 'salvageYard', 'barracks', 'vehicleWorks', 'dronePad', 'gunTurret', 'laser', 'switchyard', 'fuelOutpost', 'gasPlant', 'hydrogenPlant'];
export const TRAIN_ORDER = ['rifle', 'missile', 'engineer', 'buggy', 'carrier', 'tank', 'hauler', 'drone'];
/** Position in the panel decides the key. Leaves out the letters with a fixed meaning, and Y and Z, which trade places between keyboards. */
export const PANEL_KEYS = ['q', 'w', 'e', 'r', 't', 'u', 'i', 'o', 'p', 'd', 'f', 'c'];

export const TRAINERS: Record<string, string> = Object.fromEntries(
  TRAIN_ORDER.map((unit) => [unit, Object.keys(rules.buildings).find((b) => rules.buildings[b]!.trains?.includes(unit))!]),
);

export const nameOf = (type: string): string => rules.buildings[type]?.name ?? rules.units[type]?.name ?? type;

export function alertText(alert: AlertKind, type: string | undefined): string {
  const name = type ? nameOf(type) : '';
  switch (alert) {
    case 'baseAttack': return `${name} under attack`;
    case 'unitAttack': return 'Our units are under fire';
    case 'haulerAttack': return 'Hauler under attack';
    case 'buildingLost': return `${name} destroyed`;
    case 'buildingDone': return `${name} ready`;
    case 'shortage': return 'Power shortage: buildings are being switched off';
    case 'blackout': return 'Blackout in part of the base';
    case 'cloudsComing': return 'Clouds in 45 seconds. Solar output will drop';
    case 'cloudsGone': return 'The sky is clearing';
    case 'noFuel': return 'A Gas Plant has no fuel';
    case 'lockdownStart': return 'Grid Lockdown running. Keep the halls charged for 90 seconds';
    case 'lockdownStop': return 'Grid Lockdown interrupted';
    case 'enemyLockdown': return 'The enemy starts a Grid Lockdown. Destroy a Battery Hall within 90 seconds';
    case 'enemyLockdownStop': return 'The enemy Lockdown is broken';
    case 'unitLimit': return `Unit limit of ${rules.match.unitLimit} reached`;
    case 'unitReady': return `${name} ready`;
  }
}

export const ALERT_TONE: Partial<Record<AlertKind, 'bad' | 'good'>> = {
  baseAttack: 'bad', unitAttack: 'bad', haulerAttack: 'bad', buildingLost: 'bad', shortage: 'bad', blackout: 'bad', noFuel: 'bad',
  enemyLockdown: 'bad', lockdownStop: 'bad', buildingDone: 'good', cloudsGone: 'good', lockdownStart: 'good', enemyLockdownStop: 'good', unitReady: 'good',
};

export const megawatts = (kw: number): string => `${Math.round(kw / 1000)}`;
export function clock(ticks: number): string {
  const seconds = Math.floor(ticks / rules.match.ticksPerSecond);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
