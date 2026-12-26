import { expect, test } from 'vitest';
import { dying, march, muster, type Orders } from '../../src/render/squad.ts';

const halt: Orders = { x: 0, z: 0, speedX: 0, speedZ: 0, turn: 0, aim: undefined, watch: undefined, flinch: 0, working: false, time: 0 };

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

test('soldiers at rest move about now and then, but not into each other', () => {
  const men = muster('rifle', 7, 0, 0, 0.5);
  let near = Infinity;
  let walked = 0;
  for (let f = 0; f < 60 * 60; f++) {
    men.forEach((man, i) => march(man, i, 'rifle', 7, { ...halt, turn: 0.5, time: f / 60 }, 1 / 60));
    for (const a of men) for (const b of men) if (a !== b) near = Math.min(near, Math.hypot(a.x.at - b.x.at, a.z.at - b.z.at));
    walked += Math.hypot(men[1]!.x.speed, men[1]!.z.speed) / 60;
  }
  expect(near).toBeGreaterThan(0.75);
  expect(walked).toBeGreaterThan(2);
  for (const man of men) expect(Math.hypot(man.x.at, man.z.at)).toBeLessThan(4.5);
});
