// Words and keys the interface uses.
import { rules } from '../data/index.ts';
import type { FactionId, MapData } from '../sim/types.ts';
import type { AlertKind } from '../sim/world.ts';

/** In the order of the build panel. The Headquarters cannot be built and pipelines are laid from their outpost. */
const buildOrder = (hub: string, last: string, sixth: string, ...more: string[]) => ['solarField', 'batteryHall', 'salvageYard', 'barracks', 'vehicleWorks', sixth, 'gunTurret', 'laser', hub, 'fuelOutpost', 'gasPlant', last, 'gridLink', ...more, 'sensorMast'];
export const BUILD_ORDER: Record<FactionId, string[]> = { consortium: buildOrder('switchyard', 'hydrogenPlant', 'dronePad', 'dataCentre', 'swarmHangar'), assembly: buildOrder('gridNode', 'windTurbine', 'dataCentre') };
const trainOrder = (breaker: string, ...more: string[]) => ['rifle', 'missile', 'engineer', 'buggy', 'carrier', breaker, 'hauler', ...more];
export const TRAIN_ORDER: Record<FactionId, string[]> = { consortium: trainOrder('tank', 'drone', 'jammer', 'railTank', 'swarm'), assembly: trainOrder('raider', 'swarmTruck', 'jammer', 'batteryTruck') };
/** Position in the panel decides the key. Leaves out the letters with a fixed meaning. Y and Z trade places between keyboards, so both of them are the last one. */
export const PANEL_KEYS = ['q', 'w', 'e', 'r', 't', 'u', 'i', 'o', 'p', 'd', 'f', 'c', 'x', 'j', '0', 'z'];

export const TRAINERS: Record<string, string> = Object.fromEntries(
  Object.values(TRAIN_ORDER).flat().map((unit) => [unit, Object.keys(rules.buildings).find((b) => rules.buildings[b]!.trains?.includes(unit))!]),
);

let fuel: MapData['fuel'] = 'oil';
/** Some things are called differently where Gas Plants live on gas from the ground instead of oil. */
export const speakOf = (now: MapData['fuel']): void => void (fuel = now);

const wordsFor = (type: string): { name: string; about: string } | undefined => {
  const kind = rules.buildings[type] ?? rules.units[type];
  return (fuel === 'gas' && kind?.onGas) || kind;
};
export const nameOf = (type: string): string => wordsFor(type)?.name ?? type;
export const aboutOf = (type: string): string => wordsFor(type)?.about ?? '';

/** "Solar Fields, 4", or only the name for one. */
export function several(type: string, count: number): string {
  const name = nameOf(type);
  return count === 1 ? name : `${name.endsWith('s') ? name : `${name}s`}, ${count}`;
}

const seconds = (ticks: number): number => ticks / rules.match.ticksPerSecond;

export function alertText(alert: AlertKind, type: string | undefined): string {
  const name = type ? nameOf(type) : '';
  switch (alert) {
    case 'baseAttack': return `${name} under attack`;
    case 'unitAttack': return 'Units under fire';
    case 'haulerAttack': return 'Hauler under attack';
    case 'buildingLost': return `${name} destroyed`;
    case 'buildingDone': return `${name} ready`;
    case 'shortage': return 'Power shortage: buildings are being switched off';
    case 'blackout': return 'Blackout in part of the base';
    case 'cloudsComing': return `Clouds in ${seconds(rules.match.weather.warningTicks)} seconds. Less sun, more wind`;
    case 'cloudsEarly': return `Forecast: clouds within ${seconds(rules.match.weather.earlyWarningTicks)} seconds`;
    case 'nightComing': return `Night falls in ${seconds(rules.match.night.warningTicks)} seconds. Solar Fields stop, and everybody sees less`;
    case 'dayComing': return 'The sun is coming up';
    case 'hackReady': return 'Cyber attack ready';
    case 'hacked': return `Cyber attack: ${name} is off for a while`;
    case 'enemyCharging': return 'The enemy is halfway to a Grid Lockdown. Their Battery Halls are on the map';
    case 'blocked': return 'Something we cannot see is in the way';
    case 'cloudsGone': return 'The sky is clearing';
    case 'noFuel': return 'A Gas Plant has no fuel';
    case 'lockdownStart': return `Grid Lockdown running. Keep the halls charged for ${seconds(rules.match.lockdown.ticks)} seconds`;
    case 'lockdownStop': return 'Grid Lockdown interrupted';
    case 'enemyLockdown': return `The enemy starts a Grid Lockdown. Destroy a Battery Hall within ${seconds(rules.match.lockdown.ticks)} seconds`;
    case 'enemyLockdownStop': return 'The enemy Lockdown is broken';
    case 'unitLimit': return `Unit limit of ${rules.match.unitLimit} reached`;
    case 'scrapLow': return 'A scrap pile is nearly empty. Build a Salvage Yard near the next one';
    case 'unitReady': return `${name} ready`;
  }
}

export const ALERT_TONE: Partial<Record<AlertKind, 'bad' | 'good'>> = {
  baseAttack: 'bad', unitAttack: 'bad', haulerAttack: 'bad', buildingLost: 'bad', shortage: 'bad', blackout: 'bad', noFuel: 'bad', hacked: 'bad', hackReady: 'good', scrapLow: 'bad', blocked: 'bad', enemyCharging: 'bad',
  enemyLockdown: 'bad', lockdownStop: 'bad', buildingDone: 'good', cloudsGone: 'good', dayComing: 'good', lockdownStart: 'good', enemyLockdownStop: 'good', unitReady: 'good',
};

export const megawatts = (kw: number): string => `${Math.round(kw / 1000)}`;
/** What a MW brings in one minute, with one decimal. */
export const priceText = (milli: number): string => (milli / 1000).toFixed(1);
/** Credits a minute for what is sold right now. */
export const saleRate = (soldKw: number, priceMilli: number): number => Math.round((soldKw * priceMilli) / 1_000_000);
export function clock(ticks: number): string {
  const seconds = Math.floor(ticks / rules.match.ticksPerSecond);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
