// What the page and the simulation thread say to each other.
import type { LevelId } from '../data/validate.ts';
import type { Order } from '../sim/types.ts';
import type { PlayerView } from '../sim/view.ts';

export type ToSimulation =
  | { kind: 'start'; seed: number; level: LevelId; demo: boolean }
  | { kind: 'order'; order: Order }
  | { kind: 'pause'; paused: boolean };

export type FromSimulation = { kind: 'view'; view: PlayerView } | { kind: 'failed'; message: string };
