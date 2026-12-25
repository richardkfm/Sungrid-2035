// The player's eye: slides over the ground, zooms and turns, always with a little smoothing.
import * as THREE from 'three';

/** Angle of view from top to bottom, in degrees. */
export const LENS = 33;
const NEAREST = 48;
const FARTHEST = 250;

export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(LENS, 1, 5, 1400);
  /** Where it wants to be. */
  readonly goal = { x: 0, z: 0, distance: 125, yaw: 0 };
  private readonly now = { x: 0, z: 0, distance: 125, yaw: 0, y: 0 };
  /** A fixed angle in degrees for the start screen. */
  tilt: number | undefined;
  private shakeLeft = 0;
  private readonly heightAt: (x: number, z: number) => number;
  private readonly limit: number;

  constructor(heightAt: (x: number, z: number) => number, mapMetres: number) {
    this.heightAt = heightAt;
    this.limit = mapMetres / 2;
  }

  /** Moves in screen directions: right and up. */
  pan(right: number, up: number): void {
    const { yaw } = this.goal;
    this.goal.x += right * Math.cos(yaw) - up * Math.sin(yaw);
    this.goal.z += -right * Math.sin(yaw) - up * Math.cos(yaw);
    this.keepInside();
  }

  lookAt(x: number, z: number, atOnce = false): void {
    this.goal.x = x;
    this.goal.z = z;
    this.keepInside();
    if (atOnce) Object.assign(this.now, this.goal, { y: this.heightAt(this.goal.x, this.goal.z) });
  }

  /** Moves the ground at once, so that it stays under the finger that drags it. */
  slide(x: number, z: number): void {
    const { x: oldX, z: oldZ } = this.goal;
    this.goal.x += x;
    this.goal.z += z;
    this.keepInside();
    this.now.x += this.goal.x - oldX;
    this.now.z += this.goal.z - oldZ;
  }

  zoom(factor: number): void {
    this.goal.distance = Math.max(NEAREST, Math.min(FARTHEST, this.goal.distance * factor));
  }

  shake(amount: number): void {
    this.shakeLeft = Math.min(1, Math.max(this.shakeLeft, amount));
  }

  get target(): { x: number; y: number; z: number; distance: number; yaw: number } {
    return this.now;
  }

  step(seconds: number): void {
    const ease = 1 - Math.exp(-seconds * 11);
    for (const key of ['x', 'z', 'distance', 'yaw'] as const) this.now[key] += (this.goal[key] - this.now[key]) * ease;
    const { x, z, distance, yaw } = this.now;
    this.now.y += (this.heightAt(x, z) - this.now.y) * (1 - Math.exp(-seconds * 4));
    const pitch = THREE.MathUtils.degToRad(this.tilt ?? 46 + 12 * Math.min(1, (distance - NEAREST) / 110));
    const flat = Math.cos(pitch) * distance;
    this.camera.position.set(x + Math.sin(yaw) * flat, this.now.y + Math.sin(pitch) * distance, z + Math.cos(yaw) * flat);
    this.camera.lookAt(x, this.now.y, z);
    if (this.shakeLeft > 0.01) {
      this.shakeLeft *= Math.exp(-seconds * 5);
      this.camera.position.x += (Math.random() - 0.5) * this.shakeLeft * 1.4;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeLeft * 1.4;
    }
    this.camera.updateMatrixWorld();
  }

  private keepInside(): void {
    this.goal.x = Math.max(-this.limit, Math.min(this.limit, this.goal.x));
    this.goal.z = Math.max(-this.limit, Math.min(this.limit, this.goal.z));
  }
}
