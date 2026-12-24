// Whole-number division with a stated rounding direction. Never write a bare `/` in the simulation.

export const floorDiv = (a: number, b: number): number => Math.floor(a / b);
export const ceilDiv = (a: number, b: number): number => Math.ceil(a / b);
export const permille = (value: number, share: number): number => floorDiv(value * share, 1000);
export const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));
