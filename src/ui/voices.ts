// Who says what, and when. The lines are recordings made by tools/voices/, in public/game/voices/.
import type { FactionId } from '../sim/types.ts';
import type { AlertKind } from '../sim/world.ts';

/** What a unit answers to. */
export type Reply = 'select' | 'move' | 'attack' | 'work' | 'ready' | 'annoyed';
/** What the announcer talks about: the alerts of the simulation and a few moments of the match. */
export type News = AlertKind | 'start' | 'credits' | 'won' | 'lost';
/** Where a line is in its file, in ms: start and length. */
export type Line = [start: number, length: number];
export type Lines = Record<string, Record<string, Line[]>>;
export type VoiceIndex = Record<FactionId | 'announcer', Lines>;

/** One of several lines, never the same twice in a row. */
export class Picker {
  private readonly last = new Map<string, number>();
  private readonly chance: () => number;

  constructor(chance: () => number = Math.random) {
    this.chance = chance;
  }

  pick(name: string, lines: Line[]): Line {
    const before = this.last.get(name);
    const others = lines.map((_, i) => i).filter((i) => i !== before || lines.length === 1);
    const i = others[Math.floor(this.chance() * others.length)]!;
    this.last.set(name, i);
    return lines[i]!;
  }
}

const PATIENCE = 4;
/** Clicks this close together, in seconds, belong to one fit of clicking. */
const RESTLESS = 1.6;

/** Turns selections and orders of the player into what a unit says. Times in seconds. */
export class Replies {
  private spoke = -9;
  private obeyed = -9;
  private who = '';
  private clicked = -9;
  private clicks = 0;

  /** `undefined`: it keeps quiet. */
  select(type: string, now: number): Reply | undefined {
    this.clicks = type === this.who && now - this.clicked < RESTLESS ? this.clicks + 1 : 1;
    this.clicked = now;
    const annoyed = this.clicks > PATIENCE;
    const complained = this.clicks > PATIENCE + 1;
    // The second click of a double click is no new question.
    if (type === this.who && now - this.spoke < (complained ? 2.5 : 0.6)) return undefined;
    this.who = type;
    this.spoke = now;
    return annoyed ? 'annoyed' : 'select';
  }

  /** Cuts off the answer to the selection. But orders often come in quick succession, and one click can give several. */
  order(kind: 'move' | 'attack' | 'work', now: number): Reply | undefined {
    this.clicks = 0;
    if (now - this.obeyed < 0.9) return undefined;
    this.spoke = this.obeyed = now;
    return kind;
  }

  /** New units only speak up when nobody has for a while. */
  ready(now: number): Reply | undefined {
    if (now - this.spoke < 3) return undefined;
    this.spoke = now;
    return 'ready';
  }

  reset(): void {
    this.spoke = this.obeyed = this.clicked = -9;
    this.who = '';
    this.clicks = 0;
  }
}

/** The higher, the sooner it is said. What is missing here is worth 1. */
const WEIGHT: Partial<Record<News, number>> = {
  won: 5, lost: 5, enemyLockdown: 4, lockdownStart: 4, lockdownStop: 4, enemyLockdownStop: 4, enemyCharging: 3, hacked: 3, blackout: 3, shortage: 3, baseAttack: 3,
  cloudsComing: 2, cloudsEarly: 2, nightComing: 2, buildingLost: 2, haulerAttack: 2, noFuel: 2, hackReady: 2, start: 2, credits: 2,
};
/** Seconds before the same news is said again. The list on the screen still shows it every time. */
const AGAIN: Partial<Record<News, number>> = { buildingDone: 0, buildingLost: 8, credits: 12, unitAttack: 40, scrapLow: 60, shortage: 25, blackout: 25, enemyLockdown: 5, lockdownStart: 5, lockdownStop: 5, enemyLockdownStop: 5 };
const USUAL_AGAIN = 20;
/** Seconds of silence between two messages, and after which old news is dropped. */
const PAUSE = 0.7;
const STALE = 5;

/** Decides what the announcer says next, so that messages neither overlap nor pile up. Times in seconds. */
export class Announcer {
  private waiting: { news: News; type: string | undefined; since: number }[] = [];
  private readonly said = new Map<string, number>();
  private free = 0;

  tell(news: News, now: number, type?: string): void {
    if (now - (this.said.get(news) ?? -999) < (AGAIN[news] ?? USUAL_AGAIN)) return;
    if (this.waiting.some((w) => w.news === news && w.type === type)) return;
    this.waiting.push({ news, type, since: now });
  }

  /** What to say now, if it is time. Call `talking` with how long it takes. */
  next(now: number): { news: News; type: string | undefined } | undefined {
    if (now < this.free) return undefined;
    this.waiting = this.waiting.filter((w) => now - w.since < STALE + weight(w.news) * 2);
    // Of equal weight, the one that has waited longest.
    const first = this.waiting.reduce<(typeof this.waiting)[number] | undefined>((a, b) => (a && weight(a.news) >= weight(b.news) ? a : b), undefined);
    if (!first) return undefined;
    this.waiting.splice(this.waiting.indexOf(first), 1);
    this.said.set(first.news, now);
    return first;
  }

  talking(now: number, seconds: number): void {
    this.free = now + seconds + PAUSE;
  }

  reset(): void {
    this.waiting = [];
    this.said.clear();
    this.free = 0;
  }
}

const weight = (news: News): number => WEIGHT[news] ?? 1;

/** The recordings: one faction at a time, and the announcer. */
export class Recordings {
  index: VoiceIndex | undefined;
  private readonly sounds = new Map<string, AudioBuffer>();
  private readonly base: string;
  private wanted: FactionId | undefined;

  constructor(base: string) {
    this.base = base;
  }

  /** Without them the game goes on with tones only. */
  async load(faction: FactionId): Promise<void> {
    this.wanted = faction;
    try {
      this.index ??= (await (await this.fetch('voices.json')).json()) as VoiceIndex;
      await Promise.all([this.unpack('announcer'), this.unpack(faction)]);
      // One faction takes 20 MB unpacked.
      for (const name of this.sounds.keys()) if (name !== 'announcer' && name !== this.wanted) this.sounds.delete(name);
    } catch (error) {
      console.warn('Playing without voices:', error);
    }
  }

  ready(faction: FactionId): boolean {
    return this.sounds.has(faction) && this.sounds.has('announcer');
  }

  find(set: FactionId | 'announcer', who: string, kind: string): { sound: AudioBuffer; lines: Line[] } | undefined {
    const sound = this.sounds.get(set);
    const lines = this.index?.[set][who]?.[kind];
    return sound && lines && { sound, lines };
  }

  private async unpack(name: FactionId | 'announcer'): Promise<void> {
    if (this.sounds.has(name)) return;
    const packed = await (await this.fetch(`${name}.mp3`)).arrayBuffer();
    // As they were recorded, which needs half the memory of what the speakers get.
    this.sounds.set(name, await new OfflineAudioContext(1, 1, 24_000).decodeAudioData(packed));
  }

  private async fetch(file: string): Promise<Response> {
    const answer = await fetch(this.base + file);
    if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
    return answer;
  }
}
