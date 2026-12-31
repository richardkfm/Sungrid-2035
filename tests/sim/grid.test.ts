import { expect, test } from 'vitest';
import { rules } from '../../src/data/index.ts';
import { Grid, type GridInput } from '../../src/sim/grid.ts';

const SUN: GridInput = { sunPermille: 1000, windPermille: 600, fuelPermille: new Map() };
const NIGHT: GridInput = { sunPermille: 0, windPermille: 0, fuelPermille: new Map() };
/** Builds a grid from types in order. Each entry names the earlier buildings it is joined to. */
const make = (...parts: [type: string, joined: number[]][]): Grid => {
  const grid = new Grid(rules.grid, rules.buildings);
  parts.forEach(([type, joined], i) => grid.add(i + 1, type, joined));
  return grid;
};
const run = (grid: Grid, input: GridInput, ticks: number) => {
  for (let i = 0; i < ticks; i++) grid.step(input);
};

test('a balanced grid settles at 50 Hz with everything on', () => {
  const grid = make(['headquarters', []], ['switchyard', [1]], ['solarField', [2]], ['vehicleWorks', [2]]);
  run(grid, SUN, 60);
  expect(grid.islands).toHaveLength(1);
  expect(grid.islands[0]).toMatchObject({ dark: false, milliHz: 50000, supplyKw: 50000, usedKw: 30000 });
});

test('a shortage switches off the Vehicle Works before the laser, or the other way round if the player asks', () => {
  for (const [defenceFirst, first, last] of [[true, 4, 5], [false, 5, 4]] as const) {
    const grid = make(['headquarters', []], ['switchyard', [1]], ['solarField', [2]], ['vehicleWorks', [2]], ['laser', [2]]);
    grid.defenceFirst = defenceFirst;
    run(grid, SUN, 60);
    const order: number[] = [];
    for (let i = 0; i < 100; i++) {
      grid.step(NIGHT);
      for (const n of grid.nodes) if (n.shed && !order.includes(n.id)) order.push(n.id);
    }
    expect(order).toEqual([first, last]);
    expect(grid.powered(1)).toBe(true);
  }
});

test('losing the only switchyard splits the base; the headquarters keeps its own generator', () => {
  const grid = make(['headquarters', []], ['switchyard', [1]], ['solarField', [2]], ['laser', [2]]);
  run(grid, SUN, 60);
  grid.remove(2);
  run(grid, SUN, 60);
  expect(grid.islands).toHaveLength(3);
  expect(grid.powered(1)).toBe(true);
  expect(grid.powered(4)).toBe(false);
});

test('a second switchyard keeps the base together', () => {
  const grid = make(['headquarters', []], ['switchyard', [1]], ['switchyard', [1, 2]], ['solarField', [2, 3]], ['laser', [2, 3]]);
  run(grid, SUN, 60);
  grid.remove(2);
  run(grid, SUN, 60);
  expect(grid.islands).toHaveLength(1);
  expect(grid.powered(5)).toBe(true);
});

test('losing a hub darkens only what hung on it alone, not the next hub and not a neighbour of the Headquarters', () => {
  const grid = make(['headquarters', []], ['switchyard', [1]], ['switchyard', [1, 2]], ['solarField', [2, 3]], ['laser', [2]], ['laser', [3]], ['laser', [1, 2]]);
  run(grid, SUN, 60);
  grid.remove(2, rules.match.hubLossTicks);
  expect(grid.nodes.filter((n) => n.dark).map((n) => n.id)).toEqual([5]);
  grid.step(SUN);
  expect([3, 4, 6, 7].map((id) => grid.powered(id))).toEqual([true, true, true, true]);
});

test('a dark part restarts by itself once it has supply again', () => {
  const grid = make(['solarField', []], ['laser', [1]]);
  run(grid, NIGHT, 60);
  expect(grid.powered(2)).toBe(false);
  run(grid, SUN, 120);
  expect(grid.powered(2)).toBe(true);
});

test('a dark part says when it will be back, and only once it has enough supply', () => {
  const grid = make(['solarField', []], ['laser', [1]]);
  run(grid, NIGHT, 60);
  expect(grid.islands[0]).toMatchObject({ dark: true });
  expect(grid.islands[0]!.backTicks).toBeUndefined();
  grid.step(SUN);
  const wait = grid.islands[0]!.backTicks!;
  expect(wait).toBeGreaterThan(0);
  run(grid, SUN, wait - 1);
  expect(grid.islands[0]).toMatchObject({ dark: true, backTicks: 1 });
  grid.step(SUN);
  expect(grid.islands[0]).toMatchObject({ dark: false });
});

test('batteries fill from surplus, carry the grid through a cloud and give back what they took', () => {
  const grid = make(['solarField', []], ['batteryHall', [1]], ['laser', [1]]);
  run(grid, SUN, 300);
  const before = grid.node(2)!.chargeKwTicks;
  expect(before).toBeGreaterThan(rules.buildings.batteryHall!.store!.startKwTicks);
  run(grid, NIGHT, 100);
  expect(grid.powered(3)).toBe(true);
  expect(before - grid.node(2)!.chargeKwTicks).toBe(12000 * 100);
});

test('hydrogen loses half of what goes in', () => {
  const grid = make(['solarField', []], ['hydrogenPlant', [1]]);
  const { startKwTicks, chargeKw } = rules.buildings.hydrogenPlant!.store!;
  run(grid, SUN, 100);
  expect(grid.node(2)!.chargeKwTicks - startKwTicks).toBe((chargeKw / 2) * 100);
});
