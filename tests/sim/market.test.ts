import { expect, test } from 'vitest';
import { italy, rules } from '../../src/data/index.ts';
import { Grid, type GridInput } from '../../src/sim/grid.ts';
import { priceMilli, soldKw } from '../../src/sim/surroundings.ts';
import { CELL_CM } from '../../src/sim/types.ts';
import { viewFor } from '../../src/sim/view.ts';
import { newMatch, own, put, run, seconds } from './helpers.ts';

const { market, weather } = rules.match;
const MOST_KW = rules.buildings.gridLink!.exportKw!;
const SUN: GridInput = { sunPermille: 1000, windPermille: 0, fuelPermille: new Map() };
const point = italy.connections[0]!;

/** A finished Grid Link on the first player's connection point. */
function linked(solarFields: number) {
  const match = newMatch();
  const hq = own(match, 0, 'headquarters');
  for (let i = 0; i < solarFields; i++) put(match, 'solarField', -8 + i * 6, -8);
  const link = put(match, 'gridLink', point.x - 2 - hq.x, point.y - 2 - hq.y);
  return { match, link };
}

test('power is dear under clouds and gets cheaper the more is sold', () => {
  const at = (sun: number, kw: number) => priceMilli(rules.match, sun, kw);
  expect(at(weather.clearSunPermille, 0)).toBe(market.clearCredits * 1000);
  expect(at(weather.cloudSunPermille, 0)).toBe(market.cloudCredits * 1000);
  expect(at(weather.clearSunPermille, MOST_KW)).toBeLessThan(at(weather.clearSunPermille, 0));
  expect(at(weather.clearSunPermille, market.glutKw * 2)).toBe(0);
});

test('in the sun, gas costs more than its power brings', () => {
  const megawatts = rules.buildings.gasPlant!.fuelKw! / 1000;
  expect(megawatts * market.clearCredits).toBeLessThan(rules.match.fuelCreditsPerMinute);
});

test('surplus fills the stores first, unless the player wants to sell first', () => {
  for (const sellFirst of [false, true]) {
    const grid = new Grid(rules.grid, rules.buildings);
    grid.add(1, 'headquarters', []);
    grid.add(2, 'switchyard', [1]);
    for (const id of [3, 4]) grid.add(id, 'solarField', [2]);
    grid.add(5, 'batteryHall', [2]);
    grid.add(6, 'gridLink', [2]);
    expect(grid.sellFirst).toBe(false);
    grid.sellFirst = sellFirst;
    for (let i = 0; i < 40; i++) grid.step(SUN);
    const spare = grid.islands[0]!.supplyKw - grid.islands[0]!.usedKw;
    const { chargeKw } = rules.buildings.batteryHall!.store!;
    expect(grid.islands[0]!.soldKw).toBe(Math.min(MOST_KW, sellFirst ? spare : spare - Math.min(spare, chargeKw)));
  }
});

test('a Grid Link stands on a connection point that a unit sees, and each player has one', () => {
  const match = newMatch();
  const { world } = match;
  const build = (x: number, y: number) => match.order(0, { kind: 'build', type: 'gridLink', x, y });
  const links = () => world.buildingsOf(0, (_, b) => b.type === 'gridLink').length;
  build(point.x, point.y);
  expect(links()).toBe(0);
  const scout = [...world.units.values()].find((u) => u.owner === 0)!;
  match.order(0, { kind: 'move', units: [scout.id], x: point.x * CELL_CM, y: point.y * CELL_CM, attack: false });
  run(match, seconds(120), () => world.players[0].visible[point.y * italy.size + point.x] === 1);
  build(point.x + 1, point.y);
  expect(links()).toBe(0);
  build(point.x, point.y);
  expect(links()).toBe(1);
  build(italy.connections[1]!.x, italy.connections[1]!.y);
  expect(links()).toBe(1);
});

test('the link sells from outside the base, and the money counts as earned by energy', () => {
  const { match, link } = linked(2);
  const { world } = match;
  match.order(0, { kind: 'market', sellFirst: true });
  run(match, seconds(10));
  const player = world.players[0];
  expect(player.grid.powered(link.id)).toBe(true);
  expect(soldKw(player)).toBeGreaterThan(0);
  const before = [player.milliCredits, player.stats.milliSold];
  match.step();
  expect(player.stats.milliSold - before[1]!).toBeGreaterThan(0);
  expect(player.milliCredits - before[0]!).toBeGreaterThanOrEqual(player.stats.milliSold - before[1]!);
  expect(viewFor(world, 0, [], undefined).grid.sellFirst).toBe(true);
  expect(viewFor(world, 1, [], undefined).grid.sellFirst).toBe(false);
});

test('without its hubs a link sells nothing, and a new hub takes it back in', () => {
  const { match, link } = linked(2);
  const { world } = match;
  const { grid } = world.players[0];
  for (const hub of world.buildingsOf(0, (t) => t.hubReachCm !== undefined)) world.removeBuilding(hub);
  run(match, seconds(3));
  expect(soldKw(world.players[0])).toBe(0);
  expect(grid.hubsOf(link.id)).toBe(0);
  put(match, 'switchyard', 6, 6);
  expect(grid.hubsOf(link.id)).toBe(1);
});
