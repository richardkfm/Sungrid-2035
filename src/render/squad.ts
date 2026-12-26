// The soldiers of a squad. The simulation knows one point per squad. Each soldier runs to a place of their own around it.
import { ease, follow, followTurn, recoil, type Follower, type Pose } from './rig.ts';

/** Where the soldiers of a squad stand: metres to the left and ahead. The first ones kneel to shoot, those behind them stand. */
export const SQUAD: Record<string, { places: [number, number][]; kneeling: number }> = {
  rifle: { places: [[0, 1.1], [-1.4, 0.2], [1.4, 0.1], [-0.8, -1.3], [0.9, -1.4]], kneeling: 3 },
  missile: { places: [[0, 0.9], [-1.2, -0.6], [1.2, -0.7]], kneeling: 1 },
  engineer: { places: [[0, 0]], kneeling: 1 },
};

export interface Soldier {
  x: Follower;
  z: Follower;
  face: Follower;
  /** Radians of the walk. */
  phase: number;
  /** How much of a walk it is, down on one knee, weapon raised or arms at work. All 0 to 1. */
  walk: number;
  kneel: number;
  raised: number;
  /** How far they strolled from their place while nothing happens, in metres. */
  strayX: number;
  strayZ: number;
}

/** What the whole squad does. */
export interface Orders {
  x: number;
  z: number;
  /** Metres per second. */
  speedX: number;
  speedZ: number;
  turn: number;
  /** Direction of the target, while there is one. */
  aim: number | undefined;
  /** Direction of an enemy who is close but not under fire yet. */
  watch: number | undefined;
  /** How much a hit made them duck, 0 to 1. */
  flinch: number;
  working: boolean;
  /** Seconds, for what they do when nothing happens. */
  time: number;
}

/** Radians of the walk per metre: two steps in 2.9 metres. `leg` in rig.ts moves the feet to match. */
const STRIDE = 2.17;
/** Farther behind than this, a soldier was out of sight and is simply there again. */
const LOST = 9;

export function muster(type: string, id: number, x: number, z: number, turn: number): Soldier[] {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return SQUAD[type]!.places.map(([side, ahead], i) => ({
    x: { at: x + side * c + ahead * s, speed: 0 }, z: { at: z - side * s + ahead * c, speed: 0 }, face: { at: turn, speed: 0 },
    phase: ((id * 3 + i * 2.1) % 6.2832), walk: 0, kneel: 0, raised: 0, strayX: 0, strayZ: 0,
  }));
}

/** A number from 0 to 1 that is always the same for the same soldier and moment. */
const chance = (id: number, i: number, slot: number): number => {
  const n = Math.sin(id * 12.99 + i * 78.23 + slot * 37.72) * 43758.5;
  return n - Math.floor(n);
};

/** Runs or walks to a place that moves at the given speed. The feet follow from the way that was made. */
export function stepTo(man: Soldier, x: number, z: number, speedX: number, speedZ: number, rate: number, seconds: number): void {
  const [oldX, oldZ] = [man.x.at, man.z.at];
  follow(man.x, x, speedX, rate, seconds);
  follow(man.z, z, speedZ, rate, seconds);
  man.walk += (Math.min(1, Math.hypot(man.x.speed, man.z.speed) / 2) - man.walk) * ease(seconds, 9);
  // Shorter steps when slow, so that the feet do not slide.
  man.phase = (man.phase + (Math.hypot(man.x.at - oldX, man.z.at - oldZ) * STRIDE) / Math.max(0.35, man.walk)) % (Math.PI * 200);
}

/** One frame of one soldier. */
export function march(man: Soldier, i: number, type: string, id: number, orders: Orders, seconds: number): void {
  const { places, kneeling } = SQUAD[type]!;
  const [side, ahead] = places[i]!;
  const [c, s] = [Math.cos(orders.turn), Math.sin(orders.turn)];
  const alert = orders.aim !== undefined || orders.watch !== undefined;
  const calm = !alert && !orders.working && Math.hypot(orders.speedX, orders.speedZ) < 0.4;
  // At rest each one finds something to do every few seconds: stroll a little, look elsewhere, or get down on one knee.
  const beat = orders.time / (5 + chance(id, i, 0) * 4) + i * 0.37;
  const slot = Math.floor(beat);
  // Outwards from the middle, so that nobody walks into the others.
  const wide = 0.1 + 0.8 * chance(id, i, slot);
  const free = places.length > 1 ? 0.5 : 2;
  const [goalX, goalZ] = calm
    ? [(side * c + ahead * s) * wide + (chance(id, i, slot + 0.4) - 0.5) * free, (ahead * c - side * s) * wide + (chance(id, i, slot + 0.6) - 0.5) * free]
    : [0, 0];
  const [awayX, awayZ] = [goalX - man.strayX, goalZ - man.strayZ];
  const step = Math.min(1, ((calm ? 1.1 : 4) * seconds) / Math.max(0.001, Math.hypot(awayX, awayZ)));
  man.strayX += awayX * step;
  man.strayZ += awayZ * step;
  const [x, z] = [orders.x + side * c + ahead * s + man.strayX, orders.z - side * s + ahead * c + man.strayZ];
  if (Math.hypot(x - man.x.at, z - man.z.at) > LOST) [man.x.at, man.z.at] = [x, z];
  // Nobody reacts at quite the same moment.
  stepTo(man, x, z, orders.speedX, orders.speedZ, 6.5 + ((id + i * 3) % 5) * 0.7, seconds);
  const pace = Math.hypot(man.x.speed, man.z.speed);
  const still = man.walk < 0.25;
  const busy = orders.working || orders.aim !== undefined;
  const rests = calm && chance(id, i, slot + 0.25) < 0.3;
  const kneel = still ? Math.max(busy && i < kneeling ? 1 : 0, orders.watch !== undefined ? 0.35 : 0, rests ? 0.95 : 0, 0.6 * orders.flinch) : 0.3 * orders.flinch;
  man.kneel += (kneel - man.kneel) * ease(seconds, !still || orders.flinch > 0.5 ? 12 : rests ? 4 : 7);
  man.raised += ((busy ? 1 : orders.watch !== undefined ? 0.75 : 0) - man.raised) * ease(seconds, 9);
  const rest = orders.turn + (i === 0 ? 0.5 : 1.5) * (chance(id, i, slot + 0.75) * 2 - 1);
  followTurn(man.face, orders.aim ?? (pace > 0.9 ? Math.atan2(man.x.speed, man.z.speed) : orders.watch ?? (pace > 0.35 ? Math.atan2(man.x.speed, man.z.speed) : rest)), alert ? 9 : 5, seconds);
}

/** `sinceShot`: milliseconds since the squad fired. */
export function poseOf(man: Soldier, i: number, working: boolean, sinceShot: number): Pose {
  return [man.phase, man.walk, man.kneel, man.raised * (working ? 1 : 1 + 0.4 * recoil(sinceShot - i * 35, 170))];
}

/** Somebody who was hit: the knees give way, then the body tips over and settles. */
export function dying(ageMs: number, seed: number): { pitch: number; roll: number; lift: number; kneel: number } {
  const t = Math.max(0, Math.min(1, (ageMs - 90) / 560));
  const hit = Math.max(0, ageMs - 650) / 1000;
  const down = t * t * (1.6 - 0.6 * t) - 0.05 * Math.sin(hit * 16) * Math.exp(-hit * 9);
  const way = seed % 3 === 0 ? 1.42 : -1.5;
  return { pitch: way * down, roll: ((seed % 5) - 2) * 0.12 * down, lift: 0.24 * down, kneel: 0.75 * Math.sin(Math.PI * Math.min(1, ageMs / 620)) + 0.12 * down };
}
