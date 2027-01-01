import { expect, test } from 'vitest';
import { Computer } from '../../src/ai/computer.ts';
import { makeSave, openSave, type Save } from '../../src/app/saves.ts';
import { levels, maps, type MapId } from '../../src/data/index.ts';
import { rulesFor, USUAL } from '../../src/data/options.ts';
import { Match } from '../../src/sim/match.ts';
import type { FactionId } from '../../src/sim/types.ts';

/** Two computers, so that both sides get far. Only the second one is saved, as in the game. */
function play(match: Match, computers: Computer[], ticks: number): void {
  for (let i = 0; i < ticks && !match.result; i++) {
    for (const c of computers) for (const order of c.think(match.world)) match.order(c.player, order);
    match.step();
  }
}

/** Routes are worked out again, and what happened in the last tick is over. */
const stateOf = ({ world: { paths: _, map, events: __, ...state } }: Match) => ({ ...state, buildingAt: map.buildingAt });

function begin(map: MapId = 'italy', factions: [FactionId, FactionId] = ['consortium', 'assembly'], ticks = 9000) {
  const options = { ...USUAL, map };
  const match = new Match(rulesFor(options), maps[map], 7, factions);
  const first = new Computer(0, levels.normal, 1, factions[0]);
  const second = new Computer(1, levels.hard, 2, factions[1]);
  play(match, [first, second], ticks);
  expect(match.result).toBeUndefined();
  return { match, first, second, save: makeSave({ level: 'hard', factions, options, groups: [['1', [3]]] }, match, second) };
}

test.each([['italy', ['consortium', 'assembly']], ['netherlands', ['assembly', 'consortium']]] as [MapId, [FactionId, FactionId]][])('a saved match on %s goes on exactly as the one it was taken from', (map, factions) => {
  const { match, first, second, save } = begin(map, factions);
  const again = openSave(save);
  // A new field that somebody forgot to save shows up here.
  expect(stateOf(again.match)).toEqual(stateOf(match));
  expect(again.computer).toEqual(second);
  expect(again.info).toMatchObject({ level: 'hard', factions, tick: 9000, groups: [['1', [3]]] });
  const firstAgain = Computer.from(structuredClone(first.memory), 0, levels.normal, factions[0]);
  for (let i = 0; i < 6; i++) {
    play(match, [first, second], 300);
    play(again.match, [firstAgain, again.computer], 300);
    expect(again.match.hash()).toBe(match.hash());
    expect(again.computer.hash()).toBe(second.hash());
  }
  // Both matches went on, and the save is still the old one.
  expect(openSave(save).match.world.tick).toBe(9000);
});

test('an older save gets the usual value for what it does not know, and one that does not fit is refused', () => {
  const { save } = begin('italy', ['consortium', 'consortium'], 600);
  const changed = (change: (s: Save) => void) => {
    const copy = structuredClone(save);
    change(copy);
    return () => openSave(copy);
  };
  const older = changed((s) => {
    for (const u of s.match.units) delete (u as Partial<typeof u>).lights;
    delete (s.options as Partial<Save['options']>).nights;
  })();
  expect([...older.match.world.units.values()].every((u) => u.lights === 0)).toBe(true);
  expect(older.info.options.nights).toBe(USUAL.nights);
  expect(changed((s) => void (s.match.ground ^= 1))).toThrow('the map has changed');
  expect(changed((s) => void (s.match.units[0]!.type = 'zeppelin'))).toThrow('zeppelin');
  expect(changed((s) => void (s.match.units[0]!.hp = NaN))).toThrow('hp');
  expect(changed((s) => void (s.match.players = []))).toThrow();
});
