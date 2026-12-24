import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { bases, rules } from '../../src/data/index.ts';
import { play, type Replay } from '../../src/sim/replay.ts';

const dir = resolve(import.meta.dirname, '../replays');
const files = readdirSync(dir).filter((f) => f.endsWith('.json'));

test('there are recorded matches to compare with', () => {
  expect(files.length).toBeGreaterThan(0);
});

test.each(files)('%s plays back the same, tick by tick', (file) => {
  const replay: Replay = JSON.parse(readFileSync(resolve(dir, file), 'utf8'));
  const hashes = play(rules, bases[replay.base], replay);
  expect(replay.hashes).toHaveLength(replay.ticks);
  const tick = hashes.findIndex((h, i) => h !== replay.hashes[i]);
  expect(tick, `first difference after tick ${tick + 1}. If the change is meant, run "npm run replay:record"`).toBe(-1);
});
