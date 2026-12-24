import { expect, test } from 'vitest';
import { Computer } from '../../src/ai/computer.ts';
import { levels, rules } from '../../src/data/index.ts';
import { Lockstep } from '../../src/net/lockstep.ts';
import { readMessage, type Packet } from '../../src/net/wire.ts';
import type { PlayerId } from '../../src/sim/types.ts';
import { newMatch } from '../sim/helpers.ts';

const TICK = 1000 / rules.match.ticksPerSecond;

interface Conditions {
  /** One way, in ms. */
  travel: number;
  /** Up to this much more, different for every packet. */
  jitter: number;
  /** The second computer starts this much later. */
  late?: number;
  /** Nothing gets through in this time span; afterwards both send again. */
  cut?: [from: number, to: number];
}

/** Two computers with their own copy of the match and a network between them, all in invented time. */
function pair({ travel, jitter, late = 0, cut = [-1, -1] }: Conditions) {
  let now = 0;
  let rng = 1;
  const chance = () => (rng = (rng * 48271) % 2147483647) / 2147483647;
  const mail: { at: number; to: PlayerId; text: string }[] = [];
  const arrived: [number, number] = [0, 0];
  const sides = ([0, 1] as const).map((me) => {
    const match = newMatch(9);
    const send = (packet: Packet) => {
      if (now >= cut[0] && now < cut[1]) return;
      const to = me === 0 ? 1 : 0;
      // In order, like the real connection.
      arrived[to] = Math.max(arrived[to], now + travel + chance() * jitter);
      mail.push({ at: arrived[to], to, text: JSON.stringify({ kind: 'packet', match: 1, packet }) });
    };
    const steps = new Lockstep(match, me, TICK, travel * 2, 500 + (me === 1 ? late : 0), send);
    return { match, steps, computer: new Computer(me, levels.normal, me + 5), longestWait: 0, waited: 0 };
  });
  for (const s of sides) s.steps.begin(0);
  const run = (until: number, think = true) => {
    for (; now < until; now += 5) {
      if (cut[1] > 0 && now === cut[1]) for (const s of sides) s.steps.sendAgain();
      for (const m of mail.filter((x) => x.at <= now)) {
        const read = readMessage(m.text);
        if (read?.kind !== 'packet') throw new Error(`Refused ${m.text}`);
        sides[m.to]!.steps.receive(read.packet, now);
        mail.splice(mail.indexOf(m), 1);
      }
      for (const s of sides) {
        const before = s.match.world.tick;
        s.steps.run(now);
        if (think && s.match.world.tick > before) for (const order of s.computer.think(s.match.world)) s.steps.give(order);
        s.longestWait = Math.max(s.longestWait, s.steps.waiting(now));
        if (s.steps.waiting(now) > 0) s.waited += 5;
      }
    }
  };
  /** Compares both matches at the same tick. */
  const expectSame = () => {
    const [a, b] = sides as [typeof sides[0], typeof sides[0]];
    expect(a.steps.drifted || b.steps.drifted).toBe(false);
    while (a.match.world.tick !== b.match.world.tick) {
      const behind = a.match.world.tick < b.match.world.tick ? a : b;
      const tick = behind.match.world.tick;
      run(now + 5, false);
      if (behind.match.world.tick === tick && now > 10_000_000) throw new Error('Never level');
    }
    expect(a.match.hash()).toBe(b.match.hash());
  };
  return { sides, run, expectSame };
}

test('two computers play the same match over a normal home connection, without waiting', () => {
  const { sides, run, expectSame } = pair({ travel: 25, jitter: 15 });
  run(240_000);
  expectSame();
  for (const s of sides) {
    expect(s.match.world.tick).toBeGreaterThan(2350);
    expect(s.match.world.buildings.size).toBeGreaterThan(12);
    expect(s.steps.delay).toBeLessThanOrEqual(2);
    expect(s.waited).toBeLessThan(1000);
  }
});

test('a slow, uneven connection gets a longer delay instead of constant waiting', () => {
  const { sides, run, expectSame } = pair({ travel: 150, jitter: 120, late: 400 });
  run(120_000);
  expectSame();
  for (const s of sides) {
    expect(s.match.world.tick).toBeGreaterThan(1080);
    expect(s.steps.delay).toBeLessThanOrEqual(5);
    expect(s.waited).toBeLessThan(6000);
  }
});

test('after a cut of twelve seconds the match goes on where it stopped', () => {
  const { sides, run, expectSame } = pair({ travel: 40, jitter: 10, cut: [30_000, 42_000] });
  run(80_000);
  expectSame();
  for (const s of sides) {
    expect(s.longestWait).toBeGreaterThan(10_000);
    expect(s.match.world.tick).toBeGreaterThan(640);
    // The cut itself does not count as a slow connection.
    expect(s.steps.delay).toBeLessThanOrEqual(2);
  }
});

test('notices when the two matches are not the same any more', () => {
  const { sides, run } = pair({ travel: 20, jitter: 0 });
  run(5_000);
  sides[0]!.match.world.players[0].milliCredits += 1000;
  run(20_000);
  expect(sides.every((s) => s.steps.drifted)).toBe(true);
});

test('packets from far in the future are not kept', () => {
  const { sides, run } = pair({ travel: 20, jitter: 0 });
  run(2_000, false);
  const { steps, match } = sides[0]!;
  for (let i = 0; i < 5000; i++) steps.receive({ tick: match.world.tick + i, orders: [], at: 0, have: 0, held: 0 }, 2000);
  expect((steps as unknown as { theirs: Map<number, unknown> }).theirs.size).toBeLessThan(30);
});

test('giving up ends the match for both', () => {
  const { sides, run } = pair({ travel: 20, jitter: 0 });
  run(5_000, false);
  sides[1]!.steps.give({ kind: 'surrender' });
  run(7_000, false);
  for (const s of sides) expect(s.match.result).toEqual({ winner: 0, how: 'surrender' });
});
