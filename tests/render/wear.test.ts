import { expect, test } from 'vitest';
import { Wear, type Plot } from '../../src/render/wear.ts';

const plot = (id: number, x: number, z: number, done = true): Plot => ({ id, x, z, halfWidth: 8, halfDepth: 8, done });
const at = (wear: Wear, x: number, z: number) => [...(wear.texture.image.data as Uint8Array).slice((z * 512 + x) * 4, (z * 512 + x) * 4 + 3)];

test('a building leaves bare earth behind, but takes its shade with it', () => {
  const wear = new Wear(512);
  wear.update([plot(1, 100, 100)]);
  expect(at(wear, 100, 100)).toEqual([255, 255, 0]);
  expect(at(wear, 130, 100)).toEqual([0, 0, 0]);
  wear.update([]);
  expect(at(wear, 100, 100)).toEqual([255, 0, 0]);
  wear.clear();
  expect(at(wear, 100, 100)).toEqual([0, 0, 0]);
});

test('a path joins a finished building to the nearest one before it', () => {
  const wear = new Wear(512);
  wear.update([plot(1, 100, 100), plot(2, 140, 100, false)]);
  expect(at(wear, 120, 100)[0]).toBe(0);
  wear.update([plot(1, 100, 100), plot(2, 140, 100)]);
  expect(at(wear, 120, 100)[0]).toBeGreaterThan(200);
});

test('burnt ground at the edge of the map stays inside it', () => {
  const wear = new Wear(512);
  wear.burn(2, 510, 12);
  expect(at(wear, 2, 510)[2]).toBe(255);
  expect(at(wear, 511, 508)[2]).toBe(0);
});
