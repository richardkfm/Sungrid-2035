// The small map: ground, fog of war, units, buildings and what the camera sees.
import { rules } from '../data/index.ts';
import { CELL_CM, type MapData } from '../sim/types.ts';
import type { PlayerView } from '../sim/view.ts';

const SIDE = 264;

export class Minimap {
  readonly canvas = document.createElement('canvas');
  private readonly pen: CanvasRenderingContext2D;
  private readonly fog = document.createElement('canvas');
  private shade = new ImageData(1, 1);
  private ground: CanvasImageSource | undefined;
  private crop: [number, number, number] = [0, 0, 1];
  private size = 1;
  private connections: MapData['connections'] = [];
  private pings: { x: number; y: number; at: number }[] = [];

  constructor() {
    this.canvas.width = this.canvas.height = SIDE * 2;
    this.pen = this.canvas.getContext('2d')!;
  }

  /** `crop` is where the playing field lies in the ground picture: left, top and side in pixels. */
  useMap({ size, connections }: MapData, ground: CanvasImageSource, crop: [number, number, number]): void {
    Object.assign(this, { size, connections, ground, crop });
    this.fog.width = this.fog.height = size;
    this.shade = new ImageData(size, size);
    this.pings = [];
  }

  ping(xCm: number, yCm: number): void {
    this.pings.push({ x: xCm, y: yCm, at: performance.now() });
  }

  /** Position on the map in cm. */
  locate(clientX: number, clientY: number): { x: number; y: number } {
    const box = this.canvas.getBoundingClientRect();
    const full = this.size * CELL_CM;
    const at = (v: number, side: number) => Math.round(Math.max(0, Math.min(1, v / side)) * (full - 1));
    return { x: at(clientX - box.left, box.width), y: at(clientY - box.top, box.height) };
  }

  /** `outline`: corners of the visible ground in cm. `violet`: as in the power view. */
  draw(view: PlayerView, outline: { x: number; y: number }[], violet = false): void {
    const { pen, canvas, shade } = this;
    const scale = canvas.width / (this.size * CELL_CM);
    const [left, top, side] = this.crop;
    pen.globalAlpha = 1;
    if (!this.ground) return;
    pen.drawImage(this.ground, left, top, side, side, 0, 0, canvas.width, canvas.height);
    for (let i = 0; i < view.sight.length; i++) shade.data[i * 4 + 3] = [185, 95, 0][view.sight[i]!]!;
    this.fog.getContext('2d')!.putImageData(shade, 0, 0);
    pen.drawImage(this.fog, 0, 0, canvas.width, canvas.height);
    // Darker than the ground in the match, so that the marks on it stand out.
    pen.fillStyle = violet ? '#110d1d99' : '#181a2047';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    if (violet) {
      pen.globalCompositeOperation = 'color';
      pen.fillStyle = '#5f5099';
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.globalCompositeOperation = 'source-over';
    }
    for (const s of view.scrap) {
      pen.fillStyle = s.wreck ? '#ff9a5c' : '#e8c872';
      this.dot(s.x * scale, s.y * scale, s.wreck ? 3 : 5);
    }
    pen.strokeStyle = '#0c0f10';
    pen.lineWidth = 3;
    for (const o of view.oil) {
      pen.fillStyle = o.burning ? '#ff7a2c' : '#1b1b1b';
      pen.beginPath();
      pen.arc((o.x + 0.5) * CELL_CM * scale, (o.y + 0.5) * CELL_CM * scale, 7, 0, 7);
      pen.fill();
      pen.strokeStyle = '#d8cfba';
      pen.stroke();
    }
    pen.fillStyle = '#ffd25e';
    pen.strokeStyle = '#0c0f10';
    for (const c of this.connections) {
      const [x, y] = [(c.x + 0.5) * CELL_CM * scale, (c.y + 0.5) * CELL_CM * scale];
      pen.beginPath();
      for (const [i, j] of [[0, -9], [9, 0], [0, 9], [-9, 0]] as const) pen.lineTo(x + i, y + j);
      pen.closePath();
      pen.fill();
      pen.stroke();
    }
    for (const b of view.buildings) {
      const [w, d] = rules.buildings[b.type]!.size;
      pen.fillStyle = b.owner === view.player ? '#5fb2ff' : '#ff5540';
      pen.globalAlpha = b.remembered ? 0.65 : 1;
      pen.fillRect(b.x * CELL_CM * scale, b.y * CELL_CM * scale, w * CELL_CM * scale, d * CELL_CM * scale);
    }
    pen.globalAlpha = 1;
    for (const u of view.units) {
      pen.fillStyle = u.owner === view.player ? '#c4e3ff' : '#ff8a76';
      this.dot(u.x * scale, u.y * scale, 4);
    }
    pen.strokeStyle = '#e9e6df';
    pen.lineWidth = 2.5;
    pen.beginPath();
    outline.forEach((p, i) => (i ? pen.lineTo(p.x * scale, p.y * scale) : pen.moveTo(p.x * scale, p.y * scale)));
    pen.closePath();
    pen.stroke();
    const now = performance.now();
    this.pings = this.pings.filter((p) => now - p.at < 2500);
    pen.strokeStyle = '#e9e6df';
    pen.lineWidth = 4;
    for (const p of this.pings) {
      pen.beginPath();
      pen.arc(p.x * scale, p.y * scale, 8 + (1 - (((now - p.at) / 800) % 1)) * 40, 0, 7);
      pen.stroke();
    }
  }

  private dot(x: number, y: number, r: number): void {
    this.pen.fillRect(x - r, y - r, r * 2, r * 2);
  }
}
