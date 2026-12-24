// A match: orders and events go in, state comes out, ten times a second.
import { Grid, type IslandReport } from './grid.ts';
import type { BaseLayout, Rules } from './types.ts';

/** What a player may ask for. The interface, the network and the computer opponent all use this and nothing else. */
export type Order = { kind: 'setRunning'; building: string; running: boolean };

/** What the world does to a base. Scripted in tests until combat and building exist to cause it. */
export type WorldEvent =
  | { kind: 'lose'; building: string }
  | { kind: 'rebuild'; building: string }
  | { kind: 'sun'; hour: 'day' | 'dusk' | 'night' };

export class Match {
  tick = 0;
  islands: IslandReport[] = [];
  readonly grid: Grid;
  private readonly rules: Rules;

  constructor(rules: Rules, layout: BaseLayout) {
    this.rules = rules;
    this.grid = new Grid(rules, layout);
  }

  order(order: Order): void {
    const b = this.grid.building(order.building);
    // Only plants that burn fuel can be switched off. Anything else is ignored, not an error.
    if (!b.lost && this.rules.buildings[b.type]!.fuelKw) this.grid.setRunning(order.building, order.running);
  }

  event(event: WorldEvent): void {
    if (event.kind === 'lose') this.grid.lose(event.building);
    else if (event.kind === 'rebuild') this.grid.rebuild(event.building);
    else this.grid.state.sunPermille = this.rules.grid.sunPermille[event.hour];
  }

  step(): void {
    this.tick++;
    this.islands = this.grid.step();
  }

  /** Fingerprint of the full state. Two players whose hashes differ have drifted apart. */
  hash(): string {
    const text = JSON.stringify([this.tick, this.grid.state]);
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    return (h >>> 0).toString(16).padStart(8, '0');
  }
}
