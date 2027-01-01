// Checks game data when it loads, so a typo in a JSON file fails with its path instead of breaking a match.
import type { ComputerLevel } from '../ai/computer.ts';
import { builds } from '../sim/construction.ts';
import type { FactionId, MapData, Rules } from '../sim/types.ts';

export type LevelId = 'easy' | 'normal' | 'hard';
export type SpeedId = 'slow' | 'normal' | 'fast' | 'faster';
export interface Choices {
  /** In percent of the usual speed. */
  speeds: Record<SpeedId, { name: string; percent: number }>;
  credits: number[];
}

/** Checks one value and reports problems with the path that leads to it. */
type Check = (value: unknown, path: string) => void;

const fail = (path: string, problem: string): never => {
  throw new Error(`Game data: ${path} ${problem}`);
};

const whole = (min = 0): Check => (v, path) => {
  if (!Number.isSafeInteger(v) || (v as number) < min) fail(path, `must be a whole number, ${min} or more`);
};
const integer: Check = (v, path) => {
  if (!Number.isSafeInteger(v)) fail(path, 'must be a whole number');
};
const text: Check = (v, path) => {
  if (typeof v !== 'string' || v === '') fail(path, 'must be a text');
};
const flag: Check = (v, path) => {
  if (v !== true) fail(path, 'must be true or left out');
};
const yesNo: Check = (v, path) => {
  if (typeof v !== 'boolean') fail(path, 'must be true or false');
};
const oneOf = (...allowed: string[]): Check => (v, path) => {
  if (!allowed.includes(v as string)) fail(path, `must be one of ${allowed.join(', ')}`);
};
const list = (item: Check, length?: number): Check => (v, path) => {
  if (!Array.isArray(v)) return fail(path, 'must be a list');
  if (length !== undefined && v.length !== length) fail(path, `must have ${length} entries`);
  v.forEach((x, i) => item(x, `${path}[${i}]`));
};
const range: Check = (v, path) => {
  list(whole(1), 2)(v, path);
  const [low, high] = v as [number, number];
  if (low > high) fail(path, 'must go from low to high');
};
const record = (item: Check): Check => (v, path) => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return fail(path, 'must be an object');
  for (const [key, x] of Object.entries(v)) item(x, `${path}.${key}`);
};
/** An object with exactly these fields. A key that ends in '?' may be left out. */
const object = (fields: Record<string, Check>): Check => (v, path) => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return fail(path, 'must be an object');
  const known = new Set<string>();
  for (const [key, check] of Object.entries(fields)) {
    const name = key.replace('?', '');
    known.add(name);
    if (name in v) check((v as Record<string, unknown>)[name], `${path}.${name}`);
    else if (!key.endsWith('?')) fail(`${path}.${name}`, 'is missing');
  }
  for (const key of Object.keys(v)) if (!known.has(key)) fail(`${path}.${key}`, 'is not a known field');
};

const weapon = object({
  kind: oneOf('rifle', 'cannon', 'shell', 'missile', 'laser', 'rail', 'pulse', 'ram'),
  damage: whole(1),
  rangeCm: whole(1),
  cooldownTicks: whole(1),
  vs: object({ infantry: whole(), light: whole(), heavy: whole(), building: whole(), air: whole() }),
});

const store = object({ dischargeKw: whole(1), chargeKw: whole(1), capacityKwTicks: whole(1), startKwTicks: whole(), keptPermille: whole(1) });

/** What it is called on a map with gas instead of oil. */
const onGas = object({ name: text, about: text });

const building = object({
  name: text, about: text, 'onGas?': onGas, credits: whole(), buildTicks: whole(1), hp: whole(1), size: list(whole(1), 2), sightCm: whole(1), 'sensorCm?': whole(1),
  'limit?': whole(), 'needs?': text, 'hubReachCm?': whole(1), 'steadyKw?': whole(), 'solarKw?': whole(), 'windKw?': whole(), 'fuelKw?': whole(), 'exportKw?': whole(1),
  'load?': object({ kw: whole(1), priority: whole() }),
  'apartCm?': whole(1), 'unpoweredPermille?': whole(),
  'store?': store,
  'lockdown?': flag, 'offGrid?': oneOf('well', 'pipeline'), 'trains?': list(text), 'freeUnit?': text, 'production?': flag, 'dropOff?': flag,
  'rearms?': flag, 'brain?': flag, 'earnsPerMinute?': whole(1), 'weapon?': weapon,
});

const unit = object({
  name: text, about: text, 'onGas?': onGas, credits: whole(), buildTicks: whole(1), hp: whole(1), armour: oneOf('infantry', 'light', 'heavy', 'air'),
  speedCm: whole(1), radiusCm: whole(1), sightCm: whole(1), move: oneOf('foot', 'wheels', 'air'),
  'weapon?': weapon, 'ammo?': whole(1), 'salvo?': object({ unit: text, everyTicks: whole(1) }), 'oneWay?': flag, 'offlinePermille?': whole(1000), 'store?': store, 'plugCm?': whole(1), 'cargo?': whole(1), 'loadPerTick?': whole(1), 'repairPerTick?': whole(1),
});

const grid = object({
  nominalMilliHz: whole(1), restartMilliHz: whole(1), restoreAboveMilliHz: whole(1), shedBelowMilliHz: whole(1), blackoutBelowMilliHz: whole(1),
  shedEveryTicks: whole(1), restoreEveryTicks: whole(1), restartTicks: whole(1), noSupplyFallMilliHzPerTick: whole(1),
  shortageMilliHzPerTick: whole(1), shortageMinLoadKw: whole(1), recoveryPermillePerTick: whole(1), storeRejoinPermille: whole(),
  storeRestoreLoadsPermille: whole(), neighbourReachCm: whole(1),
});

const match = object({
  ticksPerSecond: whole(1), startCredits: whole(), incomePerMinute: whole(), unitLimit: whole(1), buildReachCm: whole(1), queueLimit: whole(1),
 hubLossTicks: whole(), scrapLowPermille: whole(), wreckRustPerSecond: whole(), sellPermille: whole(), unitWreckPermille: whole(), buildingWreckPermille: whole(), wreckLoad: whole(1), wreckSearchCm: whole(), repairHpPerTick: whole(1), repairHpPerCredit: whole(1),
  fuelCreditsPerMinute: whole(), pipelineFuelPermille: whole(), tankerFuelPermille: whole(), tankerReplaceTicks: whole(1), wellBurnTicks: whole(),
  engineerDousesTicks: whole(1), highGroundDm: whole(1), highGroundRangePermille: whole(1000),
  market: object({ clearCredits: whole(1), cloudCredits: whole(1), glutKw: whole(1) }),
  lockdown: object({ storedKwTicks: whole(1), holdPermille: whole(1), ticks: whole(1), wins: yesNo }),
  hack: object({ chargeTicks: whole(1), credits: whole(), ticks: whole(1), guardedTicks: whole(1) }),
  weather: object({ clearSunPermille: whole(1), cloudSunPermille: whole(), clearWindPermille: whole(), cloudWindPermille: whole(), clearTicks: range, warningTicks: whole(1), earlyWarningTicks: whole(1), cloudTicks: range, fadeTicks: whole(1) }),
  night: object({ falls: yesNo, dayTicks: whole(1), twilightTicks: whole(1), nightTicks: whole(1), warningTicks: whole(1), sightPermille: whole(1), lightsTicks: whole(1) }),
  startUnits: list(text),
});

const faction = object({ name: text, about: text, own: list(text), startBuildings: list(object({ type: text, x: integer, y: integer })) });

export function validateRules(input: { factions: unknown; grid: unknown; match: unknown; buildings: unknown; units: unknown }): Rules {
  object({ consortium: faction, assembly: faction })(input.factions, 'factions');
  grid(input.grid, 'grid');
  match(input.match, 'match');
  record(building)(input.buildings, 'buildings');
  record(unit)(input.units, 'units');
  const rules = input as Rules;
  const g = rules.grid;
  if (!(g.blackoutBelowMilliHz < g.shedBelowMilliHz && g.shedBelowMilliHz < g.restartMilliHz && g.restartMilliHz < g.nominalMilliHz)) {
    fail('grid', 'needs blackout < shed < restart < nominal frequency');
  }
  const { clearSunPermille, cloudSunPermille, warningTicks, earlyWarningTicks } = rules.match.weather;
  if (earlyWarningTicks < warningTicks) fail('match.weather.earlyWarningTicks', 'is shorter than the usual warning');
  if (clearSunPermille <= cloudSunPermille) fail('match.weather', 'needs more sun in clear weather than under clouds');
  const { night } = rules.match;
  if (night.warningTicks >= night.dayTicks) fail('match.night.warningTicks', 'is longer than the day');
  if (night.sightPermille > 1000) fail('match.night.sightPermille', 'lets units see farther at night than by day');
  const known = (kind: 'buildings' | 'units', name: string, path: string) => {
    if (!Object.hasOwn(rules[kind], name)) fail(path, `names "${name}", which is not in ${kind}.json`);
  };
  for (const [id, b] of Object.entries(rules.buildings)) {
    if (b.needs) known('buildings', b.needs, `buildings.${id}.needs`);
    if (b.freeUnit) known('units', b.freeUnit, `buildings.${id}.freeUnit`);
    b.trains?.forEach((u, i) => known('units', u, `buildings.${id}.trains[${i}]`));
    if (b.store && b.store.startKwTicks > b.store.capacityKwTicks) fail(`buildings.${id}.store.startKwTicks`, 'is more than it can hold');
  }
  for (const [id, u] of Object.entries(rules.units)) {
    if (u.cargo && !u.loadPerTick) fail(`units.${id}.loadPerTick`, 'is missing');
    if (u.store && !u.plugCm) fail(`units.${id}.plugCm`, 'is missing');
    if (!u.salvo) continue;
    known('units', u.salvo.unit, `units.${id}.salvo.unit`);
    if (!u.ammo) fail(`units.${id}.ammo`, 'is missing');
    if (!rules.units[u.salvo.unit]!.oneWay) fail(`units.${id}.salvo.unit`, `names "${u.salvo.unit}", which is not oneWay`);
  }
  for (const [id, f] of Object.entries(rules.factions) as [FactionId, Rules['factions'][FactionId]][]) {
    f.own.forEach((t, i) => Object.hasOwn(rules.buildings, t) || known('units', t, `factions.${id}.own[${i}]`));
    f.startBuildings.forEach((b, i) => {
      known('buildings', b.type, `factions.${id}.startBuildings[${i}].type`);
      if (!builds(rules, id, b.type)) fail(`factions.${id}.startBuildings[${i}].type`, `names "${b.type}", which belongs to another faction`);
    });
  }
  rules.match.startUnits.forEach((u, i) => {
    known('units', u, `match.startUnits[${i}]`);
    if (Object.values(rules.factions).some((f) => f.own.includes(u))) fail(`match.startUnits[${i}]`, `names "${u}", which only one faction has`);
  });
  for (const id of Object.keys(rules.units)) if (Object.hasOwn(rules.buildings, id)) fail(`units.${id}`, 'has the name of a building');
  for (const type of ['headquarters', 'pipeline']) known('buildings', type, 'the simulation');
  known('units', 'tanker', 'the simulation');
  return rules;
}

const level = object({
  name: text, about: text, thinkEveryTicks: whole(1), haulers: whole(1), trainAhead: whole(1), firstAttackTicks: whole(), attackEveryTicks: whole(1),
  attackCredits: whole(), attackGrowth: whole(), spareCredits: whole(), armyCreditsPerMinute: whole(), scoutFromTicks: whole(), picksTargets: yesNo, usesDrones: yesNo, buildAtOnce: whole(1),
  surplusFromTicks: whole(), surplusLateTicks: whole(), surplusArmyCredits: whole(), raidCredits: whole(), advancedFromTicks: whole(),
});

export function validateLevels(value: unknown): Record<LevelId, ComputerLevel> {
  object({ easy: level, normal: level, hard: level })(value, 'computer');
  return value as Record<LevelId, ComputerLevel>;
}

const speed = object({ name: text, percent: whole(1) });

export function validateChoices(value: unknown, rules: Rules): Choices {
  object({ speeds: object({ slow: speed, normal: speed, fast: speed, faster: speed }), credits: list(whole()) })(value, 'options');
  const choices = value as Choices;
  if (!choices.credits.includes(rules.match.startCredits)) fail('options.credits', 'must offer match.startCredits');
  return choices;
}

const mapShape = object({
  name: text, country: text, fuel: oneOf('oil', 'gas'), size: whole(16), terrain: list(text), heightDm: list(list(whole())), starts: list(list(whole(), 2), 2),
  scrap: list(object({ x: whole(), y: whole(), amount: whole(1) })), oil: list(object({ x: whole(), y: whole() })), connections: list(object({ x: whole(), y: whole() })),
});

export function validateMap(value: unknown, path: string): MapData {
  mapShape(value, path);
  const map = value as MapData;
  const { size } = map;
  if (map.terrain.length !== size || map.terrain.some((row) => row.length !== size || /[^.=g#]/.test(row))) fail(`${path}.terrain`, `must be ${size} rows of ${size} marks`);
  if (map.heightDm.length !== size || map.heightDm.some((row) => row.length !== size)) fail(`${path}.heightDm`, `must be ${size} rows of ${size} numbers`);
  const spots = [...map.starts.map(([x, y]) => ({ x, y })), ...map.scrap, ...map.oil, ...map.connections];
  for (const { x, y } of spots) if (map.terrain[y]?.[x] !== '.') fail(path, `has a start, scrap, oil or a connection point on blocked ground at ${x}, ${y}`);
  for (const { x, y } of map.connections) {
    if (!map.connections.some((c) => c.x === size - 1 - x && c.y === size - 1 - y)) fail(`${path}.connections`, `is unfair: ${x}, ${y} has no mirror image`);
  }
  // Both sides must get the same ground: the map looks the same after half a turn.
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (map.terrain[y]![x] !== map.terrain[size - 1 - y]![size - 1 - x]) fail(`${path}.terrain`, `is unfair: ${x}, ${y} differs from its mirror image`);
    }
  }
  return map;
}
