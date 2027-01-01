// The ground: what blocks movement, how high it is, and which cells buildings stand on.
import { clamp, floorDiv } from './int.ts';
import { CELL_CM, type MapData } from './types.ts';

export const OPEN = 0;
export const GROVE = 1;
export const BLOCKED = 2;
export const BRIDGE = 3;

export type MoveClass = 'foot' | 'wheels';

export class GameMap {
  readonly size: number;
  readonly fuel: MapData['fuel'];
  readonly terrain: Uint8Array;
  readonly heightDm: Int16Array;
  /** Id of the building on each cell, or 0. */
  readonly buildingAt: Int32Array;
  /** Goes up whenever a building appears or falls, so routes know they are out of date. */
  version = 0;

  constructor(data: MapData) {
    this.size = data.size;
    this.fuel = data.fuel;
    this.terrain = new Uint8Array(data.size * data.size);
    this.heightDm = new Int16Array(data.size * data.size);
    this.buildingAt = new Int32Array(data.size * data.size);
    for (let y = 0; y < data.size; y++) {
      for (let x = 0; x < data.size; x++) {
        const mark = data.terrain[y]![x];
        this.terrain[y * data.size + x] = mark === '#' ? BLOCKED : mark === 'g' ? GROVE : mark === '=' ? BRIDGE : OPEN;
        this.heightDm[y * data.size + x] = data.heightDm[y]![x]!;
      }
    }
  }

  cellOf(xCm: number, yCm: number): number {
    const x = clamp(floorDiv(xCm, CELL_CM), 0, this.size - 1);
    const y = clamp(floorDiv(yCm, CELL_CM), 0, this.size - 1);
    return y * this.size + x;
  }

  passable(cell: number, how: MoveClass): boolean {
    if (this.buildingAt[cell] !== 0) return false;
    const t = this.terrain[cell]!;
    return t === OPEN || t === BRIDGE || (t === GROVE && how === 'foot');
  }

  passableAt(xCm: number, yCm: number, how: MoveClass): boolean {
    const limit = this.size * CELL_CM;
    return xCm >= 0 && yCm >= 0 && xCm < limit && yCm < limit && this.passable(this.cellOf(xCm, yCm), how);
  }

  /** The nearest cell a unit can stand on, searched in growing squares. */
  nearestPassable(cell: number, how: MoveClass): number {
    if (this.passable(cell, how)) return cell;
    const cx = cell % this.size;
    const cy = floorDiv(cell, this.size);
    for (let r = 1; r < this.size; r++) {
      let best = -1;
      let bestDistance = Infinity;
      for (let y = cy - r; y <= cy + r; y++) {
        const edge = y === cy - r || y === cy + r;
        for (let x = cx - r; x <= cx + r; x += edge ? 1 : 2 * r) {
          if (x < 0 || y < 0 || x >= this.size || y >= this.size) continue;
          const c = y * this.size + x;
          const d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
          if (d < bestDistance && this.passable(c, how)) {
            best = c;
            bestDistance = d;
          }
        }
      }
      if (best >= 0) return best;
    }
    return cell;
  }

  /** Whether a straight walk between two points stays on passable cells. */
  clearLine(ax: number, ay: number, bx: number, by: number, how: MoveClass): boolean {
    const steps = floorDiv(Math.max(Math.abs(bx - ax), Math.abs(by - ay)), 150) + 1;
    for (let i = 1; i <= steps; i++) {
      if (!this.passableAt(ax + floorDiv((bx - ax) * i, steps), ay + floorDiv((by - ay) * i, steps), how)) return false;
    }
    return true;
  }

  /** The passable cells right around a block of cells. */
  around(left: number, top: number, width: number, depth: number, how: MoveClass): number[] {
    const cells: number[] = [];
    for (let y = top - 1; y <= top + depth; y++) {
      for (let x = left - 1; x <= left + width; x++) {
        const inside = x >= left && y >= top && x < left + width && y < top + depth;
        if (inside || x < 0 || y < 0 || x >= this.size || y >= this.size) continue;
        if (this.passable(y * this.size + x, how)) cells.push(y * this.size + x);
      }
    }
    return cells;
  }

  setBuilding(id: number, left: number, top: number, width: number, depth: number): void {
    for (let y = top; y < top + depth; y++) for (let x = left; x < left + width; x++) this.buildingAt[y * this.size + x] = id;
    this.version++;
  }
}

export const cellMiddle = (cell: number): number => cell * CELL_CM + floorDiv(CELL_CM, 2);
