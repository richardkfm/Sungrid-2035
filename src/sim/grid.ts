// The grid rule: every base building is a node and underground cables join them.
// Buildings that can still reach each other form an island, and each island must balance itself.
import { ceilDiv, clamp, floorDiv, permille } from './int.ts';
import type { BaseLayout, BuildingType, Rules } from './types.ts';

export interface BuildingState {
  id: string;
  type: string;
  lost: boolean;
  /** Set by the player. A stopped Gas Plant makes no power and burns no fuel. */
  running: boolean;
  dark: boolean;
  /** The load is switched off to protect the rest of the island. */
  shed: boolean;
  milliHz: number;
  /** Ticks this building's island has been able to restart. */
  restartWait: number;
  chargeKwTicks: number;
  /** An empty battery stays out until it has recharged a little, so it cannot flicker. */
  batteryEmpty: boolean;
}

export interface GridState {
  sunPermille: number;
  /** Fixed order, taken from the base layout. All ties are broken by it. */
  buildings: BuildingState[];
  /** Ticks since each island last switched a load, keyed by its members. */
  switchTimers: Record<string, number>;
}

/** What one island did in the last tick, for the interface and for tests. */
export interface IslandReport {
  members: string[];
  dark: boolean;
  milliHz: number;
  supplyKw: number;
  usedKw: number;
  wantedKw: number;
  /** Power drawn from batteries. */
  batteryKw: number;
  shed: string[];
}

export class Grid {
  readonly state: GridState;
  private readonly neighbours: number[][];
  private readonly rules: Rules;
  private readonly layout: BaseLayout;

  constructor(rules: Rules, layout: BaseLayout) {
    this.rules = rules;
    this.layout = layout;
    this.state = {
      sunPermille: rules.grid.sunPermille.day,
      buildings: layout.buildings.map(({ id, type }) => ({
        id,
        type,
        lost: false,
        running: true,
        dark: false,
        shed: false,
        milliHz: rules.grid.nominalMilliHz,
        restartWait: 0,
        chargeKwTicks: rules.buildings[type]!.battery?.startKwTicks ?? 0,
        batteryEmpty: false,
      })),
      switchTimers: {},
    };
    this.neighbours = layout.buildings.map(() => []);
    for (const [a, b] of layout.cables) {
      const i = this.indexOf(a);
      const j = this.indexOf(b);
      this.neighbours[i]!.push(j);
      this.neighbours[j]!.push(i);
    }
  }

  building(id: string): BuildingState {
    return this.state.buildings[this.indexOf(id)]!;
  }

  lose(id: string): void {
    this.building(id).lost = true;
  }

  rebuild(id: string): void {
    const b = this.building(id);
    b.lost = false;
    b.dark = false;
    b.milliHz = this.rules.grid.restartMilliHz;
  }

  setRunning(id: string, running: boolean): void {
    this.building(id).running = running;
  }

  /** Advance one tick. */
  step(): IslandReport[] {
    const reports: IslandReport[] = [];
    const timers: Record<string, number> = {};
    for (const island of this.islands()) {
      this.restart(island);
      const live = island.filter((b) => !b.dark);
      if (live.length > 0) reports.push(this.balance(live, timers));
      for (const b of island) if (b.dark && !live.includes(b)) reports.push(this.darkReport([b]));
    }
    this.state.switchTimers = timers;
    return reports;
  }

  /** Groups of standing buildings that cables still join, in layout order. */
  islands(): BuildingState[][] {
    const all = this.state.buildings;
    const seen = all.map((b) => b.lost || this.typeOf(b).offGrid !== undefined);
    const islands: BuildingState[][] = [];
    for (let start = 0; start < all.length; start++) {
      if (seen[start]) continue;
      seen[start] = true;
      const members = [start];
      for (let k = 0; k < members.length; k++) {
        for (const n of this.neighbours[members[k]!]!) {
          if (seen[n]) continue;
          seen[n] = true;
          members.push(n);
        }
      }
      islands.push(members.sort((a, b) => a - b).map((i) => all[i]!));
    }
    return islands;
  }

  outputKw(b: BuildingState): number {
    if (b.lost || !b.running) return 0;
    const type = this.typeOf(b);
    return (
      (type.steadyKw ?? 0) +
      permille(type.solarKw?.[this.layout.country] ?? 0, this.state.sunPermille) +
      permille(type.fuelKw ?? 0, this.fuelPermille())
    );
  }

  /** All fuel comes from the outpost. Without the pipeline, tanker trucks still bring part of it. */
  private fuelPermille(): number {
    const stands = (kind: BuildingType['offGrid']) =>
      this.state.buildings.some((b) => !b.lost && this.typeOf(b).offGrid === kind);
    if (!stands('well')) return 0;
    return stands('pipeline') ? 1000 : this.rules.grid.pipelineLostFuelPermille;
  }

  /** A dark part comes back once its island could carry the essential loads for long enough. */
  private restart(island: BuildingState[]): void {
    const essentialKw = sum(island, (b) => (this.loadOf(b)?.priority === 0 ? this.loadOf(b)!.kw : 0));
    const able = this.supplyKw(island) + this.batteryReachKw(island) >= Math.max(essentialKw, 1);
    for (const b of island) {
      b.restartWait = b.dark && able ? b.restartWait + 1 : 0;
      if (b.restartWait <= this.rules.grid.restartTicks) continue;
      b.dark = false;
      b.restartWait = 0;
      b.milliHz = this.rules.grid.restartMilliHz;
      b.shed = (this.loadOf(b)?.priority ?? 0) > 0;
    }
  }

  private balance(island: BuildingState[], timers: Record<string, number>): IslandReport {
    const rules = this.rules.grid;
    const loads = island.filter((b) => this.loadOf(b));
    const batteries = island.filter((b) => this.typeOf(b).battery);
    const usedKw = () => sum(loads, (b) => (b.shed ? 0 : this.loadOf(b)!.kw));
    const supplyKw = this.supplyKw(island);
    const availableKw = supplyKw + this.batteryReachKw(island);
    const gapKw = availableKw - usedKw();

    let milliHz = floorDiv(sum(island, (b) => b.milliHz), island.length);
    if (availableKw <= 0) milliHz -= rules.noSupplyFallMilliHzPerTick;
    else if (gapKw < 0) {
      milliHz += floorDiv(rules.shortageMilliHzPerTick * gapKw, Math.max(usedKw(), rules.shortageMinLoadKw));
    } else milliHz += ceilDiv((rules.nominalMilliHz - milliHz) * rules.recoveryPermillePerTick, 1000);

    const key = island.map((b) => b.id).join('+');
    let timer = (this.state.switchTimers[key] ?? 0) + 1;
    if (milliHz < rules.shedBelowMilliHz && gapKw < 0 && timer >= rules.shedEveryTicks) {
      const next = first(loads, (b) => !b.shed && this.loadOf(b)!.priority > 0, (b) => -this.loadOf(b)!.priority);
      if (next) {
        next.shed = true;
        timer = 0;
      }
    } else if (milliHz > rules.restoreAboveMilliHz && timer >= rules.restoreEveryTicks) {
      const next = first(loads, (b) => b.shed, (b) => this.loadOf(b)!.priority);
      // Batteries may only bring loads back while they hold a fair reserve.
      const charged = batteries.every(
        (b) => b.chargeKwTicks > permille(this.typeOf(b).battery!.capacityKwTicks, rules.batteryRestoreLoadsPermille),
      );
      if (next && (charged ? gapKw : supplyKw - usedKw()) >= this.loadOf(next)!.kw) {
        next.shed = false;
        timer = 0;
      }
    }
    timers[key] = timer;

    if (milliHz < rules.blackoutBelowMilliHz) {
      for (const b of island) {
        b.dark = true;
        b.milliHz = 0;
      }
      return this.darkReport(island);
    }
    for (const b of island) b.milliHz = milliHz;

    const spareKw = supplyKw - usedKw();
    for (const b of batteries) {
      const battery = this.typeOf(b).battery!;
      const flowKw = clamp(floorDiv(spareKw, batteries.length), -battery.dischargeKw, battery.chargeKw);
      b.chargeKwTicks = clamp(b.chargeKwTicks + flowKw, 0, battery.capacityKwTicks);
    }
    return {
      members: island.map((b) => b.id),
      dark: false,
      milliHz,
      supplyKw,
      usedKw: usedKw(),
      wantedKw: sum(loads, (b) => this.loadOf(b)!.kw),
      batteryKw: batteries.length > 0 ? Math.max(0, -spareKw) : 0,
      shed: loads.filter((b) => b.shed).map((b) => b.id),
    };
  }

  private darkReport(island: BuildingState[]): IslandReport {
    return {
      members: island.map((b) => b.id),
      dark: true,
      milliHz: 0,
      supplyKw: 0,
      usedKw: 0,
      wantedKw: sum(island, (b) => this.loadOf(b)?.kw ?? 0),
      batteryKw: 0,
      shed: island.filter((b) => b.shed).map((b) => b.id),
    };
  }

  private supplyKw(island: BuildingState[]): number {
    return sum(island, (b) => this.outputKw(b));
  }

  private batteryReachKw(island: BuildingState[]): number {
    return sum(island, (b) => {
      const battery = this.typeOf(b).battery;
      if (!battery) return 0;
      const rejoinAt = permille(battery.capacityKwTicks, this.rules.grid.batteryRejoinPermille);
      b.batteryEmpty = b.chargeKwTicks <= 0 || (b.batteryEmpty && b.chargeKwTicks < rejoinAt);
      return b.batteryEmpty ? 0 : battery.dischargeKw;
    });
  }

  private typeOf(b: BuildingState): BuildingType {
    return this.rules.buildings[b.type]!;
  }

  private loadOf(b: BuildingState): BuildingType['load'] {
    return this.typeOf(b).load;
  }

  private indexOf(id: string): number {
    const i = this.layout.buildings.findIndex((b) => b.id === id);
    if (i < 0) throw new Error(`Unknown building "${id}"`);
    return i;
  }
}

const sum = <T>(items: T[], value: (item: T) => number): number => items.reduce((s, item) => s + value(item), 0);

/** The matching item with the lowest rank. The earlier one wins a tie. */
function first<T>(items: T[], matches: (item: T) => boolean, rank: (item: T) => number): T | undefined {
  let best: T | undefined;
  for (const item of items) if (matches(item) && (best === undefined || rank(item) < rank(best))) best = item;
  return best;
}
