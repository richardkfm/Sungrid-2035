// Two players and the way from an invite to a match and back. Knows nothing about the picture.
import type { PlayerId } from '../sim/types.ts';
import { CodeTaken, NoConnection, type Exchange, type Link } from './exchange.ts';
import { cleanName, readMessage, type Message, type Packet } from './wire.ts';

export interface Seat {
  name: string;
  ready: boolean;
}

export interface OnlineStart {
  match: number;
  seed: number;
  player: PlayerId;
  speed: number;
  /** Round trip in ms, measured in the lobby. */
  roundTrip: number;
}

/** Without letters and digits that look alike. */
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;
/** The other side has been silent this long: the connection is probably dead, even if nobody said so. */
const SILENT_MS = 6000;
export const GIVE_UP_MS = 45_000;
const REDIAL_MS = 3000;

const random = (below: number): number => crypto.getRandomValues(new Uint32Array(1))[0]! % below;
const newCode = (): string => Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[random(CODE_LETTERS.length)]).join('');
/** What the player typed or pasted, without spaces and in capitals. */
export const readCode = (text: string): string | undefined => {
  const code = (/[?&]join=([^&#]+)/.exec(text)?.[1] ?? text).toUpperCase().replace(/[^A-Z0-9]/g, '');
  return code.length === CODE_LENGTH ? code : undefined;
};

export class Room {
  /** `closed` is final. `problem` then says why. */
  state: 'connecting' | 'waiting' | 'lobby' | 'match' | 'closed' = 'connecting';
  code = '';
  readonly me: Seat;
  them: Seat | undefined;
  /** Round trip in ms, once known. */
  roundTrip: number | undefined;
  problem: string | undefined;
  /** News for the one who waits, for example that somebody left. */
  note: string | undefined;
  readonly host: boolean;
  onChange: (() => void) | undefined;
  onStart: ((start: OnlineStart) => void) | undefined;
  onPacket: ((match: number, packet: Packet) => void) | undefined;
  /** The connection is back in the middle of a match. */
  onBack: (() => void) | undefined;
  /** The other player left the match, or could not be reached for too long. */
  onGone: ((why: 'left' | 'lost') => void) | undefined;
  private readonly exchange: Exchange;
  private readonly build: string;
  private link: Link | undefined;
  /** Proves that a new connection belongs to the player who already has the seat. */
  private token = '';
  private matchNumber = 0;
  private heardAt = 0;
  private dialling = false;
  private dialledAt = 0;
  private trips: number[] = [];
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly seed: () => number;
  private readonly speed: number;

  /** `build` differs whenever two versions could play a match differently. */
  constructor(exchange: Exchange, options: { host: boolean; name: string; build: string; seed?: number | undefined; speed?: number }) {
    this.exchange = exchange;
    this.host = options.host;
    this.build = options.build;
    this.me = { name: cleanName(options.name), ready: false };
    this.seed = () => options.seed ?? random(2 ** 31);
    this.speed = options.speed ?? 1;
    this.timer = setInterval(() => this.watch(), 1000);
  }

  /** Opens a game under a new code. */
  async open(): Promise<void> {
    for (let tries = 0; this.state === 'connecting'; tries++) {
      this.code = newCode();
      try {
        await this.exchange.open(this.code, (link) => this.meet(link));
        if (this.state === 'connecting') this.become('waiting');
      } catch (error) {
        if (!(error instanceof CodeTaken) || tries > 3) this.fail(error);
      }
    }
  }

  async join(code: string): Promise<void> {
    this.code = code;
    try {
      this.greet(await this.exchange.call(code));
    } catch (error) {
      this.fail(error);
    }
  }

  setReady(ready: boolean): void {
    this.me.ready = ready;
    this.say({ kind: 'ready', ready });
    this.onChange?.();
    this.startIfReady();
  }

  sendPacket(match: number, packet: Packet): void {
    this.say({ kind: 'packet', match, packet });
  }

  /** The match has a result. Both are back in the lobby and may play again. */
  finish(): void {
    if (this.state !== 'match') return;
    this.become('lobby');
    this.startIfReady();
  }

  leave(): void {
    if (this.state === 'closed') return;
    this.say({ kind: 'bye' });
    this.close();
  }

  private close(problem?: string): void {
    if (this.state === 'closed') return;
    this.problem = problem;
    clearInterval(this.timer);
    const { link } = this;
    this.link = undefined;
    // The goodbye needs a moment to get out.
    setTimeout(() => {
      link?.close();
      this.exchange.close();
    }, 300);
    this.become('closed');
  }

  private fail(error: unknown): void {
    if (!(error instanceof NoConnection)) console.error(error);
    this.close(error instanceof NoConnection ? error.message : 'The connection failed. Try again.');
  }

  private become(state: Room['state']): void {
    this.state = state;
    this.onChange?.();
  }

  private say(message: Message): void {
    this.link?.send(JSON.stringify(message));
  }

  /** Host: somebody connected. The seat is given only once they have said who they are. */
  private meet(link: Link): void {
    const answer = (message: Message) => link.send(JSON.stringify(message));
    link.onText = (text) => {
      const hello = readMessage(text);
      if (hello?.kind !== 'hello' || this.state === 'closed') return link.close();
      const returning = this.token !== '' && hello.token === this.token;
      if (this.them && !returning) {
        answer({ kind: 'full' });
        return void setTimeout(() => link.close(), 1000);
      }
      if (!returning) this.token = String(random(2 ** 32)) + String(random(2 ** 32));
      answer({ kind: 'hello', build: this.build, name: this.me.name, token: this.token });
      if (hello.build !== this.build) {
        this.token = '';
        this.note = `${hello.name} has a different version of the game. Reload this page, and ask them to do the same.`;
        this.onChange?.();
        return;
      }
      this.take(link, hello.name, returning);
    };
  }

  /** Guest: introduces itself and waits for the answer. */
  private greet(link: Link): void {
    if (this.state === 'closed') return link.close();
    link.onText = (text) => {
      const answer = readMessage(text);
      if (answer?.kind === 'full') return this.state === 'match' ? this.gone('lost') : this.close('This game already has two players.');
      if (answer?.kind !== 'hello') return link.close();
      if (answer.build !== this.build) return this.close('You two have different versions of the game. Reload the page on both sides and invite again.');
      const returning = this.token !== '' && this.token === answer.token;
      // The host has given the match up in the meantime.
      if (this.state === 'match' && !returning) {
        link.close();
        return this.gone('lost');
      }
      this.token = answer.token;
      this.take(link, answer.name, returning);
    };
    link.onClosed = () => {
      if (!this.them) this.close('The other player closed the game.');
    };
    link.send(JSON.stringify({ kind: 'hello', build: this.build, name: this.me.name, token: this.token } satisfies Message));
  }

  private take(link: Link, name: string, returning: boolean): void {
    const old = this.link;
    this.link = link;
    old?.close();
    this.heardAt = performance.now();
    link.onText = (text) => {
      if (this.link === link) this.hear(readMessage(text));
    };
    link.onClosed = () => {
      if (this.link === link) this.cut();
    };
    if (returning) return this.onBack?.();
    this.them = { name, ready: false };
    this.me.ready = false;
    this.note = undefined;
    this.trips = [];
    this.roundTrip = undefined;
    this.become('lobby');
    this.ping();
  }

  private hear(message: Message | undefined): void {
    this.heardAt = performance.now();
    switch (message?.kind) {
      case 'ready':
        if (this.them) this.them.ready = message.ready;
        this.onChange?.();
        this.startIfReady();
        break;
      case 'ping':
        this.say({ kind: 'pong', at: message.at });
        break;
      case 'pong':
        this.trips = [...this.trips.slice(-4), Math.max(0, performance.now() - message.at)];
        this.roundTrip = Math.round([...this.trips].sort((a, b) => a - b)[Math.floor(this.trips.length / 2)]!);
        this.onChange?.();
        break;
      case 'start':
        if (!this.host && this.state === 'lobby' && this.me.ready) this.begin(message.match, message.seed, message.guest, message.speed);
        break;
      case 'packet':
        if (this.state === 'match' && message.match === this.matchNumber) this.onPacket?.(message.match, message.packet);
        break;
      case 'bye':
        this.gone('left');
        break;
      default:
        // Nothing the game itself would send.
        this.gone('lost');
    }
  }

  private startIfReady(): void {
    if (!this.host || this.state !== 'lobby' || !this.me.ready || !this.them?.ready) return;
    // Chance decides who starts where.
    const guest = random(2) as PlayerId;
    const [match, seed] = [this.matchNumber + 1, this.seed()];
    this.say({ kind: 'start', match, seed, guest, speed: this.speed });
    this.begin(match, seed, guest === 0 ? 1 : 0, this.speed);
  }

  private begin(match: number, seed: number, player: PlayerId, speed: number): void {
    this.matchNumber = match;
    this.me.ready = this.them!.ready = false;
    this.heardAt = performance.now();
    this.become('match');
    this.onStart?.({ match, seed, player, speed, roundTrip: this.roundTrip ?? 100 });
  }

  /** The connection broke. In a match there is time to get it back. */
  private cut(): void {
    this.link = undefined;
    if (this.state !== 'match') this.gone('lost');
  }

  private gone(why: 'left' | 'lost'): void {
    const inMatch = this.state === 'match';
    const name = this.them?.name ?? 'The other player';
    const { link } = this;
    this.link = undefined;
    link?.close();
    this.them = undefined;
    this.token = '';
    this.me.ready = false;
    const text = why === 'left' ? `${name} left.` : `The connection to ${name} was lost.`;
    if (this.host) {
      this.note = `${text} The invite still works.`;
      this.become('waiting');
    } else this.close(text);
    if (inMatch) this.onGone?.(why);
  }

  private ping(): void {
    this.say({ kind: 'ping', at: Math.floor(performance.now()) });
  }

  /** Once a second. */
  private watch(): void {
    if (this.state === 'lobby') return this.ping();
    if (this.state !== 'match') return;
    const now = performance.now();
    const silent = now - this.heardAt;
    if (silent > GIVE_UP_MS) return this.gone('lost');
    if (this.host || this.dialling || (this.link && silent < SILENT_MS) || now - this.dialledAt < REDIAL_MS) return;
    this.dialling = true;
    this.dialledAt = now;
    this.exchange.call(this.code).then((link) => this.state === 'match' ? this.greet(link) : link.close(), () => undefined).finally(() => (this.dialling = false));
  }
}
