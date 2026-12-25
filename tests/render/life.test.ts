import { expect, test } from 'vitest';
import { around, crewOf } from '../../src/render/life.ts';

test('the way around a building stays on its edge, without jumps, and closes', () => {
  const [w, d] = [9, 7];
  const whole = 4 * (w + d);
  for (let s = -whole; s < whole; s += 0.25) {
    const [a, b] = [around(s, w, d), around(s + 0.25, w, d)];
    expect(Math.max(Math.abs(a.x) / w, Math.abs(a.z) / d)).toBeCloseTo(1, 6);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.2501);
    // One step inwards is inside.
    expect(Math.max(Math.abs(a.x + Math.sin(a.inward)) / w, Math.abs(a.z + Math.cos(a.inward)) / d)).toBeLessThanOrEqual(1.0001);
  }
});

test('nobody is shown at a building that is only remembered', () => {
  const b = { type: 'vehicleWorks', done: true, repairing: false, remembered: false };
  expect(crewOf(b)).toBeGreaterThan(0);
  expect(crewOf({ ...b, remembered: true })).toBe(0);
  expect(crewOf({ ...b, type: 'gunTurret' })).toBe(0);
  expect(crewOf({ ...b, type: 'gunTurret', done: false })).toBeGreaterThan(0);
});
