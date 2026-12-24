// Whole-number maths. Never write a bare `/` in the simulation.

export const floorDiv = (a: number, b: number): number => Math.floor(a / b);
export const ceilDiv = (a: number, b: number): number => Math.ceil(a / b);
/** Rounds towards zero, so movement is the same in every direction. */
export const truncDiv = (a: number, b: number): number => Math.trunc(a / b);
export const permille = (value: number, share: number): number => floorDiv(value * share, 1000);
export const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));

/** Whole square root, rounded down (Newton's method). */
export function isqrt(n: number): number {
  if (n < 2) return n;
  // Both starts are above the root, from where the steps only ever go down.
  let x = n > 1_000_000 ? floorDiv(n, 1024) + 1024 : floorDiv(n, 2) + 1;
  let next = floorDiv(x + floorDiv(n, x), 2);
  while (next < x) {
    x = next;
    next = floorDiv(x + floorDiv(n, x), 2);
  }
  return x;
}

export const distance = (ax: number, ay: number, bx: number, by: number): number =>
  isqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));

/** Seeded generator (mulberry32). Its state is part of the match state. */
export function nextRandom(holder: { rng: number }, below: number): number {
  holder.rng = (holder.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(holder.rng ^ (holder.rng >>> 15), 1 | holder.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) % below;
}

/** Mixes any plain value into a running 32-bit fingerprint. */
export function mixHash(h: number, value: unknown): number {
  if (typeof value === 'number') return Math.imul(Math.imul(h ^ (value | 0), 0x01000193) ^ truncDiv(value, 0x100000000), 0x01000193);
  if (typeof value === 'boolean') return Math.imul(h ^ (value ? 7 : 3), 0x01000193);
  if (typeof value === 'string') {
    for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 0x01000193);
    return h;
  }
  if (value === null || value === undefined) return Math.imul(h ^ 11, 0x01000193);
  if (Array.isArray(value)) {
    for (const item of value) h = mixHash(h, item);
    return Math.imul(h ^ value.length, 0x01000193);
  }
  for (const key in value) h = mixHash(h, (value as Record<string, unknown>)[key]);
  return h;
}
