// Where the single drones of a Swarm are. Only for the eye: the simulation knows the Swarm as one unit.
import { rules } from '../data/index.ts';

export const FLOCK = 12;
/** How far the drones keep from the middle, in metres. */
const WIDE = 4.2;
const GOLDEN = 2.39996;

export interface Spot { x: number; y: number; z: number }

/** How many drones are left. The last one flies until the Swarm is destroyed. */
export const flockOf = (hp: number): number => Math.max(1, Math.min(FLOCK, Math.ceil((hp / rules.units.swarm!.hp) * FLOCK)));

/** Place of a drone around the middle of its Swarm. All of them drift around each other and never stand still. */
export function driftOf(i: number, swarm: number, time: number): Spot {
  const out = WIDE * Math.sqrt((i + 0.6) / FLOCK) * (1 + 0.12 * Math.sin(time * 1.1 + i * 2.1));
  const round = i * GOLDEN + swarm + time * 0.22;
  return { x: Math.cos(round) * out, y: 1.5 * Math.sin(i * 1.9 + swarm) + 0.35 * Math.sin(time * 1.7 + i), z: Math.sin(round) * out };
}

/** The cell of the Swarm Hangar where a drone reloads, from the middle of the building. The shelf in tools/model-kit/buildings.py has three rows of six, two deep. */
export function cellOf(i: number, swarm: number): Spot {
  const cell = (i + (swarm % 3) * FLOCK) % 36;
  return { x: -6.3 + 2.52 * (cell % 6), y: 0.95 + 2.05 * (Math.floor(cell / 6) % 3), z: cell < 18 ? -0.9 : -2.9 };
}
