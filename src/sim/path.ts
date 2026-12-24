// Shared routes. One flow field per destination leads any number of units there.
import { floorDiv } from './int.ts';
import type { GameMap, MoveClass } from './map.ts';

const UNREACHED = 0x7fffffff;
const STRAIGHT = 10;
const DIAGONAL = 14;
/** Extra cost beside an obstacle, so vehicles keep a little distance from walls. */
const NEAR_WALL = 8;
const BUCKETS = 32;
/** More than there can be units, so that a tick never throws away a route it needs again. */
const KEEP = 160;

export class Paths {
  private readonly map: GameMap;
  private readonly fields = new Map<string, Int32Array>();
  private version = -1;
  /** Routes worked out so far, for tests and measurements. */
  built = 0;

  constructor(map: GameMap) {
    this.map = map;
  }

  /** Cost to reach the nearest of the `goals` from every cell. The name must be different for every set of goals. */
  field(name: string, goals: () => number[], how: MoveClass): Int32Array {
    if (this.version !== this.map.version) {
      this.fields.clear();
      this.version = this.map.version;
    }
    const key = `${how} ${name}`;
    let field = this.fields.get(key);
    if (field) {
      this.fields.delete(key);
    } else {
      field = this.build(goals(), how);
      if (this.fields.size >= KEEP) this.fields.delete(this.fields.keys().next().value!);
    }
    this.fields.set(key, field);
    return field;
  }

  /** The neighbouring cell that is closest to the goal, or -1 when there is no way. */
  next(field: Int32Array, cell: number): number {
    const { size } = this.map;
    const x = cell % size;
    const y = floorDiv(cell, size);
    let best = -1;
    let bestCost = field[cell]!;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((dx === 0 && dy === 0) || x + dx < 0 || y + dy < 0 || x + dx >= size || y + dy >= size) continue;
        const n = cell + dy * size + dx;
        if (field[n]! >= bestCost) continue;
        // No cutting corners past an obstacle.
        if (dx !== 0 && dy !== 0 && (field[cell + dx] === UNREACHED || field[cell + dy * size] === UNREACHED)) continue;
        best = n;
        bestCost = field[n]!;
      }
    }
    return best;
  }

  reaches(field: Int32Array, cell: number): boolean {
    return field[cell] !== UNREACHED;
  }

  private build(goals: number[], how: MoveClass): Int32Array {
    this.built++;
    const { map } = this;
    const { size } = map;
    const open = new Uint8Array(size * size);
    for (let c = 0; c < open.length; c++) open[c] = map.passable(c, how) ? 1 : 0;
    const field = new Int32Array(size * size).fill(UNREACHED);
    const buckets: number[][] = Array.from({ length: BUCKETS }, () => []);
    for (const goal of goals) {
      field[goal] = 0;
      buckets[0]!.push(goal);
    }
    let waiting = goals.length;
    for (let cost = 0; waiting > 0; cost++) {
      const bucket = buckets[cost % BUCKETS]!;
      while (bucket.length > 0) {
        const cell = bucket.pop()!;
        waiting--;
        if (field[cell] !== cost) continue;
        const x = cell % size;
        const y = floorDiv(cell, size);
        const w = x > 0 && open[cell - 1] === 1;
        const e = x < size - 1 && open[cell + 1] === 1;
        const n = y > 0 && open[cell - size] === 1;
        const s = y < size - 1 && open[cell + size] === 1;
        const wall = w && e && n && s ? 0 : NEAR_WALL;
        const visit = (next: number, step: number) => {
          const total = cost + step + wall;
          if (total >= field[next]!) return;
          field[next] = total;
          buckets[total % BUCKETS]!.push(next);
          waiting++;
        };
        if (w) visit(cell - 1, STRAIGHT);
        if (e) visit(cell + 1, STRAIGHT);
        if (n) visit(cell - size, STRAIGHT);
        if (s) visit(cell + size, STRAIGHT);
        if (n && w && open[cell - size - 1]) visit(cell - size - 1, DIAGONAL);
        if (n && e && open[cell - size + 1]) visit(cell - size + 1, DIAGONAL);
        if (s && w && open[cell + size - 1]) visit(cell + size - 1, DIAGONAL);
        if (s && e && open[cell + size + 1]) visit(cell + size + 1, DIAGONAL);
      }
    }
    return field;
  }
}
