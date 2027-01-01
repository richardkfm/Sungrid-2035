import { expect, test } from 'vitest';
import { Computer } from '../../src/ai/computer.ts';
import { italy, levels, rules } from '../../src/data/index.ts';
import { finish } from '../../src/sim/construction.ts';
import { Match } from '../../src/sim/match.ts';
import type { Order } from '../../src/sim/types.ts';

/** Lets the second player think while everything it must not know about is gone from the world. */
function thinkBlind(computer: Computer, { world }: Match): Order[] {
  const units = [...world.units];
  const buildings = [...world.buildings];
  const credits = world.players[0].milliCredits;
  for (const [id, u] of units) if (u.owner === 0 && !world.seesUnit(1, u)) world.units.delete(id);
  for (const [id, b] of buildings) if (b.owner === 0 && !world.players[1].known.has(id)) world.buildings.delete(id);
  world.players[0].milliCredits = 0;
  const orders = computer.think(world);
  world.units.clear();
  world.buildings.clear();
  for (const [id, u] of units) world.units.set(id, u);
  for (const [id, b] of buildings) world.buildings.set(id, b);
  world.players[0].milliCredits = credits;
  return orders;
}

test.each(['consortium', 'assembly'] as const)('the computer decides the same whatever happens out of its sight (%s)', (faction) => {
  const orders = [false, true].map((blind) => {
    const match = new Match(rules, italy, 5, ['consortium', faction]);
    const computer = new Computer(1, levels.hard, 99, faction);
    const out: string[] = [];
    for (let i = 0; i < 4000; i++) {
      for (const order of blind ? thinkBlind(computer, match) : computer.think(match.world)) {
        out.push(JSON.stringify(order));
        match.order(1, order);
      }
      match.step();
    }
    return out;
  });
  expect(orders[0]!.length).toBeGreaterThan(10);
  expect(orders[1]).toEqual(orders[0]);
});

test.each(['consortium', 'assembly'] as const)('every level builds a working base and an army (%s)', (faction) => {
  for (const level of Object.values(levels)) {
    const match = new Match(rules, italy, 2, ['consortium', faction]);
    const { world } = match;
    const computer = new Computer(1, level, 3, faction);
    for (let i = 0; i < 4200; i++) {
      for (const order of computer.think(world)) match.order(1, order);
      match.step();
    }
    expect(world.owns(1, 'vehicleWorks')).toBe(true);
    expect([...world.units.values()].filter((u) => u.owner === 1 && rules.units[u.type]!.weapon).length).toBeGreaterThan(5);
    expect(world.players[1].grid.islands.filter((i) => i.dark)).toEqual([]);
  }
});

test('a computer that wants to win by energy reaches a Grid Lockdown if nobody stops it, and leaves the enemy alone', () => {
  const match = new Match(rules, italy, 4);
  const computer = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((seed) => new Computer(1, levels.hard, seed, 'consortium')).find((c) => c.peaceful)!;
  for (let i = 0; i < 12_000 && !match.result; i++) {
    for (const order of computer.think(match.world)) match.order(1, order);
    match.step();
  }
  expect(match.result).toEqual({ winner: 1, how: 'lockdown' });
  expect(match.world.players[0].stats.lost).toBe(0);
});

test('a computer with surplus power builds a Grid Link and sells', () => {
  const match = new Match(rules, italy, 4);
  const { world } = match;
  const computer = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((seed) => new Computer(1, levels.normal, seed, 'consortium')).find((c) => !c.peaceful && !c.usesFossil)!;
  for (let i = 0; i < 7500 && world.players[1].stats.milliSold === 0; i++) {
    for (const order of computer.think(world)) match.order(1, order);
    match.step();
  }
  expect(world.owns(1, 'gridLink')).toBe(true);
  expect(world.players[1].stats.milliSold).toBeGreaterThan(0);
});

test('a computer sends a few vehicles against a Grid Link it has seen, unless turrets guard it', () => {
  const raided = (turrets: number): boolean => {
    const match = new Match(rules, italy, 4);
    const { world } = match;
    const computer = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((seed) => new Computer(1, levels.normal, seed, 'consortium')).find((c) => !c.peaceful)!;
    const point = italy.connections[0]!;
    const put = (type: string, x: number, y: number) => {
      const b = world.addBuilding(type, 0, x, y);
      b.hp = rules.buildings[type]!.hp;
      finish(world, b);
      return b;
    };
    const link = put('gridLink', point.x - 2, point.y - 2);
    for (let i = 0; i < turrets; i++) put('gunTurret', point.x - 6 + i * 5, point.y + 6);
    const at = world.middle(link);
    world.addUnit('buggy', 1, at.x + 1500, at.y - 1500);
    const hq = world.middle(world.buildingsOf(1, (_, b) => b.type === 'headquarters')[0]!);
    for (let i = 0; i < 5; i++) world.addUnit('tank', 1, hq.x + 2500, hq.y - 2000 + i * 900);
    for (let i = 0; i < 1500 && world.buildings.has(link.id); i++) {
      for (const order of computer.think(world)) if (order.kind !== 'build' && order.kind !== 'train') match.order(1, order);
      match.step();
    }
    return !world.buildings.has(link.id);
  };
  expect(raided(0)).toBe(true);
  expect(raided(3)).toBe(false);
});

test('a computer sends haulers to wrecks it sees, unless an enemy stands there', () => {
  const sent = (guarded: boolean): boolean => {
    const match = new Match(rules, italy, 2);
    const { world } = match;
    const hauler = [...world.units.values()].find((u) => u.owner === 1 && u.type === 'hauler')!;
    world.addUnit('hauler', 1, hauler.x, hauler.y);
    match.step();
    world.addScrap(hauler.x, hauler.y + 1500, 900, true);
    const wreck = [...world.scrap.values()].find((s) => s.wreck)!.id;
    if (guarded) world.addUnit('tank', 0, hauler.x, hauler.y + 2000);
    const computer = new Computer(1, levels.hard, 3, 'consortium');
    for (let i = 0; i < 30; i++) {
      for (const order of computer.think(world)) if (order.kind === 'harvest' && order.scrap === wreck) return true;
      match.step();
    }
    return false;
  };
  expect([sent(false), sent(true)]).toEqual([true, false]);
});

test('both factions build a Data Centre and send swarms and cyber attacks, but not on Easy', { timeout: 60_000 }, () => {
  const factions = ['consortium', 'assembly'] as const;
  // Two matches, because power for the night comes first and can leave too little time for the rest in one of them.
  const advanced = (level: keyof typeof levels, ticks: number) => {
    const wanted: Set<string>[] = [new Set(), new Set()];
    for (const seed of [10, 11]) {
      const match = new Match(rules, italy, seed, [...factions]);
      const computers = [new Computer(0, levels[level], seed * 7, factions[0]), new Computer(1, levels[level], seed * 13, factions[1])];
      while (!match.result && match.world.tick < ticks) {
        for (const c of computers) {
          for (const order of c.think(match.world)) {
            match.order(c.player, order);
            if (order.kind === 'train') wanted[c.player]!.add(order.unit);
            if (order.kind === 'build') wanted[c.player]!.add(order.type);
            if (order.kind === 'hack') wanted[c.player]!.add(order.kind);
          }
        }
        match.step();
      }
    }
    return wanted.map((all) => ['dataCentre', 'swarmHangar', 'swarm', 'swarmTruck', 'batteryTruck', 'hack'].filter((type) => all.has(type)));
  };
  expect(advanced('normal', 12_000)).toEqual([['dataCentre', 'swarmHangar', 'swarm', 'hack'], ['dataCentre', 'swarmTruck', 'batteryTruck', 'hack']]);
  expect(advanced('easy', 8000)).toEqual([[], []]);
});
