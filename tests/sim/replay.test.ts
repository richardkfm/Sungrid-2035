import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { play, type Replay } from '../../scripts/play.ts';

const dir = resolve(import.meta.dirname, '../replays');

// A difference means that matches now play out differently. See "Tests" in CLAUDE.md.
for (const name of readdirSync(dir)) {
  test(`replays ${name} exactly`, { timeout: 60_000 }, () => {
    const replay = JSON.parse(readFileSync(resolve(dir, name), 'utf8')) as Replay;
    expect(play(replay)).toEqual({ hashes: replay.hashes, result: replay.result });
  });
}
