// Brings the drawn picture to the screen. When fewer pixels are drawn than the screen has, the browser would only
// stretch them, which looks soft. This enlarges them with a sharpening filter instead, one cheap pass over the screen.
import * as THREE from 'three';

/** Pixels of a 4K screen. Beyond that nobody sees the difference, and the pass would no longer be cheap. */
const MOST_SHOWN = 3840 * 2160;
/** How much local contrast is added, 0 to 1: at full size, and when the picture has to be enlarged. More makes grass grainy. */
const GENTLE = 0.2;
const STRONG = 0.7;

/** Size of the picture on the page in whole pixels: those of the screen, unless they are too many. */
export function shownSize(width: number, height: number, density: number, drawn: number): [number, number] {
  const scale = Math.max(drawn, Math.min(density, Math.sqrt(MOST_SHOWN / Math.max(1, width * height))));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

/** By how many pixels of the screen one drawn pixel has to cover from side to side. */
export function strengthFor(enlarged: number): number {
  return GENTLE + (STRONG - GENTLE) * Math.max(0, Math.min(1, (enlarged - 1) / 0.5));
}

export class Sharpener {
  private readonly target: THREE.WebGLRenderTarget;
  private readonly material: THREE.ShaderMaterial;
  private readonly screen = new THREE.Scene();
  private readonly eye = new THREE.Camera();

  constructor() {
    this.target = new THREE.WebGLRenderTarget(1, 1, { samples: 4, resolveDepthBuffer: false, generateMipmaps: false });
    // The picture arrives here as finished screen colours, just as it would on the page. three.js does that only for
    // targets with this mark. The fixed format keeps the graphics card from converting the colours once more.
    (this.target as THREE.WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    this.target.texture.colorSpace = THREE.SRGBColorSpace;
    this.target.texture.internalFormat = 'RGBA8';
    this.material = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { uPicture: { value: this.target.texture }, uStep: { value: new THREE.Vector2() }, uStrength: { value: 0 } },
      vertexShader: 'varying vec2 vAt; void main() { vAt = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      // Contrast-adaptive: strong where neighbours are alike, weak at edges that are clear already, so none gets a bright rim.
      fragmentShader: /* glsl */ `
        uniform sampler2D uPicture; uniform vec2 uStep; uniform float uStrength;
        varying vec2 vAt;
        void main() {
          vec3 c = texture2D(uPicture, vAt).rgb;
          vec3 n = texture2D(uPicture, vAt + vec2(0.0, uStep.y)).rgb;
          vec3 s = texture2D(uPicture, vAt - vec2(0.0, uStep.y)).rgb;
          vec3 e = texture2D(uPicture, vAt + vec2(uStep.x, 0.0)).rgb;
          vec3 w = texture2D(uPicture, vAt - vec2(uStep.x, 0.0)).rgb;
          vec3 low = min(c, min(min(n, s), min(e, w)));
          vec3 high = max(c, max(max(n, s), max(e, w)));
          vec3 room = sqrt(clamp(min(low, 1.0 - high) / max(high, 0.001), 0.0, 1.0));
          // One weight for all three colours keeps the hue.
          float k = -room.g * mix(0.0, 0.2, uStrength);
          gl_FragColor = vec4(clamp((c + (n + s + e + w) * k) / (1.0 + 4.0 * k), 0.0, 1.0), 1.0);
        }`,
    });
    const triangle = new THREE.BufferGeometry();
    triangle.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const mesh = new THREE.Mesh(triangle, this.material);
    mesh.frustumCulled = false;
    this.screen.add(mesh);
  }

  /** `width` and `height` are the pixels to draw, `samples` how often each edge is looked at to smooth it. */
  setSize(width: number, height: number, shownWidth: number, samples: number): void {
    if (this.target.samples !== samples) {
      this.target.samples = samples;
      this.target.dispose();
    }
    this.target.setSize(width, height);
    this.material.uniforms.uStep!.value.set(1 / width, 1 / height);
    this.material.uniforms.uStrength!.value = strengthFor(shownWidth / width);
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(this.screen, this.eye);
  }
}
