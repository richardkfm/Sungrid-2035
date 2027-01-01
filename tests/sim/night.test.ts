import { describe, expect, it, test } from 'vitest';
import { rulesFor, USUAL } from '../../src/data/options.ts';
import { italy, rules } from '../../src/data/index.ts';
import { Match } from '../../src/sim/match.ts';
import { daylightPermille, nextTwilight, priceMilli, windPermille } from '../../src/sim/surroundings.ts';
import type { PlayerId } from '../../src/sim/types.ts';
import { viewFor } from '../../src/sim/view.ts';

const { night, weather, market } = rules.match;
const DUSK = night.dayTicks;
const DARK = DUSK + night.twilightTicks;
const DAWN = DARK + night.nightTicks;
const WHOLE = DAWN + night.twilightTicks;

/** A match in the middle of the night, with nothing on the map but the two Headquarters. */
function midnight(nights = true): Match {
  const match = new Match(rulesFor({ ...USUAL, nights }), italy, 3);
  match.world.units.clear();
  match.world.tick = DARK + 100;
  return match;
}

function step(match: Match, ticks: number): void {
  for (let i = 0; i < ticks; i++) match.step();
}

describe('the clock', () => {
  it('starts with a full day, then fades to night and back, again and again', () => {
    const light = (tick: number) => daylightPermille(rules.match, tick);
    for (const start of [0, WHOLE, WHOLE * 5]) {
      expect([0, DUSK, DUSK + night.twilightTicks / 2, DARK, DAWN, DAWN + night.twilightTicks / 2, WHOLE - 1].map((t) => light(start + t))).toEqual([1000, 1000, 500, 0, 0, 500, 996]);
    }
    for (let t = 1; t <= WHOLE; t++) expect(Math.abs(light(t) - light(t - 1))).toBeLessThanOrEqual(4);
  });

  it('tells when the next dusk or day comes', () => {
    expect(nextTwilight(rules.match, DUSK - 10)).toEqual({ kind: 'dusk', ticksLeft: 10 });
    expect(nextTwilight(rules.match, DARK)).toEqual({ kind: 'day', ticksLeft: WHOLE - DARK });
  });

  it('stands still when the players turned nights off', () => {
    const off = rulesFor({ ...USUAL, nights: false }).match;
    expect(daylightPermille(off, DARK + 10)).toBe(1000);
    expect(nextTwilight(off, DARK)).toBeUndefined();
    const match = midnight(false);
    step(match, 2);
    expect(viewFor(match.world, 0, [], undefined)).toMatchObject({ daylightPermille: 1000, twilight: undefined });
  });

  it('warns both players before dusk, and tells them when the sun comes up', () => {
    const match = midnight();
    const heard: string[] = [];
    for (const [tick, news] of [[DUSK - night.warningTicks, 'nightComing'], [DAWN, 'dayComing']] as const) {
      match.world.tick = tick - 3;
      heard.length = 0;
      for (let i = 0; i < 6; i++) {
        match.step();
        for (const e of match.world.events) if (e.kind === 'alert') heard.push(`${e.player} ${e.alert}`);
      }
      expect(heard).toEqual([`0 ${news}`, `1 ${news}`]);
    }
  });
});

test('at night Solar Fields give nothing, the wind goes on, and power costs as much as under clouds', () => {
  const match = midnight();
  const { world } = match;
  step(match, 1);
  const field = world.buildingsOf(0, (t) => t.solarKw !== undefined)[0]!;
  expect(world.players[0].grid.outputKw(world.players[0].grid.node(field.id)!)).toBe(0);
  const view = viewFor(world, 0, [], undefined);
  expect(view.sunlightPermille).toBe(0);
  expect(windPermille(rules.match, view.weather.sunPermille)).toBe(weather.clearWindPermille);
  expect(priceMilli(rules.match, 0, 0)).toBe(market.cloudCredits * 1000);
});

describe('sight in the dark', () => {
  const at = { x: 20000, y: 20000 };
  /** Whether a unit of `type` is seen by a scout that far away, after standing there or while driving. */
  function seen(type: string, gapCm: number, driving: boolean, nights = true): boolean {
    const match = midnight(nights);
    const { world } = match;
    world.addUnit('buggy', 0, at.x, at.y);
    const enemy = world.addUnit(type, 1, at.x + gapCm, at.y);
    // Nobody shoots, and nobody moves on their own.
    for (const u of world.units.values()) u.cooldown = 1000;
    step(match, 4);
    if (driving) enemy.lights = night.lightsTicks;
    return world.seesUnit(0, enemy);
  }
  const day = rules.units.buggy!.sightCm;
  const between = Math.floor((day * (1000 + night.sightPermille)) / 2000);

  it('reaches less far than by day, in a match with nights', () => {
    expect(seen('rifle', between, false, false)).toBe(true);
    expect(seen('rifle', between, false)).toBe(false);
    expect(seen('rifle', Math.floor((day * night.sightPermille) / 1000) - 800, false)).toBe(true);
  });

  it('finds a driving vehicle by its headlights as far as by day, and a parked one no farther than anything else', () => {
    expect(seen('raider', between, true)).toBe(true);
    expect(seen('raider', between, false)).toBe(false);
    expect(seen('raider', day + 800, true)).toBe(false);
  });

  it('leaves the cells behind the headlights dark, for the player and for the map', () => {
    const match = midnight();
    const { world } = match;
    world.addUnit('buggy', 0, at.x, at.y);
    const enemy = world.addUnit('hauler', 1, at.x + between, at.y);
    step(match, 4);
    enemy.lights = night.lightsTicks;
    const view = viewFor(world, 0, [], undefined);
    expect(view.units.find((u) => u.id === enemy.id)?.lights).toBe(true);
    expect(view.sight[world.map.cellOf(enemy.x, enemy.y)]).not.toBe(2);
  });

  it('switches headlights on with the first metre, and off soon after the last', () => {
    const match = midnight();
    const { world } = match;
    const [car, squad, drone] = ['tank', 'rifle', 'drone'].map((type, i) => world.addUnit(type, 0, at.x, at.y + i * 1200)) as [ReturnType<typeof world.addUnit>, ReturnType<typeof world.addUnit>, ReturnType<typeof world.addUnit>];
    match.order(0, { kind: 'move', units: [car.id, squad.id, drone.id], x: at.x + 2000, y: at.y, attack: false });
    step(match, 2);
    expect([car.lights > 0, squad.lights, drone.lights]).toEqual([true, 0, 0]);
    for (let i = 0; i < 300 && car.task !== 'idle'; i++) match.step();
    step(match, night.lightsTicks + 1);
    expect(car.lights).toBe(0);
  });

  it('does not bother a Sensor Mast with power', () => {
    const reach = (powered: boolean, player: PlayerId = 0) => {
      const match = midnight();
      const { world } = match;
      const mast = world.addBuilding('sensorMast', player, 50, 50);
      Object.assign(mast, { done: true });
      world.players[player].grid.powered = () => powered;
      step(match, 3);
      const { x, y } = world.middle(mast);
      return world.sees(player, x + rules.buildings.sensorMast!.sensorCm! - 800, y);
    };
    expect([reach(true), reach(false)]).toEqual([true, false]);
  });
});
