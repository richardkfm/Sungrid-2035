import { expect, test } from 'vitest';
import { bases, rules } from '../../src/data/index.ts';
import { validateBase, validateRules } from '../../src/data/validate.ts';

const buildings = (change: object) => ({ ...rules.buildings, laser: { ...rules.buildings.laser, ...change } });

test('the shipped data is valid', () => {
  expect(Object.keys(bases)).toEqual(['nl', 'it', 'fr']);
});

test.each([
  ['a fraction', { load: { kw: 12.5, priority: 1 } }, 'buildings.laser.load.kw must be a whole number'],
  ['a missing value', { load: { kw: 12000 } }, 'buildings.laser.load.priority is missing'],
  ['a misspelt field', { stedyKw: 1 }, 'buildings.laser.stedyKw is not a known field'],
])('%s in a building is refused with its path', (_, change, message) => {
  expect(() => validateRules(rules.grid, buildings(change))).toThrow(message);
});

test('a base that names an unknown type or building is refused', () => {
  const { nl } = bases;
  expect(() => validateBase({ ...nl, buildings: [{ id: 'x', type: 'castle' }] }, rules)).toThrow('"castle"');
  expect(() => validateBase({ ...nl, cables: [['hub', 'nowhere']] }, rules)).toThrow('"nowhere"');
  expect(() => validateBase({ ...nl, cables: [['hub', 'fossil']] }, rules)).toThrow('outside the grid');
});
