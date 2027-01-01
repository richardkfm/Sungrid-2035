// The player's eye: slides over the ground, zooms and turns, always with a little smoothing.
import * as THREE from 'three';
import type { MapId } from '../data/index.ts';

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
/** On its way from the town, the camera passes this view over the base, with the town behind it. */
const WIDE = { distance: 250, tilt: 17 };
/**
 * The photo behind the picture of the town in the menus, taken by tools/prints/photos.ts. A match opens with the same view.
 * `part` is what tools/prints/build.py cuts out of it: left, top, right, bottom.
 */
export const TOWNS: Record<MapId, Town> = {
  italy: { from: [60, 30, 120], to: [-14, 44, -200], angle: 24, width: 1920, height: 1200, part: [0.18, 0.2, 0.82, 1], square: { x: -60, z: -396 }, tip: 0.074 },
  netherlands: { from: [3, 16, -240], to: [-3, 27, -420], angle: 30, width: 1920, height: 1200, part: [0.18, 0.2, 0.82, 1], square: { x: 0, z: -420 }, tip: 0.074 },
};
export interface Town {
  from: readonly [number, number, number];
  to: readonly [number, number, number];
  /** Angle of view from top to bottom, in degrees. */
  angle: number;
  width: number;
  height: number;
  part: readonly [left: number, top: number, right: number, bottom: number];
  /** The middle of the town, in metres from the middle of the map. */
  square: { x: number; z: number };
  /** The height in the print, from its top, that is put at `TIP` on the screen: the tip of the tower or a little sky above it. Any lower, and the print ends above the bottom edge of an upright phone. */
  tip: number;
}
/** How far down that height should be on the screen. */
const TIP = 0.12;
/** When things happen in the opening, as shares of its length. */
const PRINT_FADES = [0.08, 0.2] as const;
const LEAVES_TOWN = [0.27, 0.78] as const;
const COMES_DOWN = [0.6, 1] as const;

/** 0 before the first moment, 1 after the second, and a soft start and end between them. */
function between([from, to]: readonly [number, number], at: number): number {
  const t = Math.max(0, Math.min(1, (at - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

const mix = (a: number, b: number, share: number) => a + (b - a) * share;

/**
 * Where the print of the town lies so that it fills a picture of this size, in pixels, and the lens (degrees from top to
 * bottom) and the offset (pixels downwards) with which the camera sees the real town in exactly the same place.
 */
export function townFrame(town: Town, width: number, height: number): { left: number; top: number; width: number; height: number; lens: number; offset: number } {
  const [left, top, right, bottom] = town.part;
  const shape = ((right - left) * town.width) / ((bottom - top) * town.height);
  const high = Math.max(height, width / shape);
  const from = TIP * height - town.tip * high;
  /** Height of the whole photo at this size. */
  const photo = high / (bottom - top);
  const half = THREE.MathUtils.degToRad(town.angle / 2);
  return {
    left: (width - high * shape) / 2, top: from, width: high * shape, height: high,
    lens: THREE.MathUtils.radToDeg(2 * Math.atan((Math.tan(half) * height) / photo)),
    offset: height / 2 - (from + (0.5 - top) * photo),
  };
}

/** The angle in play, in degrees. `lens` is the angle of view from top to bottom. */
export function tiltAt(distance: number, lens: number): number {
  const far = Math.max(0, Math.min(1, (distance - NEAREST) / 110));
  return Math.max(FLATTEST + (STEEPEST - FLATTEST) * far, lens / 2 + BELOW_HORIZON);
}

export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(LENS, 1, 5, 1400);
  /** Where it wants to be. */
  readonly goal = { x: 0, z: 0, distance: 125, yaw: 0 };
  private readonly now = { x: 0, z: 0, distance: 125, yaw: 0, tilt: STEEPEST, y: 0, town: 0, wide: 0 };
  /** What is left of the opening of a match, from 1 to 0. */
  private glideLeft = 0;
  private glideSeconds = 1;
  /** Pixels on the right that the sidebar will cover after the opening. */
  private covered = 0;
  private size = { width: 1, height: 1 };
  /** The lens in play, in degrees from top to bottom. */
  private lens = LENS;
  private shakeLeft = 0;
  private readonly heightAt: (x: number, z: number) => number;
  private limit = 0;
  private town = TOWNS.italy;

  constructor(heightAt: (x: number, z: number) => number) {
    this.heightAt = heightAt;
  }

  useMap(mapMetres: number, town: Town): void {
    this.limit = mapMetres / 2;
    this.town = town;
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

  /** The size of the picture, in pixels of the page. */
  fit(width: number, height: number): void {
    this.size = { width, height };
    this.camera.aspect = width / height;
    // An upright phone would only see a narrow strip, so it looks through a wider lens.
    this.lens = LENS * Math.max(1, Math.min(1.5, 1 / this.camera.aspect ** 0.6));
  }

  /** Opens a match: starts at the town, as the menu shows it, and flies to the goal from there. */
  glide(seconds: number, covered = 0): void {
    this.glideLeft = 1;
    this.glideSeconds = seconds;
    this.covered = covered;
    this.jump();
  }

  /** How much of the printed town still covers the real one, 1 to 0. */
  get print(): number {
    return this.gliding ? 1 - between(PRINT_FADES, 1 - this.glideLeft) : 0;
  }

  /** How clear the air is, 0 to 1. The town is too far away for the usual haze. */
  get clear(): number {
    return this.now.wide;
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
    this.glideLeft = Math.max(0, this.glideLeft - seconds / this.glideSeconds);
    const wanted = this.wanted();
    for (const key of ['x', 'z', 'distance', 'yaw', 'tilt', 'town', 'wide'] as const) this.now[key] += (wanted[key] - this.now[key]) * ease;
    const { x, z, distance, yaw, town } = this.now;
    this.now.y += (this.heightAt(x, z) - this.now.y) * (1 - Math.exp(-seconds * 4));
    const pitch = THREE.MathUtils.degToRad(this.now.tilt);
    const flat = Math.cos(pitch) * distance;
    const [eyeX, eyeZ] = [x + Math.sin(yaw) * flat, z + Math.cos(yaw) * flat];
    this.camera.position.set(eyeX, Math.max(this.now.y + Math.sin(pitch) * distance, this.heightAt(eyeX, eyeZ) + CLEARANCE), eyeZ);
    this.camera.lookAt(x, this.now.y, z);
    if (town > 0.0005) this.turnToTown(town, yaw);
    this.zoomLens(town);
    if (this.shakeLeft > 0.01) {
      this.shakeLeft *= Math.exp(-seconds * 5);
      this.camera.position.x += (Math.random() - 0.5) * this.shakeLeft * 1.4;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeLeft * 1.4;
    }
    this.camera.updateMatrixWorld();
  }

  /** The goal, or a view on the way to it while the opening lasts. */
  private wanted(): { x: number; z: number; distance: number; yaw: number; tilt: number; town: number; wide: number } {
    const { x, z, distance, yaw } = this.goal;
    const passed = 1 - this.glideLeft;
    const [town, wide] = [1 - between(LEAVES_TOWN, passed), 1 - between(COMES_DOWN, passed)];
    const toTown = Math.atan2(x - this.town.square.x, z - this.town.square.z);
    return { x, z, distance: mix(distance, WIDE.distance, wide), yaw: mix(yaw, toTown, wide), tilt: mix(tiltAt(distance, this.lens), WIDE.tilt, wide), town, wide };
  }

  /** Moves the camera back along the way to the place the picture of the town was taken from. `share`: 1 is there. */
  private turnToTown(share: number, yaw: number): void {
    const { position } = this.camera;
    const { from, to } = this.town;
    const [x, y, z] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const down = Math.atan2(position.y - this.now.y, Math.hypot(position.x - this.now.x, position.z - this.now.z));
    const pitch = mix(down, -Math.atan2(y, Math.hypot(x, z)), share);
    const turn = mix(yaw, Math.atan2(-x, -z), share);
    position.lerp(new THREE.Vector3(...from), share);
    this.camera.lookAt(position.x - Math.sin(turn) * Math.cos(pitch), position.y - Math.sin(pitch), position.z - Math.cos(turn) * Math.cos(pitch));
  }

  private zoomLens(town: number): void {
    const { width, height } = this.size;
    const there = townFrame(this.town, width, height);
    this.camera.fov = mix(this.lens, there.lens, town);
    // The base arrives in the middle of what the sidebar leaves free.
    const right = this.gliding ? (this.covered / 2) * (1 - town) : 0;
    this.camera.setViewOffset(width, height, right, there.offset * town, width, height);
  }

  private jump(): void {
    Object.assign(this.now, this.wanted(), { y: this.heightAt(this.goal.x, this.goal.z) });
  }

  private keepInside(): void {
    this.goal.x = Math.max(-this.limit, Math.min(this.limit, this.goal.x));
    this.goal.z = Math.max(-this.limit, Math.min(this.limit, this.goal.z));
  }
}
