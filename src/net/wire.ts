// What two browsers say to each other. Everything that arrives is checked here before any other code sees it.
import { rules } from '../data/index.ts';
import { readOptions, type MatchOptions } from '../data/options.ts';
import type { FactionId, Order, PlayerId } from '../sim/types.ts';

/** One player's orders for one tick. There is exactly one packet per player and tick, usually without orders. */
export interface Packet {
  tick: number;
  orders: Order[];
  /** The tick the sender has reached. The one who is ahead slows down a little. */
  at: number;
  /** Newest packet the sender has received, and how many ms ago. Gives the travel time without extra messages. */
  have: number;
  held: number;
  /** Now and then: fingerprint of the sender's match after a tick. */
  hash?: [tick: number, hash: string];
}

export type Message =
  | { kind: 'hello'; build: string; name: string; token: string }
  /** Somebody else already has the second seat. */
  | { kind: 'full' }
  /** Comes whenever something in it changes. `options` are the match options the sender has seen last. The host chooses them. */
  | { kind: 'ready'; ready: boolean; faction: FactionId; options: MatchOptions }
  | { kind: 'ping'; at: number }
  | { kind: 'pong'; at: number }
  /** From the one who opened the game. `guest` is the side the other one plays, `factions` who leads what, by player. */
  | { kind: 'start'; match: number; seed: number; guest: PlayerId; factions: [FactionId, FactionId]; speed: number; options: MatchOptions }
  | { kind: 'packet'; match: number; packet: Packet }
  | { kind: 'bye' };

export const NAME_LENGTH = 20;
/** Far above what a real player sends, low enough that nobody can choke the other side. */
const MOST_TEXT = 20_000;
/** Orders in one packet. The rest waits for the next. Every order may need a new route, so many at once would slow both computers down. */
export const MOST_ORDERS = 20;
const MOST_UNITS = 100;

type Field = 'whole' | 'flag' | 'ids' | 'building' | 'unit';
const ORDERS: { [K in Order['kind']]: Record<Exclude<keyof Extract<Order, { kind: K }>, 'kind'>, Field> } = {
  move: { units: 'ids', x: 'whole', y: 'whole', attack: 'flag' },
  attack: { units: 'ids', target: 'whole' },
  stop: { units: 'ids' },
  harvest: { units: 'ids', scrap: 'whole' },
  mend: { units: 'ids', target: 'whole' },
  build: { type: 'building', x: 'whole', y: 'whole' },
  pipeline: { outpost: 'whole' },
  train: { building: 'whole', unit: 'unit' },
  cancelTraining: { building: 'whole' },
  rally: { building: 'whole', x: 'whole', y: 'whole' },
  sell: { building: 'whole' },
  repair: { building: 'whole', on: 'flag' },
  setRunning: { building: 'whole', running: 'flag' },
  priority: { defenceFirst: 'flag' },
  market: { sellFirst: 'flag' },
  programme: { grid: 'flag' },
  hack: { target: 'whole' },
  surrender: {},
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isWhole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const isFaction = (v: unknown): v is FactionId => typeof v === 'string' && Object.hasOwn(rules.factions, v);
const isText = (v: unknown, most: number): v is string => typeof v === 'string' && v.length <= most;

function fits(value: unknown, field: Field): boolean {
  switch (field) {
    case 'whole': return isWhole(value);
    case 'flag': return typeof value === 'boolean';
    case 'ids': return Array.isArray(value) && value.length <= MOST_UNITS && value.every(isWhole);
    case 'building': return typeof value === 'string' && Object.hasOwn(rules.buildings, value);
    case 'unit': return typeof value === 'string' && Object.hasOwn(rules.units, value);
  }
}

/** A clean copy of an order, or nothing when it is not one. Own orders pass through here too, so both computers work with the same copy. */
export function readOrder(value: unknown): Order | undefined {
  if (!isObject(value) || typeof value.kind !== 'string' || !Object.hasOwn(ORDERS, value.kind)) return undefined;
  const clean: Record<string, unknown> = { kind: value.kind };
  for (const [name, field] of Object.entries(ORDERS[value.kind as Order['kind']] as Record<string, Field>)) {
    const v = value[name];
    if (!fits(v, field)) return undefined;
    // Adding 0 turns -0 into 0, which is what JSON makes of it on the way.
    clean[name] = field === 'ids' ? [...(v as number[])] : field === 'whole' ? (v as number) + 0 : v;
  }
  return clean as Order;
}

function readPacket(value: unknown): Packet | undefined {
  if (!isObject(value)) return undefined;
  const { tick, orders, at, have, held, hash } = value;
  if (!isWhole(tick) || !isWhole(at) || !isWhole(have) || !isWhole(held) || !Array.isArray(orders) || orders.length > MOST_ORDERS) return undefined;
  const clean = orders.map(readOrder);
  if (clean.includes(undefined)) return undefined;
  const packet: Packet = { tick, orders: clean as Order[], at, have, held };
  if (hash !== undefined) {
    if (!Array.isArray(hash) || !isWhole(hash[0]) || !isText(hash[1], 8)) return undefined;
    packet.hash = [hash[0], hash[1]];
  }
  return packet;
}

export const cleanName = (name: string): string => name.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, NAME_LENGTH).trim() || 'Player';

export function readMessage(text: unknown): Message | undefined {
  if (!isText(text, MOST_TEXT)) return undefined;
  let m: unknown;
  try {
    m = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isObject(m)) return undefined;
  switch (m.kind) {
    case 'hello': return isText(m.build, 40) && isText(m.name, 200) && isText(m.token, 40) ? { kind: 'hello', build: m.build, name: cleanName(m.name), token: m.token } : undefined;
    case 'full': return { kind: 'full' };
    case 'ready': {
      const options = readOptions(m.options);
      return typeof m.ready === 'boolean' && isFaction(m.faction) && options ? { kind: 'ready', ready: m.ready, faction: m.faction, options } : undefined;
    }
    case 'ping': return isWhole(m.at) ? { kind: 'ping', at: m.at } : undefined;
    case 'pong': return isWhole(m.at) ? { kind: 'pong', at: m.at } : undefined;
    case 'start': {
      const { match, seed, guest, factions, speed } = m;
      if (!isWhole(match) || !isWhole(seed) || (guest !== 0 && guest !== 1) || !isWhole(speed) || speed < 1 || speed > 20) return undefined;
      if (!Array.isArray(factions) || factions.length !== 2) return undefined;
      const [one, two] = factions as unknown[];
      const options = readOptions(m.options);
      return isFaction(one) && isFaction(two) && options ? { kind: 'start', match, seed, guest, factions: [one, two], speed, options } : undefined;
    }
    case 'packet': {
      const packet = readPacket(m.packet);
      return packet && isWhole(m.match) ? { kind: 'packet', match: m.match, packet } : undefined;
    }
    case 'bye': return { kind: 'bye' };
    default: return undefined;
  }
}
