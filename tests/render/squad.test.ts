import { expect, test } from 'vitest';
import { dying, march, muster, type Orders } from '../../src/render/squad.ts';

const halt: Orders = { x: 0, z: 0, speedX: 0, speedZ: 0, turn: 0, aim: undefined, working: false };

test('soldiers run to their places, stop there, and only then kneel to shoot', () => {
  const men = muster('rifle', 3, 0, 0, 0);
  const all = (orders: Orders, frames: number) => {
    for (let f = 0; f < frames; f++) men.forEach((man, i) => march(man, i, 'rifle', 3, orders, 1 / 60));
  };
  for (let f = 0; f < 120; f++) all({ ...halt, z: f * 0.07, speedZ: 4.2, aim: 1 }, 1);
  for (const man of men) {
    expect(man.walk).toBeGreaterThan(0.9);
    expect(man.kneel).toBeLessThan(0.05);
  }
  all({ ...halt, z: 8.4, aim: 1 }, 180);
  expect(men.map((m) => Math.round(m.kneel))).toEqual([1, 1, 1, 0, 0]);
  for (const man of men) {
    expect(man.walk).toBeLessThan(0.05);
    expect(man.face.at).toBeCloseTo(1, 2);
  }
  expect(men[0]!.z.at).toBeCloseTo(9.5, 1);
});

test('a body lies flat in the end, whichever way it falls', () => {
  for (let seed = 0; seed < 6; seed++) {
    expect(dying(0, seed).pitch).toBeCloseTo(0);
    expect(Math.abs(dying(2500, seed).pitch)).toBeGreaterThan(1.35);
    expect(Math.abs(dying(2500, seed).pitch)).toBeLessThan(1.6);
  }
});
