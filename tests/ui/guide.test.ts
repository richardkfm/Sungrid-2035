import { describe, expect, it } from 'vitest';
import { rules } from '../../src/data/index.ts';
import { Guide, type Situation } from '../../src/ui/guide.ts';

const some = (type: string, count: number, hp = rules.buildings[type]!.hp) => Array.from({ length: count }, () => ({ type, hp, done: true, repairing: false, queue: [] as string[] }));
const now = (buildings: Situation['buildings'], haulers = 4, more: Partial<Situation> = {}): Situation =>
  ({ faction: 'consortium', buildings, units: Array.from({ length: haulers }, () => ({ type: 'hauler' })), lockdown: true, nights: false, touch: false, ...more });
const base = [...some('headquarters', 1), ...some('solarField', 6), ...some('barracks', 1), ...some('switchyard', 2)];

describe('the guide', () => {
  it('starts with solar power and ends with the Grid Lockdown', () => {
    const open = new Guide().open(now([...some('headquarters', 1), ...some('solarField', 1), ...some('switchyard', 1)], 2));
    expect(open[0]).toBe('Build a second Solar Field');
    expect(open.at(-1)).toBe('To win, fill your Battery Halls and hold the charge for 150 seconds');
  });

  it('never suggests an attack, with either faction and either way to win', () => {
    for (const faction of ['consortium', 'assembly'] as const) for (const lockdown of [true, false]) {
      expect(new Guide().open(now([], 0, { faction, lockdown })).join()).not.toMatch(/attack|destroy|tank|squad|enemy base/i);
    }
  });

  it('names a loss once, and only what was there before', () => {
    const guide = new Guide();
    expect(guide.open(now([...base, ...some('gunTurret', 7)]))[0]).toBe('Protect your grid with eight Gun Turrets');
    const open = guide.open(now([...base, ...some('gunTurret', 2)]));
    expect(open.filter((text) => text.startsWith('Replace'))).toEqual(['Replace what you lost: Gun Turret, 2 of 6']);
    expect(open).toContain('Protect your grid with eight Gun Turrets');
  });

  it('counts Haulers in training, and does not ask for a lost Grid Link again', () => {
    const guide = new Guide();
    const yard = { ...some('salvageYard', 1)[0]!, queue: ['hauler', 'hauler'] };
    expect(guide.open(now([...base, yard, ...some('gridLink', 1)], 2)).join()).not.toMatch(/Hauler|Grid Link/);
    expect(guide.open(now([...base, yard], 2)).join()).not.toContain('Grid Link');
  });

  it('reminds of damage until the repair runs', () => {
    const hurt = some('batteryHall', 1, 500);
    expect(new Guide().open(now([...base, ...hurt]))[0]).toContain('press K');
    expect(new Guide().open(now([...base, ...hurt], 4, { touch: true }))[0]).toContain('tap one');
    expect(new Guide().open(now([...base, { ...hurt[0]!, repairing: true }]))[0]).not.toContain('Repair');
  });

  it('asks for a battery before the first night, and only where nights fall', () => {
    const early = now([...some('headquarters', 1), ...some('solarField', 2), ...some('barracks', 1), ...some('switchyard', 2), ...some('gunTurret', 3)]);
    expect(new Guide().open({ ...early, nights: true })[0]).toContain('Battery Hall');
    expect(new Guide().open(early)[0]).toBe('Build a third Solar Field');
  });

  it('asks for no Lockdown when it does not win', () => {
    expect(new Guide().open(now(base, 4, { lockdown: false })).join()).not.toMatch(/To win|ten Battery/);
  });
});
