import { expect, test } from 'vitest';
import { bases, rules } from '../../src/data/index.ts';
import { Match } from '../../src/sim/match.ts';
import type { Country } from '../../src/sim/types.ts';
// The art scene carries the first version of the rule, in fractions of a second. The game must agree with it.
// @ts-expect-error The scene is plain JavaScript without types.
import { makeGrid, step } from '../../public/art-scene/grid.js';

const seconds = (n: number) => n * rules.grid.ticksPerSecond;
const run = (match: Match, ticks: number) => {
  for (let i = 0; i < ticks; i++) match.step();
};
const start = (country: Country, hour: 'day' | 'night' = 'day') => {
  const match = new Match(rules, bases[country]);
  match.event({ kind: 'sun', hour });
  run(match, seconds(5));
  return match;
};
const islandOf = (match: Match, id: string) => match.islands.find((i) => i.members.includes(id))!;

test('a whole base by day runs at 50 Hz with every building on', () => {
  const match = start('it');
  expect(match.islands).toHaveLength(1);
  expect(match.islands[0]).toMatchObject({ dark: false, milliHz: 50000, shed: [] });
});

test('losing the switchyard splits the base, and the headquarters stays lit', () => {
  const match = start('it');
  match.event({ kind: 'lose', building: 'hub' });
  run(match, seconds(40));
  expect(islandOf(match, 'hq')).toMatchObject({ members: ['hq'], dark: false });
  expect(islandOf(match, 'works').dark).toBe(true);
  expect(islandOf(match, 'laser3')).toMatchObject({ members: ['hydrogen', 'gasplant', 'laser3'], dark: false });
});

test('a shortage switches off the Vehicle Works before any laser', () => {
  const match = start('it', 'night');
  match.event({ kind: 'lose', building: 'battery' });
  match.event({ kind: 'lose', building: 'hydrogen' });
  const order: string[] = [];
  for (let i = 0; i < seconds(40); i++) {
    match.step();
    for (const id of match.islands.flatMap((x) => x.shed)) if (!order.includes(id)) order.push(id);
  }
  expect(order[0]).toBe('works');
});

test('without the pipeline the Gas Plant runs at half power, without the well not at all', () => {
  const match = start('nl');
  const plant = match.grid.building('gasplant');
  expect(match.grid.outputKw(plant)).toBe(40000);
  match.event({ kind: 'lose', building: 'pipe' });
  expect(match.grid.outputKw(plant)).toBe(20000);
  match.event({ kind: 'lose', building: 'fossil' });
  expect(match.grid.outputKw(plant)).toBe(0);
});

test('a dark part restarts after its link is rebuilt', () => {
  const match = start('fr');
  match.event({ kind: 'lose', building: 'hub' });
  run(match, seconds(10));
  expect(islandOf(match, 'works').dark).toBe(true);
  match.event({ kind: 'rebuild', building: 'hub' });
  run(match, seconds(30));
  expect(match.islands).toHaveLength(1);
  expect(match.islands[0]).toMatchObject({ dark: false, shed: [] });
});

test('a player can stop the Gas Plant, and nothing else', () => {
  const match = start('it');
  match.order({ kind: 'setRunning', building: 'gasplant', running: false });
  match.order({ kind: 'setRunning', building: 'solar', running: false });
  expect(match.grid.outputKw(match.grid.building('gasplant'))).toBe(0);
  expect(match.grid.outputKw(match.grid.building('solar'))).toBe(44000);
});

test('the state holds whole numbers only', () => {
  const match = start('nl', 'night');
  match.event({ kind: 'lose', building: 'hub' });
  for (let i = 0; i < seconds(60); i++) {
    match.step();
    JSON.stringify(match.grid.state, (key, value) => {
      if (typeof value === 'number' && !Number.isSafeInteger(value)) throw new Error(`${key} is ${value}`);
      return value;
    });
  }
});

test.each<[string, Country, number, string[], number]>([
  ['day, whole base', 'it', 1, [], 40],
  ['night, whole base', 'it', 0.15, [], 40],
  ['night, well lost', 'it', 0.15, ['fossil'], 120],
  ['day, switchyard lost', 'it', 1, ['hub'], 40],
  ['night, gas plant lost', 'nl', 0.15, ['gasplant'], 120],
  ['night, hydrogen lost', 'fr', 0.15, ['hydrogen'], 120],
  ['day, battery lost', 'fr', 1, ['battery'], 40],
  ['night, well and hydrogen lost', 'fr', 0.15, ['fossil', 'hydrogen'], 240],
])('ends like the art scene: %s', (_, country, sun, lost, duration) => {
  const scene = makeGrid(country);
  scene.sun = sun;
  for (let i = 0; i < 5 * 60; i++) step(scene, 1 / 60);
  for (const id of lost) scene.lost.add(id);
  let sceneIslands: any[] = [];
  for (let i = 0; i < duration * 60; i++) sceneIslands = step(scene, 1 / 60);

  const match = start(country, sun === 1 ? 'day' : 'night');
  for (const building of lost) match.event({ kind: 'lose', building });
  run(match, seconds(duration));

  const byName = (a: { members: string }, b: { members: string }) => (a.members < b.members ? -1 : 1);
  const expected = sceneIslands
    .map((i) => ({ members: [...i.isl].sort().join(' '), dark: i.dark, supplyKw: Math.round(i.supply * 1000), usedKw: Math.round(i.on * 1000) }))
    .sort(byName);
  const actual = match.islands
    .map((i) => ({ members: [...i.members].sort().join(' '), dark: i.dark, supplyKw: i.supplyKw, usedKw: i.usedKw }))
    .sort(byName);
  expect(actual).toEqual(expected);
});
