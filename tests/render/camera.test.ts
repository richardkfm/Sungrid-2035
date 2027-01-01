import { expect, test } from 'vitest';
import { CameraRig, LENS, tiltAt } from '../../src/render/camera.ts';

const flat = () => 0;
/** How far the camera looks down, in degrees. */
const down = (rig: CameraRig) => {
  const { x, y, z } = rig.camera.position;
  return (Math.atan2(y - rig.target.y, Math.hypot(x - rig.target.x, z - rig.target.z)) * 180) / Math.PI;
};
const run = (rig: CameraRig, seconds: number) => {
  for (let i = 0; i < seconds * 30; i++) rig.step(1 / 30);
};
const ready = () => {
  const rig = new CameraRig(flat, 512);
  Object.assign(rig.goal, { distance: 165, yaw: 0 });
  rig.lookAt(-100, 100, true);
  return rig;
};

test('the view is flat from close by and steep from high above', () => {
  expect(tiltAt(48, LENS)).toBe(30);
  expect(tiltAt(165, LENS)).toBe(58);
  for (let d = 48; d < 250; d++) expect(tiltAt(d + 1, LENS)).toBeGreaterThanOrEqual(tiltAt(d, LENS));
});

test('the horizon stays out of the picture, also through the wide lens of an upright phone', () => {
  for (const lens of [LENS, LENS * 1.5]) for (let d = 48; d <= 250; d++) expect(tiltAt(d, lens) - lens / 2).toBeGreaterThanOrEqual(13.5);
});

test('a match opens wide and ends at the place and angle of play', () => {
  const rig = ready();
  rig.glide();
  rig.step(1 / 30);
  expect(down(rig)).toBeLessThan(20);
  expect(rig.target.distance).toBeGreaterThan(240);
  // Where the player goes from here is the base, all along.
  expect(rig.goal).toEqual({ x: -100, z: 100, distance: 165, yaw: 0 });
  run(rig, 3);
  expect(rig.gliding).toBe(true);
  run(rig, 2);
  expect(rig.gliding).toBe(false);
  expect(down(rig)).toBeCloseTo(58, 0);
  expect(rig.target.distance).toBeCloseTo(165, 0);
});

test('the opening view turns towards the middle of the map', () => {
  for (const x of [-100, 100]) {
    const rig = ready();
    rig.lookAt(x, 0, true);
    rig.glide();
    rig.step(1 / 30);
    // The camera stands further out than the base, so it looks inwards.
    expect(Math.sign(rig.camera.position.x - x)).toBe(Math.sign(x));
  }
});

test('the glide can be ended at any time', () => {
  const rig = ready();
  rig.glide();
  run(rig, 1);
  rig.arrive();
  run(rig, 0.6);
  expect(down(rig)).toBeCloseTo(58, 0);
  rig.glide();
  rig.lookAt(0, 0);
  expect(rig.gliding).toBe(false);
});

test('the camera stays above a hill behind it', () => {
  const rig = new CameraRig((_, z) => (z > 20 ? 40 : 0), 512);
  rig.goal.distance = 48;
  rig.lookAt(0, 0, true);
  rig.step(1 / 30);
  expect(rig.camera.position.y).toBe(48);
});
