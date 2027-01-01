import { expect, test } from 'vitest';
import { cleanName, readMessage, readOrder } from '../../src/net/wire.ts';

const packet = (orders: unknown[]) => JSON.stringify({ kind: 'packet', match: 1, packet: { tick: 4, at: 2, have: 3, held: 10, orders } });

test('real orders pass unchanged', () => {
  for (const order of [
    { kind: 'move', units: [4, 5], x: 100, y: 200, attack: true }, { kind: 'build', type: 'solarField', x: 30, y: 40 },
    { kind: 'train', building: 3, unit: 'rifle' }, { kind: 'priority', defenceFirst: false }, { kind: 'market', sellFirst: true }, { kind: 'programme', grid: true }, { kind: 'hack', target: 9 }, { kind: 'surrender' },
  ]) expect(readOrder(order)).toEqual(order);
});

test('anything that could upset the simulation is refused', () => {
  for (const order of [
    null, 'move', { kind: 'cheat' }, { kind: 'toString' }, { kind: 'move', units: 5, x: 1, y: 1, attack: true }, { kind: 'move', units: [1.5], x: 1, y: 1, attack: true },
    { kind: 'move', units: [1], x: null, y: 1, attack: true }, { kind: 'move', units: [1], x: 1, y: 1 }, { kind: 'build', type: 'constructor', x: 1, y: 1 },
    { kind: 'train', building: 1, unit: '__proto__' }, { kind: 'stop', units: Array(101).fill(1) }, { kind: 'market', sellFirst: 1 }, { kind: 'programme', grid: 0 }, { kind: 'hack', target: -1 },
  ]) {
    expect(readOrder(order)).toBeUndefined();
    expect(readMessage(packet([order]))).toBeUndefined();
  }
  expect(readMessage(packet(Array(21).fill({ kind: 'surrender' })))).toBeUndefined();
  for (const text of ['', '[]', '{"kind":"start","match":1,"seed":-1,"guest":0,"factions":["assembly","consortium"],"speed":1}', '{"kind":"start","match":1,"seed":1,"guest":2,"factions":["assembly","consortium"],"speed":1}',
    '{"kind":"start","match":1,"seed":1,"guest":0,"factions":["assembly","constructor"],"speed":1}', '{"kind":"start","match":1,"seed":1,"guest":0,"factions":["assembly"],"speed":1}', '{"kind":"ready","ready":true,"faction":"toString"}', 'x'.repeat(70_000), new ArrayBuffer(8)]) expect(readMessage(text)).toBeUndefined();
});

test('a start with two factions passes', () => {
  const start = { kind: 'start', match: 1, seed: 1, guest: 0, factions: ['assembly', 'consortium'], speed: 1, options: { map: 'netherlands', speed: 'fast', credits: 6000, lockdown: false, nights: true } };
  expect(readMessage(JSON.stringify(start))).toEqual(start);
  for (const wrong of [undefined, { ...start.options, credits: 999_999 }, { ...start.options, speed: 'toString' }, { ...start.options, lockdown: 1 }, { ...start.options, map: 'toString' }, { ...start.options, nights: undefined }]) expect(readMessage(JSON.stringify({ ...start, options: wrong }))).toBeUndefined();
});

test('extra fields are dropped', () => {
  expect(readOrder({ kind: 'sell', building: 2, x: 0.5 })).toEqual({ kind: 'sell', building: 2 });
});

test('names are short, single-line and never empty', () => {
  expect(cleanName('  Anna\n\tB\u202e ')).toBe('Anna B');
  expect(cleanName(' ')).toBe('Player');
  expect(cleanName('x'.repeat(90))).toHaveLength(20);
});
