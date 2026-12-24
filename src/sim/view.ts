// What one player may know, copied out of the world. The picture and the interface get this and nothing else.
import { lockdownCharge } from './surroundings.ts';
import { unlocked } from './construction.ts';
import type { Result } from './match.ts';
import type { PlayerId } from './types.ts';
import type { GameEvent, OilSeep, Player, Task, Weather, World } from './world.ts';

export interface UnitView {
  id: number;
  type: string;
  owner: PlayerId;
  x: number;
  y: number;
  hp: number;
  cargo: number;
  ammo: number;
  task: Task;
}

export interface BuildingView {
  id: number;
  type: string;
  owner: PlayerId;
  x: number;
  y: number;
  hp: number;
  done: boolean;
  /** Construction in permille. */
  progress: number;
  /** Has power, or needs none. */
  lit: boolean;
  /** Only remembered: nobody sees it right now. */
  remembered: boolean;
  queue: string[];
  /** Training of the first unit in the queue, in permille. */
  training: number;
  rally: [number, number] | undefined;
  running: boolean;
  repairing: boolean;
  chargeKwTicks: number;
  outpost: number;
  route: number[];
}

export interface GridView {
  cables: [number, number][];
  islands: { members: number[]; dark: boolean; milliHz: number; supplyKw: number; usedKw: number; wantedKw: number; storeKw: number }[];
  defenceFirst: boolean;
}

export interface PlayerView {
  tick: number;
  player: PlayerId;
  credits: number;
  unitCount: number;
  units: UnitView[];
  buildings: BuildingView[];
  scrap: { id: number; x: number; y: number; amount: number; full: number; wreck: boolean }[];
  oil: OilSeep[];
  weather: Weather;
  grid: GridView;
  /** Cables between enemy buildings the player knows. Working out the weak spot is part of scouting. */
  enemyCables: [number, number][];
  /** Building types that may be ordered now, Credits aside. */
  unlocked: string[];
  lockdown: { ownTicks: number; ownCharge: number; enemyTicks: number };
  /** Per cell: 0 never seen, 1 seen before, 2 in sight. */
  sight: Uint8Array;
  events: GameEvent[];
  stats: { own: Player['stats']; enemy: Player['stats'] };
  result: Result | undefined;
}

export function viewFor(world: World, id: PlayerId, events: GameEvent[], result: Result | undefined, everything = false): PlayerView {
  // `everything` lifts the fog of war. For watching two computers play, never for a player.
  const sees = (x: number, y: number) => everything || world.sees(id, x, y);
  const player = world.players[id];
  const enemy = world.players[id === 0 ? 1 : 0];
  const units: UnitView[] = [];
  for (const u of world.units.values()) {
    if (u.owner !== id && !sees(u.x, u.y)) continue;
    units.push({ id: u.id, type: u.type, owner: u.owner, x: u.x, y: u.y, hp: u.hp, cargo: u.cargo, ammo: u.ammo, task: u.task });
  }
  const buildings: BuildingView[] = [];
  const blank = { queue: [], training: 0, rally: undefined, running: true, repairing: false, chargeKwTicks: 0, outpost: 0, route: [] };
  for (const b of world.buildings.values()) {
    const own = b.owner === id;
    if (!own && !everything && !world.seesBuilding(id, b)) continue;
    const type = world.buildingType(b);
    const node = world.players[b.owner].grid.node(b.id);
    const shared = {
      id: b.id, type: b.type, owner: b.owner, x: b.x, y: b.y, hp: b.hp, done: b.done, remembered: false,
      progress: b.done ? 1000 : Math.floor((b.progress * 1000) / type.buildTicks), lit: node ? !node.dark && !node.shed : true,
    };
    if (!own) buildings.push({ ...shared, ...blank });
    else {
      const first = b.queue[0];
      buildings.push({
        ...shared, queue: [...b.queue], training: first ? Math.floor(b.trained / world.rules.units[first]!.buildTicks) : 0,
        rally: b.rallyX < 0 ? undefined : [b.rallyX, b.rallyY], running: b.running, repairing: b.repairing,
        chargeKwTicks: node?.chargeKwTicks ?? 0, outpost: b.outpost, route: b.route,
      });
    }
  }
  const shown = new Set(buildings.map((b) => b.id));
  for (const k of player.known.values()) {
    if (shown.has(k.id)) continue;
    const { hp } = world.rules.buildings[k.type]!;
    buildings.push({ ...k, owner: enemy.id, hp, done: true, progress: 1000, lit: true, remembered: true, ...blank });
  }
  const sight = new Uint8Array(player.visible.length);
  for (let c = 0; c < sight.length; c++) sight[c] = everything || player.visible[c] ? 2 : player.explored[c]!;
  return {
    tick: world.tick,
    player: id,
    credits: world.credits(id),
    unitCount: world.unitCount(id),
    units,
    buildings,
    scrap: [...world.scrap.values()].filter((s) => !s.wreck || player.explored[world.map.cellOf(s.x, s.y)]),
    oil: world.oil,
    weather: world.weather,
    grid: { cables: player.grid.cables, islands: player.grid.islands, defenceFirst: player.grid.defenceFirst },
    enemyCables: enemy.grid.cables.filter(([a, b]) => player.known.has(a) && player.known.has(b)),
    unlocked: Object.keys(world.rules.buildings).filter((type) => unlocked(world, id, type)),
    lockdown: { ownTicks: player.lockdownTicks, ownCharge: lockdownCharge(world, player), enemyTicks: enemy.lockdownTicks },
    sight,
    events: events.filter((e) => (e.kind === 'alert' ? e.player === id : sees(e.x, e.y) || (e.kind === 'shot' && sees(e.toX, e.toY)))),
    stats: { own: player.stats, enemy: enemy.stats },
    result,
  };
}

