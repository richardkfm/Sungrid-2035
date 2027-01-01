// What one player may know, copied out of the world. The picture and the interface get this and nothing else.
import { daylightPermille, lockdownCharge, nextTwilight, priceMilli, soldKw, sunlightPermille } from './surroundings.ts';
import { unlocked } from './construction.ts';
import { forecast } from './programmes.ts';
import type { IslandReport } from './grid.ts';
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
  /** What the own Battery Truck holds, and whether it is part of the grid right now. */
  chargeKwTicks: number;
  plugged: boolean;
  /** Drives with its headlights on, which matters at night. */
  lights: boolean;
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
  /** Ticks it stays off after a cyber attack. */
  hackedTicks: number;
  /** Only remembered: nobody sees it right now. */
  remembered: boolean;
  queue: string[];
  /** Training of the first unit in the queue, in permille. */
  training: number;
  rally: [number, number] | undefined;
  running: boolean;
  repairing: boolean;
  chargeKwTicks: number;
  /** What it produces right now. */
  outputKw: number;
  outpost: number;
  route: number[];
}

export interface GridView {
  cables: [number, number][];
  islands: IslandReport[];
  defenceFirst: boolean;
  sellFirst: boolean;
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
  /** What Solar Fields get right now, clouds and night together. */
  sunlightPermille: number;
  /** 1000 by day, 0 at night. */
  daylightPermille: number;
  /** When it gets dark or light again. Nothing in a match without nights. */
  twilight: ReturnType<typeof nextTwilight>;
  grid: GridView;
  /** Thousandths of a Credit for a MW in one minute. Everybody sees the price, so it tells when somebody sells. */
  priceMilli: number;
  /** Cables between enemy buildings the player knows. Working out the weak spot is part of scouting. */
  enemyCables: [number, number][];
  /** Whether the player's own Data Centre runs. */
  online: boolean;
  /** What it works on, and the ticks it has gathered for the next cyber attack. */
  gridProgramme: boolean;
  hackCharge: number;
  /** Building types that may be ordered now, Credits aside. */
  unlocked: string[];
  /** `wins`: false when this match is played without it. */
  lockdown: { wins: boolean; ownTicks: number; ownCharge: number; enemyTicks: number };
  /** Per cell: 0 never seen, 1 seen before, 2 in sight. */
  sight: Uint8Array;
  events: GameEvent[];
  stats: { own: Player['stats']; enemy: Player['stats'] };
  result: Result | undefined;
}

export function viewFor(world: World, id: PlayerId, events: GameEvent[], result: Result | undefined, everything = false): PlayerView {
  // `everything` lifts the fog of war. For pictures of a match, never for a player.
  // Muzzle flashes and explosions are lights, too.
  const notices = (x: number, y: number) => everything || world.seesLight(id, x, y);
  const player = world.players[id];
  const enemy = world.players[id === 0 ? 1 : 0];
  const units: UnitView[] = [];
  for (const u of world.units.values()) {
    if (u.owner !== id && !everything && !world.seesUnit(id, u)) continue;
    const plug = u.owner === id && world.unitType(u).store ? player.grid.node(u.id) : undefined;
    units.push({ id: u.id, type: u.type, owner: u.owner, x: u.x, y: u.y, hp: u.hp, cargo: u.cargo, ammo: u.ammo, chargeKwTicks: u.owner === id ? (plug?.chargeKwTicks ?? u.chargeKwTicks) : 0, plugged: plug !== undefined, lights: u.lights > 0, task: u.task });
  }
  const buildings: BuildingView[] = [];
  const blank = { queue: [], training: 0, rally: undefined, running: true, repairing: false, chargeKwTicks: 0, outputKw: 0, outpost: 0, route: [] };
  for (const b of world.buildings.values()) {
    const own = b.owner === id;
    if (!own && !everything && !world.seesBuilding(id, b)) continue;
    const type = world.buildingType(b);
    const node = world.players[b.owner].grid.node(b.id);
    const shared = {
      id: b.id, type: b.type, owner: b.owner, x: b.x, y: b.y, hp: b.hp, done: b.done, remembered: false,
      progress: b.done ? 1000 : Math.floor((b.progress * 1000) / type.buildTicks), lit: node ? !node.dark && !node.shed && node.hacked === 0 : true, hackedTicks: node?.hacked ?? 0,
    };
    if (!own) buildings.push({ ...shared, ...blank });
    else {
      const first = b.queue[0];
      buildings.push({
        ...shared, queue: [...b.queue], training: first ? Math.floor(b.trained / world.rules.units[first]!.buildTicks) : 0,
        rally: b.rallyX < 0 ? undefined : [b.rallyX, b.rallyY], running: b.running, repairing: b.repairing,
        chargeKwTicks: node?.chargeKwTicks ?? 0, outputKw: node && !node.dark ? player.grid.outputKw(node) : 0, outpost: b.outpost, route: b.route,
      });
    }
  }
  const shown = new Set(buildings.map((b) => b.id));
  for (const k of player.known.values()) {
    if (shown.has(k.id)) continue;
    const { hp } = world.rules.buildings[k.type]!;
    buildings.push({ ...k, owner: enemy.id, hp, done: true, progress: 1000, lit: true, hackedTicks: 0, remembered: true, ...blank });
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
    weather: forecast(world, player),
    sunlightPermille: sunlightPermille(world),
    daylightPermille: daylightPermille(world.rules.match, world.tick),
    twilight: nextTwilight(world.rules.match, world.tick),
    grid: { cables: player.grid.cables, islands: player.grid.islands, defenceFirst: player.grid.defenceFirst, sellFirst: player.grid.sellFirst },
    priceMilli: priceMilli(world.rules.match, sunlightPermille(world), soldKw(player) + soldKw(enemy)),
    enemyCables: enemy.grid.cables.filter(([a, b]) => player.known.has(a) && player.known.has(b)),
    online: world.online(id),
    gridProgramme: player.gridProgramme,
    hackCharge: player.hackCharge,
    unlocked: Object.keys(world.rules.buildings).filter((type) => unlocked(world, id, type)),
    lockdown: { wins: world.rules.match.lockdown.wins, ownTicks: player.lockdownTicks, ownCharge: lockdownCharge(world, player), enemyTicks: enemy.lockdownTicks },
    sight,
    events: events.filter((e) => (e.kind === 'alert' ? e.player === id : notices(e.x, e.y) || (e.kind === 'shot' && notices(e.toX, e.toY)))),
    stats: { own: player.stats, enemy: enemy.stats },
    result,
  };
}

