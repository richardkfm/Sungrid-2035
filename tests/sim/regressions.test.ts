import { expect, test } from 'vitest';
import { rules } from '../../src/data/index.ts';
import { finish } from '../../src/sim/construction.ts';
import { freeSpot, newMatch, own, put, run, seconds } from './helpers.ts';

test('a full army shares its routes instead of working them out again every tick', () => {
  const match = newMatch();
  const { world } = match;
  const armies = ([0, 1] as const).map((player) => Array.from({ length: rules.match.unitLimit }, (_, i) => {
    const at = world.middle(own(match, player, 'headquarters'));
    return world.addUnit('tank', player, at.x + 3000 + (i % 10) * 300, at.y - 3000 + (i >> 3) * 300).id;
  }));
  armies.forEach((units, player) => match.order(player as 0 | 1, { kind: 'move', units, x: 25600, y: 21000 + player * 9000, attack: false }));
  run(match, seconds(5));
  const before = world.paths.built;
  run(match, seconds(20));
  expect(world.paths.built - before).toBeLessThan(400);
});

test('nothing happens any more once the match is over', () => {
  const match = newMatch();
  const { world } = match;
  for (const b of world.buildingsOf(1, (t) => t.production === true)) world.hurtBuilding(b, b.hp, 0);
  match.step();
  expect(match.result).toBeDefined();
  const { tick } = world;
  match.step();
  expect(world.events).toEqual([]);
  expect(world.tick).toBe(tick);
});

test('an empty drone flies home to reload, whatever it was told', () => {
  const match = newMatch();
  put(match, 'dronePad', -10, -6);
  put(match, 'solarField', -10, 1);
  const { world } = match;
  const at = world.middle(own(match, 0, 'headquarters'));
  const drone = world.addUnit('drone', 0, at.x + 4000, at.y - 6000);
  drone.ammo = 0;
  match.order(0, { kind: 'move', units: [drone.id], x: at.x + 9000, y: at.y - 9000, attack: true });
  run(match, seconds(60), () => drone.ammo === rules.units.drone!.ammo);
  expect(drone.ammo).toBe(rules.units.drone!.ammo);
});

test('losing the only hub blacks out what it joined for a while, losing one of two does not', () => {
  const darkAfterLoss = (hubs: number) => {
    const match = newMatch();
    const { world } = match;
    if (hubs === 2) put(match, 'switchyard', 9, -5);
    const barracks = put(match, 'barracks', 3, 8);
    run(match, seconds(5));
    const { grid } = world.players[0];
    expect(grid.powered(barracks.id)).toBe(true);
    world.hurtBuilding(own(match, 0, 'switchyard'), 1e6, 1);
    match.step();
    expect(grid.powered(own(match, 0, 'headquarters').id)).toBe(true);
    return !grid.powered(barracks.id);
  };
  expect(darkAfterLoss(1)).toBe(true);
  expect(darkAfterLoss(2)).toBe(false);
});

test('a turret without a cable shoots slowly and raises no alarm, until a hub takes it in', () => {
  const match = newMatch();
  const { world } = match;
  const { grid } = world.players[0];
  const turret = world.addBuilding('gunTurret', 0, 64, 70);
  turret.hp = 1000;
  finish(world, turret);
  const second = world.addBuilding('gunTurret', 0, 60, 70);
  second.hp = 1000;
  finish(world, second);
  const at = world.middle(turret);
  const enemy = world.addUnit('rifle', 1, at.x + 1500, at.y);
  const alerts = new Set<string>();
  const watch = (ticks: number) => {
    for (let i = 0; i < ticks; i++) {
      match.step();
      for (const e of world.events) if (e.kind === 'alert' && e.player === 0) alerts.add(e.alert);
    }
  };
  watch(seconds(20));
  expect(world.units.has(enemy.id)).toBe(false);
  expect(grid.powered(turret.id)).toBe(false);
  expect(grid.islands.some((i) => i.members.includes(turret.id) || i.members.includes(second.id))).toBe(false);

  const hub = world.addBuilding('switchyard', 0, 70, 70);
  hub.hp = 1000;
  finish(world, hub);
  const plant = world.addBuilding('solarField', 0, 70, 76);
  plant.hp = 700;
  finish(world, plant);
  watch(seconds(20));
  expect([turret, second].map((b) => grid.powered(b.id))).toEqual([true, true]);
  expect(alerts).not.toContain('blackout');
  expect(alerts).not.toContain('shortage');
});

test('a turret shoots at full speed with power, and at two fifths of it without', () => {
  const shots = (powered: boolean): number => {
    const match = newMatch();
    const { world } = match;
    const turret = put(match, 'gunTurret', 2, 8);
    run(match, seconds(10));
    expect(world.players[0].grid.powered(turret.id)).toBe(true);
    if (!powered) world.players[0].grid.node(turret.id)!.hacked = 10_000;
    const at = world.middle(turret);
    const target = world.addUnit('tank', 1, at.x + 1500, at.y);
    let fired = 0;
    for (let i = 0; i < 400; i++) {
      // It neither moves nor dies.
      Object.assign(target, { hp: 1150, x: at.x + 1500, y: at.y, cooldown: 99 });
      match.step();
      fired += world.events.filter((e) => e.kind === 'shot' && e.by === turret.id).length;
    }
    return fired;
  };
  const [full, slow] = [shots(true), shots(false)];
  expect(full).toBeGreaterThan(50);
  expect(slow / full).toBeGreaterThan(0.35);
  expect(slow / full).toBeLessThan(0.45);
});

test('an unseen enemy building in the way is reported, and costs nothing', () => {
  const match = newMatch();
  const { world } = match;
  const spot = freeSpot(match, 'barracks');
  world.addBuilding('gunTurret', 1, spot.x, spot.y);
  const before = world.credits(0);
  match.order(0, { kind: 'build', type: 'barracks', ...spot });
  expect(world.credits(0)).toBe(before);
  expect(world.events).toContainEqual(expect.objectContaining({ kind: 'alert', alert: 'blocked' }));
});

test('the fingerprint covers what each side has explored', () => {
  const match = newMatch();
  const before = match.hash();
  match.world.players[0].explored[5] = 1;
  expect(match.hash()).not.toBe(before);
});

test('orders with fractions, places outside the map or unseen targets change nothing', () => {
  const match = newMatch();
  const units = [...match.world.units.values()].filter((u) => u.owner === 0).map((u) => u.id);
  const before = match.hash();
  match.order(0, { kind: 'move', units, x: 100.5, y: 100, attack: false });
  match.order(0, { kind: 'move', units, x: Number.NaN, y: 100, attack: false });
  match.order(0, { kind: 'move', units, x: -5, y: 100, attack: false });
  match.order(0, { kind: 'attack', units, target: own(match, 1, 'headquarters').id });
  expect(match.hash()).toBe(before);
});

test('a scrap pile runs out, and only the player who lives on it is warned before', () => {
  const match = newMatch();
  const { world } = match;
  const yard = world.middle(own(match, 0, 'salvageYard'));
  const pile = [...world.scrap.values()].sort((a, b) => Math.hypot(a.x - yard.x, a.y - yard.y) - Math.hypot(b.x - yard.x, b.y - yard.y))[0]!;
  pile.amount = Math.floor((pile.full * rules.match.scrapLowPermille) / 1000) + 50;
  const warned: number[] = [];
  let leftAtWarning = 0;
  run(match, seconds(60), () => {
    for (const e of world.events) {
      if (e.kind !== 'alert' || e.alert !== 'scrapLow') continue;
      warned.push(e.player);
      leftAtWarning = pile.amount;
    }
    return warned.length > 0;
  });
  expect(warned).toEqual([0]);
  expect(leftAtWarning).toBeGreaterThan(0);
  pile.amount = 30;
  run(match, seconds(60), () => !world.scrap.has(pile.id));
  expect(world.scrap.has(pile.id)).toBe(false);
});

test('a hauler sent to a wreck fills up with more than a pile gives, and then clears the next one', () => {
  const match = newMatch();
  const { world } = match;
  const hauler = [...world.units.values()].find((u) => u.owner === 0 && u.type === 'hauler')!;
  const { cargo } = rules.units.hauler!;
  const { wreckLoad } = rules.match;
  world.scrap.clear();
  world.addScrap(hauler.x + 1500, hauler.y, cargo! * wreckLoad - 100, true);
  world.addScrap(hauler.x + 1500, hauler.y + 1000, 1000, true);
  const [first, second] = [...world.scrap.keys()] as [number, number];
  match.order(0, { kind: 'harvest', units: [hauler.id], scrap: first });
  run(match, seconds(60), () => !world.scrap.has(first));
  expect(world.scrap.has(first)).toBe(false);
  expect(hauler.cargo).toBeGreaterThan(cargo!);
  run(match, seconds(5));
  expect(hauler.target).toBe(second);
  run(match, seconds(60), () => world.players[0].stats.earned > cargo!);
  expect(world.players[0].stats.earned).toBeGreaterThan(cargo!);
  expect(world.players[0].stats.salvaged).toBeGreaterThan(cargo!);
});

test('vehicles and buildings leave their own share of the price as a wreck', () => {
  const { world } = newMatch();
  const left = (hurt: () => void): number => {
    world.scrap.clear();
    hurt();
    return [...world.scrap.values()].reduce((sum, s) => sum + s.amount, 0);
  };
  const tank = world.addUnit('tank', 1, 20_000, 20_000);
  const works = world.buildingsOf(1, (_, b) => b.type === 'vehicleWorks')[0] ?? world.buildingsOf(1)[0]!;
  expect(left(() => world.hurtUnit(tank, 1e6, 0))).toBe((rules.units.tank!.credits * rules.match.unitWreckPermille) / 1000);
  expect(left(() => world.hurtBuilding(works, 1e6, 0))).toBe((world.buildingType(works).credits * rules.match.buildingWreckPermille) / 1000);
});
