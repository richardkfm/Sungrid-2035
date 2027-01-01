// What the computer opponent is allowed to know: its own side, what its units see, and what a player remembers.
// It never touches the world directly, so it cannot cheat by accident.
import { distance, floorDiv, permille } from '../sim/int.ts';
import { cellMiddle } from '../sim/map.ts';
import { worksAlone } from '../sim/grid.ts';
import { windPermille } from '../sim/surroundings.ts';
import { cablesFor, pipelineOf, placementProblem, planFor, unlocked, usesGrid } from '../sim/construction.ts';
import type { BuildingType, PlayerId, Rules, UnitType } from '../sim/types.ts';
import type { Building, OilSeep, Scrap, Unit, World } from '../sim/world.ts';

export interface Point {
  x: number;
  y: number;
}

export interface KnownBuilding extends Point {
  id: number;
  type: string;
  kind: BuildingType;
}

export class Eyes {
  readonly player: PlayerId;
  readonly rules: Rules;
  private readonly world: World;

  constructor(world: World, player: PlayerId) {
    this.world = world;
    this.player = player;
    this.rules = world.rules;
  }

  get tick(): number {
    return this.world.tick;
  }

  get credits(): number {
    return this.world.credits(this.player);
  }

  get unitCount(): number {
    return this.world.unitCount(this.player);
  }

  get home(): Point {
    const hq = this.buildings((_, b) => b.type === 'headquarters')[0] ?? this.buildings()[0];
    return hq ? this.world.middle(hq) : this.enemyStart;
  }

  /** Both starts are marked on the map, so the enemy's is no secret. */
  get enemyStart(): Point {
    const [x, y] = this.world.starts[this.player === 0 ? 1 : 0]!;
    return { x: cellMiddle(x), y: cellMiddle(y) };
  }

  /** Announced to both sides: the enemy is at least halfway to a Grid Lockdown. */
  get enemyLockdown(): boolean {
    return this.world.players[this.player === 0 ? 1 : 0].exposed;
  }

  /** Announced, too: the enemy's Grid Lockdown is counting down. */
  get enemyCountdown(): boolean {
    return this.world.players[this.player === 0 ? 1 : 0].lockdownTicks > 0;
  }

  units(matches: (type: UnitType, u: Unit) => boolean = () => true): Unit[] {
    const out: Unit[] = [];
    for (const u of this.world.units.values()) if (u.owner === this.player && matches(this.world.unitType(u), u)) out.push(u);
    return out;
  }

  buildings(matches: (type: BuildingType, b: Building) => boolean = () => true): Building[] {
    return this.world.buildingsOf(this.player, matches);
  }

  count(type: string): number {
    return this.buildings((_, b) => b.type === type).length;
  }

  middle(b: { type: string; x: number; y: number }): Point {
    return this.world.middle(b);
  }

  visibleEnemies(): { unit: Unit; type: UnitType }[] {
    const out: { unit: Unit; type: UnitType }[] = [];
    for (const u of this.world.units.values()) {
      if (u.owner !== this.player && this.world.seesUnit(this.player, u)) out.push({ unit: u, type: this.world.unitType(u) });
    }
    return out;
  }

  knownBuildings(): KnownBuilding[] {
    return [...this.world.players[this.player].known.values()].map((k) => ({
      id: k.id, type: k.type, kind: this.rules.buildings[k.type]!, ...this.world.middle(k),
    }));
  }

  /** The middle of the building that the fewest own hubs reach. Among equals, the oldest one. Turrets manage without a hub. */
  leastJoined(): Point | undefined {
    const hubs = this.buildings((t) => t.hubReachCm !== undefined);
    let least: Point | undefined;
    let fewest = Infinity;
    for (const b of this.buildings((t) => usesGrid(t) && !t.hubReachCm && !worksAlone(t))) {
      const at = this.middle(b);
      const near = hubs.filter((h) => distance(at.x, at.y, this.middle(h).x, this.middle(h).y) <= this.rules.buildings[h.type]!.hubReachCm!).length;
      if (near < fewest) [least, fewest] = [at, near];
    }
    return least;
  }

  /** `clearKw`: what sun and wind give in clear weather. `nightKw`: what is left of everything in a clear night, without stores. */
  power(): { supplyKw: number; wantedKw: number; clearKw: number; fuelKw: number; storesKw: number; nightKw: number } {
    let supplyKw = 0;
    let wantedKw = 0;
    for (const i of this.world.players[this.player].grid.islands) {
      supplyKw += i.supplyKw;
      wantedKw += i.wantedKw;
    }
    const { clearSunPermille } = this.rules.match.weather;
    const wind = windPermille(this.rules.match, clearSunPermille);
    let clearKw = 0;
    let storesKw = 0;
    let fuelKw = 0;
    let nightKw = 0;
    for (const b of this.buildings()) {
      const type = this.rules.buildings[b.type]!;
      clearKw += permille(type.solarKw ?? 0, clearSunPermille) + permille(type.windKw ?? 0, wind);
      nightKw += (type.steadyKw ?? 0) + permille(type.windKw ?? 0, wind);
      if (type.fuelKw) {
        const { grid } = this.world.players[this.player];
        const node = grid.node(b.id);
        if (node && !node.dark) fuelKw += grid.outputKw(node);
      }
      storesKw += type.store?.dischargeKw ?? 0;
      if (!b.done) wantedKw += type.load?.kw ?? 0;
    }
    return { supplyKw, wantedKw, clearKw, fuelKw, storesKw, nightKw: nightKw + fuelKw };
  }

  scrapSites(): Point[] {
    return [...this.world.scrap.values()].filter((s) => !s.wreck);
  }

  /** Wrecks its units see right now. */
  wrecks(): Scrap[] {
    return [...this.world.scrap.values()].filter((s) => s.wreck && this.world.sees(this.player, s.x, s.y));
  }

  oil(): (OilSeep & { at: Point; seen: boolean; taken: boolean })[] {
    const known = this.knownBuildings();
    return this.world.oil.map((o) => {
      const at = { x: cellMiddle(o.x), y: cellMiddle(o.y) };
      const own = this.buildings((t) => t.offGrid === 'well');
      const taken = [...own.map((b) => this.middle(b)), ...known.filter((k) => k.kind.offGrid === 'well')].some((p) => distance(p.x, p.y, at.x, at.y) < 1500);
      return { ...o, at, seen: this.world.sees(this.player, at.x, at.y), taken };
    });
  }

  connections(): (Point & { at: Point; seen: boolean; taken: boolean })[] {
    const links = [...this.buildings((t) => t.exportKw !== undefined).map((b) => this.middle(b)), ...this.knownBuildings().filter((k) => k.kind.exportKw)];
    return this.world.connections.map((c) => {
      const at = { x: cellMiddle(c.x), y: cellMiddle(c.y) };
      return { ...c, at, seen: this.world.sees(this.player, at.x, at.y), taken: links.some((p) => distance(p.x, p.y, at.x, at.y) < 1500) };
    });
  }

  /** Whether a cyber attack can start right now, Credits aside. */
  get hackReady(): boolean {
    const { hackCharge, gridProgramme } = this.world.players[this.player];
    return this.online && !gridProgramme && hackCharge >= this.rules.match.hack.chargeTicks;
  }

  /** Whether its Data Centre runs. */
  get online(): boolean {
    return this.world.online(this.player);
  }

  get sellsFirst(): boolean {
    return this.world.players[this.player].grid.sellFirst;
  }

  /** How full its stores are together, in permille. Without any, they count as full. */
  storedPermille(): number {
    let charge = 0;
    let room = 0;
    for (const n of this.world.players[this.player].grid.nodes) {
      const store = this.rules.buildings[n.type]?.store;
      if (!store) continue;
      charge += n.chargeKwTicks;
      room += store.capacityKwTicks;
    }
    return room === 0 ? 1000 : floorDiv(charge * 1000, room);
  }

  hasPipeline(outpost: number): boolean {
    return pipelineOf(this.world, outpost) !== undefined;
  }

  unlocked(type: string): boolean {
    return unlocked(this.world, this.player, type);
  }

  fits(type: string, cx: number, cy: number): boolean {
    return placementProblem(planFor(this.world, this.player), type, cx, cy) === undefined;
  }

  cables(type: string, cx: number, cy: number): number {
    const [w, d] = this.rules.buildings[type]!.size;
    return cablesFor(this.rules, this.world.buildings.values(), this.player, type, cx - floorDiv(w, 2), cy - floorDiv(d, 2)).length;
  }
}
