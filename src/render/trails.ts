// Marks that wheels and tracks leave on the ground. They fade away, the oldest first. One draw call.
import * as THREE from 'three';

/** Pieces of a trail at one time. Each has a mark for the left and one for the right side. */
const MOST = 1400;
const CORNERS = 8;
/** Metres driven per piece. */
const PIECE = 1.5;
const LASTS = 26;

/** Half the distance between the marks and half their width, in metres. */
export const GAUGE: Record<string, [apart: number, half: number, tracks: number]> = {
  tank: [1.72, 0.36, 1], railTank: [2.02, 0.42, 1], jammer: [1.32, 0.24, 0], swarmTruck: [1.1, 0.25, 0], batteryTruck: [1.1, 0.25, 0], carrier: [1.32, 0.24, 0], buggy: [1.22, 0.18, 0], raider: [1.2, 0.2, 0], hauler: [1.1, 0.25, 0], tanker: [1.1, 0.25, 0],
};

interface Last { x: number; z: number; sideX: number; sideZ: number; run: number }

export class Trails {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly last = new Map<number, Last>();
  private readonly heightAt: (x: number, z: number) => number;
  private readonly place: THREE.BufferAttribute;
  private readonly mark: THREE.BufferAttribute;
  private next = 0;
  private clock = 0;

  constructor(heightAt: (x: number, z: number) => number) {
    this.heightAt = heightAt;
    const geometry = new THREE.BufferGeometry();
    this.place = new THREE.BufferAttribute(new Float32Array(MOST * CORNERS * 3), 3).setUsage(THREE.DynamicDrawUsage);
    // Across the mark (-1 to 1), metres along it, second it was made, 1 for tracks.
    this.mark = new THREE.BufferAttribute(new Float32Array(MOST * CORNERS * 4).fill(-1e4), 4).setUsage(THREE.DynamicDrawUsage);
    const index = new Uint16Array(MOST * 12);
    for (let i = 0; i < MOST * 2; i++) index.set([0, 1, 2, 2, 1, 3].map((k) => i * 4 + k), i * 6);
    geometry.setAttribute('position', this.place);
    geometry.setAttribute('aMark', this.mark);
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      uniforms: { uClock: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec4 aMark; uniform float uClock;
        varying vec3 vMark; varying float vLeft;
        void main() {
          vMark = aMark.xyw; vLeft = 1.0 - (uClock - aMark.z) / ${LASTS.toFixed(1)};
          gl_Position = vLeft > 0.0 ? projectionMatrix * viewMatrix * vec4(position, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vMark; varying float vLeft;
        void main() {
          float side = smoothstep(1.0, 0.7, abs(vMark.x));
          float links = vMark.z > 0.5 ? 0.45 + 0.55 * smoothstep(0.15, 0.3, abs(fract(vMark.y / 0.42) - 0.5)) : 0.75 + 0.25 * smoothstep(0.1, 0.3, abs(fract(vMark.y / 0.3 + abs(vMark.x) * 0.5) - 0.5));
          gl_FragColor = vec4(0.055, 0.042, 0.026, side * links * 0.42 * smoothstep(0.0, 0.6, vLeft));
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  step(seconds: number): void {
    this.mesh.material.uniforms.uClock!.value = this.clock += seconds;
  }

  /** Where a vehicle is now. Draws a new piece when it has come far enough. */
  drive(id: number, type: string, x: number, z: number, turn: number): void {
    const gauge = GAUGE[type];
    if (!gauge) return;
    const now = { x, z, sideX: Math.cos(turn), sideZ: -Math.sin(turn), run: 0 };
    const old = this.last.get(id);
    const far = old ? Math.hypot(x - old.x, z - old.z) : 0;
    if (old && far < PIECE) return;
    this.last.set(id, now);
    // One that was out of sight in between starts a new trail.
    if (!old || far > PIECE * 4) return;
    now.run = (old.run + far) % 1000;
    const start = this.next * CORNERS;
    this.next = (this.next + 1) % MOST;
    const [apart, half, tracks] = gauge;
    [-1, 1].forEach((side, i) => {
      [old, now].forEach((at, j) => {
        [-1, 1].forEach((edge, k) => {
          const out = side * apart + edge * half;
          const [px, pz] = [at.x + at.sideX * out, at.z + at.sideZ * out];
          const corner = start + i * 4 + j * 2 + k;
          this.place.setXYZ(corner, px, this.heightAt(px, pz) + 0.05, pz);
          this.mark.setXYZW(corner, edge, j === 0 ? old.run : old.run + far, this.clock, tracks);
        });
      });
    });
    for (const a of [this.place, this.mark]) {
      a.addUpdateRange(start * a.itemSize, CORNERS * a.itemSize);
      a.needsUpdate = true;
    }
  }

  forget(id: number): void {
    this.last.delete(id);
  }

  clear(): void {
    this.last.clear();
    (this.mark.array as Float32Array).fill(-1e4);
    this.mark.clearUpdateRanges();
    this.mark.needsUpdate = true;
  }
}
