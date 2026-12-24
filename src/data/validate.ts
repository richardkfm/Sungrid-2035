// Checks game data when it loads, so a typo in a JSON file fails with its path instead of breaking a match.
import type { BaseLayout, BuildingType, Country, GridRules, Rules } from '../sim/types.ts';

type Json = Record<string, unknown>;

const COUNTRIES: Country[] = ['nl', 'it', 'fr'];
const GRID_NUMBERS = [
  'ticksPerSecond', 'nominalMilliHz', 'restartMilliHz', 'restoreAboveMilliHz', 'shedBelowMilliHz',
  'blackoutBelowMilliHz', 'shedEveryTicks', 'restoreEveryTicks', 'restartTicks', 'noSupplyFallMilliHzPerTick',
  'shortageMilliHzPerTick', 'shortageMinLoadKw', 'recoveryPermillePerTick', 'batteryRejoinPermille',
  'batteryRestoreLoadsPermille', 'pipelineLostFuelPermille',
] as const;

const fail = (path: string, problem: string): never => {
  throw new Error(`Game data: ${path} ${problem}`);
};

function object(value: unknown, path: string, required: readonly string[], optional: readonly string[] = []): Json {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return fail(path, 'must be an object');
  for (const key of required) if (!(key in value)) fail(`${path}.${key}`, 'is missing');
  for (const key of Object.keys(value)) {
    if (!required.includes(key) && !optional.includes(key)) fail(`${path}.${key}`, 'is not a known field');
  }
  return value as Json;
}

function whole(value: unknown, path: string, min = 0): void {
  if (!Number.isSafeInteger(value) || (value as number) < min) fail(path, `must be a whole number, ${min} or more`);
}

function text(value: unknown, path: string): string {
  return typeof value === 'string' && value !== '' ? value : fail(path, 'must be a text');
}

export function validateRules(grid: unknown, buildings: unknown): Rules {
  const g = object(grid, 'grid', [...GRID_NUMBERS, 'sunPermille']);
  for (const key of GRID_NUMBERS) whole(g[key], `grid.${key}`, 1);
  const sun = object(g.sunPermille, 'grid.sunPermille', ['day', 'dusk', 'night']);
  for (const key in sun) whole(sun[key], `grid.sunPermille.${key}`);
  const r = grid as GridRules;
  if (!(r.blackoutBelowMilliHz < r.shedBelowMilliHz && r.shedBelowMilliHz < r.restartMilliHz && r.restartMilliHz < r.nominalMilliHz)) {
    fail('grid', 'needs blackout < shed < restart < nominal frequency');
  }

  if (typeof buildings !== 'object' || buildings === null) fail('buildings', 'must be an object');
  for (const [id, value] of Object.entries(buildings as Json)) {
    const at = `buildings.${id}`;
    const b = object(value, at, ['name'], ['steadyKw', 'solarKw', 'fuelKw', 'load', 'battery', 'offGrid']);
    text(b.name, `${at}.name`);
    if ('steadyKw' in b) whole(b.steadyKw, `${at}.steadyKw`);
    if ('fuelKw' in b) whole(b.fuelKw, `${at}.fuelKw`);
    if ('solarKw' in b) {
      const solar = object(b.solarKw, `${at}.solarKw`, COUNTRIES);
      for (const key in solar) whole(solar[key], `${at}.solarKw.${key}`);
    }
    if ('load' in b) {
      const load = object(b.load, `${at}.load`, ['kw', 'priority']);
      whole(load.kw, `${at}.load.kw`, 1);
      whole(load.priority, `${at}.load.priority`);
    }
    if ('battery' in b) {
      const battery = object(b.battery, `${at}.battery`, ['dischargeKw', 'chargeKw', 'capacityKwTicks', 'startKwTicks']);
      for (const key in battery) whole(battery[key], `${at}.battery.${key}`);
      if ((battery.startKwTicks as number) > (battery.capacityKwTicks as number)) {
        fail(`${at}.battery.startKwTicks`, 'is more than the battery can hold');
      }
    }
    if ('offGrid' in b && b.offGrid !== 'well' && b.offGrid !== 'pipeline') fail(`${at}.offGrid`, 'must be "well" or "pipeline"');
  }
  return { grid: r, buildings: buildings as Record<string, BuildingType> };
}

export function validateBase(value: unknown, rules: Rules, path = 'base'): BaseLayout {
  const base = object(value, path, ['country', 'buildings', 'cables']);
  if (!COUNTRIES.includes(base.country as Country)) fail(`${path}.country`, `must be one of ${COUNTRIES.join(', ')}`);
  if (!Array.isArray(base.buildings) || !Array.isArray(base.cables)) fail(path, 'needs lists of buildings and cables');
  const ids = new Map<string, BuildingType>();
  (base.buildings as unknown[]).forEach((item, i) => {
    const at = `${path}.buildings[${i}]`;
    const b = object(item, at, ['id', 'type']);
    const id = text(b.id, `${at}.id`);
    if (ids.has(id)) fail(`${at}.id`, `repeats "${id}"`);
    const type = text(b.type, `${at}.type`);
    if (!Object.hasOwn(rules.buildings, type)) fail(`${at}.type`, `names "${type}", which is not in buildings.json`);
    ids.set(id, rules.buildings[type]!);
  });
  (base.cables as unknown[]).forEach((cable, i) => {
    const at = `${path}.cables[${i}]`;
    if (!Array.isArray(cable) || cable.length !== 2 || cable[0] === cable[1]) return fail(at, 'must join two different buildings');
    for (const end of cable) {
      const type = ids.get(end) ?? fail(at, `names "${end}", which is not in this base`);
      if (type.offGrid) fail(at, `joins "${end}", which stands outside the grid`);
    }
  });
  return base as unknown as BaseLayout;
}
