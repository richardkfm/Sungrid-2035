// Shapes the simulation works with. Every number is a whole number:
// positions in cm, time in ticks, power in kW, stored energy in kW x ticks, frequency in mHz, shares in permille.

export type PlayerId = 0 | 1;
/** Who a player leads. Each faction has a few buildings and units of its own and shares the rest. */
export type FactionId = 'consortium' | 'assembly';
export type Armour = 'infantry' | 'light' | 'heavy' | 'building' | 'air';
/** `pulse` hits every enemy unit in reach that it can be aimed at, all at once. The others differ only in picture and sound. */
export type WeaponKind = 'rifle' | 'cannon' | 'shell' | 'missile' | 'laser' | 'rail' | 'pulse' | 'ram';

export interface Weapon {
  kind: WeaponKind;
  damage: number;
  rangeCm: number;
  cooldownTicks: number;
  /** Share of the damage each kind of armour takes. 0 means it cannot be aimed at. */
  vs: Record<Armour, number>;
}

export interface Store {
  dischargeKw: number;
  chargeKw: number;
  capacityKwTicks: number;
  startKwTicks: number;
  /** Share of the energy that is still there after storing it. */
  keptPermille: number;
}

export interface BuildingType {
  name: string;
  about: string;
  /** What it is called on a map with gas instead of oil. */
  onGas?: { name: string; about: string };
  credits: number;
  buildTicks: number;
  hp: number;
  /** Width and depth in map cells. */
  size: [number, number];
  sightCm: number;
  /** Sees this far while it has power. */
  sensorCm?: number;
  /** How many a player may build. Left out: no limit. */
  limit?: number;
  /** Must own a finished building of this type first. */
  needs?: string;
  /** Makes it a hub: it joins every building this close, not only its neighbours. */
  hubReachCm?: number;
  steadyKw?: number;
  /** Output in full sun. */
  solarKw?: number;
  /** Output in full wind, which blows under clouds. */
  windKw?: number;
  /** Output at full fuel flow. */
  fuelKw?: number;
  /** Sells this much at most. Goes on a connection point, and its cable to the nearest hubs may be of any length. */
  exportKw?: number;
  /** Priority 0 is never switched off. The highest number is switched off first. */
  load?: { kw: number; priority: number };
  /** Least distance to the next one of the same type. */
  apartCm?: number;
  /** Speed at which it works without power. */
  unpoweredPermille?: number;
  store?: Store;
  /** Charge in this building counts towards a Grid Lockdown. */
  lockdown?: boolean;
  /** Stands outside the base and feeds Gas Plants instead of joining the grid. */
  offGrid?: 'well' | 'pipeline';
  trains?: string[];
  freeUnit?: string;
  /** A player without any production building has lost. */
  production?: boolean;
  dropOff?: boolean;
  rearms?: boolean;
  /** A Data Centre: while one runs, its owner has the advanced units. */
  brain?: boolean;
  /** Credits a minute while it has power. */
  earnsPerMinute?: number;
  weapon?: Weapon;
}

export interface UnitType {
  name: string;
  about: string;
  onGas?: { name: string; about: string };
  credits: number;
  buildTicks: number;
  hp: number;
  armour: Armour;
  speedCm: number;
  radiusCm: number;
  sightCm: number;
  move: 'foot' | 'wheels' | 'air';
  weapon?: Weapon;
  /** Shots before it must return to a pad, or launches before it has to wait for the next one. */
  ammo?: number;
  /** Launches units of this type instead of shooting, and gets a new one every so many ticks. */
  salvo?: { unit: string; everyTicks: number };
  /** Launched by another unit. Takes no orders, hits its target once and is gone. */
  oneWay?: boolean;
  /** An advanced unit: trained only while a Data Centre runs. Without one its shots and launches take this much longer. */
  offlinePermille?: number;
  /** Carries a battery. Parked within `plugCm` of a building of its own grid, it works as a store there. */
  store?: Store;
  plugCm?: number;
  cargo?: number;
  loadPerTick?: number;
  repairPerTick?: number;
}

export interface GridRules {
  nominalMilliHz: number;
  restartMilliHz: number;
  restoreAboveMilliHz: number;
  shedBelowMilliHz: number;
  blackoutBelowMilliHz: number;
  shedEveryTicks: number;
  restoreEveryTicks: number;
  restartTicks: number;
  noSupplyFallMilliHzPerTick: number;
  shortageMilliHzPerTick: number;
  shortageMinLoadKw: number;
  recoveryPermillePerTick: number;
  storeRejoinPermille: number;
  storeRestoreLoadsPermille: number;
  neighbourReachCm: number;
}

export interface MatchRules {
  ticksPerSecond: number;
  startCredits: number;
  incomePerMinute: number;
  unitLimit: number;
  buildReachCm: number;
  queueLimit: number;
  /** How long buildings stay dark when they lose their last hub. */
  hubLossTicks: number;
  /** Share left in a scrap pile when its players are warned. */
  scrapLowPermille: number;
  /** What a wreck loses every second, so that battlefields clear up. */
  wreckRustPerSecond: number;
  sellPermille: number;
  /** Share of the price that lies in a wreck. */
  unitWreckPermille: number;
  buildingWreckPermille: number;
  /** A hauler loads this many times as much from a wreck as from a pile. Otherwise the long way would never be worth it. */
  wreckLoad: number;
  /** How far a hauler looks for the next wreck when the one it was sent to is empty. */
  wreckSearchCm: number;
  repairHpPerTick: number;
  repairHpPerCredit: number;
  fuelCreditsPerMinute: number;
  pipelineFuelPermille: number;
  tankerFuelPermille: number;
  tankerReplaceTicks: number;
  wellBurnTicks: number;
  engineerDousesTicks: number;
  highGroundDm: number;
  highGroundRangePermille: number;
  /** `wins`: false when the players agreed to play without it. */
  /** Credits for a MW in one minute, and how much on offer from both players together would bring the price down to nothing. */
  market: { clearCredits: number; cloudCredits: number; glutKw: number };
  lockdown: { storedKwTicks: number; holdPermille: number; ticks: number; wins: boolean };
  /** A cyber attack: how long the Data Centre has to run for one, its price, and for how long the target is off. `guardedTicks`: when its owner has a running Data Centre too. */
  hack: { chargeTicks: number; credits: number; ticks: number; guardedTicks: number };
  weather: {
    clearSunPermille: number;
    cloudSunPermille: number;
    clearWindPermille: number;
    cloudWindPermille: number;
    clearTicks: [number, number];
    warningTicks: number;
    /** With the Grid programme of a Data Centre clouds show up this long ahead. */
    earlyWarningTicks: number;
    cloudTicks: [number, number];
    fadeTicks: number;
  };
  /** Every match begins with a full day. Dusk and dawn take `twilightTicks` each. `falls`: false when the players agreed on eternal daylight. */
  night: {
    falls: boolean;
    dayTicks: number;
    twilightTicks: number;
    nightTicks: number;
    /** How long before dusk the players are warned. */
    warningTicks: number;
    /** How far units and buildings see in the middle of the night. A powered Sensor Mast is not affected. */
    sightPermille: number;
    /** How long a vehicle leaves its headlights on after it has stopped. */
    lightsTicks: number;
  };
  startUnits: string[];
}

export interface Faction {
  name: string;
  about: string;
  /** Building and unit types that nobody else gets. */
  own: string[];
  /** Cells relative to the start position. Mirrored for the second player. */
  startBuildings: { type: string; x: number; y: number }[];
}

export interface MapData {
  name: string;
  country: string;
  /** Cells per side. A cell is 4 m. */
  size: number;
  /** What lies in the ground for Gas Plants. Only the words and the models differ. */
  fuel: 'oil' | 'gas';
  /** One string per row: '.' open, '=' bridge (everybody crosses, nobody builds), 'g' grove or alley (infantry only), '#' blocked. */
  terrain: string[];
  heightDm: number[][];
  starts: [number, number][];
  scrap: { x: number; y: number; amount: number }[];
  oil: { x: number; y: number }[];
  /** Where a Grid Link can join the national grid. */
  connections: { x: number; y: number }[];
}

export interface Rules {
  factions: Record<FactionId, Faction>;
  grid: GridRules;
  match: MatchRules;
  buildings: Record<string, BuildingType>;
  units: Record<string, UnitType>;
}

export const CELL_CM = 400;

/** What a player may ask for. The interface, the network and the computer opponent all use this and nothing else. */
export type Order =
  | { kind: 'move'; units: number[]; x: number; y: number; attack: boolean }
  | { kind: 'attack'; units: number[]; target: number }
  | { kind: 'stop'; units: number[] }
  | { kind: 'harvest'; units: number[]; scrap: number }
  | { kind: 'mend'; units: number[]; target: number }
  /** x and y are the middle cell of the building. */
  | { kind: 'build'; type: string; x: number; y: number }
  | { kind: 'pipeline'; outpost: number }
  | { kind: 'train'; building: number; unit: string }
  | { kind: 'cancelTraining'; building: number }
  | { kind: 'rally'; building: number; x: number; y: number }
  | { kind: 'sell'; building: number }
  | { kind: 'repair'; building: number; on: boolean }
  | { kind: 'setRunning'; building: number; running: boolean }
  | { kind: 'priority'; defenceFirst: boolean }
  /** Where surplus power goes first: into the stores, or to the market. */
  | { kind: 'market'; sellFirst: boolean }
  /** What the Data Centre works on: `grid` forecasts the clouds, the other one prepares cyber attacks. */
  | { kind: 'programme'; grid: boolean }
  /** A cyber attack: switches off an enemy building for a while. */
  | { kind: 'hack'; target: number }
  | { kind: 'surrender' };
