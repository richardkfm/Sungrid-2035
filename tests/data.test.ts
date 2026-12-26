import { expect, test } from 'vitest';
import { italy, levels, rules } from '../src/data/index.ts';
import { validateLevels, validateMap, validateRules } from '../src/data/validate.ts';

const copy = <T>(value: T): T => structuredClone(value);

test('unknown fields, fractions, gaps and wrong names are refused with their path', () => {
  const broken = (change: (r: typeof rules) => void) => {
    const r = copy(rules);
    change(r);
    return () => validateRules(r);
  };
  expect(broken((r) => Object.assign(r.units.tank!, { colour: 'red' }))).toThrow('units.tank.colour');
  expect(broken((r) => (r.units.tank!.hp = 1.5))).toThrow('units.tank.hp');
  expect(broken((r) => delete (r.buildings.laser as Partial<typeof r.buildings.laser>)!.hp)).toThrow('buildings.laser.hp');
  expect(broken((r) => (r.factions.assembly.startBuildings[1]!.type = 'switchyard'))).toThrow('another faction');
  expect(broken((r) => (r.buildings.barracks!.trains = ['wizard']))).toThrow('wizard');
  expect(broken((r) => r.factions.assembly.own.push('wizard'))).toThrow('factions.assembly.own');
  expect(broken((r) => (r.match.startUnits = ['raider']))).toThrow('only one faction');
});

test('an unfair map is refused', () => {
  const map = copy(italy);
  const row = map.terrain[3]!;
  map.terrain[3] = `${row[0] === '#' ? '.' : '#'}${row.slice(1)}`;
  expect(() => validateMap(map, 'map')).toThrow('unfair');
  const moved = copy(italy);
  moved.connections[0]!.x++;
  expect(() => validateMap(moved, 'map')).toThrow('connections');
});

test('all three opponents are complete', () => {
  expect(() => validateLevels(copy(levels))).not.toThrow();
  expect(() => validateLevels({ easy: levels.easy })).toThrow('computer.normal');
});
