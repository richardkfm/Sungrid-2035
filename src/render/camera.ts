// The player's eye: slides over the ground, zooms and turns, always with a little smoothing.
import * as THREE from 'three';

/** Angle of view from top to bottom, in degrees. */
export const LENS = 33;
const NEAREST = 48;
const FARTHEST = 250;
/** How far it looks down, in degrees: flat enough to see the country from close by, steep for an overview. */
const FLATTEST = 30;
const STEEPEST = 58;
/** The upper edge of the picture looks at least this far down, so that the horizon stays out of a wide lens. */
const BELOW_HORIZON = 13.5;
/** The camera never comes closer to the ground than this. */
const CLEARANCE = 8;
/** A match opens with this view over the valley, turned a little towards its middle, and glides down to the base. */
const WIDE = { distance: 250, turn: 0.35, tilt: 17 };
const GLIDE_SECONDS = 4;

/** The angle in play, in degrees. `lens` is the angle of view from top to bottom. */
export function tiltAt(distance: number, lens: number): number {
  const far = Math.max(0, Math.min(1, (distance - NEAREST) / 110));
  return Math.max(FLATTEST + (STEEPEST - FLATTEST) * far, lens / 2 + BELOW_HORIZON);
}

export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(LENS, 1, 5, 1400);
  /** Where it wants to be. */
  readonly goal = { x: 0, z: 0, distance: 125, yaw: 0 };
  private readonly now = { x: 0, z: 0, distance: 125, yaw: 0, tilt: STEEPEST, y: 0 };
  /** What is left of the glide at the start of a match, from 1 to 0. */
  private glideLeft = 0;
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
    this.arrive();
    this.goal.x = x;
    this.goal.z = z;
    this.keepInside();
    if (atOnce) this.jump();
  }

  /** Starts with a wide view over the valley and comes down to the goal from there. */
  glide(): void {
    this.glideLeft = 1;
    this.jump();
  }

  get gliding(): boolean {
    return this.glideLeft > 0;
  }

  /** Ends the glide. The usual smoothing covers the rest of the way in a moment. */
  arrive(): void {
    this.glideLeft = 0;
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
    this.glideLeft = Math.max(0, this.glideLeft - seconds / GLIDE_SECONDS);
    const wanted = this.wanted();
    for (const key of ['x', 'z', 'distance', 'yaw', 'tilt'] as const) this.now[key] += (wanted[key] - this.now[key]) * ease;
    const { x, z, distance, yaw } = this.now;
    this.now.y += (this.heightAt(x, z) - this.now.y) * (1 - Math.exp(-seconds * 4));
    const pitch = THREE.MathUtils.degToRad(this.now.tilt);
    const flat = Math.cos(pitch) * distance;
    const [eyeX, eyeZ] = [x + Math.sin(yaw) * flat, z + Math.cos(yaw) * flat];
    this.camera.position.set(eyeX, Math.max(this.now.y + Math.sin(pitch) * distance, this.heightAt(eyeX, eyeZ) + CLEARANCE), eyeZ);
    this.camera.lookAt(x, this.now.y, z);
    if (this.shakeLeft > 0.01) {
      this.shakeLeft *= Math.exp(-seconds * 5);
      this.camera.position.x += (Math.random() - 0.5) * this.shakeLeft * 1.4;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeLeft * 1.4;
    }
    this.camera.updateMatrixWorld();
  }

  /** The goal, or a view on the way to it while the glide lasts. */
  private wanted(): { x: number; z: number; distance: number; yaw: number; tilt: number } {
    const { x, z, distance, yaw } = this.goal;
    const wide = this.glideLeft * this.glideLeft * (3 - 2 * this.glideLeft);
    const tilt = tiltAt(distance, this.camera.fov);
    return { x, z, distance: distance + (WIDE.distance - distance) * wide, yaw: yaw + (x < 0 ? -WIDE.turn : WIDE.turn) * wide, tilt: tilt + (WIDE.tilt - tilt) * wide };
  }

  private jump(): void {
    Object.assign(this.now, this.wanted(), { y: this.heightAt(this.goal.x, this.goal.z) });
  }

  private keepInside(): void {
    this.goal.x = Math.max(-this.limit, Math.min(this.limit, this.goal.x));
    this.goal.z = Math.max(-this.limit, Math.min(this.limit, this.goal.z));
  }
}
