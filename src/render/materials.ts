// One shader for every model and one for the ground, both built on three.js's own materials
// so that lights, shadows and tone mapping keep working. Fog of war, clouds and the power view are added to both.
import * as THREE from 'three';
import { RIG } from './rig.ts';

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
  /** Close-up surfaces, one per layer. */
  uSurface: { value: THREE.Texture };
  /** What the match did to the ground: earth, shade, burnt. */
  uWear: { value: THREE.Texture };
}

/** Layers of public/game/surfaces.webp, painted by tools/textures/surfaces.py. */
const SURFACE = { dryGrass: 0, greenGrass: 1, earth: 2, rock: 3, concrete: 4, metal: 5, cladding: 6, asphalt: 7, cells: 8, paint: 9, scrub: 10, armour: 11, cloth: 12 };

export function sharedUniforms(mapMetres: number, fog: THREE.Texture, surfaces: THREE.Texture, wear: THREE.Texture): Shared {
  return {
    uTime: { value: 0 },
    uNoise: { value: noiseTexture() },
    uFog: { value: fog },
    uMapSize: { value: mapMetres },
    uCloud: { value: 0 },
    uPower: { value: 0 },
    uTeams: { value: [new THREE.Color(0x9a9a92), new THREE.Color(0x1c4672), new THREE.Color(0x84261a)] },
    uSurface: { value: surfaces },
    uWear: { value: wear },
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

/** Only for fragment shaders. Gives a colour that tints what is below it, 1 on average, and the height of the surface. */
const SURFACES = /* glsl */ `
uniform highp sampler2DArray uSurface;
vec4 surface(vec2 at, int layer) {
  // Slightly sharper than the graphics card would choose.
  vec4 s = texture(uSurface, vec3(at, float(layer)), -0.3);
  return vec4(s.rgb * s.rgb * 4.0, s.a);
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
  if (kind > 18.5) { layer = ${SURFACE.cloth}; much = 0.9; metres = 1.0; }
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
    lamp = step(0.6, own) * inside * (0.35 + 0.65 * smoothstep(0.1, 0.9, storey)) * 0.5 * step(side.y, 0.75);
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
      .replace('#include <common>', `#include <common>\n${COMMON}\n${SURFACES}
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
        { float shade = cut ? 1.0 : vColour.a; float sun = sunShare(vWorld.xz);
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

/**
 * The surfaces of the ground again, about twice as large and turned. From the usual height the small ones blur away,
 * most of all on a phone. Only what covers a spot is read there, so this costs little.
 */
const LARGE_GROUND = /* glsl */ `
          {
            vec2 to = mat2(0.8, -0.6, 0.6, 0.8) * vWorld.xz;
            vec2 dx = dFdx(to) * 0.8, dy = dFdy(to) * 0.8;
            vec4 large = vec4(0.0);
            if (top.x > 0.01) large += top.x * largeSurface(to, dx, dy, 21.0, ${SURFACE.dryGrass});
            if (top.y > 0.01) large += top.y * largeSurface(to, dx, dy, 19.0, ${SURFACE.greenGrass});
            if (top.z > 0.01) large += top.z * largeSurface(to, dx, dy, 23.0, ${SURFACE.earth});
            if (top.w > 0.01) large += top.w * largeSurface(to, dx, dy, 37.0, ${SURFACE.rock});
            c *= mix(vec3(1.0), large.rgb, 0.4);
            // Darker clumps of grass with a clear edge.
            float clump = texture2D(uNoise, vWorld.xz * 0.031).g * 0.6 + texture2D(uNoise, to * 0.11).g * 0.4;
            float tufts = smoothstep(0.50, 0.56, clump + (large.a - 0.5) * 0.25 + (s0.a - 0.5) * 0.15);
            c = mix(c, c * vec3(0.66, 0.84, 0.56), tufts * 0.5 * (top.x + top.y) * (1.0 - bare) * (1.0 - wear.r));
          }`;

export function groundMaterial(shared: Shared, detailed: boolean, near: THREE.Texture, far: THREE.Texture, cover: THREE.Texture, origin: number, extent: number, nearRange: [number, number]): THREE.Material {
  const material = new THREE.MeshLambertMaterial();
  const half = shared.uMapSize.value / 2;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { uNear: { value: near }, uFar: { value: far }, uCover: { value: cover } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${COMMON}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld = transformed;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\n${SURFACES}
uniform sampler2D uNear, uFar, uCover, uWear;
vec4 largeSurface(vec2 at, vec2 dx, vec2 dy, float metres, int layer) {
  vec4 s = textureGrad(uSurface, vec3(at / metres, float(layer)), dx / metres, dy / metres);
  return vec4(s.rgb * s.rgb * 4.0, s.a);
}`)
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
          vec4 broad = texture2D(uNoise, mat2(0.95, 0.31, -0.31, 0.95) * vWorld.xz * 0.013);
          vec4 wear = texture2D(uWear, at / uMapSize);
          vec3 cover = texture2D(uCover, vec2(a.x, 1.0 - a.y)).rgb * step(0.0, min(rim.x, rim.y));
          float earth = max(cover.g, wear.r * (0.75 + 0.5 * broad.g));
          float rock = cover.b;
          float green = cover.r * (1.0 - earth);
          vec4 share = vec4(max(0.0, 1.0 - max(green, max(earth, rock))), green, earth, rock);
          c = mix(c, vec3(0.30, 0.225, 0.145), smoothstep(0.1, 0.9, wear.r) * 0.6 * (1.0 - rock));
          vec4 s0 = surface(vWorld.xz / 9.0, ${SURFACE.dryGrass});
          vec4 s1 = surface(vWorld.xz / 8.0, ${SURFACE.greenGrass});
          vec4 s2 = surface(vWorld.xz / 10.0, ${SURFACE.earth});
          vec4 s3 = surface(vWorld.xz / 17.0, ${SURFACE.rock});
          // Where two surfaces meet, the higher one shows: stones and tufts stick out instead of fading.
          vec4 up = share + vec4(s0.a, s1.a, s2.a, s3.a) * 0.45 * step(0.02, share);
          vec4 top = max(up - max(max(up.x, up.y), max(up.z, up.w)) + 0.22, 0.0);
          top /= top.x + top.y + top.z + top.w;
          c *= s0.rgb * top.x + s1.rgb * top.y + s2.rgb * top.z + s3.rgb * top.w;
          // Bare patches with weeds and stones break up wide meadows.
          vec4 s4 = surface(mat2(0.6, 0.8, -0.8, 0.6) * vWorld.xz / 11.0, ${SURFACE.scrub});
          float bare = smoothstep(0.50, 0.62, texture2D(uNoise, mat2(0.6, -0.8, 0.8, 0.6) * vWorld.xz * 0.021).g + (s4.a - 0.5) * 0.16) * (top.x + top.y);
          c = mix(c, mix(c, vec3(0.36, 0.29, 0.19), 0.35) / max(vec3(0.2), s0.rgb * top.x + s1.rgb * top.y + s2.rgb * top.z + s3.rgb * top.w) * s4.rgb, bare * 0.85);
          c *= 0.62 + 0.36 * broad.b;
          c = mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 0.92) * vec3(1.0, 1.0, 0.98);
          // Patches of a few metres, turned so that they never line up with the squares above.
          vec4 patches = texture2D(uNoise, mat2(0.8, 0.6, -0.6, 0.8) * vWorld.xz * 0.047);
          c *= 0.78 + 0.44 * mix(patches.r, patches.g, 0.5) * (1.0 + 0.3 * (patches.b - 0.5));
          c = mix(c, c * vec3(0.80, 0.97, 0.66), top.y * 0.6);
          // Grass bends in the wind: gusts roll over the meadows in rows. Each has a clear front, broken up by the blades,
          // and fades behind it. Soft on both sides they would look like fog. The steps of time fit into the hour of uTime.
          vec4 air = texture2D(uNoise, vWorld.xz * 0.0085 - uTime * vec2(0.035, 0.0125));
          float ripple = texture2D(uNoise, vWorld.xz * vec2(0.03, 0.05) - uTime * vec2(0.12, 0.05)).b;
          float along = fract(dot(vWorld.xz, vec2(0.066, 0.024)) - uTime * 0.35 + air.r * 3.0 + ripple * 0.5 + (max(s0.a, s1.a) - 0.6) * 0.35);
          float bent = along * along * along * smoothstep(1.0, 0.95, along) * smoothstep(0.40, 0.55, air.g * 0.6 + ripple * 0.4);
          c *= 1.0 + 0.22 * (bent - 0.12) * (top.x * 0.8 + top.y) * (1.0 - bare * 0.7);
          c *= 1.0 - 0.5 * wear.g * wear.g;
          ${detailed ? LARGE_GROUND : ''}
          c *= mix(vec3(1.0), vec3(0.80, 0.98, 0.84), top.y);
          c = mix(c, vec3(0.022, 0.02, 0.018), clamp(wear.b * (0.7 + 0.6 * s2.a), 0.0, 0.88));
          diffuseColor.rgb = c;
        }`)
      .replace('#include <aomap_fragment>', 'reflectedLight.directDiffuse *= sunShare(vWorld.xz);')
      .replace('#include <opaque_fragment>', `${powerView('0.0')}
        outgoingLight = veil(outgoingLight, vWorld.xz);
        #include <opaque_fragment>`);
  };
  return material;
}
