// Everything that exists in a match, and the few ways to add, hurt or remove it.
// The systems beside this file (movement, combat, economy ...) change the world once per tick.
import { Grid } from './grid.ts';
import { clamp, distance, floorDiv, permille } from './int.ts';
import { GameMap, cellMiddle } from './map.ts';
import { Paths } from './path.ts';
import { CELL_CM, type BuildingType, type FactionId, type MapData, type PlayerId, type Rules, type UnitType, type WeaponKind } from './types.ts';

export type Task = 'idle' | 'move' | 'attackMove' | 'attack' | 'harvest' | 'mend' | 'rearm' | 'fuel';

export interface Unit {
  id: number;
  type: string;
  owner: PlayerId;
  x: number;
  y: number;
  hp: number;
  task: Task;
  goalX: number;
  goalY: number;
  /** The point the whole group was sent to. It shares one route there; the own goal beside it matters only at the end. */
  viaX: number;
  viaY: number;
  /** Building, unit or scrap the task is about. 0 when there is none. */
  target: number;
  /** Enemy it is shooting at on its own initiative. */
  focus: number;
  /** Where it returns to after chasing somebody. */
  homeX: number;
  homeY: number;
  cooldown: number;
  ammo: number;
  cargo: number;
  /** What its battery holds. While it is plugged in, the grid keeps count. */
  chargeKwTicks: number;
  /** Ticks its headlights stay on. Vehicles switch them on when they drive. */
  lights: number;
  /** Closest it has been to its goal, and how often it failed to get closer. */
  bestCm: number;
  patience: number;
}

export interface Building {
  id: number;
  type: string;
  owner: PlayerId;
  /** Top left cell. */
  x: number;
  y: number;
  hp: number;
  /** Construction ticks so far. */
  progress: number;
  done: boolean;
  queue: string[];
  /** Training progress in permille of a tick, so half speed stays a whole number. */
  trained: number;
  rallyX: number;
  rallyY: number;
  running: boolean;
  repairing: boolean;
  repairDebtHp: number;
  cooldown: number;
  focus: number;
  /** Outposts: their tanker, and the wait for a new one. */
  tanker: number;
  tankerWait: number;
  /** Pipelines: the outpost they serve and the cells they cross. */
  outpost: number;
  route: number[];
}

export interface Scrap {
  id: number;
  x: number;
  y: number;
  amount: number;
  full: number;
  /** Left by a destroyed vehicle or building instead of an old industrial site. */
  wreck: boolean;
}

export interface OilSeep {
  x: number;
  y: number;
  /** Ticks the well keeps burning after its outpost fell. */
  burning: number;
}

export interface Player {
  id: PlayerId;
  faction: FactionId;
  /** Thousandths of a Credit. */
  milliCredits: number;
  grid: Grid;
  visible: Uint8Array;
  /** At night: cells too dark to see into, but close enough to notice headlights and explosions there. */
  glimpsed: Uint8Array;
  explored: Uint8Array;
  /** Enemy buildings this player has seen and not yet seen gone. */
  known: Map<number, { id: number; type: string; x: number; y: number }>;
  lockdownTicks: number;
  /** Halfway to a Grid Lockdown: from here on the other side sees the Battery Halls. */
  exposed: boolean;
  defeated: boolean;
  /** The Data Centre forecasts clouds instead of preparing cyber attacks. */
  gridProgramme: boolean;
  /** Ticks towards the next cyber attack. */
  hackCharge: number;
  /** Tick of the last alert of each kind, so they do not repeat constantly. */
  alerts: Record<string, number>;
  /** `salvaged`: Credits loaded from wrecks. Not part of `earned`, in thousandths of a Credit: `milliSold` from the market and `milliRented` from Data Centres. */
  stats: { earned: number; milliSold: number; milliRented: number; salvaged: number; lost: number; destroyed: number; unitsLost: number };
}

export type AlertKind =
  | 'baseAttack' | 'unitAttack' | 'haulerAttack' | 'buildingLost' | 'buildingDone' | 'shortage' | 'blackout'
  | 'cloudsComing' | 'blocked' | 'enemyCharging' | 'cloudsGone' | 'noFuel' | 'lockdownStart' | 'lockdownStop' | 'enemyLockdown' | 'enemyLockdownStop' | 'unitLimit' | 'unitReady' | 'scrapLow' | 'cloudsEarly' | 'hackReady' | 'hacked' | 'nightComing' | 'dayComing';

/** Things that happened this tick, for picture and sound only. They never influence the match. */
export type GameEvent =
  | { kind: 'shot'; by: number; at: number; weapon: WeaponKind; x: number; y: number; toX: number; toY: number; high: boolean; toHigh: boolean }
  | { kind: 'boom'; x: number; y: number; what: 'unit' | 'building'; type: string }
  | { kind: 'alert'; player: PlayerId; alert: AlertKind; x: number; y: number; type?: string };

export interface Weather {
  phase: 'clear' | 'warning' | 'cloud';
  ticksLeft: number;
  sunPermille: number;
}

export class World {
  tick = 0;
  rng: number;
  /** Id of the next thing that appears. */
  nextId = 1;
  readonly rules: Rules;
  readonly map: GameMap;
  readonly paths: Paths;
  readonly players: [Player, Player];
  readonly units = new Map<number, Unit>();
  readonly buildings = new Map<number, Building>();
  readonly scrap = new Map<number, Scrap>();
  readonly oil: OilSeep[];
  readonly scrapSites: { x: number; y: number }[];
  readonly connections: { x: number; y: number }[];
  readonly starts: [number, number][];
  weather: Weather;
  events: GameEvent[] = [];

  constructor(rules: Rules, data: MapData, seed: number, factions: [FactionId, FactionId]) {
    this.rules = rules;
    this.rng = seed | 0;
    this.map = new GameMap(data);
    this.paths = new Paths(this.map);
    const player = (id: PlayerId): Player => ({
      id,
      faction: factions[id],
      milliCredits: rules.match.startCredits * 1000,
      grid: new Grid(rules.grid, { ...rules.buildings, ...rules.units }),
      visible: new Uint8Array(data.size * data.size),
      glimpsed: new Uint8Array(data.size * data.size),
      explored: new Uint8Array(data.size * data.size),
      known: new Map(),
      lockdownTicks: 0,
      exposed: false,
      defeated: false,
      gridProgramme: false,
      hackCharge: 0,
      alerts: {},
      stats: { earned: 0, milliSold: 0, milliRented: 0, salvaged: 0, lost: 0, destroyed: 0, unitsLost: 0 },
    });
    this.players = [player(0), player(1)];
    for (const s of data.scrap) this.addScrap(cellMiddle(s.x), cellMiddle(s.y), s.amount, false);
    this.scrapSites = data.scrap;
    this.connections = data.connections;
    this.starts = data.starts;
    this.oil = data.oil.map(({ x, y }) => ({ x, y, burning: 0 }));
    this.weather = { phase: 'clear', ticksLeft: rules.match.weather.clearTicks[1], sunPermille: rules.match.weather.clearSunPermille };
  }

  buildingType(b: { type: string }): BuildingType {
    return this.rules.buildings[b.type]!;
  }

  unitType(u: { type: string }): UnitType {
    return this.rules.units[u.type]!;
  }

  credits(player: PlayerId): number {
    return floorDiv(this.players[player].milliCredits, 1000);
  }

  spend(player: PlayerId, credits: number): boolean {
    if (this.credits(player) < credits) return false;
    this.players[player].milliCredits -= credits * 1000;
    return true;
  }

  earn(player: PlayerId, credits: number): void {
    this.players[player].milliCredits += credits * 1000;
    this.players[player].stats.earned += credits;
  }

  middle(b: { type: string; x: number; y: number }): { x: number; y: number } {
    const [w, d] = this.buildingType(b).size;
    return { x: b.x * CELL_CM + floorDiv(w * CELL_CM, 2), y: b.y * CELL_CM + floorDiv(d * CELL_CM, 2) };
  }

  /** Distance from a point to the nearest wall of a building. 0 inside it. */
  distanceToBuilding(x: number, y: number, b: Building): number {
    const [w, d] = this.buildingType(b).size;
    const nx = clamp(x, b.x * CELL_CM, (b.x + w) * CELL_CM);
    const ny = clamp(y, b.y * CELL_CM, (b.y + d) * CELL_CM);
    return distance(x, y, nx, ny);
  }

  addUnit(type: string, owner: PlayerId, x: number, y: number): Unit {
    const kind = this.rules.units[type]!;
    const unit: Unit = {
      id: this.nextId++, type, owner, x, y, hp: kind.hp, task: 'idle', goalX: x, goalY: y, viaX: x, viaY: y, target: 0, focus: 0,
      homeX: x, homeY: y, cooldown: 0, ammo: kind.ammo ?? 0, cargo: 0, chargeKwTicks: kind.store?.startKwTicks ?? 0, lights: 0, bestCm: 0, patience: 0,
    };
    if (kind.cargo) unit.task = 'harvest';
    this.units.set(unit.id, unit);
    return unit;
  }

  addBuilding(type: string, owner: PlayerId, left: number, top: number): Building {
    const kind = this.rules.buildings[type]!;
    const building: Building = {
      id: this.nextId++, type, owner, x: left, y: top, hp: floorDiv(kind.hp, 10), progress: 0, done: false, queue: [], trained: 0,
      rallyX: -1, rallyY: -1, running: true, repairing: false, repairDebtHp: 0, cooldown: 0, focus: 0, tanker: 0, tankerWait: 0, outpost: 0, route: [],
    };
    this.buildings.set(building.id, building);
    this.map.setBuilding(building.id, left, top, kind.size[0], kind.size[1]);
    return building;
  }

  removeBuilding(b: Building): void {
    const [w, d] = this.buildingType(b).size;
    this.buildings.delete(b.id);
    this.map.setBuilding(0, b.x, b.y, w, d);
    this.players[b.owner].grid.remove(b.id, this.rules.match.hubLossTicks);
  }

  addScrap(x: number, y: number, amount: number, wreck: boolean): void {
    if (amount <= 0) return;
    for (const s of this.scrap.values()) {
      if (s.wreck && wreck && distance(s.x, s.y, x, y) < 500) {
        s.amount += amount;
        s.full = Math.max(s.full, s.amount);
        return;
      }
    }
    const id = this.nextId++;
    this.scrap.set(id, { id, x, y, amount, full: amount, wreck });
  }

  buildingsOf(player: PlayerId, matches: (type: BuildingType, b: Building) => boolean = () => true): Building[] {
    const out: Building[] = [];
    for (const b of this.buildings.values()) if (b.owner === player && matches(this.buildingType(b), b)) out.push(b);
    return out;
  }

  owns(player: PlayerId, type: string): boolean {
    for (const b of this.buildings.values()) if (b.owner === player && b.done && b.type === type) return true;
    return false;
  }

  /** Whether a Data Centre of this player runs. */
  online(player: PlayerId): boolean {
    for (const b of this.buildings.values()) if (b.owner === player && b.done && this.buildingType(b).brain && this.players[player].grid.powered(b.id)) return true;
    return false;
  }

  unitCount(player: PlayerId): number {
    let n = 0;
    for (const u of this.units.values()) if (u.owner === player && u.type !== 'tanker' && !this.unitType(u).oneWay) n++;
    for (const b of this.buildings.values()) if (b.owner === player) n += b.queue.length;
    return n;
  }

  sees(player: PlayerId, x: number, y: number): boolean {
    return this.players[player].visible[this.map.cellOf(x, y)] === 1;
  }

  /** Whether a light at this place would be noticed. By day that is no farther than everything else. */
  seesLight(player: PlayerId, x: number, y: number): boolean {
    return this.sees(player, x, y) || this.players[player].glimpsed[this.map.cellOf(x, y)] === 1;
  }

  /** At night headlights give a vehicle away as far as it would be seen by day. */
  seesUnit(player: PlayerId, u: Unit): boolean {
    return u.lights > 0 ? this.seesLight(player, u.x, u.y) : this.sees(player, u.x, u.y);
  }

  seesBuilding(player: PlayerId, b: Building): boolean {
    const [w, d] = this.buildingType(b).size;
    const { visible } = this.players[player];
    for (let y = b.y; y < b.y + d; y++) for (let x = b.x; x < b.x + w; x++) if (visible[y * this.map.size + x]) return true;
    return false;
  }

  alert(player: PlayerId, alert: AlertKind, x: number, y: number, everyTicks = 0, type?: string): void {
    const seen = this.players[player].alerts;
    const last = seen[alert];
    if (everyTicks > 0 && last !== undefined && this.tick - last < everyTicks) return;
    seen[alert] = this.tick;
    this.events.push({ kind: 'alert', player, alert, x, y, ...(type === undefined ? {} : { type }) });
  }

  hurtUnit(u: Unit, damage: number, by: PlayerId): void {
    if (u.hp <= 0) return;
    u.hp -= damage;
    const type = this.unitType(u);
    if (u.owner !== by && !type.oneWay) this.alert(u.owner, type.cargo ? 'haulerAttack' : 'unitAttack', u.x, u.y, type.cargo ? 100 : 200);
    if (u.hp > 0) return;
    this.units.delete(u.id);
    this.events.push({ kind: 'boom', x: u.x, y: u.y, what: 'unit', type: u.type });
    if (type.armour === 'light' || type.armour === 'heavy') this.addScrap(u.x, u.y, permille(type.credits, this.rules.match.unitWreckPermille), true);
    // Launched to be lost.
    if (type.oneWay) return;
    this.players[u.owner].stats.unitsLost++;
    if (u.owner !== by) this.players[by].stats.destroyed++;
  }

  hurtBuilding(b: Building, damage: number, by: PlayerId): void {
    if (b.hp <= 0) return;
    b.hp -= damage;
    const at = this.middle(b);
    if (b.hp > 0) {
      this.alert(b.owner, 'baseAttack', at.x, at.y, 150, b.type);
      return;
    }
    this.removeBuilding(b);
    this.events.push({ kind: 'boom', x: at.x, y: at.y, what: 'building', type: b.type });
    this.addScrap(at.x, at.y, permille(this.buildingType(b).credits, this.rules.match.buildingWreckPermille), true);
    if (this.buildingType(b).offGrid === 'well' && b.done) {
      const [w, d] = this.buildingType(b).size;
      const seep = this.oil.find((o) => o.x >= b.x && o.y >= b.y && o.x < b.x + w && o.y < b.y + d);
      if (seep) seep.burning = this.rules.match.wellBurnTicks;
    }
    this.alert(b.owner, 'buildingLost', at.x, at.y, 0, b.type);
    this.players[b.owner].stats.lost++;
    if (b.owner !== by) this.players[by].stats.destroyed++;
  }
}
