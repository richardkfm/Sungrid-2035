// What the page and the simulation thread say to each other.
import type { LevelId } from '../data/validate.ts';
import type { Order } from '../sim/types.ts';
import type { PlayerView } from '../sim/view.ts';

export type ToSimulation =
  | { kind: 'start'; match: number; seed: number; level: LevelId; demo: boolean; speed: number }
  | { kind: 'order'; order: Order }
  | { kind: 'pause'; paused: boolean };

export type FromSimulation = { kind: 'view'; match: number; view: PlayerView } | { kind: 'failed'; message: string };
