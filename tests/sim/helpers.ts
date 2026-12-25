import { italy, rules } from '../../src/data/index.ts';
import { cablesFor, cornerFor, finish, placementProblem, planFor } from '../../src/sim/construction.ts';
import { Match } from '../../src/sim/match.ts';
import type { PlayerId } from '../../src/sim/types.ts';
import type { Building } from '../../src/sim/world.ts';

export const seconds = (n: number): number => n * rules.match.ticksPerSecond;
export const newMatch = (seed = 1, by = rules): Match => new Match(by, italy, seed);

export function run(match: Match, ticks: number, until: () => boolean = () => false): void {
  for (let i = 0; i < ticks && !until(); i++) match.step();
}

export const own = (match: Match, player: PlayerId, type: string): Building => {
  const b = match.world.buildingsOf(player, (_, o) => o.type === type)[0];
  if (!b) throw new Error(`Player ${player} has no ${type}`);
  return b;
};

/** The first free place near the first player's Headquarters where a cable reaches the building. */
export function freeSpot(match: Match, type: string): { x: number; y: number } {
  const hq = own(match, 0, 'headquarters');
  for (let y = hq.y - 12; y < hq.y + 14; y++) {
    for (let x = hq.x - 12; x < hq.x + 14; x++) {
      const joined = cablesFor(rules, match.world.buildings.values(), 0, type, ...cornerFor(rules, type, x, y)).length > 0;
      if (joined && !placementProblem(planFor(match.world, 0), type, x, y)) return { x, y };
    }
  }
  throw new Error(`No room for a ${type}`);
}

/** Puts up a finished building relative to the first player's Headquarters, without paying for it. */
export function put(match: Match, type: string, dx: number, dy: number): Building {
  const hq = own(match, 0, 'headquarters');
  const b = match.world.addBuilding(type, 0, hq.x + dx, hq.y + dy);
  b.hp = rules.buildings[type]!.hp;
  finish(match.world, b);
  return b;
}
