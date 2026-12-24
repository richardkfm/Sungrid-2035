// Keeps the same match running on two computers. Only orders travel. Each player's orders are sent a few ticks ahead,
// and a tick is played once both players' orders for it are here. No browser calls: the time comes in from outside.
import type { Match } from '../sim/match.ts';
import type { Order, PlayerId } from '../sim/types.ts';
import type { GameEvent } from '../sim/world.ts';
import { MOST_ORDERS, readOrder, type Packet } from './wire.ts';

/** Fingerprints are compared this often. */
const HASH_EVERY = 50;
/** Longest time between a click and its effect. Beyond that the match stutters instead. */
const MOST_DELAY_MS = 1000;
/** Ticks played in one go after this computer was held up. */
const MOST_CATCH_UP = 20;
/** A shorter delay is tried only after this many ticks without need for the present one, or sooner when it is far too long. */
const CALM_TICKS = 50;
const CALM_TICKS_FAR = 8;

export class Lockstep {
  /** Both computers got the same orders and still have different matches. It cannot go on. */
  drifted = false;
  /** How many ticks ahead own orders are sent. */
  delay = 1;
  /** Round trip in ms, smoothed. */
  roundTrip: number;
  private readonly match: Match;
  private readonly me: PlayerId;
  private readonly tickMs: number;
  private readonly send: (packet: Packet) => void;
  /** Own orders that still have to go out. */
  private pending: Order[] = [];
  /** Own packets the other side has not confirmed, for sending again after a broken connection. */
  private unconfirmed: Packet[] = [];
  private readonly sentAt = new Map<number, number>();
  private readonly own = new Map<number, Order[]>();
  private readonly theirs = new Map<number, Order[]>();
  /** Newest own packet and newest packet of the other side. */
  private sent = 0;
  private have = 0;
  private haveAt = 0;
  private spread: number;
  private calm = 0;
  /** Time of the next tick. */
  private next: number;
  /** Smoothed number of ticks this computer is ahead of the other. */
  private lead = 0;
  private stalledAt: number | undefined;
  private readonly ownHashes = new Map<number, string>();
  private readonly theirHashes = new Map<number, string>();
  /** Goes out with the next packet. */
  private freshHash: [number, string] | undefined;

  constructor(match: Match, me: PlayerId, tickMs: number, roundTrip: number, startAt: number, send: (packet: Packet) => void) {
    this.match = match;
    this.me = me;
    this.tickMs = tickMs;
    this.roundTrip = roundTrip;
    this.spread = roundTrip / 4;
    this.next = startAt;
    this.haveAt = startAt;
    this.send = send;
    this.delay = this.wantedDelay();
  }

  /** Orders the first ticks. Separate from the constructor, because it already sends. */
  begin(now: number): void {
    this.sendAhead(now);
  }

  give(order: Order): void {
    const clean = readOrder(order);
    if (clean) this.pending.push(clean);
  }

  receive(packet: Packet, now: number): void {
    this.confirm(packet, now);
    // Old ones come again after a broken connection. A gap closes by itself, because everything unconfirmed is sent again.
    if (packet.tick !== this.have + 1) return;
    // An honest player cannot be further ahead: they wait for this computer's packets too.
    if (packet.tick > this.match.world.tick + 2 * Math.ceil(MOST_DELAY_MS / this.tickMs) + 2) return;
    this.have = packet.tick;
    this.haveAt = now;
    this.theirs.set(packet.tick, packet.orders);
    if (packet.hash) {
      this.theirHashes.set(...packet.hash);
      this.compare(packet.hash[0]);
    }
    const mine = this.match.world.tick + Math.max(0, Math.min(1, 1 - (this.next - now) / this.tickMs));
    const other = packet.at + this.roundTrip / 2 / this.tickMs;
    this.lead += (mine - other - this.lead) * 0.1;
  }

  /** After the connection came back. */
  sendAgain(): void {
    // The interruption says nothing about the usual travel time.
    this.sentAt.clear();
    for (const packet of this.unconfirmed) this.send(packet);
  }

  /** Plays every tick that is due and possible. Returns what happened in them. */
  run(now: number): GameEvent[] {
    const { match, tickMs } = this;
    const { world } = match;
    const events: GameEvent[] = [];
    for (let i = 0; i < MOST_CATCH_UP && now >= this.next && !match.result && !this.drifted; i++) {
      const tick = world.tick + 1;
      const theirs = this.theirs.get(tick);
      const own = this.own.get(tick);
      if (!theirs || !own) {
        this.stalledAt ??= now;
        return events;
      }
      if (this.stalledAt !== undefined) {
        this.stalledAt = undefined;
        // No racing after a wait: the other side waited too.
        this.next = now;
      }
      this.own.delete(tick);
      this.theirs.delete(tick);
      const before = world.events.length;
      // Always in the same order on both computers.
      for (const order of this.me === 0 ? own : theirs) match.order(0, order);
      for (const order of this.me === 0 ? theirs : own) match.order(1, order);
      events.push(...world.events.slice(before));
      if (match.result) break;
      match.step();
      events.push(...world.events);
      if (tick % HASH_EVERY === 0) {
        this.freshHash = [tick, match.hash()];
        this.ownHashes.set(...this.freshHash);
        this.compare(tick);
      }
      // The one ahead takes up to a tenth longer for a tick, until both are level.
      this.next += tickMs * (1 + Math.max(0, Math.min(0.1, (this.lead - 0.2) * 0.2)));
      this.sendAhead(now);
    }
    return events;
  }

  /** How long the match has been waiting for the other side, in ms. */
  waiting(now: number): number {
    return this.stalledAt === undefined ? 0 : now - this.stalledAt;
  }

  /** When `run` has something to do again. */
  get dueAt(): number {
    return this.next;
  }

  private sendAhead(now: number): void {
    this.adaptDelay();
    const { tick } = this.match.world;
    while (this.sent < tick + this.delay) {
      this.sent++;
      const orders = this.pending.splice(0, MOST_ORDERS);
      const packet: Packet = { tick: this.sent, orders, at: tick, have: this.have, held: Math.max(0, Math.round(now - this.haveAt)) };
      if (this.freshHash) packet.hash = this.freshHash;
      this.freshHash = undefined;
      this.own.set(this.sent, orders);
      this.unconfirmed.push(packet);
      this.sentAt.set(this.sent, now);
      this.send(packet);
    }
  }

  private confirm({ have, held }: Packet, now: number): void {
    const at = this.sentAt.get(have);
    if (at !== undefined) {
      const trip = Math.max(0, now - at - held);
      this.spread += (Math.abs(trip - this.roundTrip) - this.spread) / 8;
      this.roundTrip += (trip - this.roundTrip) / 8;
    }
    while (this.unconfirmed[0] && this.unconfirmed[0].tick <= have) this.sentAt.delete(this.unconfirmed.shift()!.tick);
  }

  /** Enough for the way there, the usual variation, and two clocks that are not quite level. */
  private wantedDelay(): number {
    const ms = this.roundTrip / 2 + this.spread * 2 + this.tickMs * 0.4;
    return Math.max(1, Math.ceil(Math.min(MOST_DELAY_MS, ms) / this.tickMs));
  }

  private adaptDelay(): void {
    const wanted = this.wantedDelay();
    if (wanted >= this.delay) {
      this.delay = wanted;
      this.calm = 0;
    } else if (++this.calm >= (this.delay - wanted > 1 ? CALM_TICKS_FAR : CALM_TICKS)) {
      this.delay--;
      this.calm = 0;
    }
  }

  private compare(tick: number): void {
    const own = this.ownHashes.get(tick);
    const theirs = this.theirHashes.get(tick);
    if (own === undefined || theirs === undefined) return;
    if (own !== theirs) this.drifted = true;
    for (const map of [this.ownHashes, this.theirHashes]) for (const t of map.keys()) if (t < tick) map.delete(t);
  }
}
