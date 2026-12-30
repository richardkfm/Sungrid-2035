import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { PeerExchange, type Link } from '../../src/net/exchange.ts';
import { Room } from '../../src/net/room.ts';

/** Stands in for PeerJS: the same events, without a network. */
const fake = vi.hoisted(() => ({
  peers: new Map<string, unknown>(),
  /** How often the side that was called hears that a connection is open. Chromium sometimes says it twice. */
  opens: 1,
}));

class Connection extends EventEmitter {
  open = false;
  other!: Connection;
  send(text: string): void {
    setTimeout(() => this.other.open && this.other.emit('data', text), 5);
  }
  close(): void {
    if (!this.open) return;
    this.open = false;
    this.emit('close');
    setTimeout(() => this.other.close(), 5);
  }
}

vi.mock('peerjs', () => ({
  Peer: class extends EventEmitter {
    destroyed = false;
    disconnected = false;
    constructor(id?: unknown) {
      super();
      if (typeof id === 'string') fake.peers.set(id, this);
      setTimeout(() => this.emit('open'), 5);
    }
    connect(code: string): Connection {
      const [here, there] = [new Connection(), new Connection()];
      [here.other, there.other] = [there, here];
      (fake.peers.get(code) as EventEmitter).emit('connection', there);
      setTimeout(() => {
        here.open = there.open = true;
        for (let i = 0; i < fake.opens; i++) there.emit('open');
        here.emit('open');
      }, 5);
      return here;
    }
    destroy(): void {
      this.destroyed = true;
    }
  },
}));

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
beforeEach(() => {
  vi.useFakeTimers();
  fake.peers.clear();
  fake.opens = 1;
});
afterEach(() => void vi.useRealTimers());

test('a connection that says twice that it is open is one link', async () => {
  fake.opens = 2;
  const links: Link[] = [];
  void new PeerExchange().open('ABC234', (link) => links.push(link));
  await pass(100);
  void new PeerExchange().call('ABC234');
  await pass(100);
  expect(links.length).toBe(1);
});

test('two players meet and find each other again when their connections say twice that they are open', async () => {
  fake.opens = 2;
  const player = (name: string, host: boolean) => new Room(new PeerExchange(), { host, name, faction: 'consortium', build: 'v1' });
  const [anna, ben] = [player('Anna', true), player('Ben', false)];
  void anna.open();
  await pass(100);
  void ben.join(anna.code);
  await pass(200);
  expect([anna.state, ben.state, ben.problem]).toEqual(['lobby', 'lobby', undefined]);
  anna.setReady(true);
  ben.setReady(true);
  await pass(200);
  let back = 0;
  anna.onBack = ben.onBack = () => back++;
  ben['link']!.close();
  await pass(10_000);
  expect([anna.state, ben.state, ben.problem]).toEqual(['match', 'match', undefined]);
  expect(back).toBeGreaterThanOrEqual(2);
  for (const room of [anna, ben]) room.leave();
  await pass(1000);
});
