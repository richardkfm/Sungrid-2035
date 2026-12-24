import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

/** Two players can only play each other when these files are the same on both sides. */
function rulesFingerprint(): string {
  const hash = createHash('sha256');
  for (const dir of ['data', 'src/sim', 'src/data', 'src/net']) {
    const files = readdirSync(new URL(`./${dir}/`, import.meta.url), { recursive: true, encoding: 'utf8' }).filter((f) => /\.(ts|json)$/.test(f));
    for (const file of files.map((f) => f.replaceAll('\\', '/')).sort()) hash.update(file).update(readFileSync(new URL(`./${dir}/${file}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n'));
  }
  return hash.digest('hex').slice(0, 12);
}

export default defineConfig({
  base: './',
  define: { __RULES__: JSON.stringify(rulesFingerprint()) },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000 },
});
