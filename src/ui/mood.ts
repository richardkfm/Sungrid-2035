// What the music makes of the match. Reads the view and never feeds anything back.
import { rules } from '../data/index.ts';
import type { PlayerView } from '../sim/view.ts';
import type { Mood } from './music.ts';

/** Buildings everybody starts with, and how many more make a full base. */
const FIRST_BUILDINGS = 4;
const FULL_BASE = 14;
/** What the first minutes begin with, so that the beat is there after two more buildings. */
const AT_FIRST = 0.12;
/** Long matches get denser even when little is built. */
const LONG_MATCH_MINUTES = 15;
/** A fight is forgotten after about this many seconds. */
const COOLS_SECONDS = 14;

export class Pulse {
  readonly mood: Mood = { growth: 0, heat: 0, milliHz: 50_000, calm: true };
  private fight = 0;
  private tick = 0;

  reset(): void {
    this.fight = this.tick = 0;
    Object.assign(this.mood, { growth: 0, heat: 0, milliHz: 50_000 });
  }

  follow(view: PlayerView): void {
    const { ticksPerSecond } = rules.match;
    const own = new Set([...view.units, ...view.buildings].filter((a) => a.owner === view.player).map((a) => a.id));
    this.fight *= Math.exp(-Math.max(0, view.tick - this.tick) / (COOLS_SECONDS * ticksPerSecond));
    this.tick = view.tick;
    for (const e of view.events) {
      if (e.kind === 'shot' && (own.has(e.by) || own.has(e.at))) this.fight += 0.012;
      else if (e.kind === 'alert' && e.alert === 'baseAttack') this.fight += 0.25;
      else if (e.kind === 'alert' && (e.alert === 'unitAttack' || e.alert === 'haulerAttack')) this.fight += 0.12;
    }
    this.fight = Math.min(1, this.fight);
    const { mood } = this;
    // A running Lockdown, ours or theirs, is the climax of a match.
    mood.heat = Math.max(this.fight, view.lockdown.ownTicks > 0 || view.lockdown.enemyTicks > 0 ? 0.65 : 0);
    const buildings = view.buildings.filter((b) => b.owner === view.player && b.done).length;
    const minutes = view.tick / ticksPerSecond / 60;
    mood.growth = Math.min(1, AT_FIRST + (Math.max(0, buildings - FIRST_BUILDINGS) / FULL_BASE) * 0.7 + Math.min(1, minutes / LONG_MATCH_MINUTES) * 0.3);
    const { islands } = view.grid;
    const main = islands.reduce<(typeof islands)[number] | undefined>((a, b) => (a && a.members.length >= b.members.length ? a : b), undefined);
    mood.milliHz = !main ? 50_000 : main.dark ? 47_500 : main.milliHz;
  }
}
