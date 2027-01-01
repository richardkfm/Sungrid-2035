import { expect, test } from 'vitest';
import { italy, netherlands, rules } from '../../src/data/index.ts';
import { readOptions, USUAL } from '../../src/data/options.ts';
import { placementProblem, planFor } from '../../src/sim/construction.ts';
import { Match } from '../../src/sim/match.ts';
import { CELL_CM } from '../../src/sim/types.ts';
import { run, seconds } from './helpers.ts';

const at = (x: number, y: number) => netherlands.terrain[Math.floor(y / CELL_CM)]![Math.floor(x / CELL_CM)]!;

test('a tank and infantry cross a canal on a bridge', () => {
  const match = new Match(rules, netherlands, 1);
  for (const type of ['tank', 'rifle']) {
    // North of the canal at 300 m, beside the road that leads over it.
    expect(at(6_200, 29_000)).toBe('.');
    const unit = match.world.addUnit(type, 0, 6_200, 29_000);
    match.order(0, { kind: 'move', units: [unit.id], x: 6_200, y: 33_000, attack: false });
    const under = new Set<string>();
    run(match, seconds(90), () => {
      under.add(at(unit.x, unit.y));
      return unit.y > 32_000;
    });
    expect(unit.y).toBeGreaterThan(32_000);
    expect(under).toContain('=');
    expect(under).not.toContain('#');
  }
});

test('nothing can be built on a bridge', () => {
  const plan = planFor(new Match(rules, netherlands, 1).world, 0);
  const bridges = netherlands.terrain.flatMap((row, y) => [...row].flatMap((c, x) => (c === '=' ? [[x, y] as const] : [])));
  expect(bridges.length).toBeGreaterThan(100);
  for (const [x, y] of bridges) expect(placementProblem(plan, 'gunTurret', x, y)).toBeDefined();
});

test('gas takes the place of oil and is found in the same number of places', () => {
  expect([italy.fuel, netherlands.fuel]).toEqual(['oil', 'gas']);
  expect(netherlands.oil.length).toBe(italy.oil.length);
  const { world } = new Match(rules, netherlands, 1);
  expect(placementProblem(planFor(world, 0), 'fuelOutpost', 40, 128)).toMatch(/gas source/);
});

test('the map is part of the match options, and an unknown one is refused', () => {
  expect(readOptions({ ...USUAL, map: 'netherlands' })).toEqual({ ...USUAL, map: 'netherlands' });
  for (const map of ['toString', 'france', 1, undefined]) expect(readOptions({ ...USUAL, map })).toBeUndefined();
});
