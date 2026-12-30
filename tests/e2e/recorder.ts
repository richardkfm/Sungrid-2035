// Writes down what the connection of an online page does, so that a test that failed on another machine explains itself in the log.
import type { Page } from '@playwright/test';

interface Inside {
  sungrid?: { game: import('../../src/app/game.ts').Game; room: import('../../src/net/room.ts').Room | undefined };
  /** Lines of what happened, with the time in ms. */
  record: [number, string][];
}
declare const window: Window & typeof globalThis & Inside;

/** The private parts of a room this looks into. */
interface Insides {
  link: unknown;
  greeting: unknown;
  dialling: boolean;
  silent: number;
  sinceDial: number;
  exchange: { peer?: { disconnected: boolean; destroyed: boolean; on(event: 'error', heard: (e: { type: string; message: string }) => void): void } };
}

/** Longer runs keep only the newest lines. */
const MOST_LINES = 400;

/** Runs in the page before the game does. */
function watchInside(most: number): void {
  const lines: [number, string][] = (window.record = []);
  const note = (text: string) => {
    lines.push([Date.now(), text]);
    if (lines.length > most) lines.shift();
  };
  let count = 0;
  const Real = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends Real {
    constructor(config?: RTCConfiguration) {
      super(config);
      const name = `connection ${++count}`;
      note(`${name}: made`);
      const channel = (c: RTCDataChannel) => {
        for (const event of ['open', 'closing', 'close', 'error']) c.addEventListener(event, () => note(`${name}: channel ${event}`));
      };
      this.addEventListener('iceconnectionstatechange', () => note(`${name}: ICE ${this.iceConnectionState}`));
      this.addEventListener('icegatheringstatechange', () => note(`${name}: gathering ${this.iceGatheringState}`));
      this.addEventListener('signalingstatechange', () => note(`${name}: signalling ${this.signalingState}`));
      this.addEventListener('connectionstatechange', () => note(`${name}: ${this.connectionState}`));
      // Only the kind of address, not the address.
      this.addEventListener('icecandidate', ({ candidate }) => candidate?.candidate && note(`${name}: found a ${candidate.type} address, ${candidate.protocol}`));
      this.addEventListener('datachannel', (e) => channel(e.channel));
      const { createDataChannel, close } = this;
      this.createDataChannel = (...args) => {
        const c = createDataChannel.apply(this, args);
        channel(c);
        return c;
      };
      this.close = () => {
        note(`${name}: closed here, ICE was ${this.iceConnectionState}`);
        close.call(this);
      };
      pairs.set(this, name);
    }
  };
  const pairs = new Map<RTCPeerConnection, string>();
  let known: unknown;
  let slowest = 0;
  let before = performance.now();
  const frame = (now: number) => {
    slowest = Math.max(slowest, now - before);
    before = now;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  setInterval(() => {
    const { game, room } = window.sungrid ?? {};
    if (!game || !room) return;
    const { link, greeting, dialling, silent, sinceDial, exchange } = room as unknown as Insides;
    const { peer } = exchange;
    if (peer && peer !== known) {
      known = peer;
      peer.on('error', (e) => note(`service error ${e.type}: ${e.message}`));
    }
    const ice = [...pairs].filter(([c]) => c.signalingState !== 'closed').map(([c, name]) => `${name} ${c.iceConnectionState}`);
    note([
      `room ${room.state}`, `link ${link ? 'yes' : 'no'}`, `dialling ${dialling}`, `greeting ${greeting ? 'yes' : 'no'}`, `silent ${silent} s`, `since dial ${sinceDial} s`,
      `waiting ${game.net?.waiting ?? '-'} ms`, `delay ${game.net?.delay ?? '-'} ms`, `round trip ${game.net?.roundTrip ?? '-'} ms`, `tick ${game.view?.tick ?? '-'}`,
      `service ${!peer ? 'none' : peer.destroyed ? 'destroyed' : peer.disconnected ? 'lost' : 'there'}`, `ICE ${ice.join(', ') || 'none'}`, `slowest frame ${Math.round(slowest)} ms`,
      ...(room.problem ? [`problem "${room.problem}"`] : []),
    ].join(', '));
    slowest = 0;
  }, 1000);
}

/** Call it before the page loads anything. The function it returns gives the record as text. */
export async function record(page: Page, name: string): Promise<() => Promise<string>> {
  await page.addInitScript(watchInside, MOST_LINES);
  const outside: [number, string][] = [];
  const note = (text: string) => void outside.push([Date.now(), text]);
  page.on('pageerror', (e) => note(`page error: ${e.message}`));
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && note(`console ${m.type()}: ${m.text().slice(0, 300)}`));
  // What passes through the service that introduces the two. Only the kind: the rest is long and holds addresses.
  page.on('websocket', (socket) => {
    const say = (way: string) => ({ payload }: { payload: string | Buffer }) => {
      const kind = /"type":"([A-Z-]+)"/.exec(String(payload))?.[1];
      if (kind !== 'HEARTBEAT') note(`service ${way} ${kind ?? 'something else'} ${/dc_\w{4}/.exec(String(payload))?.[0] ?? ''}`);
    };
    note('service: connecting');
    socket.on('framesent', say('<-'));
    socket.on('framereceived', say('->'));
    socket.on('close', () => note('service: closed'));
  });
  return async () => {
    const inside = await Promise.race([
      page.evaluate(() => window.record).catch((e: Error) => [[Date.now(), `cannot be asked: ${e.message}`] as [number, string]]),
      new Promise<[number, string][]>((resolve) => setTimeout(() => resolve([[Date.now(), 'the page does not answer']]), 10_000)),
    ]);
    const lines = [...outside, ...inside].sort((a, b) => a[0] - b[0]);
    return lines.map(([at, text]) => `${new Date(at).toISOString().slice(11, 23)} ${name}: ${text}`).join('\n');
  };
}
