// A match: orders go in, the world moves on, ten times a second.
import { settle, stepDefences, stepFighter } from './combat.ts';
import { build, builds, finish, layPipeline, sell, stepBuildings } from './construction.ts';
import { plugIn, stepEngineer, stepHauler, stepRearming, stepTanker, stepTruck } from './economy.ts';
import { floorDiv, mixHash } from './int.ts';
import { cellMiddle } from './map.ts';
import { formation, keepApart, startMoving } from './movement.ts';
import { choose, hack, stepProgrammes } from './programmes.ts';
import { stepLockdown, stepMarket, stepRent, stepPower, rustWrecks, stepNight, stepWeather, updateSight } from './surroundings.ts';
import { CELL_CM, type FactionId, type MapData, type Order, type PlayerId, type Rules } from './types.ts';
import { World, type Building, type Unit } from './world.ts';

export interface Result {
  winner: PlayerId;
  how: 'destruction' | 'lockdown' | 'surrender';
}

export class Match {
  readonly world: World;
  result: Result | undefined;

  constructor(rules: Rules, map: MapData, seed: number, factions: [FactionId, FactionId] = ['consortium', 'consortium']) {
    this.world = new World(rules, map, seed, factions);
    for (const player of [0, 1] as const) this.setUp(map, player);
    for (const p of this.world.players) updateSight(this.world, p);
  }

  /** Orders that make no sense (any more) are ignored: over a network they may arrive late. */
  order(player: PlayerId, order: Order): void {
    if (this.result || !sensible(order, this.world.map.size * CELL_CM)) return;
    const { world } = this;
    const own = (id: number): Building | undefined => {
      const b = world.buildings.get(id);
      return b?.owner === player ? b : undefined;
    };
    switch (order.kind) {
      case 'move': {
        const units = this.ownUnits(player, order.units);
        formation(world, units, order.x, order.y);
        for (const u of units) {
          u.task = order.attack ? 'attackMove' : 'move';
          u.target = 0;
          u.focus = 0;
        }
        break;
      }
      case 'attack': {
        // Only what this player knows about. Everything else would give away what the fog hides.
        const unit = world.units.get(order.target);
        const enemy = world.buildings.get(order.target);
        const known = unit ? unit.owner !== player && world.seesUnit(player, unit) : enemy !== undefined && enemy.owner !== player && world.players[player].known.has(enemy.id);
        if (!known) break;
        for (const u of this.ownUnits(player, order.units)) {
          if (!world.unitType(u).weapon) continue;
          u.target = order.target;
          u.focus = 0;
          startMoving(u);
          // A drone without ammunition reloads first.
          u.task = world.unitType(u).ammo && !world.unitType(u).salvo && u.ammo === 0 ? 'rearm' : 'attack';
        }
        break;
      }
      case 'stop':
        for (const u of this.ownUnits(player, order.units)) {
          settle(u);
          u.focus = 0;
        }
        break;
      case 'harvest':
        for (const u of this.ownUnits(player, order.units)) {
          if (!world.unitType(u).cargo) continue;
          u.task = 'harvest';
          u.target = order.scrap;
          u.focus = 0;
          startMoving(u);
        }
        break;
      case 'mend':
        for (const u of this.ownUnits(player, order.units)) {
          if (!world.unitType(u).repairPerTick) continue;
          u.task = 'mend';
          u.target = order.target;
          startMoving(u);
        }
        break;
      case 'build':
        build(world, player, order.type, order.x, order.y);
        break;
      case 'pipeline':
        layPipeline(world, player, order.outpost);
        break;
      case 'train':
        this.train(player, own(order.building), order.unit);
        break;
      case 'cancelTraining': {
        const b = own(order.building);
        const unit = b?.queue.pop();
        if (!b || !unit) break;
        world.players[player].milliCredits += world.rules.units[unit]!.credits * 1000;
        if (b.queue.length === 0) b.trained = 0;
        break;
      }
      case 'rally': {
        const b = own(order.building);
        if (b) [b.rallyX, b.rallyY] = [order.x, order.y];
        break;
      }
      case 'sell': {
        const b = own(order.building);
        if (b && b.type !== 'headquarters') sell(world, b);
        break;
      }
      case 'repair': {
        const b = own(order.building);
        if (b?.done) b.repairing = order.on;
        break;
      }
      case 'setRunning': {
        const b = own(order.building);
        if (b && world.buildingType(b).fuelKw) b.running = order.running;
        break;
      }
      case 'priority':
        world.players[player].grid.defenceFirst = order.defenceFirst;
        break;
      case 'market':
        world.players[player].grid.sellFirst = order.sellFirst;
        break;
      case 'programme':
        choose(world, player, order.grid);
        break;
      case 'hack':
        hack(world, player, order.target);
        break;
      case 'surrender':
        this.result = { winner: player === 0 ? 1 : 0, how: 'surrender' };
        break;
    }
  }

  step(): void {
    const { world } = this;
    world.events = [];
    if (this.result) return;
    world.tick++;
    const income = floorDiv(world.rules.match.incomePerMinute * 1000, 60 * world.rules.match.ticksPerSecond);
    for (const p of world.players) p.milliCredits += income;
    stepWeather(world);
    stepNight(world);
    rustWrecks(world);
    stepBuildings(world);
    for (const p of world.players) {
      plugIn(world, p);
      stepPower(world, p);
    }
    stepMarket(world);
    for (const p of world.players) stepRent(world, p);
    for (const p of world.players) stepProgrammes(world, p);
    stepDefences(world);
    for (const u of [...world.units.values()]) if (u.hp > 0) this.stepUnit(u);
    keepApart(world);
    updateSight(world, world.players[world.tick % 2]!);
    this.checkVictory();
  }

  /** Fingerprint of the state. Two computers whose hashes differ have drifted apart. What is visible right now follows from it. */
  hash(): string {
    const { world } = this;
    let h = mixHash(0x811c9dc5, [world.tick, world.rng, world.nextId, world.weather, world.oil, this.result ?? 0]);
    for (const u of world.units.values()) h = mixHash(h, u);
    for (const b of world.buildings.values()) h = mixHash(h, b);
    for (const s of world.scrap.values()) h = mixHash(h, s);
    for (const p of world.players) {
      const { nodes, cables, switchTimers, defenceFirst, sellFirst } = p.grid;
      h = mixHash(h, [p.faction, p.milliCredits, p.lockdownTicks, p.exposed, p.gridProgramme, p.hackCharge, nodes, cables, switchTimers, defenceFirst, sellFirst, [...p.known.values()]]);
      for (let c = 0, bits = 0; c < p.explored.length; c++) {
        bits = (bits << 1) | p.explored[c]!;
        if (c % 32 === 31) h = mixHash(h, bits);
      }
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  private setUp(map: MapData, player: PlayerId): void {
    const { world } = this;
    const { startUnits } = world.rules.match;
    const { startBuildings } = world.rules.factions[world.players[player].faction];
    // Both sides are laid out from the first start position; the second one is turned by half a circle.
    const [cx, cy] = map.starts[0]!;
    for (const s of startBuildings) {
      const [w, d] = world.rules.buildings[s.type]!.size;
      const left = cx + s.x - floorDiv(w, 2);
      const top = cy + s.y - floorDiv(d, 2);
      const b = player === 0 ? world.addBuilding(s.type, 0, left, top) : world.addBuilding(s.type, 1, map.size - left - w, map.size - top - d);
      b.hp = world.buildingType(b).hp;
      finish(world, b);
    }
    startUnits.forEach((type, i) => {
      const x = cellMiddle(cx + 13 + (i % 2) * 2);
      const y = cellMiddle(cy - 5 + floorDiv(i, 2) * 2);
      const far = map.size * CELL_CM;
      world.addUnit(type, player, player === 0 ? x : far - x, player === 0 ? y : far - y);
    });
  }

  private ownUnits(player: PlayerId, ids: number[]): Unit[] {
    const units: Unit[] = [];
    for (const id of new Set(ids)) {
      const u = this.world.units.get(id);
      if (u?.owner === player && u.task !== 'fuel' && !this.world.unitType(u).oneWay) units.push(u);
    }
    return units;
  }

  private train(player: PlayerId, b: Building | undefined, unit: string): void {
    const { world } = this;
    if (!b?.done || !world.buildingType(b).trains?.includes(unit) || b.queue.length >= world.rules.match.queueLimit) return;
    if (!builds(world.rules, world.players[player].faction, unit)) return;
    if (world.unitCount(player) >= world.rules.match.unitLimit) {
      world.alert(player, 'unitLimit', 0, 0, 50);
      return;
    }
    if (world.spend(player, world.rules.units[unit]!.credits)) b.queue.push(unit);
  }

  private stepUnit(u: Unit): void {
    const { world } = this;
    const type = world.unitType(u);
    if (u.lights > 0) u.lights--;
    if (u.task === 'fuel') stepTanker(world, u);
    else if (u.task === 'rearm') stepRearming(world, u);
    else if (type.cargo) stepHauler(world, u);
    else if (type.repairPerTick) stepEngineer(world, u);
    else if (type.weapon) stepFighter(world, u, type.weapon);
    else stepTruck(world, u);
  }

  private checkVictory(): void {
    const { world } = this;
    for (const p of world.players) {
      const enemy = world.players[p.id === 0 ? 1 : 0];
      p.defeated = world.buildingsOf(p.id, (t) => t.production === true).length === 0;
      if (p.defeated) this.result ??= { winner: enemy.id, how: 'destruction' };
    }
    for (const p of world.players) if (stepLockdown(world, p)) this.result ??= { winner: p.id, how: 'lockdown' };
  }
}

/** Refuses fractions and places outside the map. Over a network anything can arrive. */
function sensible(order: Order, side: number): boolean {
  for (const [name, value] of Object.entries(order)) {
    if (name === 'units' ? !(value as unknown[]).every(Number.isSafeInteger) : typeof value === 'number' && !Number.isSafeInteger(value)) return false;
  }
  return !('x' in order) || (order.x >= 0 && order.y >= 0 && order.x < side && order.y < side);
}
