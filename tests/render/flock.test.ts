import { expect, test } from 'vitest';
import { rules } from '../../src/data/index.ts';
import { FLOCK, cellOf, driftOf, flockOf } from '../../src/render/flock.ts';

test('a Swarm shows fewer drones the more it is hurt, and at least one', () => {
  const { hp } = rules.units.swarm!;
  expect([hp, hp / 2, 1].map(flockOf)).toEqual([FLOCK, FLOCK / 2, 1]);
});

test('its drones stay close together but not inside each other, and each has a cell of its own', () => {
  for (const time of [0, 3.3, 71]) {
    const spots = Array.from({ length: FLOCK }, (_, i) => driftOf(i, 7, time));
    for (const [i, a] of spots.entries()) {
      expect(Math.hypot(a.x, a.z)).toBeLessThan(6);
      for (const b of spots.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThan(0.9);
    }
  }
  const cells = [0, 1, 2].flatMap((swarm) => Array.from({ length: FLOCK }, (_, i) => Object.values(cellOf(i, swarm)).join()));
  expect(new Set(cells).size).toBe(36);
});
