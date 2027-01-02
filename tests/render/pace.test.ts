import { expect, test } from 'vitest';
import { Pace } from '../../src/render/pace.ts';
import { shownSize, strengthFor } from '../../src/render/sharpen.ts';

/** Plays frames for some seconds on a computer that needs `fixed` ms a frame and `pixels` ms more at full size. */
function play(pace: Pace, seconds: number, fixed: number, pixels: number): void {
  for (let ms = 0; ms < seconds * 1000;) {
    const frame = Math.max(16.7, fixed + pixels * pace.ratio ** 2);
    pace.note(frame);
    ms += frame;
  }
}

test('draws fewer pixels when that makes frames faster', () => {
  const pace = new Pace(1);
  play(pace, 20, 3, 30);
  expect(pace.ratio).toBeLessThan(0.8);
  expect(pace.struggling).toBe(false);
});

test('stays sharp when something other than pixels takes the time', () => {
  const pace = new Pace(1);
  play(pace, 60, 26, 2);
  expect(pace.ratio).toBe(1);
  expect(pace.struggling).toBe(false);
});

test('gives up shadows when fewer pixels do not help and it is very slow', () => {
  const pace = new Pace(1);
  play(pace, 30, 45, 2);
  expect(pace.ratio).toBe(1);
  expect(pace.struggling).toBe(true);
});

test('tries fewer pixels again when a much heavier scene comes', () => {
  const pace = new Pace(1);
  play(pace, 20, 24, 2);
  expect(pace.ratio).toBe(1);
  play(pace, 20, 5, 40);
  expect(pace.ratio).toBeLessThan(0.8);
});

test('a hitch now and then does not blur the picture', () => {
  const pace = new Pace(1);
  for (let i = 0; i < 600; i++) {
    pace.note(i % 50 === 20 ? 350 : 16.7);
    expect(pace.ratio).toBe(1);
  }
});

test('gets sharp again when there is room', () => {
  const pace = new Pace(1);
  play(pace, 20, 3, 30);
  play(pace, 180, 3, 5);
  expect(pace.ratio).toBe(1);
});

test('follows the page to a denser screen and back', () => {
  const pace = new Pace(1);
  pace.limit(2);
  expect(pace.ratio).toBe(2);
  pace.limit(1);
  expect(pace.ratio).toBe(1);
});

test('the picture has the pixels of the screen, also with a scaled desktop, but no more than 4K', () => {
  expect(shownSize(1920, 1080, 1, 0.6)).toEqual([1920, 1080]);
  expect(shownSize(1536, 864, 1.25, 1.25)).toEqual([1920, 1080]);
  const [width, height] = shownSize(2560, 1440, 2, 1);
  expect(width * height).toBeLessThanOrEqual(3840 * 2160);
  // Never fewer than were drawn.
  expect(shownSize(2560, 1440, 2, 2)).toEqual([5120, 2880]);
});

test('sharpens more the further the picture is enlarged', () => {
  expect(strengthFor(1)).toBeLessThan(strengthFor(1.25));
  expect(strengthFor(1.25)).toBeLessThan(strengthFor(1.6));
  expect(strengthFor(3)).toBe(strengthFor(1.6));
});

test('does not settle for frames that are only nearly fast enough', () => {
  const pace = new Pace(2);
  // Measured on a phone: 27.6 ms at 200%, 20.7 ms at 150%.
  play(pace, 30, 11.8, 3.95);
  expect(11.8 + 3.95 * pace.ratio ** 2).toBeLessThan(19);
  expect(pace.ratio).toBeGreaterThan(1.2);
});

test('tries fewer pixels again when they seemed useless only because of a hitch', () => {
  const pace = new Pace(2);
  play(pace, 1.1, 11.8, 3.95);
  expect(pace.ratio).toBeLessThan(2);
  // Just then something else takes the time.
  play(pace, 1.3, 21, 3.95);
  expect(pace.ratio).toBe(2);
  play(pace, 40, 11.8, 3.95);
  expect(pace.ratio).toBeLessThan(1.5);
});

test('tries ever more rarely when fewer pixels never help', () => {
  const pace = new Pace(1);
  let changes = 0;
  for (let second = 0; second < 600; second++) {
    const before = pace.ratio;
    play(pace, 1, 26, 2);
    if (pace.ratio < before) changes++;
  }
  expect(pace.ratio).toBe(1);
  expect(changes).toBeLessThan(7);
});
