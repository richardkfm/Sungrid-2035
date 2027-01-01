// How units get around: shared routes, straight lines where the way is clear, and keeping apart.
import { distance, floorDiv, truncDiv } from './int.ts';
import { cellMiddle, type MoveClass } from './map.ts';
import { CELL_CM } from './types.ts';
import type { Building, Unit, World } from './world.ts';

const DIRECT_CM = 4000;
/** This close to the point the group was sent to, everybody heads for their own place. */
const NEAR_VIA_CM = 1500;
const LOOK_AHEAD = 6;
const MAX_PUSH_CM = 45;
const BUCKET_CM = 800;
/** Farther than any two points on a map. */
const FAR_CM = 1_000_000;

/**
 * Moves a unit one tick towards a point, or to the nearest side of a building around that point.
 * True once it is within `stopCm`, or cannot get closer.
 */
export function moveTowards(world: World, u: Unit, x: number, y: number, stopCm: number, building?: Building): boolean {
  const left = distance(u.x, u.y, x, y);
  if (left <= stopCm) return true;
  const type = world.unitType(u);
  const [aimX, aimY] = type.move === 'air' ? [x, y] : waypoint(world, u, x, y, left, type.move, building);
  const gap = distance(u.x, u.y, aimX, aimY);
  if (gap > 0) {
    if (type.move === 'wheels') u.lights = world.rules.match.night.lightsTicks;
    const stride = Math.min(type.speedCm, gap);
    slide(world, u, truncDiv((aimX - u.x) * stride, gap), truncDiv((aimY - u.y) * stride, gap));
  }
  return givesUp(world, u, distance(u.x, u.y, x, y));
}

/** Forget earlier progress. Call whenever a unit gets a new goal. */
export function startMoving(u: Unit): void {
  u.bestCm = FAR_CM;
  u.patience = 0;
}

/** Once a second, checks that the unit still gets closer. Crowds settle around their goal this way. */
function givesUp(world: World, u: Unit, left: number): boolean {
  if ((world.tick + u.id) % 10 !== 0) return false;
  if (u.bestCm - left >= 80 || left > u.bestCm + 1500) {
    u.bestCm = left;
    u.patience = 0;
    return false;
  }
  u.patience++;
  return u.patience >= (left < 1600 ? 3 : 15);
}

function waypoint(world: World, u: Unit, x: number, y: number, left: number, how: MoveClass, building?: Building): [number, number] {
  const { map, paths } = world;
  const cell = map.cellOf(u.x, u.y);
  if (left < DIRECT_CM && map.clearLine(u.x, u.y, x, y, how)) return [x, y];
  const together = x === u.goalX && y === u.goalY && distance(u.x, u.y, u.viaX, u.viaY) > NEAR_VIA_CM;
  const end = together ? map.cellOf(u.viaX, u.viaY) : map.cellOf(x, y);
  const field = building ? fieldTo(world, building, how) : fieldToCell(world, map.nearestPassable(end, how), how);
  if (!map.passable(cell, how) || !paths.reaches(field, cell)) return middleOf(world, map.nearestPassable(cell, how));
  let at = cell;
  let aim: [number, number] = middleOf(world, cell);
  for (let i = 0; i < LOOK_AHEAD; i++) {
    const next = paths.next(field, at);
    if (next < 0) break;
    const middle = middleOf(world, next);
    if (i > 0 && !map.clearLine(u.x, u.y, middle[0], middle[1], how)) break;
    aim = middle;
    at = next;
  }
  return aim;
}

const fieldToCell = (world: World, cell: number, how: MoveClass): Int32Array => world.paths.field(`cell ${cell}`, () => [cell], how);

/** Routes to whichever side of a building is easiest to reach. */
export function fieldTo(world: World, b: Building, how: MoveClass): Int32Array {
  const [w, d] = world.buildingType(b).size;
  return world.paths.field(`building ${b.id}`, () => world.map.around(b.x, b.y, w, d, how), how);
}

const middleOf = (world: World, cell: number): [number, number] => [
  cellMiddle(cell % world.map.size),
  cellMiddle(floorDiv(cell, world.map.size)),
];

/** Moves by an offset, slipping along walls instead of stopping at them. */
function slide(world: World, u: Unit, dx: number, dy: number): void {
  const { map } = world;
  const { move } = world.unitType(u);
  const limit = map.size * CELL_CM - 1;
  const nx = Math.max(0, Math.min(limit, u.x + dx));
  const ny = Math.max(0, Math.min(limit, u.y + dy));
  // A unit caught inside an obstacle may always walk out.
  if (move === 'air' || map.passableAt(nx, ny, move) || !map.passableAt(u.x, u.y, move)) {
    u.x = nx;
    u.y = ny;
  } else if (map.passableAt(nx, u.y, move)) u.x = nx;
  else if (map.passableAt(u.x, ny, move)) u.y = ny;
}

/** Pushes overlapping units apart. Ground units and drones do not touch each other. */
export function keepApart(world: World): void {
  const buckets = new Map<number, Unit[]>();
  const keyOf = (u: Unit) => floorDiv(u.y, BUCKET_CM) * 1000 + floorDiv(u.x, BUCKET_CM);
  for (const u of world.units.values()) {
    const key = keyOf(u);
    const list = buckets.get(key);
    if (list) list.push(u);
    else buckets.set(key, [u]);
  }
  for (const u of world.units.values()) {
    const type = world.unitType(u);
    const key = keyOf(u);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const other of buckets.get(key + dy * 1000 + dx) ?? []) {
          if (other.id <= u.id) continue;
          const otherType = world.unitType(other);
          if ((type.move === 'air') !== (otherType.move === 'air')) continue;
          const room = type.radiusCm + otherType.radiusCm;
          const gap = distance(u.x, u.y, other.x, other.y);
          if (gap >= room) continue;
          const push = Math.min(MAX_PUSH_CM, floorDiv(room - gap, 2) + 1);
          // Exactly on top of each other: part along a fixed direction.
          const px = gap === 0 ? push : truncDiv((other.x - u.x) * push, gap);
          const py = gap === 0 ? 0 : truncDiv((other.y - u.y) * push, gap);
          slide(world, u, -px, -py);
          slide(world, other, px, py);
        }
      }
    }
  }
}

/** Gives every unit of a group its own place around a point, so they do not fight for one spot. */
export function formation(world: World, units: Unit[], x: number, y: number, avoid: Unit[] = []): void {
  const spacing = units.reduce((s, u) => Math.max(s, world.unitType(u).radiusCm * 2 + 120), 0);
  const free = [...units];
  for (let ring = 0; free.length > 0; ring++) {
    for (let j = -ring; j <= ring && free.length > 0; j++) {
      const edge = j === -ring || j === ring;
      for (let i = -ring; i <= ring && free.length > 0; i += edge || ring === 0 ? 1 : 2 * ring) {
        const slotX = x + i * spacing;
        const slotY = y + j * spacing;
        let best = 0;
        for (let k = 1; k < free.length; k++) {
          if (distance(free[k]!.x, free[k]!.y, slotX, slotY) < distance(free[best]!.x, free[best]!.y, slotX, slotY)) best = k;
        }
        const u = free[best]!;
        const { move } = world.unitType(u);
        const how = move === 'air' ? 'foot' : move;
        const taken = ring <= 12 && avoid.some((o) => distance(o.goalX, o.goalY, slotX, slotY) < spacing);
        if (!taken && (move === 'air' || world.map.passableAt(slotX, slotY, how))) {
          free.splice(best, 1);
          setGoal(u, slotX, slotY);
          [u.viaX, u.viaY] = [x, y];
        } else if (ring > 12) {
          free.splice(best, 1);
          const [mx, my] = middleOf(world, world.map.nearestPassable(world.map.cellOf(x, y), how));
          setGoal(u, mx, my);
        }
      }
    }
  }
}

export function setGoal(u: Unit, x: number, y: number): void {
  u.goalX = x;
  u.goalY = y;
  u.viaX = x;
  u.viaY = y;
  u.homeX = x;
  u.homeY = y;
  startMoving(u);
}
