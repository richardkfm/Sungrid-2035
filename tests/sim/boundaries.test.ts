import { readdirSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { expect, test } from 'vitest';

const simDir = resolve(import.meta.dirname, '../../src/sim');
const read = (dir: string) => readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts')).map((name) => ({ name, code: readFileSync(resolve(dir, name), 'utf8') }));
const sources = read(simDir);
// The computer opponent runs on every computer too, so the same limits hold for it.
const ai = read(resolve(simDir, '../ai'));

test('the simulation imports nothing from outside its own folder', () => {
  const outside = sources.flatMap(({ name, code }) =>
    [...code.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)]
      .map((m) => m[1]!)
      .filter((path) => !path.startsWith('.') || relative(simDir, resolve(simDir, dirname(name), path)).startsWith('..'))
      .map((path) => `${name} imports ${path}`),
  );
  expect(sources.length).toBeGreaterThan(0);
  expect(outside).toEqual([]);
});

test('the simulation and the computer opponent use nothing that can differ between two computers', () => {
  const banned = /\bMath\.(?!(?:abs|ceil|floor|imul|max|min|sign|trunc)\b)\w+|\bDate\b|\bperformance\b|\bIntl\b|\blocaleCompare\b|\bsetTimeout\b|\b\d+\.\d+\b/g;
  const found = [...sources, ...ai].flatMap(({ name, code }) => {
    const withoutComments = code.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    return [...withoutComments.matchAll(banned)].map((m) => `${name}: ${m[0]}`);
  });
  expect(found).toEqual([]);
});
