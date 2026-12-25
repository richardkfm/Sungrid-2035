// Life that the simulation knows nothing about: workers at buildings, cranes on building sites, and birds.
import { rules } from '../data/index.ts';
import type { BuildingView, PlayerView } from '../sim/view.ts';
import type { Crowd } from './crowd.ts';
import { spread, type Effects } from './effects.ts';
import { CLOCK, ease, follow, followTurn, type Follower } from './rig.ts';
import { poseOf, stepTo, type Soldier } from './squad.ts';

/** Farther away than this nobody would see a worker. */
const CLOSE = 165;
/** Metres between the edge of a building and the way around it. */
const ASIDE = 1.1;
const STROLL = 2.1;
const CRANE = 18;
const FLOCK = 7;

interface Worker {
  man: Soldier;
  /** Metres along the way around the building: where they are, and where they go. */
  at: number;
  goal: number;
  /** When they walk on. */
  until: number;
  kneels: boolean;
}
interface Site {
  workers: Worker[];
  hp: number;
  /** They take cover until then. */
  scaredUntil: number;
  /** The crane: how far it is up, where it stands, where its arm points, and its clock. */
  up: number;
  corner: [number, number] | undefined;
  arm: Follower;
  aim: number;
  aimUntil: number;
  clock: number;
  doneAt: number;
}
interface Bird { x: number; y: number; z: number; speedX: number; speedY: number; speedZ: number; phase: number; left: number }
interface Spot { x: number; y: number; z: number }

/** The way around a rectangle: a place on it, and the direction to its middle. Goes round for any length. */
export function around(metres: number, halfWidth: number, halfDepth: number): { x: number; z: number; inward: number } {
  const whole = 4 * (halfWidth + halfDepth);
  let s = ((metres % whole) + whole) % whole;
  if (s < 2 * halfWidth) return { x: s - halfWidth, z: halfDepth, inward: Math.PI };
  s -= 2 * halfWidth;
  if (s < 2 * halfDepth) return { x: halfWidth, z: halfDepth - s, inward: -Math.PI / 2 };
  s -= 2 * halfDepth;
  if (s < 2 * halfWidth) return { x: halfWidth - s, z: -halfDepth, inward: 0 };
  return { x: -halfWidth, z: s - 2 * halfWidth - halfDepth, inward: Math.PI / 2 };
}

/** How many people work there. Guns and small machines only get visitors who build or repair them. */
export function crewOf(b: Pick<BuildingView, 'type' | 'done' | 'repairing' | 'remembered'>): number {
  const [w, d] = rules.buildings[b.type]!.size;
  if (b.remembered) return 0;
  if (!b.done) return w * d >= 12 ? 3 : 2;
  if (b.repairing) return 2;
  return w * d < 12 ? 0 : w * d < 25 ? 1 : 2;
}

export class Life {
  private readonly sites = new Map<number, Site>();
  private readonly birds: Bird[] = [];
  private readonly trees: [number, number][];
  private nextFlock = 6;
  private readonly heightAt: (x: number, z: number) => number;
  private readonly placeOf: (b: BuildingView) => Spot;

  constructor(heightAt: (x: number, z: number) => number, placeOf: (b: BuildingView) => Spot, trees: [number, number][]) {
    this.heightAt = heightAt;
    this.placeOf = placeOf;
    this.trees = trees;
  }

  clear(): void {
    this.sites.clear();
    this.birds.length = 0;
  }

  draw(view: PlayerView, crowd: Crowd, effects: Effects, target: { x: number; z: number; distance: number }, now: number, seconds: number): void {
    const there = new Set(view.buildings.map((b) => b.id));
    for (const id of this.sites.keys()) if (!there.has(id)) this.sites.delete(id);
    for (const b of view.buildings) {
      const spot = this.placeOf(b);
      const site = this.siteOf(b, now);
      if (b.hp < site.hp) site.scaredUntil = now + 4500;
      site.hp = b.hp;
      const seen = crowd.inView(spot.x, spot.y, spot.z, 30);
      this.crane(b, site, spot, view, crowd, seen, now, seconds);
      if (seen && target.distance < CLOSE) this.crew(b, site, spot, view, crowd, effects, now, seconds);
    }
    this.fly(crowd, target, seconds);
  }

  /** Birds in the nearest tree take off. */
  startle(x: number, z: number): void {
    if (this.birds.length > 24) return;
    const tree = this.trees.find(([tx, tz]) => Math.hypot(tx - x, tz - z) < 32);
    if (!tree) return;
    const away = Math.atan2(tree[0] - x, tree[1] - z);
    for (let i = 0; i < FLOCK; i++) {
      const turn = away + spread(0.9);
      const speed = 9 + Math.random() * 4;
      this.birds.push({
        x: tree[0] + spread(2), y: this.heightAt(tree[0], tree[1]) + 5 + Math.random() * 3, z: tree[1] + spread(2),
        speedX: Math.sin(turn) * speed, speedY: 5 + Math.random() * 3, speedZ: Math.cos(turn) * speed, phase: Math.random() * 6, left: 9,
      });
    }
  }

  private siteOf(b: BuildingView, now: number): Site {
    let site = this.sites.get(b.id);
    if (!site) {
      site = {
        workers: [], hp: b.hp, scaredUntil: 0, up: 0, corner: undefined, arm: { at: 0, speed: 0 }, aim: 0, aimUntil: 0, clock: Math.random() * CLOCK, doneAt: b.done ? -1e9 : now,
      };
      this.sites.set(b.id, site);
    }
    return site;
  }

  private free(x: number, z: number, own: number, view: PlayerView): boolean {
    return !view.buildings.some((o) => {
      if (o.id === own) return false;
      const [w, d] = rules.buildings[o.type]!.size;
      const at = this.placeOf(o);
      return Math.abs(x - at.x) < w * 2 + 0.3 && Math.abs(z - at.z) < d * 2 + 0.3;
    });
  }

  private crew(b: BuildingView, site: Site, spot: Spot, view: PlayerView, crowd: Crowd, effects: Effects, now: number, seconds: number): void {
    const [w, d] = rules.buildings[b.type]!.size;
    const [halfWidth, halfDepth] = [w * 2 + ASIDE, d * 2 + ASIDE];
    const whole = 4 * (halfWidth + halfDepth);
    const place = (s: number) => {
      const p = around(s, halfWidth, halfDepth);
      return { x: spot.x + p.x, z: spot.z + p.z, inward: p.inward };
    };
    const count = crewOf(b);
    site.workers.length = Math.min(site.workers.length, count);
    // Only one tries to come per frame, and only where there is room.
    if (site.workers.length < count) {
      const s = Math.random() * whole;
      const p = place(s);
      if (this.free(p.x, p.z, b.id, view)) {
        site.workers.push({
          man: { x: { at: p.x, speed: 0 }, z: { at: p.z, speed: 0 }, face: { at: p.inward, speed: 0 }, phase: Math.random() * 6, walk: 0, kneel: 0, raised: 0, strayX: 0, strayZ: 0 },
          at: s, goal: s, until: now + Math.random() * 4000, kneels: false,
        });
      }
    }
    const scared = now < site.scaredUntil;
    const works = !b.done || b.repairing;
    site.workers.forEach((worker, i) => {
      const { man } = worker;
      const left = worker.goal - worker.at;
      const arrived = Math.abs(left) < 0.05;
      if (arrived && now > worker.until && !scared) {
        const goal = worker.at + spread(Math.min(16, whole / 3));
        const way = Math.sign(goal - worker.at);
        let clear = true;
        for (let s = worker.at; (goal - s) * way > -1; s += way) {
          const p = place(s);
          if (!this.free(p.x, p.z, b.id, view)) clear = false;
        }
        if (clear) {
          worker.goal = goal;
          worker.until = now + (Math.abs(goal - worker.at) / STROLL) * 1000 + 2500 + Math.random() * 6500;
          worker.kneels = Math.random() < 0.4;
        }
      }
      if (!scared && !arrived) worker.at += Math.sign(left) * Math.min(Math.abs(left), STROLL * seconds);
      const p = place(worker.at);
      stepTo(man, p.x, p.z, 0, 0, 7, seconds);
      const still = man.walk < 0.25;
      const busy = arrived && still && works && !scared;
      man.kneel += ((scared || (arrived && still && worker.kneels) ? 1 : 0) - man.kneel) * ease(seconds, scared ? 9 : 4);
      man.raised += ((busy || (arrived && worker.kneels && b.lit && !scared) ? 1 : 0) - man.raised) * ease(seconds, 5);
      followTurn(man.face, Math.hypot(man.x.speed, man.z.speed) > 0.5 ? Math.atan2(man.x.speed, man.z.speed) : p.inward, 8, seconds);
      const y = this.heightAt(man.x.at, man.z.at);
      crowd.add('worker', man.x.at, y, man.z.at, man.face.at, [b.owner === view.player ? 1 : 2, 1, 0, 1000], 1, 0, 0, poseOf(man, i, true, 1e9));
      if (busy && man.raised > 0.8 && Math.random() < seconds * 2.5) effects.weld(man.x.at + Math.sin(man.face.at), y + (worker.kneels ? 0.7 : 1.3), man.z.at + Math.cos(man.face.at));
    });
  }

  /** It goes up with the building, carries parts to and fro, turns its arm away when all is done and leaves. */
  private crane(b: BuildingView, site: Site, spot: Spot, view: PlayerView, crowd: Crowd, seen: boolean, now: number, seconds: number): void {
    const [w, d] = rules.buildings[b.type]!.size;
    if (w * d < 9 || b.remembered || (b.done && site.up < 0.01)) return;
    if (!b.done) site.doneAt = now;
    if (!site.corner) {
      const [x, z] = [w * 2 + 1.8, d * 2 + 1.8];
      const corners: [number, number][] = [[-x, -z], [x, -z], [x, z], [-x, z]];
      site.corner = corners.find(([cx, cz]) => this.free(spot.x + cx, spot.z + cz, b.id, view)) ?? corners[0]!;
      site.arm.at = Math.atan2(site.corner[1], -site.corner[0]);
    }
    const [cx, cz] = site.corner;
    // The arm points along x of the model. This turn brings it over the middle of the building.
    const middle = Math.atan2(cz, -cx);
    if (b.done) site.aim = middle + Math.PI;
    else if (now > site.aimUntil) {
      site.aim = middle + spread(0.65);
      site.aimUntil = now + 1800 + Math.random() * 2200;
    }
    follow(site.arm, site.arm.at + Math.atan2(Math.sin(site.aim - site.arm.at), Math.cos(site.aim - site.arm.at)), 0, 2.2, seconds);
    site.up += ((now - site.doneAt > 1900 ? 0 : 1) - site.up) * ease(seconds, 2.4);
    site.clock = (site.clock + seconds * 26) % CLOCK;
    if (!seen) return;
    const [x, z] = [spot.x + cx, spot.z + cz];
    // Over a low building it stands deeper in the ground, so that it is not taller than it has to be.
    const tall = Math.max(12.5, Math.min(CRANE, crowd.model(b.type).height + 6.5));
    const y = this.heightAt(x, z) - (CRANE - tall) - (1 - site.up) * (tall + 5);
    const team = b.owner === view.player ? 1 : 2;
    crowd.add('siteCrane', x, y, z, 0, [team, 1, 0, 1000]);
    crowd.add('siteCraneTop', x, y + CRANE, z, site.arm.at, [team, 1, 0, 1000], 1, 0, 0, [site.clock, 1, 0, 0]);
  }

  private fly(crowd: Crowd, target: { x: number; z: number; distance: number }, seconds: number): void {
    // Now and then a flock crosses the picture.
    this.nextFlock -= seconds;
    if (this.nextFlock < 0) {
      this.nextFlock = 16 + Math.random() * 24;
      const turn = Math.random() * 6.28;
      const far = 40 + target.distance * 0.75;
      const [dx, dz] = [Math.sin(turn), Math.cos(turn)];
      const aside = spread(target.distance * 0.25);
      const speed = 10 + Math.random() * 2;
      for (let i = 0; i < FLOCK; i++) {
        // A loose wedge behind the first one.
        const back = Math.ceil(i / 2) * 2.6;
        const out = aside + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 2.2;
        const [x, z] = [target.x - dx * (far + back) + dz * out + spread(0.6), target.z - dz * (far + back) - dx * out + spread(0.6)];
        this.birds.push({ x, y: this.heightAt(x, z) + 24 + spread(0.8), z, speedX: dx * speed, speedY: 0, speedZ: dz * speed, phase: Math.random() * 6, left: (2 * far) / speed });
      }
    }
    for (let i = this.birds.length - 1; i >= 0; i--) {
      const f = this.birds[i]!;
      if ((f.left -= seconds) < 0) {
        this.birds.splice(i, 1);
        continue;
      }
      f.phase += seconds * (f.speedY > 1 ? 21 : 13);
      f.speedY += ((f.y < this.heightAt(f.x, f.z) + 23 ? 2.5 : 0) - f.speedY) * ease(seconds, 0.7);
      f.x += f.speedX * seconds;
      f.y += f.speedY * seconds;
      f.z += f.speedZ * seconds;
      // They beat their wings for a while, then glide.
      const beat = f.speedY > 1 ? 1 : 0.12 + 0.88 * Math.max(0, Math.min(1, 0.5 + 1.6 * Math.sin(f.phase * 0.09 + i)));
      crowd.add('bird', f.x, f.y + 0.12 * Math.sin(f.phase) * beat, f.z, Math.atan2(f.speedX, f.speedZ), [0, 1, 0, 1000], 1, -f.speedY * 0.06, 0.1 * Math.sin(f.phase * 0.13), [f.phase, beat, 0, 0]);
    }
  }
}
