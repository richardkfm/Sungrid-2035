import { expect, test } from 'vitest';
import * as THREE from 'three';
import { follow, followTurn, recoil, settle, tiltFor } from '../../src/render/rig.ts';

test('a turret tilts the same way as its hull, wherever it points', () => {
  const up = (pitch: number, turn: number, roll: number) => new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(pitch, turn, roll, 'YXZ'));
  for (const by of [0, 0.7, 2, -1.6, 3.1]) {
    const t = tiltFor(0.06, -0.09, by);
    expect(up(t.pitch, 0.4 + by, t.roll).distanceTo(up(0.06, 0.4, -0.09))).toBeLessThan(0.002);
  }
});

test('the springs come to rest, also when a frame takes very long', () => {
  const s = { x: 0, z: 0.05, speedX: 0.4, speedZ: -1 };
  for (let i = 0; i < 30; i++) settle(s, 0.1);
  expect(Math.abs(s.x) + Math.abs(s.z)).toBeLessThan(0.001);
});

test('a barrel goes back at once and comes home', () => {
  expect(recoil(-1, 500)).toBe(0);
  expect(recoil(45, 500)).toBe(1);
  expect(recoil(250, 500)).toBeLessThan(0.5);
  expect(recoil(501, 500)).toBe(0);
});

test('a follower keeps up with a moving goal and never shoots past one that stops', () => {
  for (const seconds of [1 / 90, 1 / 60, 1 / 30]) {
    const f = { at: 0, speed: 0 };
    let goal = 0;
    for (let t = 0; t < 3; t += seconds) follow(f, (goal += 16 * seconds), 16, 12, seconds);
    expect(f.speed).toBeCloseTo(16, 0);
    expect(goal - f.at).toBeLessThan(16 / 12 + 16 / 7);
    for (let t = 0; t < 2; t += seconds) {
      follow(f, goal, 0, 12, seconds);
      expect(f.at).toBeLessThanOrEqual(goal + 0.01);
    }
    expect(f.at).toBeCloseTo(goal, 3);
  }
});

test('a hull takes the short way round', () => {
  const f = { at: 3, speed: 0 };
  followTurn(f, -3, 10, 0.05);
  expect(f.at).toBeGreaterThan(3);
  for (let i = 0; i < 100; i++) followTurn(f, -3, 10, 0.05);
  expect(Math.cos(f.at + 3)).toBeCloseTo(1, 5);
});
