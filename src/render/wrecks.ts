// What happens to a vehicle that is destroyed: the hull jumps and burns, its turret flies off, and a drone falls out of the sky.
import type { Crowd, Info } from './crowd.ts';
import type { Effects } from './effects.ts';
import { spread } from './effects.ts';

/** A destroyed vehicle as it was in its last moment. */
export interface Hulk {
  type: string;
  team: number;
  x: number;
  y: number;
  z: number;
  /** Metres per second. */
  speedX: number;
  speedZ: number;
  turn: number;
  /** The upper part, if there is one: its height, and whether it is thrown off. */
  top: { name: string; high: number; ahead: number; turn: number; flies: boolean } | undefined;
  /** Metres above the ground, for a drone. */
  high: number;
  seed: number;
  at: number;
}

export interface Place { x: number; y: number; z: number; pitch: number; roll: number; turn: number }

/** The hull stands for this long. Then its wreck, which can be salvaged, takes its place. */
export const HULK_MS = 2600;
const SINK_MS = 700;
const BURNS_MS = 11000;
const GRAVITY = 20;

/** The hull is thrown up, comes down hard, rocks and slides to a halt. */
export function hullAt(h: Hulk, ageMs: number): Place {
  const t = ageMs / 1000;
  const slid = (1 - Math.exp(-3.2 * t)) / 3.2;
  const jump = Math.min(1, t / 0.5);
  const rock = t > 0.5 ? Math.sin((t - 0.5) * 17) * Math.exp(-(t - 0.5) * 5) : 0;
  const way = h.seed % 2 < 1 ? 1 : -1;
  return {
    x: h.x + h.speedX * slid, z: h.z + h.speedZ * slid, y: 3.6 * jump * (1 - jump) - 3 * Math.max(0, (ageMs - HULK_MS + SINK_MS) / SINK_MS),
    pitch: 0.24 * Math.sin(Math.PI * jump) * way + 0.05 * rock, roll: way * (0.1 * jump + 0.07 * rock), turn: h.turn + 0.25 * way * jump,
  };
}

/** The turret spins through the air and stays where it lands, tilted. */
export function turretAt(h: Hulk, ageMs: number): Place {
  const up = 11 + (h.seed % 1) * 4;
  const from = h.top!.high;
  const lands = (up + Math.sqrt(up * up + 2 * GRAVITY * from)) / GRAVITY;
  const t = Math.min(ageMs / 1000, lands);
  const away = h.seed * 2.4;
  const sunk = Math.max(0, (ageMs - HULK_MS + SINK_MS) / SINK_MS);
  return {
    x: h.x + (h.speedX * 0.5 + Math.sin(away) * 3.4) * t, z: h.z + (h.speedZ * 0.5 + Math.cos(away) * 3.4) * t, y: from + up * t - (GRAVITY / 2) * t * t - 2 * sunk,
    // Whole turns, so that it comes down almost flat.
    pitch: (t / lands) * (Math.PI * 2 + 0.22), roll: 0.25 * Math.sin((t / lands) * Math.PI) + 0.12 * (t / lands), turn: h.top!.turn + 2.2 * t,
  };
}

/** Seconds until a drone hits the ground. */
export const fallTime = (high: number): number => Math.sqrt((2 * high) / 13);

/** It tips over its nose, spins and comes down. */
export function droneAt(h: Hulk, ageMs: number): Place {
  const t = ageMs / 1000;
  return { x: h.x + h.speedX * t * 0.8, z: h.z + h.speedZ * t * 0.8, y: h.high - 6.5 * t * t, pitch: 0.55 * Math.min(1, t * 1.4), roll: 1.3 * Math.sin(t * 2.2 + h.seed), turn: h.turn + 3.4 * t * t };
}

export class Wrecks {
  private readonly hulks: Hulk[] = [];
  private readonly fires: { x: number; y: number; z: number; size: number; at: number; lasts: number }[] = [];
  private readonly heightAt: (x: number, z: number) => number;

  constructor(heightAt: (x: number, z: number) => number) {
    this.heightAt = heightAt;
  }

  add(h: Hulk): void {
    if (this.hulks.length > 30) this.hulks.shift();
    this.hulks.push(h);
    if (h.high === 0) {
      const end = hullAt(h, HULK_MS);
      this.burn(end.x, end.z, 2.2, h.at + 300, BURNS_MS);
    }
  }

  /** Something that keeps burning, less and less. */
  burn(x: number, z: number, size: number, at: number, lasts = BURNS_MS): void {
    if (this.fires.length > 40) this.fires.shift();
    this.fires.push({ x, y: this.heightAt(x, z), z, size, at, lasts });
  }

  /** The hull that still stands where a wreck lies. The wreck waits until it is gone. */
  near(x: number, z: number): Hulk | undefined {
    return this.hulks.find((h) => h.high === 0 && Math.hypot(h.x - x, h.z - z) < 3);
  }

  clear(): void {
    this.hulks.length = this.fires.length = 0;
  }

  draw(crowd: Crowd, effects: Effects, now: number, seconds: number): void {
    for (let i = this.hulks.length - 1; i >= 0; i--) {
      const h = this.hulks[i]!;
      const age = now - h.at;
      const info: Info = [h.team, 0, 1, 1000];
      if (h.high > 0) {
        const p = droneAt(h, age);
        const ground = this.heightAt(p.x, p.z);
        crowd.add(h.type, p.x, ground + Math.max(0, p.y), p.z, p.turn, info, 1, p.pitch, p.roll);
        if (crowd.inView(p.x, ground + p.y, p.z, 10)) {
          if (Math.random() < seconds * 30) effects.smoke(p.x, ground + p.y, p.z, 1.5, 0.05, 1.8);
          if (Math.random() < seconds * 30) effects.flame(p.x, ground + p.y, p.z, 1.6);
        }
        if (p.y > 0.3) continue;
        effects.boom(p.x, ground, p.z, 2.6);
        effects.debris(p.x, ground + 0.5, p.z, 2);
        this.burn(p.x, p.z, 1.3, now, 6000);
        this.hulks.splice(i, 1);
        continue;
      }
      if (age > HULK_MS) {
        this.hulks.splice(i, 1);
        continue;
      }
      const p = hullAt(h, age);
      crowd.add(h.type, p.x, this.heightAt(p.x, p.z) + p.y, p.z, p.turn, info, 1, p.pitch, p.roll);
      const { top } = h;
      if (!top) continue;
      if (top.flies) {
        const t = turretAt(h, age);
        crowd.add(top.name, t.x, this.heightAt(t.x, t.z) + t.y, t.z, t.turn, info, 1, t.pitch, t.roll);
        if (t.y > 1 && Math.random() < seconds * 25) effects.smoke(t.x, this.heightAt(t.x, t.z) + t.y, t.z, 0.8, 0.06, 1.1);
      } else crowd.add(top.name, p.x + Math.sin(p.turn) * top.ahead, this.heightAt(p.x, p.z) + p.y + top.high, p.z + Math.cos(p.turn) * top.ahead, p.turn, info, 1, p.pitch, p.roll);
    }
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i]!;
      const left = 1 - (now - f.at) / f.lasts;
      if (left <= 0) this.fires.splice(i, 1);
      else if (left <= 1 && crowd.inView(f.x, f.y, f.z, 14)) {
        if (Math.random() < seconds * 16 * left) effects.flame(f.x + spread(f.size * 0.6), f.y + 0.7, f.z + spread(f.size * 0.6), f.size * (0.35 + 0.5 * left));
        if (Math.random() < seconds * (1.5 + 3 * left)) effects.smoke(f.x + spread(f.size * 0.4), f.y + 1.5, f.z + spread(f.size * 0.4), f.size * 0.9, 0.05 + 0.1 * (1 - left), 3);
      }
    }
  }
}
