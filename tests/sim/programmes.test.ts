import { expect, test } from 'vitest';
import { italy, rules } from '../../src/data/index.ts';
import { finish } from '../../src/sim/construction.ts';
import { Match } from '../../src/sim/match.ts';
import type { PlayerId } from '../../src/sim/types.ts';
import { viewFor } from '../../src/sim/view.ts';
import type { Building } from '../../src/sim/world.ts';
import { own, put, run, seconds } from './helpers.ts';

const { hack, weather } = rules.match;
const start = (): Match => new Match(rules, italy, 1, ['consortium', 'consortium']);

/** A finished building of either player, beside their Headquarters. The second player's base is turned by half a circle. */
function give(match: Match, player: PlayerId, type: string, dx: number, dy: number): Building {
  if (player === 0) return put(match, type, dx, dy);
  const hq = own(match, 1, 'headquarters');
  const [w, d] = rules.buildings[type]!.size;
  const [hw, hd] = rules.buildings.headquarters!.size;
  const b = match.world.addBuilding(type, 1, hq.x + hw - w - dx, hq.y + hd - d - dy);
  b.hp = rules.buildings[type]!.hp;
  finish(match.world, b);
  return b;
}

function withData(match: Match, player: PlayerId = 0): Building {
  for (const dy of [0, 6, 12]) give(match, player, 'solarField', -14, dy);
  const data = give(match, player, 'dataCentre', -6, 6);
  run(match, 40, () => match.world.online(player));
  expect(match.world.online(player)).toBe(true);
  return data;
}

/** The first player knows this building, and is ready to attack it. */
function ready(match: Match, target: Building): void {
  match.world.players[0].known.set(target.id, { id: target.id, type: target.type, x: target.x, y: target.y });
  match.world.players[0].hackCharge = hack.chargeTicks;
}

test('a Data Centre prepares one cyber attack after another, and only while it has power', () => {
  const match = start();
  const data = withData(match);
  const [player] = match.world.players;
  run(match, 50);
  const before = player.hackCharge;
  expect(before).toBeGreaterThanOrEqual(50);
  player.grid.node(data.id)!.hacked = 20;
  run(match, 10);
  expect(player.hackCharge).toBe(before);
  player.hackCharge = hack.chargeTicks - 5;
  run(match, 40);
  expect(player.hackCharge).toBe(hack.chargeTicks);
  match.world.hurtBuilding(data, 1e6, 1);
  run(match, 1);
  expect(player.hackCharge).toBe(0);
});

test('a cyber attack switches off one building for a while, and half as long when the enemy has a Data Centre', () => {
  for (const [guarded, ticks] of [[false, hack.ticks], [true, hack.guardedTicks]] as const) {
    const match = start();
    withData(match);
    if (guarded) withData(match, 1);
    const yard = own(match, 1, 'salvageYard');
    const { grid } = match.world.players[1];
    ready(match, yard);
    const credits = match.world.credits(0);
    match.order(0, { kind: 'hack', target: yard.id });
    expect([credits - match.world.credits(0), match.world.players[0].hackCharge]).toEqual([hack.credits, 0]);
    run(match, ticks - 1);
    expect(grid.powered(yard.id)).toBe(false);
    run(match, 1);
    expect(grid.powered(yard.id)).toBe(true);
  }
});

test('a cyber attack needs a known target in the grid that is neither a hub nor the Headquarters', () => {
  const match = start();
  withData(match);
  const [player, enemy] = match.world.players;
  const yard = own(match, 1, 'salvageYard');
  const off = () => enemy.grid.nodes.some((n) => n.hacked > 0);
  ready(match, yard);
  for (const type of ['switchyard', 'headquarters']) {
    const b = own(match, 1, type);
    ready(match, b);
    match.order(0, { kind: 'hack', target: b.id });
  }
  match.order(0, { kind: 'hack', target: own(match, 0, 'salvageYard').id });
  player.known.delete(yard.id);
  match.order(0, { kind: 'hack', target: yard.id });
  ready(match, yard);
  player.hackCharge--;
  match.order(0, { kind: 'hack', target: yard.id });
  expect([off(), match.world.credits(0)]).toEqual([false, match.world.credits(1)]);
  match.world.removeBuilding(yard);
  ready(match, yard);
  match.order(0, { kind: 'hack', target: yard.id });
  expect([player.known.has(yard.id), player.hackCharge]).toEqual([false, hack.chargeTicks]);
});

test('a hacked Solar Field gives nothing, and a hacked Battery Hall keeps its charge for a Grid Lockdown', () => {
  const match = start();
  const [player] = match.world.players;
  const hall = put(match, 'batteryHall', 4, -7);
  const field = own(match, 0, 'solarField');
  run(match, 5);
  const [node, sun] = [player.grid.node(hall.id)!, player.grid.node(field.id)!];
  node.chargeKwTicks = 1e7;
  node.hacked = 50;
  sun.hacked = 3;
  run(match, 2);
  expect(player.grid.outputKw(sun)).toBe(0);
  expect([node.chargeKwTicks, viewFor(match.world, 0, [], undefined).lockdown.ownCharge]).toEqual([1e7, 1e7]);
});

test('the Grid programme shows clouds earlier, only to its player, and starts the other one from nothing', () => {
  const match = start();
  withData(match);
  const [player] = match.world.players;
  const phase = (id: PlayerId) => viewFor(match.world, id, [], undefined).weather;
  player.hackCharge = 500;
  match.world.weather.ticksLeft = weather.earlyWarningTicks - weather.warningTicks + 20;
  match.order(0, { kind: 'programme', grid: true });
  expect(player.hackCharge).toBe(0);
  run(match, 10);
  // How long the sky stays clear is nobody's business.
  expect(phase(0)).toMatchObject({ phase: 'clear', ticksLeft: 0 });
  run(match, 15);
  expect([phase(0).phase, phase(1).phase]).toEqual(['warning', 'clear']);
  expect(phase(0).ticksLeft).toBe(weather.earlyWarningTicks - 5);
  match.order(0, { kind: 'programme', grid: false });
  expect(phase(0).phase).toBe('clear');
});

test('a Sensor Mast sees far while it has power', () => {
  const match = start();
  const mast = put(match, 'sensorMast', 0, 10);
  const at = match.world.middle(mast);
  const { sensorCm, sightCm } = rules.buildings.sensorMast!;
  const sees = (cm: number) => match.world.sees(0, at.x, at.y + cm);
  run(match, 4);
  expect(sees(sensorCm! - 800)).toBe(true);
  match.world.players[0].grid.node(mast.id)!.hacked = 100;
  run(match, 4);
  expect([sees(sensorCm! - 800), sees(sightCm - 400)]).toEqual([false, true]);
});

test('parked Battery Trucks keep a building alive under clouds, run empty and charge again', () => {
  const match = new Match(rules, italy, 1, ['assembly', 'assembly']);
  const { world } = match;
  const [player] = world.players;
  const store = rules.units.batteryTruck!.store!;
  const works = put(match, 'vehicleWorks', 6, 8);
  const at = world.middle(works);
  const truck = world.addUnit('batteryTruck', 0, at.x, at.y + 2000);
  const second = world.addUnit('batteryTruck', 0, at.x + 1000, at.y + 2000);
  const storeKw = () => player.grid.islands.reduce((sum, i) => sum + i.storeKw, 0);
  run(match, 3);
  expect(viewFor(world, 0, [], undefined).units.find((u) => u.id === truck.id)).toMatchObject({ plugged: true });
  // Clouds, and more load than the Headquarters and one Solar Field can carry.
  world.weather = { phase: 'cloud', ticksLeft: 5000, sunPermille: 300 };
  run(match, seconds(5));
  expect([storeKw() > 0, player.grid.powered(works.id)]).toEqual([true, true]);
  const charge = player.grid.node(truck.id)!.chargeKwTicks;
  expect(charge).toBeLessThan(store.startKwTicks);
  // On the road it is no part of the grid, and it keeps what it holds.
  match.order(0, { kind: 'move', units: [truck.id], x: at.x, y: at.y + 6000, attack: false });
  run(match, 2);
  expect([player.grid.node(truck.id), truck.chargeKwTicks]).toEqual([undefined, charge]);
  run(match, seconds(20), () => truck.task === 'idle');
  // One alone is too weak.
  run(match, seconds(15));
  expect([truck.task, player.grid.node(truck.id), player.grid.powered(works.id)]).toEqual(['idle', undefined, false]);
  world.hurtUnit(second, 1e6, 1);
  world.hurtBuilding(works, 1e6, 1);
  truck.chargeKwTicks = 0;
  world.weather = { phase: 'clear', ticksLeft: 5000, sunPermille: 1000 };
  run(match, seconds(60));
  match.order(0, { kind: 'move', units: [truck.id], ...((b) => ({ x: b.x, y: b.y + 1600 }))(world.middle(own(match, 0, 'headquarters'))), attack: false });
  run(match, seconds(30));
  expect(player.grid.node(truck.id)!.chargeKwTicks).toBeGreaterThan(0);
  world.hurtUnit(truck, 1e6, 1);
  run(match, 1);
  expect(player.grid.node(truck.id)).toBeUndefined();
});
