import { expect, test } from 'vitest';
import { italy, rules } from '../../src/data/index.ts';
import { rulesFor, USUAL } from '../../src/data/options.ts';
import { CELL_CM } from '../../src/sim/types.ts';
import { viewFor } from '../../src/sim/view.ts';
import { freeSpot, newMatch, own, put, run, seconds } from './helpers.ts';

test('both sides start with the same base, mirrored', () => {
  const { world } = newMatch();
  const far = italy.size;
  const spots = (p: 0 | 1) => world.buildingsOf(p).map((b) => {
    const [w, d] = rules.buildings[b.type]!.size;
    return p === 0 ? `${b.type} ${b.x} ${b.y}` : `${b.type} ${far - b.x - w} ${far - b.y - d}`;
  });
  expect(spots(0)).toEqual(spots(1));
  expect(spots(0).length).toBeGreaterThan(0);
});

test('a building costs its price, takes its time and joins the grid', () => {
  const match = newMatch();
  const { world } = match;
  const before = world.credits(0);
  match.order(0, { kind: 'build', type: 'barracks', ...freeSpot(match, 'barracks') });
  expect(before - world.credits(0)).toBe(rules.buildings.barracks!.credits);
  const barracks = own(match, 0, 'barracks');
  run(match, rules.buildings.barracks!.buildTicks + 1);
  expect(barracks.done).toBe(true);
  run(match, seconds(5));
  expect(world.players[0].grid.powered(barracks.id)).toBe(true);
});

test('nothing can be built on other buildings, far away, on scrap, or before its requirement', () => {
  const match = newMatch();
  const { world } = match;
  const hq = own(match, 0, 'headquarters');
  const before = [world.buildings.size, world.credits(0)];
  const scrap = italy.scrap.map((s) => ({ ...s, away: Math.hypot(s.x - hq.x, s.y - hq.y) })).sort((a, b) => a.away - b.away)[0]!;
  match.order(0, { kind: 'build', type: 'barracks', x: hq.x + 2, y: hq.y + 2 });
  match.order(0, { kind: 'build', type: 'barracks', x: 64, y: 70 });
  match.order(0, { kind: 'build', type: 'barracks', x: scrap.x, y: scrap.y });
  match.order(0, { kind: 'build', type: 'laser', ...freeSpot(match, 'laser') });
  expect([world.buildings.size, world.credits(0)]).toEqual(before);
});

test('orders for the units and buildings of the other side are ignored', () => {
  const match = newMatch();
  const { world } = match;
  const enemy = [...world.units.values()].filter((u) => u.owner === 1).map((u) => u.id);
  const hash = match.hash();
  match.order(0, { kind: 'move', units: enemy, x: 100, y: 100, attack: false });
  match.order(0, { kind: 'sell', building: own(match, 1, 'salvageYard').id });
  match.order(0, { kind: 'train', building: own(match, 1, 'salvageYard').id, unit: 'hauler' });
  expect(match.hash()).toBe(hash);
});

test('haulers earn Credits without any orders', () => {
  const match = newMatch();
  run(match, seconds(60));
  for (const p of match.world.players) expect(p.stats.earned).toBeGreaterThan(400);
});

test('training costs Credits, the last order can be taken back in full, and units appear', () => {
  const match = newMatch();
  const { world } = match;
  const barracks = put(match, 'barracks', 6, -6);
  const before = world.credits(0);
  match.order(0, { kind: 'train', building: barracks.id, unit: 'rifle' });
  match.order(0, { kind: 'train', building: barracks.id, unit: 'rifle' });
  match.order(0, { kind: 'cancelTraining', building: barracks.id });
  expect(before - world.credits(0)).toBe(rules.units.rifle!.credits);
  const units = world.units.size;
  // Without power the Barracks works at half speed.
  run(match, rules.units.rifle!.buildTicks * 3);
  expect(world.units.size).toBe(units + 1);
  match.order(0, { kind: 'train', building: barracks.id, unit: 'tank' });
  expect(barracks.queue).toEqual([]);
});

test('units find their way across the map', () => {
  const match = newMatch();
  const buggy = [...match.world.units.values()].find((u) => u.owner === 0 && u.type === 'buggy')!;
  const goal = { x: 97 * CELL_CM, y: 60 * CELL_CM };
  match.order(0, { kind: 'move', units: [buggy.id], ...goal, attack: false });
  run(match, seconds(60), () => buggy.task === 'idle');
  expect(Math.hypot(buggy.x - goal.x, buggy.y - goal.y)).toBeLessThan(600);
});

test('destroying every building that makes units wins the match', () => {
  const match = newMatch();
  const { world } = match;
  for (const b of world.buildingsOf(1, (t) => t.production === true)) world.hurtBuilding(b, b.hp, 0);
  match.step();
  expect(match.result).toEqual({ winner: 0, how: 'destruction' });
});

test('six full Battery Halls held for 90 seconds win the match, and losing one stops the clock', () => {
  const prepare = (by = rules) => {
    const match = newMatch(1, by);
    const halls = [0, 5, 10, 15, 20, 25].map((dx) => put(match, 'batteryHall', dx - 8, 9));
    const fill = () => halls.forEach((h) => {
      const node = match.world.players[0].grid.node(h.id);
      if (node) node.chargeKwTicks = rules.buildings.batteryHall!.store!.capacityKwTicks;
    });
    return { match, halls, fill };
  };
  const { ticks } = rules.match.lockdown;
  const a = prepare();
  for (let i = 0; i < ticks + 5 && !a.match.result; i++) {
    a.fill();
    a.match.step();
  }
  expect(a.match.result).toEqual({ winner: 0, how: 'lockdown' });
  const b = prepare();
  for (let i = 0; i < ticks + 5; i++) {
    b.fill();
    if (i === 100) b.match.world.hurtBuilding(b.halls[0]!, 1e6, 1);
    b.match.step();
  }
  expect(b.match.result).toBeUndefined();
  // Without it in the match options, full halls win nothing and give nobody away.
  const c = prepare(rulesFor({ ...USUAL, lockdown: false }));
  for (let i = 0; i < ticks + 5; i++) {
    c.fill();
    c.match.step();
  }
  expect([c.match.result, c.match.world.players[0].exposed]).toEqual([undefined, false]);
});

test('gas needs oil and costs Credits for as long as it burns', () => {
  const match = newMatch();
  const { world } = match;
  const plant = put(match, 'gasPlant', -8, 0);
  run(match, seconds(5));
  const supply = () => world.players[0].grid.islands.reduce((s, i) => s + i.supplyKw, 0);
  const without = supply();
  const [seep] = world.oil;
  const [w, d] = rules.buildings.fuelOutpost!.size;
  const outpost = world.addBuilding('fuelOutpost', 0, seep!.x - (w >> 1), seep!.y - (d >> 1));
  outpost.done = true;
  match.order(0, { kind: 'pipeline', outpost: outpost.id });
  run(match, rules.buildings.pipeline!.buildTicks + seconds(3));
  expect(supply() - without).toBe(rules.buildings.gasPlant!.fuelKw);
  const spentIn = () => {
    const before = world.players[0].milliCredits - world.players[0].stats.earned * 1000;
    run(match, seconds(30));
    return before - (world.players[0].milliCredits - world.players[0].stats.earned * 1000);
  };
  const burning = spentIn();
  match.order(0, { kind: 'setRunning', building: plant.id, running: false });
  expect(burning - spentIn()).toBeCloseTo((rules.match.fuelCreditsPerMinute * 1000) / 2, -3);
});

test('a player gets to know only what their side can see', () => {
  const match = newMatch();
  const view = viewFor(match.world, 0, [], undefined);
  expect(view.units.every((u) => u.owner === 0)).toBe(true);
  expect(view.buildings.every((b) => b.owner === 0)).toBe(true);
  expect(view.enemyCables).toEqual([]);
});
