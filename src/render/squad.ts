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
  working: boolean;
}

/** Radians of the walk per metre: two steps in 2.9 metres. `leg` in rig.ts moves the feet to match. */
const STRIDE = 2.17;
/** Farther behind than this, a soldier was out of sight and is simply there again. */
const LOST = 9;

export function muster(type: string, id: number, x: number, z: number, turn: number): Soldier[] {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return SQUAD[type]!.places.map(([side, ahead], i) => ({
    x: { at: x + side * c + ahead * s, speed: 0 }, z: { at: z - side * s + ahead * c, speed: 0 }, face: { at: turn, speed: 0 },
    phase: ((id * 3 + i * 2.1) % 6.2832), walk: 0, kneel: 0, raised: 0,
  }));
}

/** One frame of one soldier. */
export function march(man: Soldier, i: number, type: string, id: number, orders: Orders, seconds: number): void {
  const { places, kneeling } = SQUAD[type]!;
  const [side, ahead] = places[i]!;
  const [c, s] = [Math.cos(orders.turn), Math.sin(orders.turn)];
  const [x, z] = [orders.x + side * c + ahead * s, orders.z - side * s + ahead * c];
  if (Math.hypot(x - man.x.at, z - man.z.at) > LOST) [man.x.at, man.z.at] = [x, z];
  // Nobody reacts at quite the same moment.
  const rate = 6.5 + ((id + i * 3) % 5) * 0.7;
  const [oldX, oldZ] = [man.x.at, man.z.at];
  follow(man.x, x, orders.speedX, rate, seconds);
  follow(man.z, z, orders.speedZ, rate, seconds);
  const pace = Math.hypot(man.x.speed, man.z.speed);
  man.walk += (Math.min(1, pace / 2) - man.walk) * ease(seconds, 9);
  // Shorter steps when slow, so that the feet do not slide.
  man.phase = (man.phase + (Math.hypot(man.x.at - oldX, man.z.at - oldZ) * STRIDE) / Math.max(0.35, man.walk)) % (Math.PI * 200);
  const still = man.walk < 0.25;
  const busy = orders.working || orders.aim !== undefined;
  man.kneel += ((busy && still && i < kneeling ? 1 : 0) - man.kneel) * ease(seconds, still ? 7 : 12);
  man.raised += ((busy ? 1 : 0) - man.raised) * ease(seconds, 9);
  const rest = orders.turn + Math.sin(id * 3 + i * 2) * 0.6;
  followTurn(man.face, orders.aim ?? (pace > 0.9 ? Math.atan2(man.x.speed, man.z.speed) : rest), 9, seconds);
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
