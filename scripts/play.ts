// Plays a recorded match again. Used by the replay test and by scripts/record-replays.ts.
import { Computer } from '../src/ai/computer.ts';
import { levels, maps, rules, type MapId } from '../src/data/index.ts';
import type { LevelId } from '../src/data/validate.ts';
import { Match, type Result } from '../src/sim/match.ts';
import type { FactionId, Order, PlayerId } from '../src/sim/types.ts';

export interface Replay {
  about: string;
  seed: number;
  /** Left out: Italy. */
  map?: MapId;
  /** Who plays each side: a computer, or nobody but the orders in `timeline`. */
  sides: [LevelId | null, LevelId | null];
  /** Who leads what. */
  factions: [FactionId, FactionId];
  timeline: { tick: number; player: PlayerId; order: Order }[];
  ticks: number;
  /** Fingerprint after every minute of play. */
  hashes: string[];
  result: Result | null;
}

const MINUTE = rules.match.ticksPerSecond * 60;

export function play(replay: Replay): Pick<Replay, 'hashes' | 'result'> {
  const match = new Match(rules, maps[replay.map ?? 'italy'], replay.seed, replay.factions);
  const computers = replay.sides.flatMap((level, i) => (level ? [new Computer(i as PlayerId, levels[level], replay.seed * 7 + i, replay.factions[i])] : []));
  const hashes: string[] = [];
  const note = () => hashes.push([match.hash(), ...computers.map((c) => (c.hash() >>> 0).toString(16))].join(' '));
  while (match.world.tick < replay.ticks && !match.result) {
    for (const { tick, player, order } of replay.timeline) if (tick === match.world.tick) match.order(player, order);
    for (const c of computers) for (const order of c.think(match.world)) match.order(c.player, order);
    match.step();
    if (match.world.tick % MINUTE === 0) note();
  }
  note();
  return { hashes, result: match.result ?? null };
}
