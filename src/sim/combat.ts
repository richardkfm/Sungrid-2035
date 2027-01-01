// Who shoots at whom, and what units do while they fight.
import { workingSpeed } from './construction.ts';
import { distance, floorDiv, permille } from './int.ts';
import { moveTowards, startMoving } from './movement.ts';
import type { Armour, PlayerId, Weapon } from './types.ts';
import type { Building, Unit, World } from './world.ts';

const LEASH_CM = 2200;

type Target = { unit: Unit; building?: undefined } | { building: Building; unit?: undefined };

function find(world: World, id: number): Target | undefined {
  const unit = world.units.get(id);
  if (unit) return { unit };
  const building = world.buildings.get(id);
  return building ? { building } : undefined;
}

const armourOf = (world: World, t: Target): Armour => (t.unit ? world.unitType(t.unit).armour : 'building');
const canSee = (world: World, by: PlayerId, t: Target) => (t.unit ? world.sees(by, t.unit.x, t.unit.y) : world.seesBuilding(by, t.building));
const placeOf = (world: World, t: Target) => t.unit ?? world.middle(t.building);
const gapTo = (world: World, x: number, y: number, t: Target) =>
  t.unit ? distance(x, y, t.unit.x, t.unit.y) - world.unitType(t.unit).radiusCm : world.distanceToBuilding(x, y, t.building);

/** Shooting down from a plateau reaches a little further. */
function reachOf(world: World, x: number, y: number, t: Target, weapon: Weapon): number {
  const at = placeOf(world, t);
  const { heightDm } = world.map;
  const higher = heightDm[world.map.cellOf(x, y)]! - heightDm[world.map.cellOf(at.x, at.y)]!;
  const { highGroundDm, highGroundRangePermille } = world.rules.match;
  return higher >= highGroundDm ? permille(weapon.rangeCm, highGroundRangePermille) : weapon.rangeCm;
}

/** The best enemy in sight: threats first, then whatever is close. */
function acquire(world: World, x: number, y: number, owner: PlayerId, weapon: Weapon, withinCm: number): number {
  let best = 0;
  let bestScore = Infinity;
  for (const unit of world.units.values()) {
    if (unit.owner === owner) continue;
    const type = world.unitType(unit);
    const share = weapon.vs[type.armour];
    if (share === 0) continue;
    const gap = distance(x, y, unit.x, unit.y);
    if (gap > withinCm || !world.sees(owner, unit.x, unit.y)) continue;
    const score = gap + (type.weapon ? 0 : 1200) + (share < 400 ? 900 : 0);
    if (score < bestScore) {
      best = unit.id;
      bestScore = score;
    }
  }
  if (weapon.vs.building === 0) return best;
  for (const b of world.buildings.values()) {
    if (b.owner === owner) continue;
    const gap = world.distanceToBuilding(x, y, b);
    const score = gap + (world.buildingType(b).weapon && b.done ? 300 : 3000);
    if (gap <= withinCm && score < bestScore && world.seesBuilding(owner, b)) {
      best = b.id;
      bestScore = score;
    }
  }
  return best;
}

function shoot(world: World, by: { id: number; x: number; y: number }, owner: PlayerId, weapon: Weapon, t: Target, high: boolean): void {
  const at = placeOf(world, t);
  world.events.push({
    kind: 'shot', by: by.id, at: (t.unit ?? t.building).id, weapon: weapon.kind, x: by.x, y: by.y, toX: at.x, toY: at.y,
    high, toHigh: t.unit !== undefined && world.unitType(t.unit).move === 'air',
  });
  if (weapon.kind === 'pulse') {
    for (const u of [...world.units.values()]) {
      const share = weapon.vs[world.unitType(u).armour];
      if (u.owner !== owner && share > 0 && gapTo(world, by.x, by.y, { unit: u }) <= weapon.rangeCm) world.hurtUnit(u, permille(weapon.damage, share), owner);
    }
    return;
  }
  const damage = permille(weapon.damage, weapon.vs[armourOf(world, t)]);
  if (t.unit) world.hurtUnit(t.unit, damage, owner);
  else world.hurtBuilding(t.building, damage, owner);
}

export function stepDefences(world: World): void {
  for (const b of world.buildings.values()) {
    const type = world.buildingType(b);
    const { weapon } = type;
    if (!weapon || !b.done) continue;
    if (b.cooldown > 0) b.cooldown--;
    const speed = workingSpeed(world, b);
    if (speed === 0) continue;
    const at = world.middle(b);
    let target = find(world, b.focus);
    if (!target || !canSee(world, b.owner, target) || gapTo(world, at.x, at.y, target) > reachOf(world, at.x, at.y, target, weapon)) {
      target = undefined;
      b.focus = 0;
      if ((world.tick + b.id) % 3 === 0) {
        b.focus = acquire(world, at.x, at.y, b.owner, weapon, permille(weapon.rangeCm, world.rules.match.highGroundRangePermille));
        target = find(world, b.focus);
        if (target && gapTo(world, at.x, at.y, target) > reachOf(world, at.x, at.y, target, weapon)) target = undefined;
      }
    }
    if (!target || b.cooldown > 0) continue;
    b.cooldown = floorDiv(weapon.cooldownTicks * 1000, speed);
    shoot(world, { id: b.id, ...at }, b.owner, weapon, target, false);
  }
}

/** One tick of a fighting unit: carry out its task, and defend itself on the way. */
export function stepFighter(world: World, u: Unit, weapon: Weapon): void {
  if (u.cooldown > 0) u.cooldown--;
  const { ammo, salvo, oneWay } = world.unitType(u);
  if (ammo && salvo && u.ammo < ammo && (world.tick + u.id) % slowed(world, u, salvo.everyTicks) === 0) u.ammo++;
  if (u.task === 'attack') {
    const target = find(world, u.target);
    // Buildings stay marked on the map, so an order against one stands even when it is out of sight.
    if (target && weapon.vs[armourOf(world, target)] > 0 && (target.building || canSee(world, u.owner, target))) {
      engage(world, u, weapon, target);
      return;
    }
    settle(u);
  }
  if (oneWay) {
    // Its target is gone, and nobody steers it to another one.
    world.units.delete(u.id);
    return;
  }
  const reloads = ammo !== undefined && !salvo;
  if (reloads && u.ammo === 0 && u.task === 'attackMove') {
    u.task = 'rearm';
    startMoving(u);
    return;
  }
  if (reloads && u.ammo < ammo && u.task === 'idle' && world.buildingsOf(u.owner, (t, b) => t.rearms === true && b.done).length > 0) {
    u.task = 'rearm';
    return;
  }
  const inReach = keepFocus(world, u, weapon);
  if (u.task === 'move') {
    if (inReach) fire(world, u, weapon, inReach);
    if (moveTowards(world, u, u.goalX, u.goalY, 60)) settle(u);
    return;
  }
  const target = inReach ?? find(world, u.focus);
  if (target) {
    const leash = u.task === 'attackMove' || distance(u.x, u.y, u.homeX, u.homeY) < LEASH_CM;
    if (inReach || leash) {
      engage(world, u, weapon, target);
      return;
    }
    u.focus = 0;
  }
  if (u.task === 'attackMove') {
    if (moveTowards(world, u, u.goalX, u.goalY, 60)) settle(u);
  } else if (distance(u.x, u.y, u.homeX, u.homeY) > 400 && moveTowards(world, u, u.homeX, u.homeY, 200)) settle(u);
}

/** Checks the enemy it picked, or picks a new one. Returns it only when it is in reach. */
function keepFocus(world: World, u: Unit, weapon: Weapon): Target | undefined {
  let target = find(world, u.focus);
  if (target && !canSee(world, u.owner, target)) target = undefined;
  // Look around regularly: a threat matters more than the wall it is shooting at.
  if ((world.tick + u.id) % 5 === 0 && (!target || target.building || gapTo(world, u.x, u.y, target) > weapon.rangeCm)) {
    const within = u.task === 'move' ? weapon.rangeCm : Math.max(world.unitType(u).sightCm, weapon.rangeCm);
    const before = u.focus;
    u.focus = acquire(world, u.x, u.y, u.owner, weapon, within);
    if (u.focus !== before) startMoving(u);
    target = find(world, u.focus);
  }
  if (!target) {
    u.focus = 0;
    return undefined;
  }
  return gapTo(world, u.x, u.y, target) <= reachOf(world, u.x, u.y, target, weapon) ? target : undefined;
}

function engage(world: World, u: Unit, weapon: Weapon, target: Target): void {
  // Some weapons reach farther than their crew sees. Somebody else has to show them the target.
  if (gapTo(world, u.x, u.y, target) <= reachOf(world, u.x, u.y, target, weapon) && canSee(world, u.owner, target)) {
    fire(world, u, weapon, target);
    return;
  }
  const at = placeOf(world, target);
  if (moveTowards(world, u, at.x, at.y, 100, target.building)) {
    // It cannot get there. Do not stand in the way forever.
    if (u.task === 'attack') settle(u);
    else u.focus = 0;
  }
}

/** Advanced units are slow while no Data Centre steers them. */
function slowed(world: World, u: Unit, ticks: number): number {
  const { offlinePermille } = world.unitType(u);
  return offlinePermille && !world.online(u.owner) ? permille(ticks, offlinePermille) : ticks;
}

function fire(world: World, u: Unit, weapon: Weapon, target: Target): void {
  const type = world.unitType(u);
  if (u.cooldown > 0 || (type.ammo && u.ammo === 0)) return;
  u.cooldown = type.salvo ? weapon.cooldownTicks : slowed(world, u, weapon.cooldownTicks);
  if (type.salvo) {
    u.ammo--;
    const launched = world.addUnit(type.salvo.unit, u.owner, u.x, u.y);
    launched.task = 'attack';
    launched.target = (target.unit ?? target.building).id;
    return;
  }
  shoot(world, u, u.owner, weapon, target, type.move === 'air');
  if (type.oneWay) world.units.delete(u.id);
  if (!type.ammo) return;
  u.ammo--;
  if (u.ammo > 0) return;
  // Empty drones fly home, and come back for the same target once they are loaded.
  u.task = 'rearm';
  startMoving(u);
}

/** The task is over: hold this place. */
export function settle(u: Unit): void {
  u.task = 'idle';
  u.target = 0;
  u.homeX = u.x;
  u.homeY = u.y;
  startMoving(u);
}
