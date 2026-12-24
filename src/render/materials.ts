// One shader for every model and one for the ground, both built on three.js's own materials
// so that lights, shadows and tone mapping keep working. Fog of war, clouds and the power view are added to both.
import * as THREE from 'three';

export interface Shared {
  uTime: { value: number };
  uNoise: { value: THREE.Texture };
  /** Red channel: 0 never seen, 0.5 seen before, 1 in sight. */
  uFog: { value: THREE.Texture };
  uMapSize: { value: number };
  /** 0 clear sky, 1 overcast. */
  uCloud: { value: number };
  /** 0 normal picture, 1 power view. */
  uPower: { value: number };
  uTeams: { value: THREE.Color[] };
}

export function sharedUniforms(mapMetres: number, fog: THREE.Texture): Shared {
  return {
    uTime: { value: 0 },
    uNoise: { value: noiseTexture() },
    uFog: { value: fog },
    uMapSize: { value: mapMetres },
    uCloud: { value: 0 },
    uPower: { value: 0 },
    uTeams: { value: [new THREE.Color(0x9a9a92), new THREE.Color(0x1f6fc4), new THREE.Color(0xb8321c)] },
  };
}

/** Tiling noise: four independent octave sums in the four channels. */
function noiseTexture(): THREE.Texture {
  const size = 256;
  const sums = [0, 1, 2, 3].map(() => new Float32Array(size * size));
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const sum of sums) {
    for (let cells = 4, weight = 0.5; cells <= 64; cells *= 2, weight *= 0.55) {
      const grid = Float32Array.from({ length: cells * cells }, random);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const gx = (x / size) * cells;
          const gy = (y / size) * cells;
          const x0 = Math.floor(gx);
          const y0 = Math.floor(gy);
          const fx = (gx - x0) ** 2 * (3 - 2 * (gx - x0));
          const fy = (gy - y0) ** 2 * (3 - 2 * (gy - y0));
          const at = (a: number, b: number) => grid[(b % cells) * cells + (a % cells)]!;
          const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
          const low = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
          sum[y * size + x]! += (top * (1 - fy) + low * fy) * weight;
        }
      }
    }
  }
  const pixels = new Uint8Array(size * size * 4);
  sums.forEach((sum, channel) => {
    let low = Infinity;
    let high = -Infinity;
    for (const v of sum) [low, high] = [Math.min(low, v), Math.max(high, v)];
    sum.forEach((v, i) => (pixels[i * 4 + channel] = ((v - low) / (high - low)) * 255));
  });
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

const COMMON = /* glsl */ `
uniform float uTime, uMapSize, uCloud, uPower;
uniform sampler2D uNoise, uFog;
varying vec3 vWorld;
/** Drifting cloud shadows: a few in clear weather, a closed cover when it is overcast. */
float sunShare(vec2 at) {
  float n = texture2D(uNoise, at * 0.0011 + uTime * vec2(0.0016, 0.0007)).r;
  return 1.0 - 0.5 * smoothstep(0.62, 0.78, n) * (1.0 - uCloud);
}
vec3 veil(vec3 colour, vec2 at) {
  vec2 uv = at / uMapSize + 0.5;
  vec2 outside = max(abs(uv - 0.5) - 0.5, 0.0) * uMapSize;
  float seen = texture2D(uFog, clamp(uv, 0.0, 1.0)).r;
  // The country around the map is never fogged as heavily as unseen ground inside it.
  seen = mix(seen, 0.55, clamp(max(outside.x, outside.y) / 24.0, 0.0, 1.0));
  float grey = dot(colour, vec3(0.3, 0.6, 0.1));
  colour = mix(mix(vec3(grey), colour, 0.75) * vec3(0.88, 0.95, 1.0), colour, smoothstep(0.55, 1.0, seen));
  colour *= mix(0.5, 1.0, smoothstep(0.0, 1.0, seen));
  return colour;
}`;

const powerView = (keep: string) => /* glsl */ `
  { float g = dot(outgoingLight, vec3(0.3, 0.6, 0.1)); outgoingLight = mix(outgoingLight, mix((g * 0.45 + 0.09) * vec3(0.50, 0.60, 0.68), outgoingLight, ${keep}), uPower); }`;

const MODEL_VERTEX = /* glsl */ `
attribute vec4 aColour;
attribute vec4 aSurface;
attribute float aSway;
/** Team (0 none, 1, 2), lights on, damage, construction height in metres. */
attribute vec4 iInfo;
varying vec4 vColour;
varying vec3 vPart;
flat varying vec4 vSurface;
flat varying vec4 vInfo;
`;

const PLACE = /* glsl */ `
#include <begin_vertex>
transformed.y = min(transformed.y, iInfo.w);
#ifdef USE_INSTANCING
  vec3 foot = instanceMatrix[3].xyz;
#else
  vec3 foot = modelMatrix[3].xyz;
#endif
transformed.xz += aSway * vec2(sin(uTime * 1.3 + foot.x * 0.21 + foot.z * 0.13), cos(uTime * 1.1 + foot.x * 0.17)) * 0.16;
`;

const MODEL_COLOUR = /* glsl */ `
vec4 diffuseColor = vec4(1.0);
{
  vec3 c = vColour.rgb * vColour.rgb;
  float kind = vSurface.z;
  vec4 fine = texture2D(uNoise, vec2(vPart.x + vPart.y * 0.7, vPart.z - vPart.y * 0.6) * 0.09 + vInfo.x * 0.37);
  if (kind > 9.5) c = mix(c, uTeams[int(vInfo.x + 0.5)], step(0.5, vInfo.x));
  else if (kind > 6.5 && kind < 7.5) c *= 0.72 + 0.62 * fine.g;
  else if (kind > 5.5 && kind < 6.5) c *= 0.66 + 0.7 * smoothstep(0.42, 0.55, texture2D(uNoise, vPart.xz * 0.06 + vPart.y * 0.05).b);
  else if (kind > 3.5 && kind < 4.5) c *= (0.78 + 0.4 * fine.r) * (0.8 + 0.2 * smoothstep(0.0, 0.35, abs(fract(vPart.y * 2.6) - 0.5)));
  else if (kind > 2.5 && kind < 3.5) c *= 0.75 + 0.5 * fine.b;
  else if (kind > 1.5 && kind < 2.5) {
    vec2 cell = abs(fract(vPart.xz * vec2(0.8, 0.8)) - 0.5);
    c = mix(c, vec3(0.16, 0.2, 0.26), smoothstep(0.46, 0.485, max(cell.x, cell.y)) * 0.6);
  } else c *= 0.84 + 0.32 * fine.a;
  // Soot and bare metal on damaged parts.
  float hurt = smoothstep(0.62 - vInfo.z * 0.5, 0.75 - vInfo.z * 0.5, fine.r * 0.6 + fine.b * 0.4) * step(0.02, vInfo.z);
  c = mix(c, c * 0.18 + 0.008, hurt * 0.9);
  // The edge that is being built.
  c = mix(c, vec3(0.75, 0.42, 0.08), step(0.0, vPart.y - vInfo.w + 0.12) * step(vInfo.z, 0.01));
  diffuseColor.rgb = c;
}
`;

export function modelMaterial(shared: Shared, physical: boolean): THREE.Material {
  const material = physical
    ? new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, envMapIntensity: 0.55 })
    : new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${COMMON}\n${MODEL_VERTEX}`)
      .replace('#include <begin_vertex>', `${PLACE}
        vPart = transformed; vColour = aColour; vSurface = aSurface; vInfo = iInfo;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        #ifdef USE_INSTANCING
          vWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}
        uniform vec3 uTeams[3];
        varying vec4 vColour; varying vec3 vPart; flat varying vec4 vSurface; flat varying vec4 vInfo;`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', MODEL_COLOUR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vSurface.x / 255.0, vSurface.z > 1.5 && vSurface.z < 2.5 ? 0.42 : 0.24, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.y / 255.0;')
      // Leaves keep the normals of the whole crown on both of their sides.
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        if (vSurface.z > 6.5 && vSurface.z < 7.5) normal = normalize(vNormal);`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * (vSurface.w / 12.0) * vInfo.y;')
      .replace('#include <aomap_fragment>', `
        { float shade = vColour.a; float sun = sunShare(vWorld.xz);
          reflectedLight.directDiffuse *= mix(1.0, shade, 0.45) * sun; reflectedLight.indirectDiffuse *= shade;
          #ifdef STANDARD
            reflectedLight.directSpecular *= sun; reflectedLight.indirectSpecular *= shade;
          #endif
        }`)
      .replace('#include <opaque_fragment>', `${powerView('0.55')}
        outgoingLight = veil(outgoingLight, vWorld.xz);
        #include <opaque_fragment>`);
  };
  return material;
}

/** For shadows: follows the same swaying and construction height as the picture. */
export function modelDepthMaterial(shared: Shared): THREE.Material {
  const material = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: shared.uTime });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; attribute float aSway; attribute vec4 iInfo;')
      .replace('#include <begin_vertex>', PLACE);
  };
  return material;
}

/** A see-through building for choosing a place. */
export function ghostMaterial(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.42, depthWrite: false });
}

export function groundMaterial(shared: Shared, near: THREE.Texture, far: THREE.Texture, origin: number, extent: number, nearRange: [number, number]): THREE.Material {
  const material = new THREE.MeshLambertMaterial();
  const half = shared.uMapSize.value / 2;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { uNear: { value: near }, uFar: { value: far } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${COMMON}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld = transformed;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\nuniform sampler2D uNear, uFar;`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', /* glsl */ `
        vec4 diffuseColor = vec4(1.0);
        {
          vec2 at = vWorld.xz + ${half.toFixed(1)};
          vec2 a = (at - ${nearRange[0].toFixed(1)}) / ${nearRange[1].toFixed(1)};
          vec2 b = (at - ${origin.toFixed(1)}) / ${extent.toFixed(1)};
          // Pictures start at their top edge.
          vec3 far = texture2D(uFar, vec2(b.x, 1.0 - b.y)).rgb;
          vec3 near = texture2D(uNear, vec2(a.x, 1.0 - a.y)).rgb;
          vec2 rim = min(a, 1.0 - a);
          vec3 c = mix(far, near, smoothstep(0.0, 0.02, min(rim.x, rim.y)));
          // Turned against each other, so the squares of the noise never line up.
          vec4 blades = texture2D(uNoise, mat2(0.8, 0.6, -0.6, 0.8) * vWorld.xz * 0.31);
          vec4 tufts = texture2D(uNoise, mat2(0.45, -0.89, 0.89, 0.45) * vWorld.xz * 0.067);
          vec4 broad = texture2D(uNoise, mat2(0.95, 0.31, -0.31, 0.95) * vWorld.xz * 0.013);
          float grain = (blades.r + blades.g + blades.b) / 3.0;
          float tuft = smoothstep(0.45, 0.72, tufts.r) * smoothstep(0.3, 0.6, tufts.a);
          c *= vec3(0.80, 0.84, 0.80) * (0.42 + 0.85 * grain + 0.3 * broad.b);
          c = mix(c, c * vec3(0.62, 0.86, 0.46), tuft * 0.75);
          c = mix(c, c * vec3(0.8, 0.98, 0.66), smoothstep(0.4, 0.8, broad.g) * 0.6);
          diffuseColor.rgb = c;
        }`)
      .replace('#include <aomap_fragment>', 'reflectedLight.directDiffuse *= sunShare(vWorld.xz);')
      .replace('#include <opaque_fragment>', `${powerView('0.0')}
        outgoingLight = veil(outgoingLight, vWorld.xz);
        #include <opaque_fragment>`);
  };
  return material;
}
