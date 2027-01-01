// Lets the computer play against itself and prints how it went. For balance and stability.
//   node scripts/duel.ts [matches] [level of player 1] [level of player 2] [first seed] [faction of player 1] [faction of player 2] [map]
import { Computer } from '../src/ai/computer.ts';
import { levels, maps, rules, type MapId } from '../src/data/index.ts';
import { Match } from '../src/sim/match.ts';
import type { FactionId, PlayerId } from '../src/sim/types.ts';

const [matches = '3', one = 'normal', two = 'normal', firstSeed = '1', factionOne = 'consortium', factionTwo = 'consortium', map = 'italy'] = process.argv.slice(2);
const pick = (name: string) => levels[name as keyof typeof levels];
const minutes = (ticks: number) => `${Math.floor(ticks / 600)}:${String(Math.floor((ticks % 600) / 10)).padStart(2, '0')}`;

const factions = [factionOne, factionTwo] as [FactionId, FactionId];
if (!factions.every((f) => Object.hasOwn(rules.factions, f))) throw new Error(`Factions are ${Object.keys(rules.factions).join(' and ')}`);
if (!Object.hasOwn(maps, map)) throw new Error(`Maps are ${Object.keys(maps).join(' and ')}`);

for (let seed = Number(firstSeed); seed < Number(firstSeed) + Number(matches); seed++) {
  const match = new Match(rules, maps[map as MapId], seed, factions);
  const { world } = match;
  const computers = [new Computer(0, pick(one), seed * 7, factions[0]), new Computer(1, pick(two), seed * 13, factions[1])];
  let slowest = 0;
  const began = performance.now();
  while (!match.result && world.tick < 21000) {
    const start = performance.now();
    for (const c of computers) for (const order of c.think(world)) match.order(c.player, order);
    match.step();
    slowest = Math.max(slowest, performance.now() - start);
    if (process.env.LOG && world.tick % 600 === 0) {
      const side = (p: PlayerId) => {
        const count: Record<string, number> = {};
        for (const u of world.units.values()) if (u.owner === p) count[u.type] = (count[u.type] ?? 0) + 1;
        const built = world.buildingsOf(p).map((b) => b.type.slice(0, 5) + (b.done ? '' : '*')).sort().join(' ');
        const island = world.players[p].grid.islands.map((i) => (i.dark ? 'dark' : `${i.supplyKw / 1000}/${i.wantedKw / 1000}`)).join(' ');
        return `  P${p + 1} ${world.credits(p)} Cr | ${JSON.stringify(count).replace(/["{}]/g, '')} | ${built} | ${island}`;
      };
      console.log(`${minutes(world.tick)}\n${side(0)}\n${side(1)}`);
    }
  }
  const { stats: a } = world.players[0];
  const { stats: b } = world.players[1];
  const plan = computers.map((c) => (c.usesFossil ? 'fossil' : 'clean')).join(' against ');
  const outcome = match.result ? `player ${match.result.winner + 1} by ${match.result.how}` : 'no winner';
  const each = (performance.now() - began) / world.tick;
  console.log(`seed ${seed}: ${outcome} at ${minutes(world.tick)} | ${plan} | earned ${a.earned}/${b.earned}, units lost ${a.unitsLost}/${b.unitsLost}, buildings lost ${a.lost}/${b.lost}, sold ${Math.floor(a.milliSold / 1000)}/${Math.floor(b.milliSold / 1000)} | ${each.toFixed(2)} ms a tick, slowest ${slowest.toFixed(0)} ms | ${match.hash()}`);
}
