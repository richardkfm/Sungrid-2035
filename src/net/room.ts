// Two players and the way from an invite to a match and back. Knows nothing about the picture.
import { sameOptions, USUAL, type MatchOptions } from '../data/options.ts';
import type { FactionId, PlayerId } from '../sim/types.ts';
import { CodeTaken, NoConnection, type Exchange, type Link } from './exchange.ts';
import { cleanName, readMessage, type Message, type Packet } from './wire.ts';

export interface Seat {
  name: string;
  faction: FactionId;
  ready: boolean;
}

export interface OnlineStart {
  match: number;
  seed: number;
  player: PlayerId;
  /** Who leads what, by player. */
  factions: [FactionId, FactionId];
  speed: number;
  options: MatchOptions;
  /** Round trip in ms, measured in the lobby. */
  roundTrip: number;
}

/** Without letters and digits that look alike. */
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;
/** Seconds of silence after which the connection is probably dead, even if nobody said so. */
const SILENT_SECONDS = 6;
/** Then the lobby frees the seat, and in a match the remaining player is asked whether to go on waiting. */
export const PATIENCE_SECONDS = 60;
const REDIAL_SECONDS = 3;
/** During a long wait, to go easy on the public service. */
const SLOW_REDIAL_SECONDS = 10;
const GREETING_MS = 10_000;
/** Messages in one second. Far more than a match needs, also right after a broken connection. */
const MOST_MESSAGES = 150;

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
  /** The host chooses them, the guest sees them. */
  options: MatchOptions;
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
  /** Nothing from the other player for `PATIENCE_SECONDS`. The match goes on waiting until `abandon`. */
  onSilent: (() => void) | undefined;
  /** The other player left the match, or one of the two stopped waiting for the other. */
  onGone: ((why: 'left' | 'lost') => void) | undefined;
  private readonly exchange: Exchange;
  private readonly build: string;
  private link: Link | undefined;
  /** Proves that a new connection belongs to the player who already has the seat. */
  private token = '';
  private matchNumber = 0;
  /** Counted in seconds this page was awake, so a sleeping computer does not wake up to a lost match. */
  private silent = 0;
  private sinceDial = 0;
  private dialling = false;
  /** Guest: the new connection that has not been answered yet. Dialling again meanwhile would make the host drop it, over and over on a slow computer. */
  private greeting: Link | undefined;
  private heard = 0;
  /** Repeated after a broken connection, in case it got lost. */
  private lastStart: Message | undefined;
  private trips: number[] = [];
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly seed: () => number;
  private readonly speed: number;

  /** `build` differs whenever two versions could play a match differently. */
  constructor(exchange: Exchange, options: { host: boolean; name: string; faction: FactionId; build: string; seed?: number | undefined; speed?: number; match?: MatchOptions }) {
    this.exchange = exchange;
    this.host = options.host;
    this.build = options.build;
    this.me = { name: cleanName(options.name), faction: options.faction, ready: false };
    this.seed = () => options.seed ?? random(2 ** 31);
    this.speed = options.speed ?? 1;
    this.options = options.match ?? USUAL;
    this.timer = setInterval(() => this.watch(), 1000);
  }

  /** False while a broken connection is being replaced. */
  get connected(): boolean {
    return this.link !== undefined;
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
    this.sayReady();
    this.onChange?.();
    this.startIfReady();
  }

  setFaction(faction: FactionId): void {
    this.me.faction = faction;
    this.sayReady();
    this.onChange?.();
  }

  /** Only for the host. The guest has to agree again. */
  setOptions(options: MatchOptions): void {
    if (!this.host || sameOptions(options, this.options)) return;
    this.options = options;
    if (this.them) this.them.ready = false;
    this.sayReady();
    this.onChange?.();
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

  /** Ends a match whose other player cannot be reached. Nobody has won. */
  abandon(): void {
    if (this.state === 'match') this.gone('lost');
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

  private sayReady(): void {
    this.say({ kind: 'ready', ready: this.me.ready, faction: this.me.faction, options: this.options });
  }

  /** Host: somebody connected. The seat is given only once they have said who they are. */
  private meet(link: Link): void {
    const answer = (message: Message) => link.send(JSON.stringify(message));
    link.onText = (text) => {
      const hello = readMessage(text);
      if (hello?.kind !== 'hello' || this.state === 'closed') return link.close();
      const returning = this.token !== '' && hello.token === this.token;
      // In the lobby, somebody new may take the seat of a player whose connection is gone.
      // A player who returns to a match that was ended here must not be mistaken for a new guest.
      const tooLate = hello.token !== '' && !returning;
      if (tooLate || (this.them && !returning && (this.link || this.state === 'match'))) {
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
    // A page that is stuck accepts connections and never answers.
    this.greeting = link;
    const answered = () => {
      clearTimeout(timer);
      if (this.greeting === link) this.greeting = undefined;
    };
    const timer = setTimeout(() => {
      answered();
      if (this.link === link) return;
      link.close();
      if (!this.them) this.close('The other player does not answer. Ask them to look at their page, then try again.');
    }, GREETING_MS);
    link.onText = (text) => {
      answered();
      const answer = readMessage(text);
      if (answer?.kind === 'full') return this.them ? this.gone('lost') : this.close('This game already has two players.');
      if (answer?.kind !== 'hello') return link.close();
      if (answer.build !== this.build) return this.close('You two have different versions of the game. Reload the page on both sides and invite again.');
      const returning = this.token !== '' && this.token === answer.token;
      // The host has given up waiting in the meantime.
      if (this.them && !returning) {
        link.close();
        return this.gone('lost');
      }
      this.token = answer.token;
      this.take(link, answer.name, returning);
    };
    link.onClosed = () => {
      answered();
      if (!this.them) this.close('The other player closed the game.');
    };
    link.send(JSON.stringify({ kind: 'hello', build: this.build, name: this.me.name, token: this.token } satisfies Message));
  }

  private take(link: Link, name: string, returning: boolean): void {
    const old = this.link;
    this.link = link;
    old?.close();
    this.silent = 0;
    link.onText = (text) => {
      if (this.link === link) this.hear(readMessage(text));
    };
    link.onClosed = () => {
      if (this.link === link) this.cut();
    };
    if (returning) {
      this.sayReady();
      if (this.state === 'match' && this.lastStart) this.say(this.lastStart);
      this.onChange?.();
      return this.onBack?.();
    }
    // Who they lead comes with their first message.
    this.them = { name, faction: 'consortium', ready: false };
    this.me.ready = false;
    this.note = undefined;
    this.trips = [];
    this.roundTrip = undefined;
    this.sayReady();
    this.become('lobby');
    this.ping();
  }

  private hear(message: Message | undefined): void {
    if (++this.heard > MOST_MESSAGES * this.speed) return this.gone('lost');
    // In a match only packets keep it alive. Somebody who is not playing along must not hold the other one up.
    if (this.state !== 'match' || message?.kind === 'packet') this.silent = 0;
    switch (message?.kind) {
      case 'ready':
        if (this.them) [this.them.ready, this.them.faction] = [message.ready, message.faction];
        if (!sameOptions(message.options, this.options)) {
          // The guest was ready for something else. News of the change is already on its way.
          if (this.host && this.them) this.them.ready = false;
          else if (!this.host) {
            this.options = message.options;
            if (this.me.ready) {
              this.me.ready = false;
              this.sayReady();
            }
          }
        }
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
        // Binding even if this player has just changed their mind: the host is already playing.
        if (!this.host && this.state === 'lobby' && message.match > this.matchNumber) this.begin(message.match, message.seed, message.guest, message.factions, message.speed, message.options);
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
    const { me, them } = this;
    const factions: [FactionId, FactionId] = guest === 0 ? [them.faction, me.faction] : [me.faction, them.faction];
    this.lastStart = { kind: 'start', match, seed, guest, factions, speed: this.speed, options: this.options };
    this.say(this.lastStart);
    this.begin(match, seed, guest === 0 ? 1 : 0, factions, this.speed, this.options);
  }

  private begin(match: number, seed: number, player: PlayerId, factions: [FactionId, FactionId], speed: number, options: MatchOptions): void {
    this.matchNumber = match;
    this.me.ready = this.them!.ready = false;
    this.silent = 0;
    this.become('match');
    this.onStart?.({ match, seed, player, factions, speed, options, roundTrip: this.roundTrip ?? 100 });
  }

  /** The connection broke. There is time to get it back, also after a match: the other side may still need the last orders. */
  private cut(): void {
    this.link = undefined;
    this.sinceDial = REDIAL_SECONDS;
    this.onChange?.();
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
    this.heard = 0;
    if (this.state !== 'lobby' && this.state !== 'match') return;
    if (this.state === 'lobby') this.ping();
    this.sinceDial++;
    this.silent++;
    if (this.silent === PATIENCE_SECONDS) {
      if (this.state === 'lobby') return this.gone('lost');
      this.onSilent?.();
    }
    const pause = this.silent > PATIENCE_SECONDS ? SLOW_REDIAL_SECONDS : REDIAL_SECONDS;
    if (this.host || this.dialling || this.greeting || (this.link && this.silent < SILENT_SECONDS) || this.sinceDial < pause) return;
    this.dialling = true;
    this.sinceDial = 0;
    this.exchange.call(this.code).then((link) => this.them ? this.greet(link) : link.close(), () => undefined).finally(() => (this.dialling = false));
  }
}
