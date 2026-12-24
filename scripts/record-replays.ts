// Writes new fingerprints into every recorded match in tests/replays/. Run it only when a change in play is intended.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { play, type Replay } from './play.ts';

const dir = resolve(import.meta.dirname, '../tests/replays');
for (const name of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
  const path = resolve(dir, name);
  const replay = JSON.parse(readFileSync(path, 'utf8')) as Replay;
  const next = { ...replay, ...play(replay) };
  const changed = JSON.stringify(next) !== JSON.stringify(replay);
  if (changed) writeFileSync(path, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`${name}: ${changed ? 'recorded' : 'unchanged'}, ${next.result ? `player ${next.result.winner + 1} wins by ${next.result.how}` : 'no winner'}`);
}
