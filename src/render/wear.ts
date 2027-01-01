// What a match does to the ground: bare earth and paths around buildings, the shade at their feet, and burnt spots.
import * as THREE from 'three';

const EARTH = 0;
const SHADE = 1;
const BURNT = 2;

/** Half sizes and place in metres from the corner of the map. */
export interface Plot {
  id: number;
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
  done: boolean;
}

export class Wear {
  readonly texture: THREE.DataTexture;
  private readonly pixels: Uint8Array<ArrayBuffer>;
  /** One value per metre of the map. */
  private readonly side: number;
  private signature = '';

  constructor(metres: number) {
    this.side = metres;
    this.pixels = new Uint8Array(metres * metres * 4);
    this.texture = new THREE.DataTexture(this.pixels, metres, metres);
    this.texture.magFilter = this.texture.minFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
  }

  clear(): void {
    this.pixels.fill(0);
    this.signature = '';
    this.texture.needsUpdate = true;
  }

  /** Earth stays worn after a building is gone. Its shade goes with it. */
  update(plots: Plot[]): void {
    const signature = plots.map((p) => `${p.id}${p.done}`).join();
    if (signature === this.signature) return;
    this.signature = signature;
    for (let i = SHADE; i < this.pixels.length; i += 4) this.pixels[i] = 0;
    plots.forEach((p, i) => {
      const { x, z, halfWidth, halfDepth } = p;
      const gap = (px: number, pz: number) => Math.hypot(Math.max(0, Math.abs(px - x) - halfWidth), Math.max(0, Math.abs(pz - z) - halfDepth));
      this.paint(x, z, halfWidth + 6, halfDepth + 6, EARTH, (px, pz) => 1 - gap(px, pz) / 6);
      if (!p.done) return;
      this.paint(x, z, halfWidth + 3, halfDepth + 3, SHADE, (px, pz) => 1 - gap(px, pz) / 3);
      // People and vehicles wear a path to the nearest building that was there before.
      const near = plots.slice(0, i).filter((o) => o.done).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
      if (near && Math.hypot(near.x - x, near.z - z) < 60) this.path(p, near);
    });
    this.texture.needsUpdate = true;
  }

  burn(x: number, z: number, radius: number): void {
    this.paint(x, z, radius, radius, BURNT, (px, pz) => 1.3 * (1 - Math.hypot(px - x, pz - z) / radius));
    this.texture.needsUpdate = true;
  }

  private path(a: Plot, b: Plot): void {
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const long = dx * dx + dz * dz || 1;
    this.paint((a.x + b.x) / 2, (a.z + b.z) / 2, Math.abs(dx) / 2 + 4, Math.abs(dz) / 2 + 4, EARTH, (px, pz) => {
      const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / long));
      return 1.25 * (1 - Math.hypot(px - a.x - t * dx, pz - a.z - t * dz) / 4);
    });
  }

  /** Raises one channel to `value` (0..1) in a rectangle, and never lowers it. */
  private paint(x: number, z: number, halfWidth: number, halfDepth: number, channel: number, value: (x: number, z: number) => number): void {
    for (let j = Math.max(0, Math.floor(z - halfDepth)); j < Math.min(this.side, z + halfDepth); j++) {
      for (let i = Math.max(0, Math.floor(x - halfWidth)); i < Math.min(this.side, x + halfWidth); i++) {
        const at = (j * this.side + i) * 4 + channel;
        this.pixels[at] = Math.max(this.pixels[at]!, Math.min(255, value(i + 0.5, j + 0.5) * 255));
      }
    }
  }
}
