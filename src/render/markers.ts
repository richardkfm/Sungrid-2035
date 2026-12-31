// Everything drawn on top of the world for the player: selection rings, health bars, cables, ranges and pipelines.
import * as THREE from 'three';

type Colour = [number, number, number];
type HeightAt = (x: number, z: number) => number;

const MOST = 400;

export class Markers {
  readonly group = new THREE.Group();
  private readonly rings: THREE.InstancedBufferGeometry;
  private readonly bars: THREE.InstancedBufferGeometry;
  private ringCount = 0;
  private barCount = 0;

  constructor() {
    this.rings = quads({ iPlace: 4, iColour: 4, iShape: 4 });
    this.bars = quads({ iPlace: 4, iColour: 4, iShape: 4 });
    const rings = new THREE.Mesh(this.rings, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      vertexShader: /* glsl */ `
        attribute vec4 iPlace, iColour, iShape;
        varying vec2 vUv; varying vec4 vColour; varying vec4 vShape; varying float vCorner;
        void main() {
          vUv = position.xy * (iShape.xy + 1.0) * 2.0; vColour = iColour; vShape = iShape; vCorner = iPlace.w;
          gl_Position = projectionMatrix * viewMatrix * vec4(iPlace.x + vUv.x, iPlace.y, iPlace.z + vUv.y, 1.0);
        }`,
      // A rounded frame around half sizes iShape.xy; z is the corner radius, w the line width.
      // With iPlace.w only its corners are drawn, that many metres long and with a dark rim, so that they show on any ground.
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying vec4 vColour; varying vec4 vShape; varying float vCorner;
        void main() {
          if (vCorner > 0.0) {
            vec2 way = abs(vUv) - vShape.xy;
            float d = abs(max(way.x, way.y)), end = -min(way.x, way.y) - vCorner, edge = fwidth(max(way.x, way.y));
            float line = smoothstep(vShape.w + edge, vShape.w, d) * smoothstep(edge, 0.0, end);
            float rim = smoothstep(vShape.w * 2.0 + edge, vShape.w * 2.0, d) * smoothstep(edge, 0.0, end - vShape.w);
            if (rim < 0.01) discard;
            gl_FragColor = vec4(mix(vec3(0.094, 0.102, 0.125), vColour.rgb, line), vColour.a * rim);
            return;
          }
          vec2 q = abs(vUv) - vShape.xy + vShape.z;
          float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - vShape.z;
          float edge = fwidth(d);
          float a = smoothstep(vShape.w + edge, vShape.w, abs(d)) + 0.12 * step(d, 0.0);
          if (a < 0.01) discard;
          gl_FragColor = vec4(vColour.rgb, vColour.a * min(a, 1.0));
        }`,
    }));
    const bars = new THREE.Mesh(this.bars, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false,
      vertexShader: /* glsl */ `
        attribute vec4 iPlace, iColour, iShape;
        varying vec2 vUv; varying vec4 vColour; varying vec4 vShape;
        void main() {
          vUv = position.xy + 0.5; vColour = iColour; vShape = iShape;
          vec4 at = projectionMatrix * viewMatrix * vec4(iPlace.xyz, 1.0);
          // Bars keep their thickness on screen, whatever the zoom.
          at.xy += position.xy * vec2(iPlace.w * projectionMatrix[0][0], iShape.y * at.w);
          gl_Position = at;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying vec4 vColour; varying vec4 vShape;
        void main() {
          bool frame = vUv.y < 0.2 || vUv.y > 0.8;
          gl_FragColor = frame || vUv.x > vShape.x ? vec4(0.03, 0.04, 0.05, 0.75) : vec4(vColour.rgb, 1.0);
        }`,
    }));
    rings.renderOrder = 5;
    bars.renderOrder = 20;
    for (const mesh of [rings, bars]) mesh.frustumCulled = false;
    this.group.add(rings, bars);
  }

  begin(): void {
    this.ringCount = 0;
    this.barCount = 0;
  }

  /** A frame on the ground with half width and half depth in metres. Rounded all the way when `corner` equals them. */
  ring(x: number, y: number, z: number, halfWidth: number, halfDepth: number, corner: number, colour: Colour, alpha = 1): void {
    if (this.ringCount >= MOST) return;
    set(this.rings, this.ringCount++, [x, y + 0.25, z, 0], [...colour, alpha], [halfWidth, halfDepth, corner, 0.16]);
  }

  /** Four corners around a building. */
  corners(x: number, y: number, z: number, halfWidth: number, halfDepth: number, colour: Colour, alpha = 1): void {
    if (this.ringCount >= MOST) return;
    set(this.rings, this.ringCount++, [x, y + 0.25, z, Math.min(halfWidth, halfDepth) * 0.3], [...colour, alpha], [halfWidth, halfDepth, 0, 0.2]);
  }

  bar(x: number, y: number, z: number, width: number, share: number, colour: Colour, thickness = 0.011): void {
    if (this.barCount >= MOST) return;
    set(this.bars, this.barCount++, [x, y, z, width], [...colour, 1], [Math.max(0, Math.min(1, share)), thickness, 0, 0]);
  }

  end(): void {
    for (const [g, n] of [[this.rings, this.ringCount], [this.bars, this.barCount]] as const) {
      g.instanceCount = n;
      for (const name of ['iPlace', 'iColour', 'iShape']) g.getAttribute(name).needsUpdate = n > 0;
    }
  }
}

function set(g: THREE.BufferGeometry, i: number, place: number[], colour: number[], shape: number[]): void {
  (g.getAttribute('iPlace').array as Float32Array).set(place, i * 4);
  (g.getAttribute('iColour').array as Float32Array).set(colour, i * 4);
  (g.getAttribute('iShape').array as Float32Array).set(shape, i * 4);
}

function quads(attributes: Record<string, number>): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  g.setIndex([0, 2, 1, 0, 3, 2, 0, 1, 2, 0, 2, 3]);
  for (const [name, size] of Object.entries(attributes)) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(MOST * size), size).setUsage(THREE.DynamicDrawUsage));
  g.instanceCount = 0;
  return g;
}

export interface Ribbon {
  points: [number, number][];
  colour: Colour;
  /** Metres per second at which the pulses travel. 0: a steady line. */
  speed: number;
  dashed: boolean;
  /** Colour of the pulses. Without it they are a brighter form of the line. */
  pulse?: Colour;
  /** Share of the usual width. */
  thin?: number;
}

/** Flat lines that follow the ground: cables, ranges, the way to a rally point. */
export class Ribbons {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private signature = '';

  constructor(time: { value: number }, width: number, overEverything: boolean) {
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: !overEverything, side: THREE.DoubleSide,
      uniforms: { uTime: time, uAlpha: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 aColour; attribute vec3 aRun, aPulse;
        varying vec4 vColour; varying vec3 vRun, vPulse;
        void main() { vColour = aColour; vRun = aRun; vPulse = aPulse; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uAlpha;
        varying vec4 vColour; varying vec3 vRun, vPulse;
        void main() {
          float across = 1.0 - abs(vRun.y);
          float a = smoothstep(0.0, 0.5, across);
          vec3 colour = vColour.rgb;
          if (vRun.z != 0.0) colour = mix(colour, vPulse, smoothstep(0.72, 0.84, fract((vRun.x - uTime * vRun.z) / 14.0)));
          if (vColour.a < 0.5) a *= step(0.45, fract(vRun.x / 4.0));
          gl_FragColor = vec4(colour, a * uAlpha);
        }`,
    });
    this.width = width;
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = overEverything ? 8 : 4;
  }
  private readonly width: number;

  hide(): void {
    this.mesh.visible = false;
    this.signature = '';
  }

  /** Builds the lines again, but only when something about them has changed. */
  show(ribbons: Ribbon[], heightAt: HeightAt): void {
    const signature = JSON.stringify(ribbons);
    if (signature === this.signature) return;
    this.signature = signature;
    const position: number[] = [];
    const colour: number[] = [];
    const pulse: number[] = [];
    const run: number[] = [];
    const index: number[] = [];
    for (const r of ribbons) {
      const points = subdivide(r.points, 4);
      let way = 0;
      points.forEach(([x, z], i) => {
        const [ax, az] = points[Math.max(0, i - 1)]!;
        const [bx, bz] = points[Math.min(points.length - 1, i + 1)]!;
        const long = Math.hypot(bx - ax, bz - az) || 1;
        const nx = (-(bz - az) / long) * this.width * (r.thin ?? 1);
        const nz = ((bx - ax) / long) * this.width * (r.thin ?? 1);
        if (i > 0) way += Math.hypot(x - points[i - 1]![0], z - points[i - 1]![1]);
        const base = position.length / 3;
        for (const side of [-1, 1]) {
          position.push(x + nx * side, heightAt(x + nx * side, z + nz * side) + 0.45, z + nz * side);
          colour.push(...r.colour, r.dashed ? 0 : 1);
          pulse.push(...(r.pulse ?? r.colour.map((v) => Math.min(1, v * 1.8))));
          run.push(way, side, r.speed);
        }
        if (i > 0) index.push(base - 2, base - 1, base, base - 1, base + 1, base);
      });
    }
    this.mesh.geometry.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('aColour', new THREE.Float32BufferAttribute(colour, 4));
    g.setAttribute('aPulse', new THREE.Float32BufferAttribute(pulse, 3));
    g.setAttribute('aRun', new THREE.Float32BufferAttribute(run, 3));
    g.setIndex(index);
    this.mesh.geometry = g;
    this.mesh.visible = index.length > 0;
  }
}

function subdivide(points: [number, number][], step: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const [ax, az] = points[i]!;
    const [bx, bz] = points[i + 1]!;
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / step));
    for (let j = 0; j < n; j++) out.push([ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n]);
  }
  const last = points[points.length - 1];
  if (last) out.push(last);
  return out;
}

export function circle(x: number, z: number, radius: number): [number, number][] {
  return Array.from({ length: 49 }, (_, i) => [x + Math.cos((i / 48) * Math.PI * 2) * radius, z + Math.sin((i / 48) * Math.PI * 2) * radius]);
}
