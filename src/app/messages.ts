// What the page and the simulation thread say to each other.
import type { MatchOptions } from '../data/options.ts';
import type { LevelId } from '../data/validate.ts';
import type { OnlineStart } from '../net/room.ts';
import type { Packet } from '../net/wire.ts';
import type { FactionId, Order } from '../sim/types.ts';
import type { PlayerView } from '../sim/view.ts';
import type { Groups, SaveInfo } from './saves.ts';

export type Opponent = { kind: 'computer'; level: LevelId } | { kind: 'online'; start: OnlineStart }
  /** The computer of the saved match, which goes on where it was. */
  | { kind: 'saved'; save: SaveInfo };

/**
 * The opening of a match, from the town to the base. Nobody plays before it is over, also not the computer opponent.
 * Who skips it can begin at once alone, but online both players wait until the end of it.
 */
export const OPENING_MS = 8000;

export type ToSimulation =
  | { kind: 'start'; match: number; seed: number; speed: number; against: Opponent; factions: [FactionId, FactionId]; options: MatchOptions }
  /** Nobody plays any more, as on the start screen. */
  | { kind: 'stop' }
  | { kind: 'order'; order: Order }
  | { kind: 'pause'; paused: boolean }
  /** The player's control groups have changed. They are saved with the match. */
  | { kind: 'groups'; groups: Groups }
  /** The page has shown the last view and is ready for the next. */
  | { kind: 'shown'; match: number }
  /** From the other player's computer. */
  | { kind: 'packet'; match: number; packet: Packet }
  /** The connection is back: send everything unconfirmed again. */
  | { kind: 'sendAgain' }
  /** The other player is gone for good and thereby gives up. */
  | { kind: 'opponentLeft' };

/** How the connection is doing, once a second or when it changes. */
export interface NetState {
  roundTrip: number;
  /** Time between a click and its effect in ms. */
  delay: number;
  /** How long the match has been waiting for the other side, in ms. */
  waiting: number;
}

export type FromSimulation =
  | { kind: 'view'; match: number; view: PlayerView }
  | { kind: 'packet'; match: number; packet: Packet }
  | { kind: 'net'; match: number; state: NetState }
  /** There is a result. Comes even when a hidden page takes no views. */
  | { kind: 'over'; match: number }
  /** The saved match is now this one, or there is none. Comes once at the beginning, too. */
  | { kind: 'saved'; save: SaveInfo | undefined }
  | { kind: 'failed'; message: string };
