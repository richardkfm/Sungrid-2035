// Smoke, fire, sparks, tracers and laser beams. Two draw calls in total, however much is going on.
import * as THREE from 'three';

const MOST_PUFFS = 700;
const MOST_BEAMS = 260;

interface Puff {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** Below 0 it has yet to appear. */
  age: number; life: number;
  from: number; to: number;
  r: number; g: number; b: number;
  alpha: number;
  /** 0 covers what is behind it, 1 only adds light. In between it does some of both. */
  light: number;
  drag: number;
  fall: number;
  spin: number;
}

interface Beam {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  age: number; life: number;
  width: number;
  r: number; g: number; b: number;
  /** Length of the visible piece as a share of the way; 1 shows the whole beam. */
  piece: number;
  arrive?: (() => void) | undefined;
  trail: boolean;
  /** How high the way curves up in the middle, in metres. */
  rise: number;
}

export class Effects {
  readonly group = new THREE.Group();
  private readonly puffs: Puff[] = [];
  private readonly beams: Beam[] = [];
  private readonly puffMesh: THREE.InstancedBufferGeometry;
  private readonly beamMesh: THREE.InstancedBufferGeometry;
  /** Lights that are there for one frame only. */
  private readonly glares: [x: number, y: number, z: number, size: number, r: number, g: number, b: number][] = [];
  /** Called for every fire and flash: where it is, its size and how strong it still is. */
  onGlow: ((x: number, z: number, size: number, strength: number) => void) | undefined;
  /** Share of the usual amount of smoke, for slow machines. */
  amount = 1;

  constructor(noise: THREE.Texture, night: { value: number }) {
    this.puffMesh = quads(MOST_PUFFS, { iPlace: 4, iColour: 4, iLook: 4 });
    this.beamMesh = quads(MOST_BEAMS, { iFrom: 4, iTo: 4, iColour: 4 });
    const blending = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
    const puffs = new THREE.Mesh(this.puffMesh, new THREE.ShaderMaterial({
      ...blending,
      uniforms: { uNoise: { value: noise }, uNight: night },
      vertexShader: /* glsl */ `
        attribute vec4 iPlace, iColour, iLook;
        varying vec2 vUv; varying vec4 vColour; varying vec4 vLook;
        void main() {
          vUv = position.xy * 2.0; vColour = iColour; vLook = iLook;
          vec4 at = viewMatrix * vec4(iPlace.xyz, 1.0);
          float c = cos(iLook.x), s = sin(iLook.x);
          at.xy += mat2(c, s, -s, c) * position.xy * iPlace.w;
          at.z += iPlace.w * 0.3;
          gl_Position = projectionMatrix * at;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uNoise; uniform float uNight;
        varying vec2 vUv; varying vec4 vColour; varying vec4 vLook;
        void main() {
          float n = texture2D(uNoise, vUv * 0.16 + vLook.z).r;
          float d = length(vUv);
          float a = smoothstep(1.0, 0.25, d + (n - 0.5) * 0.9) * vColour.a;
          if (a < 0.004) discard;
          vec3 c = vColour.rgb * mix(0.65 + n * 0.7, 1.0, vLook.y);
          // Smoke and dust have no light of their own.
          c *= mix(1.0 - 0.86 * uNight, 1.0, min(1.0, vLook.y * 2.0));
          gl_FragColor = vec4(c * a, a * (1.0 - vLook.y));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    const beams = new THREE.Mesh(this.beamMesh, new THREE.ShaderMaterial({
      ...blending,
      vertexShader: /* glsl */ `
        attribute vec4 iFrom, iTo, iColour;
        varying vec2 vUv; varying vec4 vColour;
        void main() {
          vUv = position.xy * 2.0; vColour = iColour;
          vec4 a = viewMatrix * vec4(iFrom.xyz, 1.0), b = viewMatrix * vec4(iTo.xyz, 1.0);
          vec4 at = mix(a, b, position.y + 0.5);
          vec2 along = normalize(b.xy - a.xy + 1e-5);
          at.xy += vec2(-along.y, along.x) * position.x * iFrom.w;
          gl_Position = projectionMatrix * at;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying vec4 vColour;
        void main() {
          float across = 1.0 - abs(vUv.x);
          vec3 c = mix(vColour.rgb, vec3(1.0), smoothstep(0.55, 1.0, across)) * across * across * vColour.a;
          gl_FragColor = vec4(c, 0.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    puffs.renderOrder = 10;
    beams.renderOrder = 11;
    this.group.add(puffs, beams);
    for (const mesh of [puffs, beams]) mesh.frustumCulled = false;
  }

  puff(p: Partial<Puff> & { x: number; y: number; z: number }): void {
    if (this.puffs.length >= MOST_PUFFS) return;
    this.puffs.push({ vx: 0, vy: 0, vz: 0, age: 0, life: 1, from: 1, to: 2, r: 1, g: 1, b: 1, alpha: 1, light: 0, drag: 1, fall: 0, spin: Math.random() * 6.28, ...p });
  }

  /** The bright point of a lamp, for this frame. */
  glare(x: number, y: number, z: number, size: number, r: number, g: number, b: number): void {
    this.glares.push([x, y, z, size, r, g, b]);
  }

  smoke(x: number, y: number, z: number, size: number, dark: number, life = 3): void {
    if (Math.random() > this.amount) return;
    this.puff({ x, y, z, vx: 0.9 + Math.random() * 0.6, vy: 2 + Math.random() * 1.5, vz: 0.3, from: size * 0.5, to: size * 2.2, life, r: dark, g: dark, b: dark, alpha: 0.5, drag: 0.2 });
  }

  flame(x: number, y: number, z: number, size: number): void {
    this.puff({ x: x + spread(size * 0.3), y, z: z + spread(size * 0.3), vy: 2.5 + Math.random() * 2, from: size, to: size * 0.35, life: 0.45 + Math.random() * 0.35, r: 2.6, g: 0.9, b: 0.18, alpha: 0.7, light: 1 });
  }

  /** A short flash, then fire that turns into smoke. The flash stays small, so what was hit can still be seen. */
  boom(x: number, y: number, z: number, size: number, delay = 0): void {
    const age = -delay;
    this.puff({ x, y: y + size * 0.4, z, age, from: size * 1.3, to: size * 1.7, life: 0.1, r: 1.6, g: 1.1, b: 0.6, light: 1, alpha: 0.6 });
    for (let i = 0; i < (3 + size * 0.8) * this.amount; i++) {
      const a = Math.random() * 6.28;
      const v = size * Math.random();
      const dark = 0.05 + Math.random() * 0.06;
      this.puff({ x, y: y + size * 0.3, z, age: age - 0.12, vx: Math.cos(a) * v, vy: 1.5 + Math.random() * size * 0.7, vz: Math.sin(a) * v, from: size * 0.6, to: size * (1.8 + Math.random()), life: 1.6 + Math.random() * 2, r: dark * 1.15, g: dark, b: dark * 0.9, alpha: 0.5, drag: 1.4 });
    }
    for (let i = 0; i < 3 + size * 0.7; i++) {
      const v = size * (1 + Math.random() * 2.2);
      const a = Math.random() * 6.28;
      this.puff({ x, y: y + size * 0.3, z, age, vx: Math.cos(a) * v, vy: size * Math.random() * 1.6, vz: Math.sin(a) * v, from: size * 0.5, to: size * 1.1, life: 0.35 + Math.random() * 0.4, r: 0.95, g: 0.27, b: 0.045, alpha: 0.6, light: 0.45, drag: 3 });
    }
    for (let i = 0; i < 4 + size * 1.5; i++) {
      const a = Math.random() * 6.28;
      const v = 5 + Math.random() * size * 2.5;
      this.puff({ x, y, z, age, vx: Math.cos(a) * v, vy: 6 + Math.random() * 10, vz: Math.sin(a) * v, from: 0.4, to: 0.15, life: 0.7 + Math.random() * 0.6, r: 4, g: 1.9, b: 0.5, light: 1, fall: 18, drag: 0.3 });
    }
  }

  /** Dark pieces thrown out of a building, and the dust it leaves. */
  debris(x: number, y: number, z: number, size: number): void {
    for (let i = 0; i < 22 * this.amount; i++) {
      const a = Math.random() * 6.28;
      const v = 4 + Math.random() * size * 1.8;
      const grey = 0.03 + Math.random() * 0.12;
      const big = 0.3 + Math.random() * 0.6;
      this.puff({ x: x + spread(size * 0.5), y, z: z + spread(size * 0.5), vx: Math.cos(a) * v, vy: 9 + Math.random() * 11, vz: Math.sin(a) * v, from: big, to: big * 0.8, life: 1 + Math.random() * 0.6, r: grey, g: grey * 0.95, b: grey * 0.88, fall: 20, drag: 0.2 });
    }
    for (let i = 0; i < 14 * this.amount; i++) {
      const a = (i / 14) * 6.28;
      this.puff({ x, y: y + 0.5, z, age: -0.1, vx: Math.cos(a) * size * 2.2, vy: 0.8, vz: Math.sin(a) * size * 2.2, from: size * 0.5, to: size * 1.7, life: 2 + Math.random(), r: 0.4, g: 0.34, b: 0.26, alpha: 0.3, drag: 1.8 });
    }
  }

  /** Share of the puffs that are still free. Small things give way when a lot is going on. */
  get room(): number {
    return 1 - this.puffs.length / MOST_PUFFS;
  }

  dust(x: number, y: number, z: number, size: number, speedX = 0, speedZ = 0): void {
    if (Math.random() > this.amount * Math.min(1, this.room * 2)) return;
    this.puff({ x, y: y + 0.3, z, vx: speedX + 0.5, vy: 0.5 + Math.random() * 0.5, vz: speedZ, from: size * 0.5, to: size * 1.9, life: 0.9 + Math.random() * 0.7, r: 0.42, g: 0.34, b: 0.23, alpha: 0.2, drag: 1.6 });
  }

  /** A bullet in the ground: a small fountain of earth. */
  dirt(x: number, y: number, z: number, size: number): void {
    if (this.room < 0.3) return;
    for (let i = 0; i < 3 * this.amount; i++) this.puff({ x, y, z, vx: spread(1.5), vy: 3 + Math.random() * 4, vz: spread(1.5), from: size * 0.35, to: size * 0.8, life: 0.4 + Math.random() * 0.25, r: 0.26, g: 0.2, b: 0.13, alpha: 0.55, fall: 11, drag: 0.6 });
  }

  /** Smoke in front of a gun, and dust that the blast lifts from the ground below it. */
  blast(x: number, y: number, z: number, ground: number, angle: number, size: number): void {
    const [s, c] = [Math.sin(angle), Math.cos(angle)];
    for (let i = 0; i < 5 * this.amount; i++) this.puff({ x, y, z, vx: s * (3 + i * 2.2) + spread(1), vy: 0.6 + Math.random(), vz: c * (3 + i * 2.2) + spread(1), from: size * 0.4, to: size * 1.5, life: 0.7 + Math.random() * 0.5, r: 0.5, g: 0.48, b: 0.45, alpha: 0.34, drag: 3 });
    for (let i = 0; i < 9 * this.amount; i++) {
      const a = (i / 9) * 6.28 + Math.random();
      this.puff({ x, y: ground + 0.3, z, vx: Math.sin(a) * size * 2.6, vy: 0.5, vz: Math.cos(a) * size * 2.6, from: size * 0.3, to: size * 1.2, life: 0.8 + Math.random() * 0.4, r: 0.42, g: 0.34, b: 0.24, alpha: 0.26, drag: 3.2 });
    }
  }

  /** An empty case that flies out to the right of the weapon. */
  casing(x: number, y: number, z: number, angle: number, size: number): void {
    if (this.room < 0.4) return;
    this.puff({ x, y, z, vx: Math.cos(angle) * -(2 + Math.random() * 1.5), vy: 3 + Math.random() * 1.5, vz: Math.sin(angle) * (2 + Math.random() * 1.5), from: size, to: size, life: 0.75, r: 0.75, g: 0.5, b: 0.14, alpha: 1.6, fall: 15, drag: 0.1 });
  }

  /** A hit on metal. */
  sparks(x: number, y: number, z: number, count: number): void {
    if (this.room < 0.25) return;
    for (let i = 0; i < count * this.amount; i++) this.puff({ x, y, z, vx: spread(6), vy: 2 + Math.random() * 4, vz: spread(6), from: 0.24, to: 0.08, life: 0.3 + Math.random() * 0.25, r: 4, g: 2.1, b: 0.7, light: 1, fall: 16 });
  }

  flash(x: number, y: number, z: number, size: number): void {
    this.puff({ x, y, z, from: size, to: size * 0.6, life: 0.07, r: 5, g: 3, b: 1.2, light: 1 });
  }

  /** A bright point and a few sparks that fall from it. */
  weld(x: number, y: number, z: number): void {
    this.puff({ x, y, z, from: 0.7, to: 0.4, life: 0.09, r: 2.4, g: 3.2, b: 4.5, light: 1 });
    for (let i = 0; i < 4 * this.amount; i++) this.puff({ x, y, z, vx: spread(5), vy: 1 + Math.random() * 3, vz: spread(5), from: 0.2, to: 0.08, life: 0.35 + Math.random() * 0.3, r: 4, g: 2.2, b: 0.8, light: 1, fall: 14 });
  }

  /** A shell, bullet or missile that travels, or a beam that is there at once (`speed` 0). */
  beam(a: THREE.Vector3, b: THREE.Vector3, width: number, colour: [number, number, number], speed: number, options: { trail?: boolean; arrive?: () => void; rise?: number; delay?: number } = {}): void {
    if (this.beams.length >= MOST_BEAMS) return options.arrive?.();
    const way = a.distanceTo(b) || 1;
    this.beams.push({
      ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, age: -(options.delay ?? 0), life: speed > 0 ? way / speed : 0.16, width,
      r: colour[0], g: colour[1], b: colour[2], piece: speed > 0 ? Math.min(0.6, (options.trail ? 1.6 : 3.6) / way) : 1, arrive: options.arrive, trail: options.trail === true, rise: options.rise ?? 0,
    });
  }

  step(seconds: number): void {
    const place = attribute(this.puffMesh, 'iPlace');
    const colour = attribute(this.puffMesh, 'iColour');
    const look = attribute(this.puffMesh, 'iLook');
    let n = 0;
    const waiting: Puff[] = [];
    for (const p of this.puffs) {
      p.age += seconds;
      if (p.age >= p.life) continue;
      if (p.age < 0) {
        waiting.push(p);
        continue;
      }
      const slow = Math.exp(-p.drag * seconds);
      p.vx *= slow;
      p.vz *= slow;
      p.vy = p.vy * slow - p.fall * seconds;
      p.x += p.vx * seconds;
      p.y += p.vy * seconds;
      p.z += p.vz * seconds;
      this.puffs[n] = p;
      const t = p.age / p.life;
      place.setXYZW(n, p.x, p.y, p.z, p.from + (p.to - p.from) * Math.sqrt(t));
      colour.setXYZW(n, p.r, p.g, p.b, p.alpha * (1 - t) * Math.min(1, p.light > 0 ? 1 : t * 8));
      look.setXYZW(n, p.spin + t * 0.5, p.light, p.spin, 0);
      if (p.light > 0.4 && p.from > 0.8) this.onGlow?.(p.x, p.z, p.from, p.alpha * (1 - t));
      n++;
    }
    this.puffs.length = n;
    this.puffs.push(...waiting);
    for (const [x, y, z, size, r, g, b] of this.glares) {
      if (n === MOST_PUFFS) break;
      place.setXYZW(n, x, y, z, size);
      colour.setXYZW(n, r, g, b, 1);
      look.setXYZW(n, 0, 1, 0.5, 0);
      n++;
    }
    this.glares.length = 0;
    this.puffMesh.instanceCount = n;
    for (const a of [place, colour, look]) upload(a, n);

    const from = attribute(this.beamMesh, 'iFrom');
    const to = attribute(this.beamMesh, 'iTo');
    const tint = attribute(this.beamMesh, 'iColour');
    let m = 0;
    const arrived: (() => void)[] = [];
    for (const b of this.beams) {
      b.age += seconds;
      if (b.age >= b.life) {
        if (b.arrive) arrived.push(b.arrive);
        continue;
      }
      this.beams[m] = b;
      if (b.age < 0) {
        // Not fired yet. It keeps its place and is not drawn.
        from.setXYZW(m, 0, -100, 0, 0);
        to.setXYZW(m, 0, -100, 0, 0);
        m++;
        continue;
      }
      const t = b.age / b.life;
      const start = b.piece === 1 ? 0 : Math.max(0, t * (1 + b.piece) - b.piece);
      const end = b.piece === 1 ? 1 : Math.min(1, t * (1 + b.piece));
      const at = (s: number): [number, number, number] => [b.ax + (b.bx - b.ax) * s, b.ay + (b.by - b.ay) * s + b.rise * 4 * s * (1 - s), b.az + (b.bz - b.az) * s];
      from.setXYZW(m, ...at(start), b.width);
      to.setXYZW(m, ...at(end), 0);
      tint.setXYZW(m, b.r, b.g, b.b, b.piece === 1 ? 1 - t : 1);
      if (b.trail) {
        const [x, y, z] = at(start);
        this.puff({ x, y, z, from: 0.5, to: 1.7, life: 0.55, r: 0.55, g: 0.53, b: 0.5, alpha: 0.35 });
      }
      m++;
    }
    this.beams.length = m;
    this.beamMesh.instanceCount = m;
    for (const a of [from, to, tint]) upload(a, m);
    for (const f of arrived) f();
  }

  clear(): void {
    this.puffs.length = 0;
    this.beams.length = 0;
  }
}

export const spread = (size: number): number => (Math.random() - 0.5) * 2 * size;

function quads(count: number, attributes: Record<string, number>): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [name, size] of Object.entries(attributes)) {
    geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage));
  }
  geometry.instanceCount = 0;
  return geometry;
}

const attribute = (g: THREE.BufferGeometry, name: string) => g.getAttribute(name) as THREE.InstancedBufferAttribute;

function upload(a: THREE.InstancedBufferAttribute, count: number): void {
  if (count === 0) return;
  a.clearUpdateRanges();
  a.addUpdateRange(0, count * a.itemSize);
  a.needsUpdate = true;
}
