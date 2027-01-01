import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CodeTaken, NoConnection, type Exchange, type Link } from '../../src/net/exchange.ts';
import type { FactionId } from '../../src/sim/types.ts';
import { PATIENCE_SECONDS, readCode, Room, type OnlineStart } from '../../src/net/room.ts';

/** Connects rooms inside this test, 20 ms apart. */
class Wire {
  readonly waiting = new Map<string, (link: Link) => void>();
  readonly links: Link[] = [];
  down = false;
  /** How long a text travels, in ms. */
  travel = 20;
  taken = 0;

  exchange(): Exchange {
    const own: Link[] = [];
    let mine = '';
    return {
      open: async (code, onLink) => {
        if (this.taken-- > 0) throw new CodeTaken();
        mine = code;
        this.waiting.set(code, onLink);
      },
      call: async (code) => {
        const onLink = this.waiting.get(code);
        if (this.down || !onLink) throw new NoConnection('nobody there');
        const [a, b] = this.pair();
        own.push(a);
        onLink(b);
        return a;
      },
      close: () => {
        this.waiting.delete(mine);
        for (const l of own) l.close();
      },
    };
  }

  private pair(): [Link, Link] {
    let open = true;
    const end = (other: () => Link): Link => ({
      onText: undefined,
      onClosed: undefined,
      send: (text) => open && !this.down && setTimeout(() => open && other().onText?.(text), this.travel),
      close: () => {
        if (!open) return;
        open = false;
        setTimeout(() => other().onClosed?.(), 20);
      },
    });
    const a: Link = end(() => b);
    const b: Link = end(() => a);
    this.links.push(a, b);
    return [a, b];
  }
}

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function player(wire: Wire, name: string, host: boolean, build = 'v1', faction: FactionId = 'consortium') {
  const starts: OnlineStart[] = [];
  const news: string[] = [];
  const room = new Room(wire.exchange(), { host, name, faction, build });
  room.onStart = (s) => starts.push(s);
  room.onGone = (why) => news.push(why);
  room.onSilent = () => news.push('silent');
  room.onBack = () => news.push('back');
  return { room, starts, news };
}
async function met(wire = new Wire()) {
  const anna = player(wire, 'Anna', true);
  await anna.room.open();
  const ben = player(wire, 'Ben', false);
  await ben.room.join(anna.room.code);
  await pass(100);
  return { wire, anna, ben };
}
async function playing() {
  const all = await met();
  all.anna.room.setReady(true);
  all.ben.room.setReady(true);
  await pass(100);
  return all;
}

test('both see each other and start the same match on opposite sides', async () => {
  const { anna, ben } = await met();
  expect([anna.room.them?.name, ben.room.them?.name]).toEqual(['Ben', 'Anna']);
  anna.room.setReady(true);
  await pass(100);
  expect(anna.starts).toEqual([]);
  ben.room.setReady(true);
  await pass(100);
  const [a, b] = [anna.starts[0]!, ben.starts[0]!];
  expect([a.match, a.seed]).toEqual([b.match, b.seed]);
  expect(a.player + b.player).toBe(1);
  expect(a.roundTrip).toBe(40);
});

test('both play with the factions they saw in the lobby', async () => {
  const wire = new Wire();
  const anna = player(wire, 'Anna', true, 'v1', 'assembly');
  await anna.room.open();
  const ben = player(wire, 'Ben', false);
  await ben.room.join(anna.room.code);
  await pass(100);
  expect([anna.room.them?.faction, ben.room.them?.faction]).toEqual(['consortium', 'assembly']);
  anna.room.setFaction('consortium');
  ben.room.setFaction('assembly');
  await pass(100);
  expect([anna.room.them?.faction, ben.room.them?.faction]).toEqual(['assembly', 'consortium']);
  anna.room.setReady(true);
  ben.room.setReady(true);
  await pass(100);
  const [a, b] = [anna.starts[0]!, ben.starts[0]!];
  expect(a.factions).toEqual(b.factions);
  expect([a.factions[a.player], b.factions[b.player]]).toEqual(['consortium', 'assembly']);
});

test('both play with the options the guest agreed to', async () => {
  const { anna, ben } = await met();
  const fast = { map: 'netherlands', speed: 'fast', credits: 6000, lockdown: false, nights: false } as const;
  ben.room.setReady(true);
  await pass(100);
  anna.room.setOptions(fast);
  anna.room.setReady(true);
  await pass(100);
  // Ben was ready for the usual options, so he is asked again.
  expect([anna.starts.length, ben.room.me.ready, ben.room.options]).toEqual([0, false, fast]);
  // He agrees at the moment Anna changes her mind: that does not count either.
  ben.room.setReady(true);
  anna.room.setOptions({ ...fast, credits: 10000 });
  await pass(100);
  expect(anna.starts).toEqual([]);
  ben.room.setOptions(fast);
  ben.room.setReady(true);
  await pass(100);
  for (const p of [anna, ben]) expect(p.starts[0]!.options).toEqual({ ...fast, credits: 10000 });
});

test('after a match both can play again', async () => {
  const { anna, ben } = await playing();
  anna.room.finish();
  anna.room.setReady(true);
  await pass(100);
  // Ben's slower computer reaches the end only now.
  ben.room.finish();
  expect(ben.room.them?.ready).toBe(true);
  ben.room.setReady(true);
  await pass(100);
  expect([anna.starts.length, ben.starts.length, ben.starts[1]!.match]).toEqual([2, 2, 2]);
});

test('a third player is turned away', async () => {
  const { wire, anna } = await met();
  const cleo = player(wire, 'Cleo', false);
  await cleo.room.join(anna.room.code);
  await pass(100);
  expect(cleo.room.state).toBe('closed');
  expect(cleo.room.problem).toContain('two players');
  expect(anna.room.them?.name).toBe('Ben');
});

test('different versions do not play each other', async () => {
  const wire = new Wire();
  const anna = player(wire, 'Anna', true);
  await anna.room.open();
  const old = player(wire, 'Ben', false, 'v0');
  await old.room.join(anna.room.code);
  await pass(100);
  expect(old.room.problem).toContain('different versions');
  expect([anna.room.state, anna.room.them]).toEqual(['waiting', undefined]);
  expect(anna.room.note).toContain('Ben');
});

test('a guest who leaves the lobby makes room for another', async () => {
  const { wire, anna, ben } = await met();
  ben.room.leave();
  await pass(1000);
  expect(anna.room.note).toContain('Ben left');
  const cleo = player(wire, 'Cleo', false);
  await cleo.room.join(anna.room.code);
  await pass(100);
  expect(anna.room.them?.name).toBe('Cleo');
});

test('leaving a match is reported once', async () => {
  const { anna, ben } = await playing();
  anna.room.leave();
  await pass(5000);
  expect(ben.news).toEqual(['left']);
});

test('a broken connection in a match is replaced', async () => {
  const { wire, anna, ben } = await playing();
  wire.links[0]!.close();
  await pass(8000);
  expect([anna.news, ben.news]).toEqual([['back'], ['back']]);
  expect([anna.room.state, ben.room.state]).toEqual(['match', 'match']);
});

test('a connection comes back even when the other side takes seconds to answer', async () => {
  const { wire, anna, ben } = await playing();
  const { match } = anna.starts[0]!;
  let heard = 0;
  ben.room.onPacket = () => heard++;
  wire.travel = 4000;
  wire.links[0]!.close();
  ben.room['link']!.onClosed!();
  for (let i = 0; i < 40; i++) {
    anna.room.sendPacket(match, { tick: i + 1, orders: [], at: 0, have: 0, held: 0 });
    ben.room.sendPacket(match, { tick: i + 1, orders: [], at: 0, have: 0, held: 0 });
    await pass(1000);
  }
  expect(ben.news).toContain('back');
  expect(heard).toBeGreaterThan(10);
});

test('a silent connection is replaced, however long it takes, unless a player ends the match', async () => {
  const { wire, anna, ben } = await playing();
  wire.down = true;
  await pass(12_000);
  wire.down = false;
  await pass(5000);
  expect([anna.news.at(-1), ben.news.at(-1)]).toEqual(['back', 'back']);
  wire.down = true;
  await pass(PATIENCE_SECONDS * 10_000);
  // Asked once each, and still waiting.
  for (const p of [anna, ben]) expect([p.news.at(-1), p.news.filter((n) => n === 'silent').length, p.room.state]).toEqual(['silent', 1, 'match']);
  wire.down = false;
  await pass(12_000);
  expect([anna.news.at(-1), ben.news.at(-1)]).toEqual(['back', 'back']);
  wire.down = true;
  await pass(20_000);
  anna.room.abandon();
  expect([anna.news.at(-1), anna.room.state]).toEqual(['lost', 'waiting']);
  wire.down = false;
  await pass(20_000);
  // Ben hears of it on return, and does not end up in the lobby by accident.
  expect([ben.news.at(-1), ben.room.state]).toEqual(['lost', 'closed']);
  expect([anna.room.state, anna.room.them]).toEqual(['waiting', undefined]);
});

test('changing your mind just as the match starts does not leave the other one alone', async () => {
  const { anna, ben } = await met();
  ben.room.setReady(true);
  await pass(100);
  anna.room.setReady(true);
  ben.room.setReady(false);
  await pass(100);
  expect([anna.room.state, ben.room.state]).toEqual(['match', 'match']);
});

test('a start that got lost with the connection arrives with the next one', async () => {
  const { wire, anna, ben } = await met();
  ben.room.setReady(true);
  await pass(100);
  wire.down = true;
  anna.room.setReady(true);
  await pass(8000);
  expect([anna.starts.length, ben.starts.length]).toEqual([1, 0]);
  wire.down = false;
  await pass(6000);
  expect(ben.starts).toHaveLength(1);
});

test('the connection comes back when only one side has seen the end of the match', async () => {
  for (const first of ['anna', 'ben'] as const) {
    const { wire, anna, ben } = await playing();
    ({ anna, ben })[first].room.finish();
    wire.links[0]!.close();
    await pass(8000);
    expect([anna.news, ben.news]).toEqual([['back'], ['back']]);
    expect(anna.room.them?.name).toBe('Ben');
  }
});

test('somebody who talks without playing along counts as silent', async () => {
  const { anna, ben } = await playing();
  ben.room.finish();
  await pass((PATIENCE_SECONDS + 5) * 1000);
  expect(anna.news).toEqual(['silent']);
});

test('a flood of messages ends the connection', async () => {
  const { wire, anna } = await met();
  for (let i = 0; i < 500; i++) wire.links[0]!.send(JSON.stringify({ kind: 'ping', at: 1 }));
  await pass(100);
  expect(anna.room.them).toBeUndefined();
});

test('joining a page that never answers ends after a while', async () => {
  const wire = new Wire();
  wire.waiting.set('ABC234', () => undefined);
  const ben = player(wire, 'Ben', false);
  await ben.room.join('ABC234');
  await pass(11_000);
  expect(ben.room.problem).toContain('does not answer');
});

test('a code that is in use is replaced by another', async () => {
  const wire = new Wire();
  wire.taken = 2;
  const anna = player(wire, 'Anna', true);
  await anna.room.open();
  expect(anna.room.state).toBe('waiting');
  expect(readCode(`https://example.org/game/?join=${anna.room.code}&x=1`)).toBe(anna.room.code);
  expect(readCode(` ${anna.room.code.toLowerCase().slice(0, 3)} ${anna.room.code.slice(3)}`)).toBe(anna.room.code);
  expect(readCode('nonsense')).toBeUndefined();
});
