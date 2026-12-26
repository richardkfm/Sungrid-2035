import { expect, test } from 'vitest';
import { HULK_MS, droneAt, fallTime, hullAt, turretAt, type Hulk } from '../../src/render/wrecks.ts';

const hulk = (seed: number, high = 0): Hulk => ({
  type: 'tank', team: 1, x: 5, y: 0, z: -3, speedX: 6, speedZ: 2, turn: 1, top: { name: 'tankTop', high: 1.7, ahead: -0.2, turn: 0.4, flies: true }, high, seed, at: 0,
});

test('a destroyed hull goes on from where it was, and a turret from its ring', () => {
  for (const seed of [0.3, 1.7, 4.9]) {
    const [h, t] = [hullAt(hulk(seed), 0), turretAt(hulk(seed), 0)];
    [h.x - 5, h.y, h.z + 3, h.pitch, h.roll, h.turn - 1].forEach((v) => expect(v).toBeCloseTo(0, 9));
    [t.x - 5, t.y - 1.7, t.z + 3, t.pitch, t.roll, t.turn - 0.4].forEach((v) => expect(v).toBeCloseTo(0, 9));
  }
});

test('both lie on the ground before the wreck takes their place', () => {
  for (const seed of [0.3, 1.7, 4.9]) {
    const before = HULK_MS - 710;
    expect(hullAt(hulk(seed), before).y).toBeCloseTo(0, 5);
    expect(turretAt(hulk(seed), before).y).toBeCloseTo(0, 5);
    expect(hullAt(hulk(seed), HULK_MS).y).toBeLessThan(-2.5);
  }
});

test('a drone falls faster and faster until it hits the ground', () => {
  const h = hulk(2, 17);
  const end = fallTime(17) * 1000;
  expect(droneAt(h, 0).y).toBe(17);
  expect(droneAt(h, end / 2).y).toBeGreaterThan(12);
  expect(droneAt(h, end).y).toBeCloseTo(0, 5);
});
