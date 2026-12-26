// Working units: haulers bring scrap, tankers bring oil, engineers repair, drones reload, Battery Trucks join the grid.
import { settle } from './combat.ts';
import { distance, permille } from './int.ts';
import { usesGrid, workingSpeed } from './construction.ts';
import { cellMiddle } from './map.ts';
import { moveTowards, startMoving } from './movement.ts';
import type { BuildingType } from './types.ts';
import type { Building, Player, Scrap, Unit, World } from './world.ts';

const WORK_REACH_CM = 650;
const UNLOAD_PER_TICK = 24;
const REARM_TICKS = 25;
const MEND_REACH_CM = 900;
const MEND_LOOK_CM = 2600;
const SLACK_CM = 400;

function nearestOwn(world: World, u: Unit, matches: (type: BuildingType, b: Building) => boolean): Building | undefined {
  let best: Building | undefined;
  let bestGap = Infinity;
  for (const b of world.buildings.values()) {
    if (b.owner !== u.owner || !b.done || !matches(world.buildingType(b), b)) continue;
    const gap = world.distanceToBuilding(u.x, u.y, b);
    if (gap < bestGap) {
      best = b;
      bestGap = gap;
    }
  }
  return best;
}

/** Drives up to a building. True when it is close enough to work. */
function driveTo(world: World, u: Unit, b: Building): boolean {
  if (world.distanceToBuilding(u.x, u.y, b) <= WORK_REACH_CM) return true;
  const at = world.middle(b);
  if (moveTowards(world, u, at.x, at.y, 100, b)) startMoving(u);
  return false;
}

/** The nearest scrap that is worth the way, measured from the yard. */
export function pickScrap(world: World, u: Unit): Scrap | undefined {
  const yard = nearestOwn(world, u, (t) => t.dropOff === true);
  const from = yard ? world.middle(yard) : u;
  const { explored } = world.players[u.owner];
  let best: Scrap | undefined;
  let bestGap = Infinity;
  for (const s of world.scrap.values()) {
    // The old industrial sites are on every map. Wrecks have to be found.
    if (s.wreck && !explored[world.map.cellOf(s.x, s.y)]) continue;
    const gap = distance(from.x, from.y, s.x, s.y);
    if (gap < bestGap && (!s.wreck || gap < 6000)) {
      best = s;
      bestGap = gap;
    }
  }
  return best;
}

/** The next wreck beside the last one, so that a hauler sent to a battlefield clears it. */
function nextWreck(world: World, u: Unit): Scrap | undefined {
  let best: Scrap | undefined;
  let bestGap = world.rules.match.wreckSearchCm;
  for (const s of world.scrap.values()) {
    if (!s.wreck || !world.sees(u.owner, s.x, s.y)) continue;
    const gap = distance(u.x, u.y, s.x, s.y);
    if (gap < bestGap) [best, bestGap] = [s, gap];
  }
  return best;
}

export function stepHauler(world: World, u: Unit): void {
  const type = world.unitType(u);
  if (u.task === 'move') {
    if (moveTowards(world, u, u.goalX, u.goalY, 100)) settle(u);
    return;
  }
  if (u.task !== 'harvest') return;
  const scrap = world.scrap.get(u.target) ?? nextWreck(world, u) ?? pickScrap(world, u);
  u.target = scrap?.id ?? 0;
  const times = scrap?.wreck ? world.rules.match.wreckLoad : 1;
  const room = type.cargo! * times;
  const full = u.cargo >= room || (!scrap && u.cargo > 0);
  // `focus` remembers that it is on the way home, so a half unloaded hauler finishes first.
  if (full) u.focus = 1;
  if (u.focus === 1) {
    const yard = nearestOwn(world, u, (t) => t.dropOff === true);
    if (!yard || !driveTo(world, u, yard)) return;
    // Without power the yard unloads by hand.
    const amount = Math.min(u.cargo, permille(UNLOAD_PER_TICK, workingSpeed(world, yard)));
    u.cargo -= amount;
    world.earn(u.owner, amount);
    if (u.cargo === 0) {
      u.focus = 0;
      startMoving(u);
    }
    return;
  }
  if (!scrap) return;
  if (distance(u.x, u.y, scrap.x, scrap.y) > WORK_REACH_CM) {
    if (moveTowards(world, u, scrap.x, scrap.y, 100)) startMoving(u);
    return;
  }
  const amount = Math.min(type.loadPerTick! * times, scrap.amount, room - u.cargo);
  u.cargo += amount;
  if (scrap.wreck) world.players[u.owner].stats.salvaged += amount;
  const low = permille(scrap.full, world.rules.match.scrapLowPermille);
  if (!scrap.wreck && scrap.amount > low && scrap.amount - amount <= low) warnOfLowScrap(world, scrap);
  scrap.amount -= amount;
  if (scrap.amount <= 0) world.scrap.delete(scrap.id);
  if (u.cargo >= room) startMoving(u);
}

/** Tells everybody whose haulers live on this pile, not only the one who took the last load. */
function warnOfLowScrap(world: World, scrap: Scrap): void {
  for (const p of world.players) {
    if ([...world.units.values()].some((u) => u.owner === p.id && u.task === 'harvest' && u.target === scrap.id)) world.alert(p.id, 'scrapLow', scrap.x, scrap.y);
  }
}

/** Shuttles between its outpost and the nearest Gas Plant. */
export function stepTanker(world: World, u: Unit): void {
  const outpost = world.buildings.get(u.target);
  if (!outpost) {
    world.units.delete(u.id);
    return;
  }
  const plant = nearestOwn(world, u, (t) => t.fuelKw !== undefined);
  const goal = u.cargo > 0 && plant ? plant : outpost;
  if (!driveTo(world, u, goal) || !plant) return;
  u.cooldown++;
  if (u.cooldown < 30) return;
  u.cooldown = 0;
  u.cargo = u.cargo > 0 ? 0 : 1;
  startMoving(u);
}

export function stepEngineer(world: World, u: Unit): void {
  const power = world.unitType(u).repairPerTick!;
  if (u.task === 'move' || u.task === 'attackMove') {
    if (moveTowards(world, u, u.goalX, u.goalY, 60)) settle(u);
    return;
  }
  for (const seep of world.oil) {
    if (seep.burning === 0 || distance(u.x, u.y, cellMiddle(seep.x), cellMiddle(seep.y)) > 1400) continue;
    seep.burning = Math.max(0, seep.burning - world.rules.match.engineerDousesTicks);
    return;
  }
  const ordered = u.task === 'mend';
  let building: Building | undefined;
  let unit: Unit | undefined;
  let best = MEND_LOOK_CM;
  for (const b of world.buildings.values()) {
    if (b.owner !== u.owner || !b.done || b.hp >= world.buildingType(b).hp || (ordered && b.id !== u.target)) continue;
    const gap = world.distanceToBuilding(u.homeX, u.homeY, b);
    if (gap < best || ordered) [building, best] = [b, gap];
  }
  for (const v of world.units.values()) {
    const { armour, hp } = world.unitType(v);
    if (v.owner !== u.owner || armour === 'infantry' || v.hp >= hp || (ordered && v.id !== u.target)) continue;
    const gap = distance(u.homeX, u.homeY, v.x, v.y);
    if (gap < best || ordered) [unit, building, best] = [v, undefined, gap];
  }
  const at = unit ?? (building && world.middle(building));
  if (!at) {
    if (ordered) settle(u);
    else if (distance(u.x, u.y, u.homeX, u.homeY) > 400) moveTowards(world, u, u.homeX, u.homeY, 200);
    return;
  }
  const gap = building ? world.distanceToBuilding(u.x, u.y, building) : distance(u.x, u.y, at.x, at.y);
  if (gap > MEND_REACH_CM) {
    if (moveTowards(world, u, at.x, at.y, 100, building)) startMoving(u);
    return;
  }
  if (building) building.hp = Math.min(world.buildingType(building).hp, building.hp + power);
  else if (unit) unit.hp = Math.min(world.unitType(unit).hp, unit.hp + power);
}

/** Empty drones wait on a powered pad until they are loaded, then return to their target. */
export function stepRearming(world: World, u: Unit): void {
  const { grid } = world.players[u.owner];
  const pad = nearestOwn(world, u, (t, b) => t.rearms === true && grid.powered(b.id)) ?? nearestOwn(world, u, (t) => t.rearms === true);
  if (!pad) {
    settle(u);
    return;
  }
  const at = world.middle(pad);
  if (!moveTowards(world, u, at.x, at.y, 500) || !grid.powered(pad.id)) return;
  if (world.unitType(u).offlinePermille && !world.online(u.owner)) return;
  u.cooldown++;
  if (u.cooldown < REARM_TICKS) return;
  u.cooldown = 0;
  u.ammo++;
  if (u.ammo < world.unitType(u).ammo!) return;
  startMoving(u);
  if (world.buildings.has(u.target) || world.units.has(u.target)) u.task = 'attack';
  else settle(u);
}

export function stepTruck(world: World, u: Unit): void {
  if (u.task !== 'idle' && moveTowards(world, u, u.goalX, u.goalY, 60)) settle(u);
}

/** Joins parked Battery Trucks to the nearest building in reach, and takes out those that drove off or are gone. */
export function plugIn(world: World, player: Player): void {
  const { grid } = player;
  for (const n of [...grid.nodes]) if (!world.buildings.has(n.id) && !world.units.has(n.id)) grid.remove(n.id);
  for (const u of world.units.values()) {
    const { store, plugCm } = world.unitType(u);
    if (u.owner !== player.id || !store) continue;
    const node = grid.node(u.id);
    const socket = u.task === 'idle' ? nearestOwn(world, u, usesGrid) : undefined;
    // Others may push it a little without pulling the plug.
    if (!socket || world.distanceToBuilding(u.x, u.y, socket) > plugCm! + (node ? SLACK_CM : 0)) {
      if (!node) continue;
      u.chargeKwTicks = node.chargeKwTicks;
      grid.remove(u.id);
    } else if (!node) {
      grid.add(u.id, u.type, [socket.id]);
      grid.node(u.id)!.chargeKwTicks = u.chargeKwTicks;
    } else if (!grid.cables.some((c) => c.includes(u.id))) grid.join(socket.id, u.id);
  }
}
