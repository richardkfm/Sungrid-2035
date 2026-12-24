// Plays every recorded match again with today's rules and saves the new fingerprints.
// Run this only when a change to the simulation or its data is meant to alter matches.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { bases, rules } from '../src/data/index.ts';
import { play, type Replay } from '../src/sim/replay.ts';

const dir = resolve(import.meta.dirname, '../tests/replays');
for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
  const path = resolve(dir, file);
  const replay: Replay = JSON.parse(readFileSync(path, 'utf8'));
  const hashes = play(rules, bases[replay.base], replay);
  const changed = hashes.length !== replay.hashes.length || hashes.some((h, i) => h !== replay.hashes[i]);
  if (changed) writeFileSync(path, JSON.stringify({ ...replay, hashes }, null, 1) + '\n');
  console.log(`${file}: ${changed ? 'updated' : 'unchanged'}`);
}
