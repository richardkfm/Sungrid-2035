// One shader for every model and one for the ground, both built on three.js's own materials
// so that lights, shadows and tone mapping keep working. Fog of war and the power view are added to both.
import * as THREE from 'three';
import { LAMPLIGHT, type LampUniforms } from './lamps.ts';
import { RIG } from './rig.ts';

export interface Shared extends LampUniforms {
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
  /** Close-up surfaces, one per layer. */
  uSurface: { value: THREE.Texture };
  /** What the match did to the ground: earth, shade, burnt. */
  uWear: { value: THREE.Texture };
}

/** Layers of public/game/surfaces.webp, painted by tools/textures/surfaces.py. */
const SURFACE = { dryGrass: 0, greenGrass: 1, earth: 2, rock: 3, concrete: 4, metal: 5, cladding: 6, asphalt: 7, cells: 8, paint: 9, scrub: 10, armour: 11, cloth: 12, meadow: 13, stony: 14 };

/** Fog of war, wear and size come with the map. */
export function sharedUniforms(surfaces: THREE.Texture, lamps: LampUniforms): Shared {
  return {
    ...lamps,
    uTime: { value: 0 },
    uNoise: { value: noiseTexture() },
    uFog: { value: new THREE.Texture() },
    uMapSize: { value: 1 },
    uCloud: { value: 0 },
    uPower: { value: 0 },
    uTeams: { value: [new THREE.Color(0x9a9a92), new THREE.Color(0x1c4672), new THREE.Color(0x84261a)] },
    uSurface: { value: surfaces },
    uWear: { value: new THREE.Texture() },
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
uniform float uTime, uMapSize, uPower;
uniform sampler2D uNoise, uFog;
varying vec3 vWorld;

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

/** Only for fragment shaders. Gives a colour that tints what is below it, 1 on average, and the height of the surface. */
const SURFACES = /* glsl */ `
uniform highp sampler2DArray uSurface;
vec4 surface(vec2 at, int layer) {
  // Slightly sharper than the graphics card would choose.
  vec4 s = texture(uSurface, vec3(at, float(layer)), -0.3);
  return vec4(s.rgb * s.rgb * 4.0, s.a);
}`;

/** In the power view a building without power is nearly black. The violet of everything else comes with the tone curve, in tone.ts. */
const UNLIT = /* glsl */ `
  if (vInfo.x > 0.5 && vInfo.x < 1.5 && vInfo.w > 900.0 && vInfo.y < 0.5) outgoingLight *= 1.0 - 0.88 * uPower;`;

const MODEL_VERTEX = /* glsl */ `
attribute vec4 aColour;
attribute vec4 aSurface;
attribute float aSway;
/** Team (0 none, 1, 2), lights on, damage, construction height in metres. */
attribute vec4 iInfo;
varying vec4 vColour;
varying vec3 vPart;
varying vec3 vFacing;
/** Metres along a track, moving with it. */
varying float vLink;
flat varying vec4 vSurface;
flat varying vec4 vInfo;
`;

const PLACE = /* glsl */ `
#include <begin_vertex>
transformed = placed;
transformed.y = min(transformed.y, iInfo.w);
#ifdef USE_INSTANCING
  vec3 foot = instanceMatrix[3].xyz;
#else
  vec3 foot = modelMatrix[3].xyz;
#endif
// Trees lean with a gust, tremble in it and swing back.
float blow = gust(foot.xz);
transformed.xz += aSway * (vec2(sin(uTime * 1.3 + foot.x * 0.21 + foot.z * 0.13), cos(uTime * 1.1 + foot.x * 0.17)) * 0.14 + blow * vec2(0.30, 0.12) + blow * 0.07 * vec2(sin(uTime * 7.0 + position.y * 2.0 + foot.x), cos(uTime * 6.1 + position.x * 2.0)));
`;

const MODEL_COLOUR = /* glsl */ `
vec4 diffuseColor = vec4(1.0);
float lamp = 0.0, relief = 0.5; bool cut = false;
{
  vec3 c = vColour.rgb * vColour.rgb;
  float kind = vSurface.z;
  vec4 fine = texture2D(uNoise, vec2(vPart.x + vPart.y * 0.7, vPart.z - vPart.y * 0.6) * 0.09 + vInfo.x * 0.37);
  // The close-up surface lies flat on whichever side the face looks to.
  vec3 side = abs(vFacing);
  vec2 flatAt = side.y > max(side.x, side.z) ? vPart.xz : side.x > side.z ? vec2(vPart.z, -vPart.y) : vec2(vPart.x, -vPart.y);
  int layer = ${SURFACE.concrete};
  float much = 0.0, metres = 8.0;
  if (kind > 19.5) { // brick: joints up close, and from afar a wall of slightly uneven colour
    vec2 bond = flatAt * vec2(2.2, 5.0);
    bond.x += 0.5 * step(0.5, fract(bond.y * 0.5));
    vec2 joint = smoothstep(0.0, 0.16, 0.5 - abs(fract(bond) - 0.5));
    c *= (0.84 + 0.32 * fine.b) * mix(1.0, 0.72 + 0.34 * min(joint.x, joint.y), 1.0 - smoothstep(0.2, 0.7, max(length(dFdx(flatAt)), length(dFdy(flatAt))) * 5.0));
  }
  else if (kind > 18.5) { layer = ${SURFACE.cloth}; much = 0.9; metres = 1.0; }
  else if (kind > 17.5) { // armour: two more tones in large soft shapes over the paint, as on real vehicles
    layer = ${SURFACE.armour}; much = 0.95; metres = 3.0;
    vec4 shape = texture2D(uNoise, vec2(vPart.x * 0.8 + vPart.y * 0.5, vPart.z + vPart.y * 0.4) * 0.07 + 0.13);
    c = mix(c, c * vec3(1.55, 1.30, 0.95), smoothstep(0.53, 0.56, shape.g) * 0.8);
    c = mix(c, c * vec3(0.50, 0.56, 0.52), smoothstep(0.55, 0.58, shape.b) * 0.8);
  }
  else if (kind > 16.5) { layer = ${SURFACE.asphalt}; much = 1.0; metres = 12.0; }
  else if (kind > 15.5) { // window glass: rooms of one floor, a few of them lit from the ceiling
    float along = dot(vPart.xz, vec2(1.0, 0.83)) / 2.6; float own = fract(sin(dot(vec2(floor(along), floor(vPart.y / 2.8)), vec2(12.99, 78.23))) * 43758.5);
    float inside = smoothstep(0.02, 0.16, fract(along)) * smoothstep(0.98, 0.84, fract(along));
    float storey = fract(vPart.y / 2.8);
    c = mix(vec3(0.02, 0.045, 0.065), vec3(0.075, 0.125, 0.155), 0.5 + 0.5 * sin(vPart.y * 0.9 + own * 1.5));
    c = mix(vec3(0.16, 0.17, 0.18), c, smoothstep(0.012, 0.03, min(fract(along * 2.0), 1.0 - fract(along * 2.0))));
    // After dark more people switch their light on.
    lamp = (1.0 + uNight) * step(0.6 - 0.2 * uNight, own) * inside * (0.35 + 0.65 * smoothstep(0.1, 0.9, storey)) * 0.5 * step(side.y, 0.75);
  } else if (kind > 14.5) { // cladding: tall flat sheets on walls, long sheets on roofs
    // Walls have upright sheets. A roof has fewer, wider ones, and a tone of its own every few metres.
    layer = ${SURFACE.cladding}; much = 0.9; metres = side.y > max(side.x, side.z) ? 14.4 : 9.6;
    c *= 0.93 + 0.14 * fine.b;
  } else if (kind > 13.5) { // line of light in the colour of its player, with a slow pulse running along it
    vec3 own = vInfo.x > 1.5 ? vec3(1.0, 0.06, 0.02) : vInfo.x > 0.5 ? vec3(0.02, 0.26, 1.0) : c;
    c = own * (0.75 + 0.45 * sin(vPart.y * 0.9 + vPart.x * 0.35 + vPart.z * 0.35 - uTime * 2.2));
  } else if (kind > 11.5) {
    c = mix(c, uTeams[int(vInfo.x + 0.5)], step(12.5, kind) * step(0.5, vInfo.x));
    // By how rough it is: cloth, concrete, or painted and bare metal.
    if (vSurface.x > 224.0) { layer = ${SURFACE.earth}; much = 0.3; metres = 3.0; }
    else if (vSurface.x > 200.0) much = 0.9;
    else { layer = ${SURFACE.paint}; much = 0.85; metres = 4.0; }
  }
  else if (kind > 10.5) {
    // Track links: a gap between two links, and a bright worn bar in the middle of each.
    float link = abs(fract(vLink / 0.276) - 0.5);
    c *= mix(0.25, 1.0, smoothstep(0.5, 0.36, link)) + 1.5 * smoothstep(0.14, 0.08, link);
  } else if (kind > 9.5) { c = mix(c, uTeams[int(vInfo.x + 0.5)], step(0.5, vInfo.x)); layer = ${SURFACE.metal}; much = 0.7; }
  else if (kind > 7.5) { bool grown = c.g > c.r * 1.15; layer = grown ? ${SURFACE.greenGrass} : ${SURFACE.earth}; much = grown ? 0.9 : 0.55; }
  else if (kind > 6.5) c *= 0.72 + 0.62 * fine.g;
  else if (kind > 5.5) c *= 0.66 + 0.7 * smoothstep(0.42, 0.55, texture2D(uNoise, vPart.xz * 0.06 + vPart.y * 0.05).b);
  else if (kind > 4.5) c *= (0.72 + 0.5 * fine.b) * (0.7 + 0.3 * smoothstep(0.0, 0.06, abs(fract(flatAt.x * 3.0) - 0.5)));
  else if (kind > 3.5) c *= (0.78 + 0.4 * fine.r) * (0.8 + 0.2 * smoothstep(0.0, 0.35, abs(fract(vPart.y * 2.6) - 0.5)));
  else if (kind > 2.5) { much = 0.6; c *= 0.8 + 0.4 * fine.b; }
  else if (kind > 1.5) {
    layer = ${SURFACE.cells}; much = 1.0; metres = 2.4;
  } else if (vSurface.w < 0.5) { bool sheet = kind > 0.5 || vSurface.y > 60.0; layer = sheet ? ${SURFACE.metal} : ${SURFACE.concrete}; much = sheet ? 0.8 : 1.0; }
  if (vSurface.w > 0.5) c *= mix(0.05, 1.0, clamp(vInfo.y, 0.0, 1.0)); // a lamp that is off is dark glass
  vec4 close = surface(flatAt / metres, layer);
  c *= mix(vec3(1.0), close.rgb, much);
  relief = mix(0.5, close.a, much);
  if (kind > 11.5 && vSurface.w < 0.5) {
    // Dust from the ground on the lowest metre and a half, and dirt where little light gets in.
    float dust = smoothstep(1.7, 0.1, vPart.y + fine.r * 0.9) * step(side.y, 0.6) * (0.35 + 0.65 * fine.b);
    c = mix(c, vec3(0.24, 0.19, 0.125), dust * 0.42);
    c *= mix(vec3(0.70, 0.66, 0.60), vec3(1.0), smoothstep(0.25, 0.8, vColour.a + (fine.g - 0.5) * 0.3));
  }
  // Soot and bare metal on damaged parts.
  float hurt = smoothstep(0.62 - vInfo.z * 0.5, 0.75 - vInfo.z * 0.5, fine.r * 0.6 + fine.b * 0.4) * step(0.02, vInfo.z);
  c = mix(c, c * 0.18 + 0.008, hurt * 0.9);
  // The edge that is being built.
  if (vPart.y > vInfo.w - 0.12 && vInfo.z < 0.01) { c = vec3(0.75, 0.42, 0.08); lamp = 0.0; cut = vPart.y > vInfo.w - 0.01; }
  diffuseColor.rgb = c;
}
`;

export function modelMaterial(shared: Shared, physical: boolean): THREE.Material {
  const material = physical
    ? new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, envMapIntensity: 0.6 })
    : new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${COMMON}\n${MODEL_VERTEX}\n${RIG}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vec3 placed = position; pose(placed, objectNormal);
        if (placed.y > iInfo.w) objectNormal.y = abs(objectNormal.y); // pressed flat, so that it does not shadow itself`)
      .replace('#include <begin_vertex>', `${PLACE}
        vPart = aMotion.x > 0.5 ? position : transformed; vLink = aPivot.x - (aMotion.y > 0.5 ? iPose.y : iPose.x); vFacing = normal; vColour = aColour; vSurface = aSurface; vInfo = iInfo;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        #ifdef USE_INSTANCING
          vWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\n${SURFACES}\n${LAMPLIGHT}
        uniform vec3 uTeams[3];
        varying vec4 vColour; varying vec3 vPart; varying vec3 vFacing; varying float vLink; flat varying vec4 vSurface; flat varying vec4 vInfo;`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', MODEL_COLOUR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vSurface.x / 255.0, vSurface.z > 1.5 && vSurface.z < 2.5 ? 0.42 : 0.24, 1.0); roughnessFactor = clamp(roughnessFactor + (0.5 - relief) * 0.22, 0.2, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.y / 255.0;')
      // Leaves keep the normals of the whole crown on both of their sides.
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        if (vSurface.z > 6.5 && vSurface.z < 7.5) normal = normalize(vNormal);
        // Everything above the edge being built is pressed flat into it, so light it as one flat surface.
        if (cut) normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += (vec3(1.0, 0.62, 0.27) * lamp * 0.75 + diffuseColor.rgb * (vSurface.w / 12.0)) * vInfo.y;')
      .replace('#include <aomap_fragment>', `
        { float shade = cut ? 1.0 : vColour.a;
          reflectedLight.directDiffuse *= mix(1.0, shade, 0.45); reflectedLight.indirectDiffuse *= shade;
          #ifdef STANDARD
            reflectedLight.indirectSpecular *= shade;
          #endif
          reflectedLight.directDiffuse = moonlit(reflectedLight.directDiffuse); reflectedLight.indirectDiffuse = moonlit(reflectedLight.indirectDiffuse);
        }`)
      .replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * lampLight(vWorld, vPart.y);
        ${UNLIT}
        outgoingLight = veil(outgoingLight, vWorld.xz);
        #include <opaque_fragment>`);
  };
  return material;
}

/** For shadows: follows the same moving parts, swaying and construction height as the picture. */
export function modelDepthMaterial(shared: Shared): THREE.Material {
  const material = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: shared.uTime });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; attribute float aSway; attribute vec4 iInfo;' + RIG)
      .replace('#include <begin_vertex>', `vec3 placed = position, facing = vec3(0.0); pose(placed, facing);\n${PLACE}`);
  };
  return material;
}

/** A see-through building for choosing a place. */
export function ghostMaterial(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.42, depthWrite: false });
}

/** Bare ground and rock again, much larger: from high above the small surfaces blur away. Read only where they show. */
const LARGE_GROUND = /* glsl */ `
          vec2 dx = dFdx(turned), dy = dFdy(turned);
          if (top.z > 0.01) large += top.z * (largeSurface(turned, dx, dy, 40.0, ${SURFACE.stony}) - 1.0);
          if (top.w > 0.01) large += top.w * (largeSurface(turned, dx, dy, 37.0, ${SURFACE.rock}) - 1.0) * 0.6;`;

export function groundMaterial(shared: Shared, detailed: boolean, near: THREE.Texture, far: THREE.Texture, cover: THREE.Texture, origin: number, extent: number, nearRange: [number, number]): THREE.Material {
  const material = new THREE.MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { uNear: { value: near }, uFar: { value: far }, uCover: { value: cover }, uNearPart: { value: nearRange }, uFarPart: { value: [origin, extent] } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${COMMON}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld = transformed;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\n${SURFACES}\n${LAMPLIGHT}
uniform sampler2D uNear, uFar, uCover, uWear;
/** Where the two pictures start on the map, and how wide they are, in metres. */
uniform vec2 uNearPart, uFarPart;
vec3 largeSurface(vec2 at, vec2 dx, vec2 dy, float metres, int layer) {
  vec3 s = textureGrad(uSurface, vec3(at / metres, float(layer)), dx / metres * 0.8, dy / metres * 0.8).rgb;
  return s * s * 4.0;
}`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', /* glsl */ `
        vec4 diffuseColor = vec4(1.0);
        {
          vec2 at = vWorld.xz + uMapSize / 2.0;
          vec2 a = (at - uNearPart.x) / uNearPart.y;
          vec2 b = (at - uFarPart.x) / uFarPart.y;
          // Pictures start at their top edge.
          vec3 far = texture2D(uFar, vec2(b.x, 1.0 - b.y)).rgb;
          vec3 near = texture2D(uNear, vec2(a.x, 1.0 - a.y)).rgb;
          vec2 rim = min(a, 1.0 - a);
          vec3 c = mix(far, near, smoothstep(0.0, 0.02, min(rim.x, rim.y)));
          vec4 broad = texture2D(uNoise, mat2(0.95, 0.31, -0.31, 0.95) * vWorld.xz * 0.013);
          vec4 wear = texture2D(uWear, at / uMapSize);
          vec3 cover = texture2D(uCover, vec2(a.x, 1.0 - a.y)).rgb * step(0.0, min(rim.x, rim.y));
          // The meadow as it looks from high above. Its tufts also tear the edges between grass and bare ground.
          vec2 turned = mat2(0.8, -0.6, 0.6, 0.8) * vWorld.xz;
          vec4 meadow = surface(turned / 46.0, ${SURFACE.meadow});
          // Seen in another size and direction elsewhere, so that no tuft comes back at regular distances.
          meadow = mix(meadow, surface(mat2(0.4, 0.917, -0.917, 0.4) * vWorld.xz / 61.0, ${SURFACE.meadow}), smoothstep(0.42, 0.58, broad.a));
          cover = smoothstep(0.25, 0.75, cover + (meadow.a - 0.4) * vec3(0.5, -0.5, 0.0));
          float earth = max(cover.g, wear.r * (0.75 + 0.5 * broad.g));
          float rock = cover.b;
          float green = cover.r * (1.0 - earth);
          vec4 share = vec4(max(0.0, 1.0 - max(green, max(earth, rock))), green, earth, rock);
          c = mix(c, vec3(0.30, 0.225, 0.145), smoothstep(0.1, 0.9, wear.r) * 0.6 * (1.0 - rock));
          vec4 s0 = surface(vWorld.xz / 9.0, ${SURFACE.dryGrass});
          vec4 s1 = surface(vWorld.xz / 8.0, ${SURFACE.greenGrass});
          vec4 s2 = surface(vWorld.xz / 10.0, ${SURFACE.earth});
          // Bare ground changes between pebbles and cracked soil with weeds.
          s2 = mix(s2, surface(mat2(0.6, 0.8, -0.8, 0.6) * vWorld.xz / 11.0, ${SURFACE.scrub}), smoothstep(0.35, 0.6, broad.g));
          vec4 s3 = surface(vWorld.xz / 17.0, ${SURFACE.rock});
          // Where two surfaces meet, the higher one shows: stones and tufts stick out instead of fading.
          vec4 up = share + vec4(s0.a, s1.a, s2.a, s3.a) * 0.45 * step(0.02, share);
          vec4 top = max(up - max(max(up.x, up.y), max(up.z, up.w)) + 0.22, 0.0);
          top /= top.x + top.y + top.z + top.w;
          c *= s0.rgb * top.x + s1.rgb * top.y + s2.rgb * top.z + s3.rgb * top.w;
          c *= 0.73 + 0.14 * broad.b;
          // Calm colours, with a slow change from straw to olive, so that green and dry meadows belong together.
          c = mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 0.80) * mix(vec3(1.0), mix(vec3(1.05, 1.0, 0.95), vec3(0.90, 0.99, 0.88), smoothstep(0.3, 0.7, broad.r)), top.x + top.y);
          // Patches of a few metres, turned so that they never line up with the squares above.
          vec4 patches = texture2D(uNoise, mat2(0.8, 0.6, -0.6, 0.8) * vWorld.xz * 0.047);
          c *= 0.91 + 0.18 * mix(patches.r, patches.g, 0.5);
          c = mix(c, c * vec3(0.86, 0.97, 0.76), top.y * 0.6);
          c *= 1.0 - 0.5 * wear.g * wear.g;
          vec3 large = vec3(1.0) + (top.x + top.y) * (meadow.rgb - 1.0);
          ${detailed ? LARGE_GROUND : ''}
          // Close to the ground the blades and pebbles tell enough. One pixel covers about 15 cm at the usual height.
          c *= mix(vec3(1.0), large, mix(0.25, 0.45, smoothstep(0.03, 0.12, length(fwidth(vWorld.xz)))));
          c *= mix(vec3(1.0), vec3(0.88, 0.97, 0.88), top.y);
          c = mix(c, vec3(0.022, 0.02, 0.018), clamp(wear.b * (0.7 + 0.6 * s2.a), 0.0, 0.88));
          diffuseColor.rgb = c;
        }`)
      .replace('#include <opaque_fragment>', `outgoingLight = moonlit(outgoingLight) + diffuseColor.rgb * lampLight(vWorld, 0.0);
        outgoingLight = veil(outgoingLight, vWorld.xz);
        #include <opaque_fragment>`);
  };
  return material;
}

/** Canals. Still water that mirrors the sky, with the faintest trace of wind on it. */
export function waterMaterial(shared: Shared, physical: boolean): THREE.Material {
  const material = physical ? new THREE.MeshStandardMaterial({ color: 0x3c5254, roughness: 0.2, envMapIntensity: 0.55 }) : new THREE.MeshLambertMaterial({ color: 0x4d666b });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${COMMON}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld = transformed;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\n${LAMPLIGHT}`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `vec4 diffuseColor = vec4(diffuse, opacity);
        diffuseColor.rgb *= 0.9 + 0.2 * texture2D(uNoise, vWorld.xz * 0.008).r;`)
      .replace('#include <opaque_fragment>', `outgoingLight = moonlit(outgoingLight) + diffuseColor.rgb * lampLight(vWorld, 0.0);
        outgoingLight = veil(outgoingLight, vWorld.xz);
        #include <opaque_fragment>`);
  };
  return material;
}
