// The grid rule: every base building is a node and underground cables join them.
// Buildings that can still reach each other form an island, and each island must balance itself.
import { ceilDiv, clamp, floorDiv, permille } from './int.ts';
import type { BuildingType, GridRules } from './types.ts';

export interface GridNode {
  id: number;
  type: string;
  dark: boolean;
  /** The load is switched off to protect the rest of the island. */
  shed: boolean;
  milliHz: number;
  /** Ticks this building's island has been able to restart. */
  restartWait: number;
  chargeKwTicks: number;
  /** An empty store stays out until it has recharged a little, so it cannot flicker. */
  storeEmpty: boolean;
  /** Ticks it stays off after a cyber attack. It still passes power on. */
  hacked: number;
  /** A defence that was built where no cable reaches, and works on its own there. */
  outside: boolean;
}

/** What the grid has to know about a building, or about a Battery Truck that is plugged in. */
export type GridPart = Pick<BuildingType, 'hubReachCm' | 'steadyKw' | 'solarKw' | 'windKw' | 'fuelKw' | 'exportKw' | 'load' | 'store' | 'weapon' | 'unpoweredPermille'>;

/** A defence that still shoots without power, so it can also stand far from the grid. */
export const worksAlone = (type: GridPart): boolean => type.weapon !== undefined && (type.unpoweredPermille ?? 0) > 0;

/** What one island did in the last tick, for the interface and for tests. */
export interface IslandReport {
  members: number[];
  dark: boolean;
  milliHz: number;
  supplyKw: number;
  usedKw: number;
  wantedKw: number;
  /** Power drawn from stores. */
  storeKw: number;
  /** Power that goes to the market. */
  soldKw: number;
  /** Ticks until a dark part is back, if nothing changes. Undefined: it is not dark, or has too little supply to come back. */
  backTicks?: number;
}

export interface GridInput {
  sunPermille: number;
  windPermille: number;
  /** Share of full output each Gas Plant can reach with the fuel it gets. Missing: none. */
  fuelPermille: Map<number, number>;
}

export class Grid {
  /** In building order. All ties are broken by it. */
  readonly nodes: GridNode[] = [];
  readonly cables: [number, number][] = [];
  /** Ticks since each island last switched a load, keyed by its members. */
  switchTimers: Record<string, number> = {};
  /** The player's choice of what to switch off first. */
  defenceFirst = true;
  /** The player's choice for surplus power: stores first, or the market first. */
  sellFirst = false;
  islands: IslandReport[] = [];
  /** What the last tick had to work with. */
  last: GridInput = { sunPermille: 0, windPermille: 0, fuelPermille: new Map() };
  private readonly rules: GridRules;
  private readonly types: Record<string, GridPart>;

  constructor(rules: GridRules, types: Record<string, GridPart>) {
    this.rules = rules;
    this.types = types;
  }

  add(id: number, type: string, joinedTo: number[]): void {
    this.nodes.push({
      id,
      type,
      dark: false,
      shed: false,
      milliHz: this.rules.restartMilliHz,
      restartWait: 0,
      chargeKwTicks: this.types[type]!.store?.startKwTicks ?? 0,
      storeEmpty: false,
      hacked: 0,
      outside: joinedTo.length === 0 && worksAlone(this.types[type]!),
    });
    for (const other of joinedTo) this.cables.push([other, id]);
  }

  /** Lays one more cable, unless there is one already. */
  join(a: number, b: number): void {
    if (!this.cables.some((c) => c.includes(a) && c.includes(b))) this.cables.push([a, b]);
  }

  /** How many hubs a building hangs on. */
  hubsOf(id: number): number {
    return this.cables.filter((c) => c.includes(id) && this.types[this.node(c[0] === id ? c[1] : c[0])!.type]!.hubReachCm !== undefined).length;
  }

  /**
   * The building fell or was sold. Its cables go with it, and whatever hung on this hub alone goes dark for `darkTicks`.
   * Another hub hangs on nothing: it still joins what is around it.
   */
  remove(id: number, darkTicks = 0): void {
    const i = this.nodes.findIndex((n) => n.id === id);
    if (i < 0) return;
    const hub = (other: number) => this.types[this.node(other)!.type]!.hubReachCm !== undefined;
    // The Headquarters has its own generator, so neither it nor what has a cable to it goes dark.
    const holds = (other: number) => hub(other) || this.types[this.node(other)!.type]!.steadyKw !== undefined;
    if (darkTicks > 0 && hub(id)) {
      for (const n of this.nodes) {
        const joined = this.cables.filter((c) => c.includes(n.id)).map(([a, b]) => (a === n.id ? b : a));
        if (!joined.includes(id) || holds(n.id) || joined.some((o) => o !== id && holds(o))) continue;
        n.dark = true;
        n.milliHz = 0;
        n.restartWait = this.rules.restartTicks - darkTicks;
      }
    }
    this.nodes.splice(i, 1);
    for (let k = this.cables.length - 1; k >= 0; k--) if (this.cables[k]!.includes(id)) this.cables.splice(k, 1);
  }

  node(id: number): GridNode | undefined {
    return this.nodes.find((n) => n.id === id);
  }

  /** Whether a building gets the power it needs. */
  powered(id: number): boolean {
    const n = this.node(id);
    return n !== undefined && !n.dark && !n.shed && n.hacked === 0;
  }

  /** Whether a building has never been part of the grid, or is no longer. It is neither a blackout nor a shortage. */
  standsAlone(n: GridNode): boolean {
    return n.outside && !this.cables.some((c) => c.includes(n.id));
  }

  step(input: GridInput): void {
    this.last = input;
    for (const n of this.nodes) if (n.hacked > 0) n.hacked--;
    const reports: IslandReport[] = [];
    const timers: Record<string, number> = {};
    for (const island of this.connected()) {
      const first = island[0]!;
      if (this.standsAlone(first)) {
        // Switched off rather than dark, so a hub that reaches it later takes it in like any other load.
        first.dark = false;
        first.shed = true;
        first.milliHz = this.rules.restartMilliHz;
        continue;
      }
      const able = this.restart(island, input);
      const dark = island.filter((n) => n.dark);
      const live = island.filter((n) => !n.dark);
      if (live.length > 0) reports.push(this.balance(live, input, timers));
      if (dark.length > 0) reports.push(able ? { ...this.darkReport(dark), backTicks: this.rules.restartTicks + 1 - Math.min(...dark.map((n) => n.restartWait)) } : this.darkReport(dark));
    }
    this.switchTimers = timers;
    this.islands = reports;
  }

  /** What a building produces, by default in the last tick. */
  outputKw(n: GridNode, input: GridInput = this.last): number {
    if (n.hacked > 0) return 0;
    const type = this.types[n.type]!;
    return (
      (type.steadyKw ?? 0) +
      permille(type.solarKw ?? 0, input.sunPermille) +
      permille(type.windKw ?? 0, input.windPermille) +
      permille(type.fuelKw ?? 0, input.fuelPermille.get(n.id) ?? 0)
    );
  }

  /** Groups of buildings that cables still join, in building order. */
  private connected(): GridNode[][] {
    const at = new Map(this.nodes.map((n, i) => [n.id, i]));
    const neighbours: number[][] = this.nodes.map(() => []);
    for (const [a, b] of this.cables) {
      const i = at.get(a)!;
      const j = at.get(b)!;
      neighbours[i]!.push(j);
      neighbours[j]!.push(i);
    }
    const seen = this.nodes.map(() => false);
    const islands: GridNode[][] = [];
    for (let start = 0; start < this.nodes.length; start++) {
      if (seen[start]) continue;
      seen[start] = true;
      const members = [start];
      for (let k = 0; k < members.length; k++) {
        for (const n of neighbours[members[k]!]!) {
          if (seen[n]) continue;
          seen[n] = true;
          members.push(n);
        }
      }
      islands.push(members.sort((a, b) => a - b).map((i) => this.nodes[i]!));
    }
    return islands;
  }

  /** A dark part comes back once its island could carry the essential loads for long enough. Returns whether it could now. */
  private restart(island: GridNode[], input: GridInput): boolean {
    if (!island.some((n) => n.dark)) return false;
    const essentialKw = sum(island, (n) => (this.loadOf(n)?.priority === 0 ? this.loadOf(n)!.kw : 0));
    const able = this.supplyKw(island, input) + this.storeReachKw(island) >= Math.max(essentialKw, 1);
    for (const n of island) {
      n.restartWait = n.dark && (able || n.restartWait < 0) ? n.restartWait + 1 : 0;
      if (n.restartWait <= this.rules.restartTicks) continue;
      n.dark = false;
      n.restartWait = 0;
      n.milliHz = this.rules.restartMilliHz;
      n.shed = (this.loadOf(n)?.priority ?? 0) > 0;
    }
    return able;
  }

  private balance(island: GridNode[], input: GridInput, timers: Record<string, number>): IslandReport {
    const { rules } = this;
    const loads = island.filter((n) => this.loadOf(n));
    const stores = island.filter((n) => this.types[n.type]!.store && n.hacked === 0);
    const usedKw = () => sum(loads, (n) => (n.shed ? 0 : this.loadOf(n)!.kw));
    const supplyKw = this.supplyKw(island, input);
    const availableKw = supplyKw + this.storeReachKw(island);
    const gapKw = availableKw - usedKw();

    let milliHz = floorDiv(sum(island, (n) => n.milliHz), island.length);
    if (availableKw <= 0) milliHz -= rules.noSupplyFallMilliHzPerTick;
    else if (gapKw < 0) {
      milliHz += floorDiv(rules.shortageMilliHzPerTick * gapKw, Math.max(usedKw(), rules.shortageMinLoadKw));
    } else milliHz += ceilDiv((rules.nominalMilliHz - milliHz) * rules.recoveryPermillePerTick, 1000);

    const key = island.map((n) => n.id).join('+');
    let timer = (this.switchTimers[key] ?? 0) + 1;
    if (milliHz < rules.shedBelowMilliHz && gapKw < 0 && timer >= rules.shedEveryTicks) {
      const next = lowest(loads, (n) => !n.shed && this.loadOf(n)!.priority > 0, (n) => -this.rank(n));
      if (next) {
        next.shed = true;
        timer = 0;
      }
    } else if (milliHz > rules.restoreAboveMilliHz && timer >= rules.restoreEveryTicks) {
      const next = lowest(loads, (n) => n.shed, (n) => this.rank(n));
      // Stores may only bring loads back while they hold a fair reserve.
      const charged = stores.every(
        (n) => n.chargeKwTicks > permille(this.types[n.type]!.store!.capacityKwTicks, rules.storeRestoreLoadsPermille),
      );
      if (next && (charged ? gapKw : supplyKw - usedKw()) >= this.loadOf(next)!.kw) {
        next.shed = false;
        timer = 0;
      }
    }
    timers[key] = timer;

    if (milliHz < rules.blackoutBelowMilliHz) {
      for (const n of island) {
        n.dark = true;
        n.milliHz = 0;
      }
      return this.darkReport(island);
    }
    for (const n of island) n.milliHz = milliHz;

    const spareKw = supplyKw - usedKw();
    const marketKw = Math.min(Math.max(0, spareKw), sum(island, (n) => this.types[n.type]!.exportKw ?? 0));
    const leftKw = this.flow(stores, this.sellFirst ? spareKw - marketKw : spareKw);
    return {
      members: island.map((n) => n.id),
      dark: false,
      milliHz,
      supplyKw,
      usedKw: usedKw(),
      wantedKw: sum(loads, (n) => this.loadOf(n)!.kw),
      storeKw: stores.length > 0 ? Math.max(0, -spareKw) : 0,
      soldKw: this.sellFirst ? marketKw : Math.min(marketKw, leftKw),
    };
  }

  /** Surplus fills stores in building order, and what they cannot take is returned. A shortage draws on all of them according to their strength. */
  private flow(stores: GridNode[], spareKw: number): number {
    if (spareKw >= 0) {
      let left = spareKw;
      for (const n of stores) {
        const store = this.types[n.type]!.store!;
        const roomKw = ceilDiv((store.capacityKwTicks - n.chargeKwTicks) * 1000, store.keptPermille);
        const kw = Math.min(left, store.chargeKw, roomKw);
        n.chargeKwTicks = clamp(n.chargeKwTicks + permille(kw, store.keptPermille), 0, store.capacityKwTicks);
        left -= kw;
      }
      return left;
    }
    const ready = stores.filter((n) => !n.storeEmpty);
    const reachKw = sum(ready, (n) => this.types[n.type]!.store!.dischargeKw);
    for (const n of ready) {
      const store = this.types[n.type]!.store!;
      const kw = Math.min(store.dischargeKw, ceilDiv(-spareKw * store.dischargeKw, reachKw));
      n.chargeKwTicks = Math.max(0, n.chargeKwTicks - kw);
    }
    return 0;
  }

  private darkReport(island: GridNode[]): IslandReport {
    return {
      members: island.map((n) => n.id),
      dark: true,
      milliHz: 0,
      supplyKw: 0,
      usedKw: 0,
      wantedKw: sum(island, (n) => this.loadOf(n)?.kw ?? 0),
      storeKw: 0,
      soldKw: 0,
    };
  }

  /** Order for switching off: highest first. Production first swaps defence and factories. */
  private rank(n: GridNode): number {
    const { priority } = this.loadOf(n)!;
    return this.defenceFirst || priority === 0 ? priority : 10 - priority;
  }

  private supplyKw(island: GridNode[], input: GridInput): number {
    return sum(island, (n) => this.outputKw(n, input));
  }

  private storeReachKw(island: GridNode[]): number {
    return sum(island, (n) => {
      const { store } = this.types[n.type]!;
      if (!store || n.hacked > 0) return 0;
      const rejoinAt = permille(store.capacityKwTicks, this.rules.storeRejoinPermille);
      n.storeEmpty = n.chargeKwTicks <= 0 || (n.storeEmpty && n.chargeKwTicks < rejoinAt);
      return n.storeEmpty ? 0 : store.dischargeKw;
    });
  }

  private loadOf(n: GridNode): BuildingType['load'] {
    return n.hacked > 0 ? undefined : this.types[n.type]!.load;
  }
}

const sum = <T>(items: T[], value: (item: T) => number): number => items.reduce((s, item) => s + value(item), 0);

/** The matching item with the lowest rank. The earlier one wins a tie. */
function lowest<T>(items: T[], matches: (item: T) => boolean, rank: (item: T) => number): T | undefined {
  let best: T | undefined;
  for (const item of items) if (matches(item) && (best === undefined || rank(item) < rank(best))) best = item;
  return best;
}
