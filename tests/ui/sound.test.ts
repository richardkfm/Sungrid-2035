import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { rules } from '../../src/data/index.ts';
import type { PlayerView } from '../../src/sim/view.ts';
import { Pulse } from '../../src/ui/mood.ts';
import { ENTERS, levelOf, sag } from '../../src/ui/music.ts';
import { BEATS, CHORD_BARS, middle, MURMUR, PHRASE_BARS, phrase, PIECE, PIECE_BARS, semitones } from '../../src/ui/night.ts';
import { SIGNATURES } from '../../src/ui/signatures.ts';
import { Announcer, Picker, Replies, type VoiceIndex } from '../../src/ui/voices.ts';
import { ALERT_TONE, BUILD_ORDER, TRAIN_ORDER } from '../../src/ui/words.ts';

const index = JSON.parse(readFileSync(new URL('../../public/game/voices/voices.json', import.meta.url), 'utf8')) as VoiceIndex;

describe('the recordings', () => {
  it('hold every answer of every unit of both factions', () => {
    for (const faction of ['consortium', 'assembly'] as const) {
      expect(Object.keys(index[faction]).sort()).toEqual([...TRAIN_ORDER[faction]].sort());
      for (const type of TRAIN_ORDER[faction]) {
        const unit = rules.units[type]!;
        const needed = ['select', 'move', 'ready', 'annoyed', ...(unit.weapon ? ['attack'] : []), ...(unit.cargo || unit.repairPerTick ? ['work'] : [])];
        expect(Object.keys(index[faction][type]!).sort(), `${faction} ${type}`).toEqual(needed.sort());
      }
    }
  });

  it('hold every alert, every building and the moments of a match', () => {
    const lines = index.announcer.announcer!;
    for (const news of [...Object.keys(ALERT_TONE), 'nightComing', 'cloudsComing', 'cloudsEarly', 'unitLimit', 'start', 'credits', 'won', 'lost']) expect(lines, news).toHaveProperty([news]);
    for (const type of Object.values(BUILD_ORDER).flat()) expect(lines, type).toHaveProperty([`buildingDone.${type}`]);
  });

  it('never overlap within a file', () => {
    for (const people of Object.values(index)) {
      const lines = Object.values(people).flatMap((kinds) => Object.values(kinds).flat()).sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < lines.length; i++) expect(lines[i]![0]).toBeGreaterThanOrEqual(lines[i - 1]![0] + lines[i - 1]![1] + 100);
    }
  });
});

it('every building has a sound of its own', () => {
  expect(Object.keys(SIGNATURES).sort()).toEqual(Object.keys(rules.buildings).sort());
});

describe('answers', () => {
  it('never say the same line twice in a row', () => {
    const picker = new Picker(() => 0);
    const lines: [number, number][] = [[0, 1], [2, 1], [4, 1]];
    expect([1, 2, 3, 4].map(() => picker.pick('a', lines)[0])).toEqual([0, 2, 0, 2]);
    expect(picker.pick('b', [[9, 1]])).toEqual([9, 1]);
    expect(picker.pick('b', [[9, 1]])).toEqual([9, 1]);
  });

  it('keep quiet at a double click and at orders in quick succession', () => {
    const replies = new Replies();
    expect(replies.select('tank', 10)).toBe('select');
    expect(replies.select('tank', 10.2)).toBeUndefined();
    expect(replies.select('rifle', 10.4)).toBe('select');
    expect(replies.order('move', 10.6)).toBe('move');
    expect(replies.order('move', 12)).toBe('move');
    expect(replies.order('attack', 12.3)).toBeUndefined();
    expect(replies.order('attack', 13)).toBe('attack');
  });

  it('get annoyed by a fit of clicking, and forgive after a break', () => {
    const replies = new Replies();
    const answers = [0, 1, 2, 3, 4].map((s) => replies.select('hauler', s));
    expect(answers).toEqual(['select', 'select', 'select', 'select', 'annoyed']);
    expect(replies.select('hauler', 9)).toBe('select');
  });
});

describe('the announcer', () => {
  it('says what matters most first, and leaves a pause', () => {
    const a = new Announcer();
    a.tell('buildingDone', 1, 'laser');
    a.tell('cloudsComing', 1);
    a.tell('enemyLockdown', 1);
    expect(a.next(1)?.news).toBe('enemyLockdown');
    a.talking(1, 2);
    expect(a.next(3)).toBeUndefined();
    expect(a.next(3.8)?.news).toBe('cloudsComing');
  });

  it('does not repeat itself or bring old news', () => {
    const a = new Announcer();
    a.tell('baseAttack', 1);
    expect(a.next(1)?.news).toBe('baseAttack');
    a.tell('baseAttack', 5);
    expect(a.next(5)).toBeUndefined();
    a.tell('buildingDone', 30, 'laser');
    expect(a.next(60)).toBeUndefined();
  });
});

describe('the music', () => {
  const view = (more: object): PlayerView => ({ tick: 0, player: 0, units: [{ id: 7, owner: 0 }], buildings: [], events: [], lockdown: { ownTicks: 0, enemyTicks: 0 }, grid: { islands: [] }, ...more }) as unknown as PlayerView;
  const base = (count: number) => Array.from({ length: count }, (_, i) => ({ id: 100 + i, owner: 0, done: true }));

  it('grows with the base, and plays no drums while the match is paused', () => {
    const pulse = new Pulse();
    pulse.mood.calm = false;
    const levels = [4, 7, 20].map((n) => (pulse.follow(view({ buildings: base(n) })), levelOf(pulse.mood)));
    expect(levels[0]).toBeLessThan(0.16);
    expect(levels[1]).toBeGreaterThan(0.16);
    expect(levels[2]).toBeGreaterThan(levels[1]!);
    pulse.mood.calm = true;
    expect(levelOf(pulse.mood)).toBe(0);
  });

  it('heats up only in the player\'s own fights, and cools down', () => {
    const pulse = new Pulse();
    const shots = (by: number) => Array.from({ length: 50 }, () => ({ kind: 'shot', by, at: 99 }));
    pulse.follow(view({ events: shots(55) }));
    expect(pulse.mood.heat).toBe(0);
    pulse.follow(view({ events: shots(7) }));
    expect(pulse.mood.heat).toBeGreaterThan(0.5);
    pulse.follow(view({ tick: 600 }));
    expect(pulse.mood.heat).toBeLessThan(0.05);
  });

  it('sinks with the frequency of the largest island', () => {
    const pulse = new Pulse();
    pulse.follow(view({ grid: { islands: [{ members: [1], milliHz: 50_000 }, { members: [2, 3], milliHz: 48_500 }] } }));
    expect(pulse.mood.milliHz).toBe(48_500);
    expect(sag(50_000)).toEqual({ cents: 0, open: 17_000 });
    expect(sag(48_500).cents).toBeLessThan(-40);
    expect(sag(48_500).open).toBeLessThan(4000);
  });

  it('changes pieces between chords, not in the middle of one', () => {
    expect(PIECE_BARS % PHRASE_BARS).toBe(0);
    expect(PHRASE_BARS % CHORD_BARS).toBe(0);
  });

  it('leaves the chords alone in the pause menu and at the start of a match', () => {
    const pulse = new Pulse();
    expect(levelOf(pulse.mood)).toBeLessThan(ENTERS.heart);
    pulse.mood.calm = false;
    pulse.follow(view({ buildings: base(4) }));
    expect(levelOf(pulse.mood)).toBeLessThan(ENTERS.heart);
  });

  it('has notes for every part of the piece, and voices that stay within their breath', () => {
    for (const chord of PIECE) {
      expect(chord.notes.length).toBeGreaterThanOrEqual(3);
      expect(chord.notes).toEqual([...chord.notes].sort((a, b) => a - b));
      expect(chord.root).toBeLessThan(chord.notes[0]!);
      expect(chord.full).toBeGreaterThanOrEqual(0);
      expect(chord.full).toBeLessThanOrEqual(1);
      expect(middle(chord).length).toBeGreaterThanOrEqual(2);
      for (const line of [chord.voice, chord.under]) {
        let free = 0;
        for (const [beat, beats, note] of line ?? []) {
          expect(beat).toBeGreaterThanOrEqual(free);
          expect(Number.isInteger(note)).toBe(true);
          free = beat + beats;
        }
        expect(free).toBeLessThanOrEqual(BEATS);
      }
    }
  });

  it('plays the same score as the recording on the start screen', () => {
    const score = readFileSync(new URL('../../tools/music/compose.py', import.meta.url), 'utf8');
    const part = (name: string) => new RegExp(`^${name} = \\[.*?(?:\\]$|^\\])`, 'ms').exec(score)![0];
    const chords = (name: string) => [...part(name).matchAll(/\('(\w+\d)', '([^']+)'\)/g)].map(([, root, notes]) => ({ root: semitones(root!), notes: notes!.split(' ').map(semitones) }));
    const voices = (name: string) => part(name).split('\n').slice(1).join('').split('],').map((l) => [...l.matchAll(/\((\d), (\d), '(\w+\d)'\)/g)].map(([, a, b, n]) => [Number(a), Number(b), semitones(n!)])).filter((l) => l.length > 0);
    const plain = (from: number, to: number) => PIECE.slice(from, to).map(({ root, notes }) => ({ root, notes }));
    const loop = chords('LOOP');
    expect(loop).toHaveLength(4);
    expect(plain(0, 8)).toEqual([...loop, ...loop]);
    expect(plain(8, 13)).toEqual(chords('INTERLUDE'));
    expect(plain(13, 21)).toEqual([...loop, ...loop]);
    expect(plain(21, 32)).toEqual([...loop.slice(0, 3), ...chords('WALL'), ...loop.slice(0, 3)]);
    expect(PIECE.slice(13, 21).map((c) => c.voice)).toEqual(voices('VOICE'));
    expect(PIECE.slice(21).map((c) => c.voice)).toEqual(voices('OVER'));
    expect(PIECE.slice(21).map((c) => c.under)).toEqual(voices('UNDER'));
    const murmur = [...part('MURMUR').matchAll(/'([^']+)'\.split/g)].map(([, line]) => line!.split(' ').map((n) => (n === '.' ? undefined : semitones(n))));
    expect(MURMUR.map((m) => m.notes)).toEqual(murmur);
  });

  it('lets piano and guitar speak one after the other', () => {
    let seed = 1;
    const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 300; i++) {
      const played = phrase(chance);
      const last = played.filter((n) => n.on === 'piano').at(-1)?.step ?? 0;
      for (const n of played) {
        expect(n.step).toBeLessThan(PHRASE_BARS * 16);
        if (n.on === 'guitar') expect(n.step).toBeGreaterThan(last);
      }
    }
  });
});
