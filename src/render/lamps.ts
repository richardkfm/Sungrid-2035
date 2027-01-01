// Light in the dark: headlights, lit buildings, fires and explosions. All of it is drawn from above into one small picture,
// and the shaders of the ground and the models look up there how much light falls on them. One draw call, and none by day.
import * as THREE from 'three';

const MOST = 800;
/** Metres beyond which a lamp no longer lights a wall above it. */
const LIFT = 9;
/** The picture holds values up to 1. Full daylight is about 1, and close to its lamps a headlight is brighter than that. */
const BRIGHTEST = 2.5;

/** For the shaders in materials.ts. */
export const LAMPLIGHT = /* glsl */ `
uniform sampler2D uLamps;
uniform vec3 uLampsAt;
uniform float uNight;
/** The eye sees hardly any colour by moonlight. */
vec3 moonlit(vec3 colour) {
  return mix(colour, dot(colour, vec3(0.3, 0.6, 0.1)) * vec3(0.72, 0.96, 1.42), 0.6 * uNight);
}
vec3 lampLight(vec3 at, float lift) {
  if (uNight <= 0.0) return vec3(0.0);
  vec2 uv = (at.xz - uLampsAt.xy) / uLampsAt.z;
  float rim = smoothstep(1.0, 0.9, max(abs(uv.x), abs(uv.y)));
  return texture2D(uLamps, uv * 0.5 + 0.5).rgb * ${BRIGHTEST.toFixed(1)} * rim * uNight * smoothstep(${LIFT.toFixed(1)}, 0.5, lift);
}`;

export interface LampUniforms {
  /** How dark it is: 0 by day, 1 at night. */
  uNight: { value: number };
  uLamps: { value: THREE.Texture | null };
  /** Middle of the picture in scene metres, and how far it reaches to each side. */
  uLampsAt: { value: THREE.Vector3 };
}

export class Lamps {
  readonly uniforms: LampUniforms;
  private readonly target: THREE.WebGLRenderTarget;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly quads = new THREE.InstancedBufferGeometry();
  private readonly place = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly look = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private count = 0;

  constructor(pixels: number) {
    this.target = new THREE.WebGLRenderTarget(pixels, pixels, { depthBuffer: false });
    this.uniforms = { uNight: { value: 0 }, uLamps: { value: this.target.texture }, uLampsAt: { value: new THREE.Vector3(0, 0, 1) } };
    this.quads.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.quads.setIndex([0, 1, 2, 0, 2, 3]);
    this.quads.setAttribute('iPlace', this.place);
    this.quads.setAttribute('iLook', this.look);
    const mesh = new THREE.Mesh(this.quads, new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      uniforms: { uLampsAt: this.uniforms.uLampsAt },
      vertexShader: /* glsl */ `
        attribute vec4 iPlace, iLook; uniform vec3 uLampsAt;
        varying vec2 vAt; varying vec3 vColour; varying float vBeam;
        void main() {
          vBeam = step(0.0, iLook.w); vColour = iLook.rgb; vAt = position.xy;
          // A beam starts at its lamps and is a little narrower than long. A pool lies around its middle.
          vec2 off = vBeam > 0.5 ? vec2(position.x * 0.55, position.y * 0.5 + 0.5) * iPlace.z : position.xy * iPlace.z;
          float s = sin(iPlace.w), c = cos(iPlace.w);
          vec2 at = iPlace.xy + vec2(off.x * c + off.y * s, off.y * c - off.x * s);
          gl_Position = vec4((at - uLampsAt.xy) / uLampsAt.z, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vAt; varying vec3 vColour; varying float vBeam;
        void main() {
          float light;
          if (vBeam > 0.5) {
            float ahead = vAt.y * 0.5 + 0.5, side = vAt.x * 0.55;
            // Two lamps side by side, whose light runs together farther out.
            float wide = 0.03 + ahead * 0.24;
            vec2 off = (vec2(side - 0.045, side + 0.045)) / wide;
            light = dot(exp(-off * off), vec2(0.62)) * smoothstep(0.0, 0.05, ahead) * (1.0 - ahead) * smoothstep(0.55, 0.45, abs(side));
          } else {
            float far = max(0.0, 1.0 - dot(vAt, vAt));
            light = far * far;
          }
          gl_FragColor = vec4(vColour * light, 1.0);
        }`,
    }));
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  /** `dark`: 0 by day, 1 at night. */
  begin(dark: number): void {
    this.uniforms.uNight.value = dark;
    this.count = 0;
  }

  get on(): boolean {
    return this.uniforms.uNight.value > 0;
  }

  /** Light around a point, `reach` metres to every side. */
  pool(x: number, z: number, reach: number, colour: readonly [number, number, number], strength: number): void {
    this.add(x, z, reach, 0, colour, strength, -1);
  }

  /** What a pair of headlights throws on the ground, `reach` metres ahead. */
  beam(x: number, z: number, turn: number, reach: number, colour: readonly [number, number, number], strength: number): void {
    this.add(x, z, reach, turn, colour, strength, 1);
  }

  private add(x: number, z: number, reach: number, turn: number, [r, g, b]: readonly [number, number, number], strength: number, kind: number): void {
    if (!this.on || this.count === MOST) return;
    this.place.setXYZW(this.count, x, z, reach, turn);
    const share = strength / BRIGHTEST;
    this.look.setXYZW(this.count, r * share, g * share, b * share, kind);
    this.count++;
  }

  /** Draws everything that was added, around a point of the ground. */
  draw(renderer: THREE.WebGLRenderer, x: number, z: number, reach: number): void {
    if (!this.on) return;
    // In whole pixels, so that edges do not crawl while the camera moves.
    const pixel = (reach * 2) / this.target.width;
    this.uniforms.uLampsAt.value.set(Math.round(x / pixel) * pixel, Math.round(z / pixel) * pixel, reach);
    this.quads.instanceCount = this.count;
    for (const a of [this.place, this.look]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * 4);
      a.needsUpdate = true;
    }
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(null);
  }
}
