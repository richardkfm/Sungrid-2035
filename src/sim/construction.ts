// Placing buildings, joining them with cables, and what buildings do each tick.
import { worksAlone } from './grid.ts';
import { ceilDiv, distance, floorDiv, permille } from './int.ts';
import { OPEN, cellMiddle, type GameMap } from './map.ts';
import { fieldTo, formation } from './movement.ts';
import { CELL_CM, type BuildingType, type FactionId, type PlayerId, type Rules } from './types.ts';
import type { Building, World } from './world.ts';

/** What a building looks like to somebody who only plans. The interface has these too. */
export interface Site {
  id: number;
  type: string;
  owner: PlayerId;
  x: number;
  y: number;
  done: boolean;
}

export interface Plan {
  rules: Rules;
  map: GameMap;
  buildings: Iterable<Site>;
  oil: { x: number; y: number; burning: number }[];
  /** Old industrial sites, by cell. */
  scrap: { x: number; y: number }[];
  connections: { x: number; y: number }[];
  player: PlayerId;
  sees: (cell: number) => boolean;
  /** Whether the planner knows of a building on this cell. An unseen enemy building may still be in the way. */
  occupied: (cell: number) => boolean;
}

const middle = (rules: Rules, s: { type: string; x: number; y: number }): [number, number] => {
  const [w, d] = rules.buildings[s.type]!.size;
  return [s.x * CELL_CM + floorDiv(w * CELL_CM, 2), s.y * CELL_CM + floorDiv(d * CELL_CM, 2)];
};

/** Top left cell of a building whose middle is on the given cell. */
export function cornerFor(rules: Rules, type: string, cx: number, cy: number): [number, number] {
  const [w, d] = rules.buildings[type]!.size;
  return [cx - floorDiv(w, 2), cy - floorDiv(d, 2)];
}

/** Whether a faction may build or train this at all. Nobody gets what belongs to another one. */
export const builds = (rules: Rules, faction: FactionId, type: string): boolean =>
  Object.entries(rules.factions).every(([id, f]) => id === faction || !f.own.includes(type));

/** Why a building cannot stand here, in words for the player. Undefined when it can. */
export function placementProblem(plan: Plan, type: string, cx: number, cy: number): string | undefined {
  const { rules, map } = plan;
  const kind = rules.buildings[type]!;
  const [w, d] = kind.size;
  const [left, top] = cornerFor(rules, type, cx, cy);
  if (left < 1 || top < 1 || left + w >= map.size || top + d >= map.size) return 'Outside the map';
  if (kind.offGrid === 'well') {
    const seep = plan.oil.find((o) => o.x === cx && o.y === cy);
    if (!seep) return map.fuel === 'gas' ? 'Goes on a gas source' : 'Goes on an oil seep';
    if (seep.burning > 0) return 'The well is still burning';
    if (!plan.sees(cy * map.size + cx)) return 'Send a unit there first';
  }
  if (kind.exportKw) {
    if (!plan.connections.some((c) => c.x === cx && c.y === cy)) return 'Goes on a connection point';
    if (!plan.sees(cy * map.size + cx)) return 'Send a unit there first';
  }
  for (let y = top; y < top + d; y++) {
    for (let x = left; x < left + w; x++) {
      if (map.terrain[y * map.size + x] !== OPEN) return 'Needs open, level ground';
    }
  }
  // A free row all around, so units can always pass.
  for (let y = top - 1; y <= top + d; y++) {
    for (let x = left - 1; x <= left + w; x++) if (plan.occupied(y * map.size + x)) return 'Too close to another building';
  }
  if (kind.offGrid !== 'well' && !kind.exportKw) {
    if (plan.oil.some((o) => o.x >= left - 3 && o.x <= left + w + 2 && o.y >= top - 3 && o.y <= top + d + 2)) return `Would block the ${map.fuel === 'gas' ? 'gas source' : 'oil seep'}`;
    if (plan.scrap.some((s) => s.x >= left - 4 && s.x <= left + w + 3 && s.y >= top - 4 && s.y <= top + d + 3)) return 'Would block the scrap';
    if (plan.connections.some((c) => c.x >= left - 3 && c.x <= left + w + 2 && c.y >= top - 3 && c.y <= top + d + 2)) return 'Would block the connection point';
    const [mx, my] = middle(rules, { type, x: left, y: top });
    const gapTo = (b: Site) => distance(mx, my, ...middle(rules, b));
    let near = false;
    for (const b of plan.buildings) {
      if (b.owner !== plan.player) continue;
      if (kind.apartCm && b.type === type && gapTo(b) < kind.apartCm) return `Needs ${floorDiv(kind.apartCm, 100)} m to the next ${kind.name}`;
      if (!b.done) continue;
      if (gapTo(b) <= rules.match.buildReachCm) near = true;
    }
    if (!near) return 'Too far from your buildings';
  }
  return undefined;
}

/** A second one keeps a building in the grid when the first falls. */
const HUBS_PER_BUILDING = 2;

/**
 * The cables a new building gets. A hub joins everything in its reach. Anything else joins the two nearest hubs
 * that reach it, or its nearest neighbour when there is no hub. Turrets are no neighbours: they pass nothing on. A Grid Link gets its cables at any distance.
 */
export function cablesFor(rules: Rules, buildings: Iterable<Site>, player: PlayerId, type: string, left: number, top: number): number[] {
  const kind = rules.buildings[type]!;
  if (!usesGrid(kind)) return [];
  const [x, y] = middle(rules, { type, x: left, y: top });
  const near: { id: number; gap: number; reachCm: number; turret: boolean }[] = [];
  for (const b of buildings) {
    const other = rules.buildings[b.type]!;
    if (b.owner !== player || !b.done || !usesGrid(other)) continue;
    const [bx, by] = middle(rules, b);
    near.push({ id: b.id, gap: distance(x, y, bx, by), reachCm: other.hubReachCm ?? 0, turret: worksAlone(other) });
  }
  near.sort((a, b) => a.gap - b.gap || a.id - b.id);
  const { hubReachCm } = kind;
  if (hubReachCm) return near.filter((n) => n.gap <= hubReachCm).map((n) => n.id);
  const hubs = near.filter((n) => n.reachCm > 0 && (kind.exportKw || n.gap <= n.reachCm)).slice(0, HUBS_PER_BUILDING);
  if (hubs.length > 0) return hubs.map((n) => n.id);
  return near.filter((n) => n.gap <= rules.grid.neighbourReachCm && !n.turret).slice(0, 1).map((n) => n.id);
}

export function planFor(world: World, player: PlayerId): Plan {
  const { visible, known } = world.players[player];
  const occupied = (cell: number) => {
    const id = world.map.buildingAt[cell]!;
    return id !== 0 && (known.has(id) || world.buildings.get(id)?.owner === player);
  };
  return { rules: world.rules, map: world.map, buildings: world.buildings.values(), oil: world.oil, scrap: world.scrapSites, connections: world.connections, player, sees: (cell) => visible[cell] === 1, occupied };
}

/** Whether the player has what a building needs, apart from Credits and ground. */
export function unlocked(world: World, player: PlayerId, type: string): boolean {
  const kind = world.rules.buildings[type];
  if (!kind || !builds(world.rules, world.players[player].faction, type) || !world.owns(player, 'headquarters')) return false;
  if (kind.needs && !world.owns(player, kind.needs)) return false;
  return kind.limit === undefined || world.buildingsOf(player, (_, b) => b.type === type).length < kind.limit;
}

export function build(world: World, player: PlayerId, type: string, cx: number, cy: number): Building | undefined {
  if (!unlocked(world, player, type) || world.rules.buildings[type]!.offGrid === 'pipeline') return undefined;
  if (placementProblem(planFor(world, player), type, cx, cy)) return undefined;
  const [left, top] = cornerFor(world.rules, type, cx, cy);
  if (hiddenInTheWay(world, type, left, top)) {
    world.alert(player, 'blocked', cellMiddle(cx), cellMiddle(cy));
    return undefined;
  }
  if (!world.spend(player, world.rules.buildings[type]!.credits)) return undefined;
  return world.addBuilding(type, player, left, top);
}

/** An enemy building this player has never seen, or one next to it. */
function hiddenInTheWay(world: World, type: string, left: number, top: number): boolean {
  const [w, d] = world.rules.buildings[type]!.size;
  for (let y = top - 1; y <= top + d; y++) for (let x = left - 1; x <= left + w; x++) if (world.map.buildingAt[y * world.map.size + x] !== 0) return true;
  return false;
}

/** Lays a pipeline from an outpost to the nearest Gas Plant, with a pumping station halfway. */
export function layPipeline(world: World, player: PlayerId, outpostId: number): Building | undefined {
  const outpost = world.buildings.get(outpostId);
  if (!outpost || outpost.owner !== player || !outpost.done || world.buildingType(outpost).offGrid !== 'well') return undefined;
  if (pipelineOf(world, outpost.id)) return undefined;
  const from = world.middle(outpost);
  let plant: Building | undefined;
  let gap = Infinity;
  for (const b of world.buildingsOf(player, (t) => t.fuelKw !== undefined)) {
    const at = world.middle(b);
    const d = distance(from.x, from.y, at.x, at.y);
    if (d < gap) [plant, gap] = [b, d];
  }
  if (!plant) return undefined;
  const { map, paths } = world;
  const field = fieldTo(world, plant, 'wheels');
  const route = [map.nearestPassable(map.cellOf(from.x, from.y), 'wheels')];
  while (route.length < 600) {
    const next = paths.next(field, route[route.length - 1]!);
    if (next < 0) break;
    route.push(next);
  }
  const spot = pumpSpot(world, route);
  const type = world.rules.buildings.pipeline!;
  if (!spot || !world.spend(player, type.credits)) return undefined;
  const pump = world.addBuilding('pipeline', player, spot[0], spot[1]);
  pump.outpost = outpost.id;
  pump.route = route.filter((_, i) => i % 3 === 0 || i === route.length - 1);
  return pump;
}

/** Free ground for the pumping station, as close to the middle of the route as possible. */
function pumpSpot(world: World, route: number[]): [number, number] | undefined {
  const { map } = world;
  const half = floorDiv(route.length, 2);
  for (let i = 0; i < route.length; i++) {
    const cell = route[half + (i % 2 === 0 ? 1 : -1) * floorDiv(i + 1, 2)];
    if (cell === undefined) continue;
    const x = cell % map.size;
    const y = floorDiv(cell, map.size);
    let free = x > 2 && y > 2 && x < map.size - 4 && y < map.size - 4;
    for (let j = y - 1; free && j <= y + 2; j++) for (let k = x - 1; k <= x + 2; k++) if (!map.passable(j * map.size + k, 'wheels')) free = false;
    if (free) return [x, y];
  }
  return undefined;
}

export const pipelineOf = (world: World, outpost: number): Building | undefined => {
  for (const b of world.buildings.values()) if (b.outpost === outpost) return b;
  return undefined;
};

/** Wells and pumps work without any connection. */
export const usesGrid = (type: BuildingType): boolean =>
  [type.hubReachCm, type.load, type.store, type.steadyKw, type.solarKw, type.windKw, type.fuelKw, type.exportKw].some((x) => x !== undefined);

/** A finished building starts working: it joins the grid and brings its free unit. */
export function finish(world: World, b: Building): void {
  const type = world.buildingType(b);
  b.done = true;
  b.progress = type.buildTicks;
  if (usesGrid(type)) {
    const { grid } = world.players[b.owner];
    grid.add(b.id, b.type, cablesFor(world.rules, others(world, b), b.owner, b.type, b.x, b.y));
    // A Grid Link far outside is in no hub's reach, so a new hub takes it back in.
    if (type.hubReachCm) for (const link of world.buildingsOf(b.owner, (t, o) => t.exportKw !== undefined && o.done)) if (grid.hubsOf(link.id) < HUBS_PER_BUILDING) grid.join(link.id, b.id);
  }
  if (type.freeUnit && world.unitCount(b.owner) < world.rules.match.unitLimit) release(world, b, type.freeUnit);
}

function* others(world: World, except: Building): Generator<Building> {
  for (const b of world.buildings.values()) if (b.id !== except.id) yield b;
}

/** Puts a new unit in front of its building and sends it to the rally point. */
function release(world: World, b: Building, unitType: string): void {
  const type = world.buildingType(b);
  const at = world.middle(b);
  const kind = world.rules.units[unitType]!;
  let { x, y } = at;
  if (kind.move !== 'air') {
    const door = (b.y + type.size[1]) * world.map.size + b.x + floorDiv(type.size[0], 2);
    const cell = world.map.nearestPassable(Math.min(door, world.map.terrain.length - 1), kind.move);
    x = cellMiddle(cell % world.map.size);
    y = cellMiddle(floorDiv(cell, world.map.size));
  }
  const unit = world.addUnit(unitType, b.owner, x, y);
  if (unit.task !== 'idle') return;
  // Lines up beside those who are already waiting there.
  const waiting = [...world.units.values()].filter((u) => u.owner === b.owner && u.id !== unit.id);
  if (b.rallyX >= 0) formation(world, [unit], b.rallyX, b.rallyY, waiting);
  else formation(world, [unit], x, y + 900, waiting);
  unit.task = 'attackMove';
}

/** Full speed with power, and whatever the building manages without. In permille. */
export const workingSpeed = (world: World, b: Building): number =>
  world.players[b.owner].grid.powered(b.id) ? 1000 : (world.buildingType(b).unpoweredPermille ?? 1000);

export function sell(world: World, b: Building): void {
  const { credits } = world.buildingType(b);
  world.players[b.owner].milliCredits += permille(credits, b.done ? world.rules.match.sellPermille : 1000) * 1000;
  for (const unit of b.queue) world.players[b.owner].milliCredits += world.rules.units[unit]!.credits * 1000;
  world.removeBuilding(b);
}

export function stepBuildings(world: World): void {
  for (const b of [...world.buildings.values()]) {
    const type = world.buildingType(b);
    if (!b.done) {
      b.progress++;
      b.hp = Math.min(type.hp, b.hp + ceilDiv(permille(type.hp, 900), type.buildTicks));
      if (b.progress >= type.buildTicks) {
        finish(world, b);
        const at = world.middle(b);
        world.alert(b.owner, 'buildingDone', at.x, at.y, 0, b.type);
      }
      continue;
    }
    if (b.queue.length > 0) train(world, b);
    if (b.repairing) repair(world, b);
    if (type.offGrid === 'well') keepTanker(world, b);
  }
}

function train(world: World, b: Building): void {
  const unit = b.queue[0]!;
  if (world.rules.units[unit]!.offlinePermille && !world.online(b.owner)) return;
  b.trained += workingSpeed(world, b);
  if (b.trained < world.rules.units[unit]!.buildTicks * 1000) return;
  b.trained = 0;
  b.queue.shift();
  release(world, b, unit);
  const at = world.middle(b);
  world.alert(b.owner, 'unitReady', at.x, at.y, 0, unit);
}

function repair(world: World, b: Building): void {
  const { hp } = world.buildingType(b);
  const { repairHpPerTick, repairHpPerCredit } = world.rules.match;
  if (b.hp >= hp) {
    b.repairing = false;
    return;
  }
  if (b.repairDebtHp <= 0) {
    if (!world.spend(b.owner, 1)) return;
    b.repairDebtHp += repairHpPerCredit;
  }
  b.hp = Math.min(hp, b.hp + repairHpPerTick);
  b.repairDebtHp -= repairHpPerTick;
}

/** An outpost without a pipeline lives on one tanker, and gets a new one some time after losing it. */
function keepTanker(world: World, b: Building): void {
  if (world.units.has(b.tanker)) return;
  if (b.tankerWait > 0) {
    b.tankerWait--;
    return;
  }
  const { size } = world.map;
  const cell = world.map.nearestPassable((b.y + 5) * size + b.x + 3, 'wheels');
  const tanker = world.addUnit('tanker', b.owner, cellMiddle(cell % size), cellMiddle(floorDiv(cell, size)));
  tanker.task = 'fuel';
  tanker.target = b.id;
  b.tanker = tanker.id;
  b.tankerWait = world.rules.match.tankerReplaceTicks;
}
