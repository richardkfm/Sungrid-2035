// A match as plain data, and back again. Everything that decides how it goes on is in here.
// What can be worked out again is not: routes, which building stands on which cell, and the rules themselves.
import { mixHash } from './int.ts';
import { Match } from './match.ts';
import type { FactionId, MapData, Rules } from './types.ts';
import type { Building, OilSeep, Player, Scrap, Unit, Weather, World } from './world.ts';

type SavedGrid = Pick<Player['grid'], 'nodes' | 'cables' | 'switchTimers' | 'defenceFirst' | 'sellFirst' | 'islands' | 'last'>;
type SavedPlayer = Omit<Player, 'id' | 'faction' | 'grid'> & { grid: SavedGrid };

export interface SavedMatch {
  /** Fingerprint of the ground. On another one the buildings might stand in a canal. */
  ground: number;
  tick: number;
  rng: number;
  nextId: number;
  weather: Weather;
  oil: OilSeep[];
  units: Unit[];
  buildings: Building[];
  scrap: Scrap[];
  players: SavedPlayer[];
}

const groundOf = ({ map }: World): number => mixHash(map.size, [...map.terrain]);

/** Still shares its parts with the running match, so copy it before the next tick. */
export function saveMatch({ world }: Match): SavedMatch {
  const { tick, rng, nextId, weather, oil } = world;
  return {
    ground: groundOf(world), tick, rng, nextId, weather, oil,
    units: [...world.units.values()],
    buildings: [...world.buildings.values()],
    scrap: [...world.scrap.values()],
    players: world.players.map(({ id: _, faction: __, grid, ...rest }) => {
      const { nodes, cables, switchTimers, defenceFirst, sellFirst, islands, last } = grid;
      return { ...rest, grid: { nodes, cables, switchTimers, defenceFirst, sellFirst, islands, last } };
    }),
  };
}

/** Takes over the parts of `saved`, so give it a copy of its own. Throws when it does not fit these rules or this map. */
export function restoreMatch(rules: Rules, map: MapData, factions: [FactionId, FactionId], saved: SavedMatch): Match {
  const match = new Match(rules, map, 0, factions);
  const { world } = match;
  if (saved.ground !== groundOf(world)) throw new Error('the map has changed');
  for (const b of world.buildings.values()) world.map.setBuilding(0, b.x, b.y, ...world.buildingType(b).size);
  for (const things of [world.units, world.buildings, world.scrap]) things.clear();

  // Above every saved number, so that the new ones never push out a saved one before they take its number.
  world.nextId = saved.nextId;
  // Everything starts as a new one of its type, so that what an older save does not know yet has its usual value.
  for (const u of saved.units) {
    known(rules.units, u.type);
    const unit = fill(world.addUnit(u.type, u.owner, u.x, u.y), u);
    world.units.delete(world.nextId - 1);
    world.units.set(unit.id, unit);
  }
  for (const b of saved.buildings) {
    known(rules.buildings, b.type);
    for (const type of b.queue) known(rules.units, type);
    const building = fill(world.addBuilding(b.type, b.owner, b.x, b.y), b);
    world.buildings.delete(world.nextId - 1);
    world.buildings.set(building.id, building);
    world.map.setBuilding(building.id, b.x, b.y, ...world.buildingType(b).size);
  }
  for (const s of saved.scrap) world.scrap.set(s.id, s);

  world.players.forEach((p, i) => {
    const { grid, visible, glimpsed, explored, ...rest } = saved.players[i]!;
    p.grid.nodes.length = p.grid.cables.length = 0;
    for (const n of grid.nodes) {
      known({ ...rules.buildings, ...rules.units }, n.type);
      p.grid.add(n.id, n.type, []);
      fill(p.grid.nodes.at(-1)!, n);
    }
    p.grid.cables.push(...grid.cables);
    const { nodes: _, cables: __, ...switches } = grid;
    fill(p.grid, switches);
    p.visible.set(visible);
    p.glimpsed.set(glimpsed);
    p.explored.set(explored);
    for (const k of rest.known.values()) known(rules.buildings, k.type);
    fill(p.stats, rest.stats);
    fill(p, { ...rest, stats: p.stats });
  });
  fill(world.weather, saved.weather);
  const { tick, rng, nextId, oil } = saved;
  fill(world, { tick, rng, nextId, oil });
  world.events = [];
  return match;
}

/** Puts saved values over the usual ones. Names that no longer exist are left out, and other kinds of values are refused. */
export function fill<T extends object>(usual: T, saved: object): T {
  const into = usual as Record<string, unknown>;
  for (const [name, value] of Object.entries(saved)) {
    if (!Object.hasOwn(into, name) || value === undefined) continue;
    const fits = into[name] === undefined || kindOf(value) === kindOf(into[name]);
    if (!fits || (typeof value === 'number' && !Number.isSafeInteger(value))) throw new Error(`the saved ${name} does not fit`);
    into[name] = value;
  }
  return usual;
}

const kindOf = (value: unknown): string => Object.prototype.toString.call(value);

function known(types: Record<string, unknown>, type: string): void {
  if (!Object.hasOwn(types, type)) throw new Error(`there is no ${type} any more`);
}
