// What players can agree on before a match, as in a skirmish: the map, speed, starting Credits, and whether a Grid Lockdown wins.
import type { Rules } from '../sim/types.ts';
import { choices, maps, rules, type MapId } from './index.ts';
import type { SpeedId } from './validate.ts';

export interface MatchOptions {
  map: MapId;
  speed: SpeedId;
  credits: number;
  /** Whether a Grid Lockdown wins the match. */
  lockdown: boolean;
}

export const USUAL: MatchOptions = { map: 'italy', speed: 'normal', credits: rules.match.startCredits, lockdown: true };

/** A clean copy, or nothing when these are not options the game offers. For saved settings and for what arrives over a network. */
export function readOptions(value: unknown): MatchOptions | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { map, speed, credits, lockdown } = value as Record<string, unknown>;
  if (typeof map !== 'string' || !Object.hasOwn(maps, map)) return undefined;
  if (typeof speed !== 'string' || !Object.hasOwn(choices.speeds, speed) || !choices.credits.includes(credits as number) || typeof lockdown !== 'boolean') return undefined;
  return { map: map as MapId, speed: speed as SpeedId, credits: credits as number, lockdown };
}

export const sameOptions = (a: MatchOptions, b: MatchOptions): boolean => a.map === b.map && a.speed === b.speed && a.credits === b.credits && a.lockdown === b.lockdown;

export function rulesFor({ credits, lockdown }: MatchOptions): Rules {
  return { ...rules, match: { ...rules.match, startCredits: credits, lockdown: { ...rules.match.lockdown, wins: lockdown } } };
}
