import { expect, test } from 'vitest';
import { italy, rules } from '../../src/data/index.ts';
import { cornerFor, placementProblem, planFor } from '../../src/sim/construction.ts';
import { Match } from '../../src/sim/match.ts';
import { windPermille } from '../../src/sim/surroundings.ts';
import type { FactionId } from '../../src/sim/types.ts';
import { freeSpot, own, put, run } from './helpers.ts';

const assembly = (): Match => new Match(rules, italy, 1, ['assembly', 'consortium']);

test('each faction builds its own buildings and never those of the other', () => {
  for (const [faction, mine, others] of [['consortium', 'switchyard', 'gridNode'], ['assembly', 'gridNode', 'switchyard']] as [FactionId, string, string][]) {
    const match = new Match(rules, italy, 1, [faction, faction]);
    const count = (type: string) => match.world.buildingsOf(0, (_, b) => b.type === type).length;
    const before = count(mine);
    match.order(0, { kind: 'build', type: mine, ...freeSpot(match, mine) });
    match.order(0, { kind: 'build', type: others, ...freeSpot(match, others) });
    expect([count(mine), count(others)]).toEqual([before + 1, 0]);
  }
});

test('the Vehicle Works trains tanks for the Consortium and Raiders for the Assembly', () => {
  for (const [faction, mine, others] of [['consortium', 'tank', 'raider'], ['assembly', 'raider', 'tank']] as [FactionId, string, string][]) {
    const match = new Match(rules, italy, 1, [faction, faction]);
    const works = put(match, 'vehicleWorks', -6, 6);
    const before = match.world.credits(0);
    match.order(0, { kind: 'train', building: works.id, unit: others });
    expect([works.queue, match.world.credits(0)]).toEqual([[], before]);
    match.order(0, { kind: 'train', building: works.id, unit: mine });
    expect(works.queue).toEqual([mine]);
  }
});

test('both factions start on open ground, in one lit grid', () => {
  for (const faction of ['consortium', 'assembly'] as const) {
    const match = new Match(rules, italy, 1, [faction, faction]);
    for (const b of match.world.buildings.values()) {
      const [w, d] = rules.buildings[b.type]!.size;
      for (let y = b.y; y < b.y + d; y++) for (let x = b.x; x < b.x + w; x++) expect(italy.terrain[y]![x]).toBe('.');
    }
    run(match, 60);
    for (const p of match.world.players) expect(p.grid.islands.map((i) => i.dark)).toEqual([false]);
  }
});

test('wind picks up as the sun goes, and a turbine gives most under clouds', () => {
  const { clearSunPermille, cloudSunPermille } = rules.match.weather;
  expect([clearSunPermille, 650, cloudSunPermille].map((sun) => windPermille(rules.match, sun))).toEqual([600, 800, 1000]);
  const match = assembly();
  const turbine = put(match, 'windTurbine', -6, 6);
  const { grid } = match.world.players[0];
  const seen: number[] = [];
  run(match, 5000, () => {
    seen.push(grid.outputKw(grid.node(turbine.id)!));
    return false;
  });
  expect([Math.min(...seen.slice(1)), Math.max(...seen)]).toEqual([12000, 20000]);
});

test('turbines keep their distance, also from one that is still being built', () => {
  const match = assembly();
  const spot = freeSpot(match, 'windTurbine');
  match.order(0, { kind: 'build', type: 'windTurbine', ...spot });
  const first = own(match, 0, 'windTurbine');
  expect([first.done, [first.x, first.y]]).toEqual([false, cornerFor(rules, 'windTurbine', spot.x, spot.y)]);
  const problem = (type: string) => placementProblem(planFor(match.world, 0), type, spot.x - 5, spot.y);
  expect(problem('windTurbine')).toContain('24 m');
  expect(problem('gunTurret') ?? '').not.toContain('24 m');
});

test('a Grid Node reaches 35 m, and the base survives losing one of a ring', () => {
  const match = assembly();
  const { world } = match;
  const { grid } = world.players[0];
  const [first] = world.buildingsOf(0, (t) => t.hubReachCm !== undefined);
  for (const b of world.buildingsOf(0)) {
    const [p, q] = [world.middle(first!), world.middle(b)];
    const joined = grid.cables.some((c) => c.includes(first!.id) && c.includes(b.id));
    if (joined) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeLessThanOrEqual(4400);
  }
  put(match, 'gridNode', 8, -1);
  run(match, 40);
  world.hurtBuilding(first!, 1e6, 1);
  run(match, 40);
  expect(grid.islands).toHaveLength(1);
  expect(grid.powered(own(match, 0, 'salvageYard').id)).toBe(true);
});
