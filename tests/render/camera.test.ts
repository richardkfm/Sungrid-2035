import * as THREE from 'three';
import { expect, test } from 'vitest';
import type { MapId } from '../../src/data/index.ts';
import { CameraRig, LENS, tiltAt, townFrame, TOWNS } from '../../src/render/camera.ts';

const flat = () => 0;
/** How far the camera looks down, in degrees. */
const down = (rig: CameraRig) => {
  const { x, y, z } = rig.camera.position;
  return (Math.atan2(y - rig.target.y, Math.hypot(x - rig.target.x, z - rig.target.z)) * 180) / Math.PI;
};
const run = (rig: CameraRig, seconds: number) => {
  for (let i = 0; i < seconds * 30; i++) rig.step(1 / 30);
};
const ready = (map: MapId = 'italy') => {
  const rig = new CameraRig(flat);
  rig.useMap(512, TOWNS[map]);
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

test.each(Object.keys(TOWNS) as MapId[])('a match in %s opens with the real town exactly behind its print, on every screen', (map) => {
  const town = TOWNS[map];
  const middle = town.square;
  const photo = new THREE.PerspectiveCamera(town.angle, town.width / town.height, 1, 1400);
  photo.position.set(...town.from);
  photo.lookAt(...town.to);
  photo.updateMatrixWorld();
  const [left, top, right, bottom] = town.part;
  for (const [width, height] of [[1600, 900], [1920, 823], [1024, 768], [393, 760], [844, 390]] as const) {
    const rig = ready(map);
    rig.fit(width, height);
    rig.glide(8, 312);
    rig.step(1 / 30);
    const frame = townFrame(town, width, height);
    for (const place of [[middle.x, 65, middle.z], [middle.x - 80, 40, middle.z + 46], [middle.x + 80, 20, middle.z + 76]] as const) {
      const inPhoto = new THREE.Vector3(...place).project(photo);
      const inGame = new THREE.Vector3(...place).project(rig.camera);
      const x = ((inPhoto.x + 1) / 2 - left) / (right - left);
      const y = ((1 - inPhoto.y) / 2 - top) / (bottom - top);
      expect(((inGame.x + 1) / 2) * width).toBeCloseTo(frame.left + x * frame.width, 3);
      expect(((1 - inGame.y) / 2) * height).toBeCloseTo(frame.top + y * frame.height, 3);
    }
    // The print leaves no edge of the picture free but the sky.
    expect(frame.left).toBeLessThanOrEqual(0);
    expect(frame.left + frame.width).toBeGreaterThanOrEqual(width - 0.001);
    expect(frame.top + frame.height).toBeGreaterThanOrEqual(height);
  }
});

test('the opening ends at the place and angle of play, beside the sidebar', () => {
  for (const x of [-140, 160]) {
    const rig = ready();
    rig.fit(1600, 900);
    rig.lookAt(x, -x, true);
    rig.glide(8, 312);
    expect(rig.print).toBe(1);
    const middle = () => ((new THREE.Vector3(x, 0, -x).project(rig.camera).x + 1) / 2) * 1600;
    run(rig, 2);
    expect(rig.print).toBe(0);
    // Where the player goes from here is the base, all along.
    expect(rig.goal).toEqual({ x, z: -x, distance: 165, yaw: 0 });
    for (let i = 0; i < 178; i++) {
      rig.step(1 / 30);
      expect(rig.camera.position.y).toBeGreaterThan(25);
    }
    expect(rig.gliding).toBe(true);
    expect(down(rig)).toBeCloseTo(58, 0);
    // The smoothing is a moment behind.
    expect(Math.abs(rig.target.distance - 165)).toBeLessThan(1);
    expect(middle()).toBeCloseTo((1600 - 312) / 2, 0);
    run(rig, 0.5);
    expect(rig.gliding).toBe(false);
    expect(rig.clear).toBeLessThan(0.001);
    expect(middle()).toBeCloseTo(800, 0);
  }
});

test('the opening can be skipped at any time', () => {
  const rig = ready();
  rig.fit(1600, 900);
  rig.glide(8);
  run(rig, 1);
  rig.arrive();
  expect(rig.print).toBe(0);
  run(rig, 0.7);
  expect(down(rig)).toBeCloseTo(58, 0);
  rig.glide(8);
  rig.lookAt(0, 0);
  expect(rig.gliding).toBe(false);
});

test('the camera stays above a hill behind it', () => {
  const rig = new CameraRig((_, z) => (z > 20 ? 40 : 0));
  rig.useMap(512, TOWNS.italy);
  rig.goal.distance = 48;
  rig.lookAt(0, 0, true);
  rig.step(1 / 30);
  expect(rig.camera.position.y).toBe(48);
});
