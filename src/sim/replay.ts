// A recorded match: what happened at which tick, and the fingerprint after every tick.
import { Match, type Order, type WorldEvent } from './match.ts';
import type { BaseLayout, Country, Rules } from './types.ts';

export interface Script {
  about: string;
  base: Country;
  ticks: number;
  timeline: ({ tick: number; order: Order } | { tick: number; event: WorldEvent })[];
}

export interface Replay extends Script {
  hashes: string[];
}

export function play(rules: Rules, layout: BaseLayout, script: Script, onTick?: (match: Match) => void): string[] {
  const match = new Match(rules, layout);
  const hashes: string[] = [];
  while (match.tick < script.ticks) {
    for (const entry of script.timeline) {
      if (entry.tick !== match.tick) continue;
      if ('order' in entry) match.order(entry.order);
      else match.event(entry.event);
    }
    match.step();
    hashes.push(match.hash());
    onTick?.(match);
  }
  return hashes;
}
