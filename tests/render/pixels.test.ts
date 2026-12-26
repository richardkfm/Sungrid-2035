import { expect, test } from 'vitest';
import { mostPixels } from '../../src/render/scene.ts';

test('medium is sharp on a phone and spares integrated graphics on a large screen', () => {
  expect(mostPixels('medium', 2.75, 393, 873)).toBe(2);
  expect(mostPixels('medium', 1, 1920, 1080)).toBe(1);
  expect(mostPixels('medium', 2, 2560, 1440)).toBe(1);
  const laptop = mostPixels('medium', 2, 1440, 900);
  expect(laptop).toBeGreaterThan(1);
  expect(laptop ** 2 * 1440 * 900).toBeLessThanOrEqual(2_000_001);
});

test('low and high keep their fixed limits', () => {
  expect(mostPixels('low', 2.75, 393, 873)).toBe(1);
  expect(mostPixels('high', 2, 2560, 1440)).toBe(2);
});
