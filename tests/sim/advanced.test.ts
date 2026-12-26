import { expect, test } from 'vitest';
import { italy, rules } from '../../src/data/index.ts';
import { Match } from '../../src/sim/match.ts';
import type { FactionId, PlayerId } from '../../src/sim/types.ts';
import type { Building, Unit } from '../../src/sim/world.ts';
import { viewFor } from '../../src/sim/view.ts';
import { own, put, run, seconds } from './helpers.ts';

const start = (faction: FactionId = 'consortium'): Match => new Match(rules, italy, 1, [faction, faction]);

/** A Data Centre with enough power. */
function withData(match: Match): Building {
  put(match, 'solarField', -14, 0);
  put(match, 'solarField', -14, 6);
  put(match, 'solarField', -14, 12);
  const data = put(match, 'dataCentre', -6, 6);
  run(match, 40, () => match.world.online(0));
  expect(match.world.online(0)).toBe(true);
  return data;
}

/** A place for a fight, far from both bases. */
function field(match: Match): { x: number; y: number } {
  const hq = match.world.middle(own(match, 0, 'headquarters'));
  const enemy = match.world.middle(match.world.buildingsOf(1, (_, b) => b.type === 'headquarters')[0]!);
  const [x, y] = [Math.floor((hq.x + enemy.x) / 2), Math.floor((hq.y + enemy.y) / 2)];
  return { x, y };
}

const add = (match: Match, type: string, owner: PlayerId, x: number, y: number): Unit => match.world.addUnit(type, owner, x, y);

test('a Data Centre earns Credits while it has power', () => {
  const match = start();
  const data = withData(match);
  const { stats } = match.world.players[0];
  const before = stats.milliRented;
  run(match, seconds(60));
  expect(stats.milliRented - before).toBeGreaterThan(rules.buildings.dataCentre!.earnsPerMinute! * 990);
  match.world.hurtBuilding(data, 1e6, 1);
  const then = stats.milliRented;
  run(match, 20);
  expect([match.world.online(0), stats.milliRented]).toEqual([false, then]);
});

test('advanced units are trained only while the Data Centre runs', () => {
  for (const [faction, unit] of [['consortium', 'railTank'], ['assembly', 'swarmTruck']] as [FactionId, string][]) {
    const match = start(faction);
    match.world.players[0].milliCredits = 9e6;
    const works = put(match, 'vehicleWorks', 6, 8);
    match.order(0, { kind: 'train', building: works.id, unit });
    run(match, seconds(5));
    expect(works.trained).toBe(0);
    withData(match);
    run(match, seconds(60), () => works.queue.length === 0);
    expect([...match.world.units.values()].filter((u) => u.owner === 0 && u.type === unit)).toHaveLength(1);
  }
});

test('a Swarm Truck launches its drones one after the other, and each hits once', () => {
  const match = start('assembly');
  const { x, y } = field(match);
  const truck = add(match, 'swarmTruck', 0, x, y);
  const tank = add(match, 'tank', 1, x + 3000, y);
  tank.hp = 100_000;
  const count = match.world.unitCount(0);
  match.order(0, { kind: 'attack', units: [truck.id], target: tank.id });
  const drones = () => [...match.world.units.values()].filter((u) => u.type === 'swarmDrone');
  run(match, 10);
  expect(drones().length).toBeGreaterThan(1);
  expect(match.world.unitCount(0)).toBe(count);
  // They fly on their own. Nobody can keep them back.
  match.order(0, { kind: 'stop', units: drones().map((u) => u.id) });
  run(match, 40);
  expect(truck.ammo).toBe(0);
  const { weapon } = rules.units.swarmDrone!;
  expect(100_000 - tank.hp).toBeGreaterThanOrEqual((6 * weapon!.damage * weapon!.vs.heavy) / 1000);
  expect(match.world.players[0].stats.unitsLost).toBe(0);
});

test('drones whose target is gone do not stay in the air', () => {
  const match = start('assembly');
  const { x, y } = field(match);
  const truck = add(match, 'swarmTruck', 0, x, y);
  const tank = add(match, 'tank', 1, x + 3400, y);
  match.order(0, { kind: 'attack', units: [truck.id], target: tank.id });
  run(match, 6);
  match.world.hurtUnit(tank, 1e6, 0);
  run(match, 5);
  expect([...match.world.units.values()].some((u) => u.type === 'swarmDrone')).toBe(false);
});

test('a Jammer hits all enemy drones around it at once, and nobody on the ground', () => {
  const match = start();
  const { x, y } = field(match);
  add(match, 'jammer', 0, x, y);
  const enemies = [1000, 1400, 1800].map((d) => add(match, 'drone', 1, x + d, y));
  const mine = add(match, 'drone', 0, x + 1200, y);
  mine.ammo = 0;
  const hauler = add(match, 'hauler', 1, x + 1000, y + 1000);
  run(match, 4);
  const lost = (u: Unit) => rules.units[u.type]!.hp - u.hp;
  expect(new Set(enemies.map(lost)).size).toBe(1);
  expect(lost(enemies[0]!)).toBeGreaterThan(0);
  expect([lost(mine), lost(hauler)]).toEqual([0, 0]);
});

test('a Rail Tank needs somebody who sees its target, and shoots half as often without a Data Centre', () => {
  const shots = (match: Match, seen: boolean) => {
    const { x, y } = field(match);
    const rail = add(match, 'railTank', 0, x, y);
    const target = add(match, 'hauler', 1, x, y + 4400);
    target.hp = 1e6;
    const scout = add(match, 'engineer', 0, x + 600, y + 3000);
    let [count, before] = [0, 0];
    run(match, 2);
    match.order(0, { kind: 'attack', units: [rail.id], target: target.id });
    if (!seen) match.world.units.delete(scout.id);
    run(match, 200, () => {
      [target.x, target.y, rail.x, rail.y] = [x, y + 4400, x, y];
      if (rail.cooldown > before) count++;
      before = rail.cooldown;
      return false;
    });
    return count;
  };
  const dark = start();
  const lit = start();
  withData(lit);
  // Unseen it gets off one shot at most, before the scout is missed.
  expect(shots(start(), false)).toBeLessThan(2);
  expect([shots(dark, true), shots(lit, true)]).toEqual([3, 5]);
});

test('the view tells its player whether the Data Centre runs', () => {
  const match = start();
  expect(viewFor(match.world, 0, [], undefined).online).toBe(false);
  withData(match);
  expect([viewFor(match.world, 0, [], undefined).online, viewFor(match.world, 1, [], undefined).online]).toEqual([true, false]);
});

test('a Swarm reloads at its hangar only while the Data Centre runs, and goes back to its target', () => {
  const match = start();
  const data = withData(match);
  put(match, 'solarField', 14, 0);
  const hangar = put(match, 'swarmHangar', 8, 8);
  const at = match.world.middle(hangar);
  run(match, 40);
  const swarm = add(match, 'swarm', 0, at.x, at.y);
  const target = add(match, 'tank', 1, at.x + 1200, at.y + 1200);
  target.hp = 1e6;
  match.order(0, { kind: 'attack', units: [swarm.id], target: target.id });
  run(match, 200, () => swarm.ammo === 0);
  expect(swarm.task).toBe('rearm');
  run(match, 60);
  const loaded = swarm.ammo;
  expect(loaded).toBeGreaterThan(0);
  match.world.hurtBuilding(data, 1e6, 1);
  run(match, 100);
  expect(swarm.ammo).toBeLessThanOrEqual(loaded + 1);
  withData(match);
  run(match, 400, () => swarm.task === 'attack');
  expect([swarm.task, swarm.ammo]).toEqual(['attack', rules.units.swarm!.ammo]);
});
