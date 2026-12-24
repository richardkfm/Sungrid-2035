import { readdirSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { expect, test } from 'vitest';

const simDir = resolve(import.meta.dirname, '../../src/sim');
const files = readdirSync(simDir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'));
const sources = files.map((name) => ({ name, code: readFileSync(resolve(simDir, name), 'utf8') }));

test('the simulation imports nothing from outside its own folder', () => {
  const outside = sources.flatMap(({ name, code }) =>
    [...code.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)]
      .map((m) => m[1]!)
      .filter((path) => !path.startsWith('.') || relative(simDir, resolve(simDir, dirname(name), path)).startsWith('..'))
      .map((path) => `${name} imports ${path}`),
  );
  expect(files.length).toBeGreaterThan(0);
  expect(outside).toEqual([]);
});

test('the simulation uses nothing that can differ between two computers', () => {
  const banned = /\bMath\.(?!(?:abs|ceil|floor|imul|max|min|sign|trunc)\b)\w+|\bDate\b|\bperformance\b|\bIntl\b|\blocaleCompare\b|\bsetTimeout\b|\b\d+\.\d+\b/g;
  const found = sources.flatMap(({ name, code }) => {
    const withoutComments = code.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    return [...withoutComments.matchAll(banned)].map((m) => `${name}: ${m[0]}`);
  });
  expect(found).toEqual([]);
});
