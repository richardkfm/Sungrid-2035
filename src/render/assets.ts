// Loads the models and the ground of a map from public/game/.
import * as THREE from 'three';

interface ModelEntry {
  v: number;
  n: number;
  i: number;
  k: number;
  /** Where the list of motions starts, for models with moving parts. */
  a?: number;
  lo: [number, number, number];
  hi: [number, number, number];
}

export interface Model {
  geometry: THREE.BufferGeometry;
  height: number;
  radius: number;
}

export interface Ground {
  /** Side of the ground in metres and where it starts, in map metres. */
  extent: number;
  origin: number;
  samples: number;
  heights: Float32Array;
  nearRange: [number, number];
  near: THREE.Texture;
  far: THREE.Texture;
  /** What covers the ground of the near picture: green grass, earth, rock. */
  cover: THREE.Texture;
  /** Models standing on the map for the eye only: x, z and height, turn, size. */
  props: Record<string, [number, number, number, number, number][]>;
  /** Canals and bridges: left, top, right, bottom and height, in map metres. Units on a bridge stand on its deck. */
  water: [number, number, number, number, number][];
  decks: [number, number, number, number, number][];
}

export interface Assets {
  models: Map<string, Model>;
  /** Names of models that stand in for others on the map that is shown. */
  looks: Map<string, string>;
  /** Close-up surfaces, in the order of `SURFACE` in materials.ts. */
  surfaces: THREE.Texture;
}

const fetchOk = async (url: string): Promise<Response> => {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`Could not load ${url} (${answer.status})`);
  return answer;
};

interface ModelIndex { unit: number; stride: number; models: Record<string, ModelEntry> }

/** The models and surfaces every map needs. `each` is called for every finished file. */
export async function loadAssets(base: string, each: () => void): Promise<Assets> {
  const [models, surfaces] = await Promise.all([loadModels(`${base}models`, each), loadSurfaces(`${base}surfaces.webp`).then(told(each))]);
  return { models, surfaces, looks: new Map() };
}

/** Files that come with a map, for the bar that shows how far the loading is. */
export const FILES = 8;

/** The ground of a map, and the models that only this map has. */
export async function loadGround(base: string, map: string, assets: Promise<Assets>, each: () => void): Promise<Ground> {
  const [place, heights, near, far, cover] = await Promise.all([
    fetchOk(`${base}${map}.json`).then((r) => r.json() as Promise<{ extent: number; origin: number; samples: number; near: [number, number]; props: Ground['props']; models?: true; water?: Ground['water']; decks?: Ground['decks'] }>).then(told(each)),
    fetchOk(`${base}${map}-height.bin`).then((r) => r.arrayBuffer()).then(told(each)),
    loadPicture(`${base}${map}-near.jpg`).then(told(each)),
    loadPicture(`${base}${map}-far.jpg`).then(told(each)),
    loadPicture(`${base}${map}-cover.webp`, THREE.NoColorSpace).then(told(each)),
  ]);
  const [{ models }, own] = await Promise.all([assets, place.models ? loadModels(`${base}${map}-models`, () => undefined) : new Map<string, Model>()]);
  for (const [name, model] of own) models.set(name, model);
  return {
    extent: place.extent, origin: place.origin, samples: place.samples, nearRange: place.near, props: place.props, water: place.water ?? [], decks: place.decks ?? [], near, far, cover,
    heights: Float32Array.from(new Int16Array(heights), (cm) => cm / 100),
  };
}

const told = <T>(each: () => void) => (result: T): T => {
  each();
  return result;
};

async function loadModels(path: string, each: () => void): Promise<Map<string, Model>> {
  const [index, bytes] = await Promise.all([
    fetchOk(`${path}.json`).then((r) => r.json() as Promise<ModelIndex>).then(told(each)),
    fetchOk(`${path}.bin`).then((r) => r.arrayBuffer()).then(told(each)),
  ]);
  return new Map(Object.entries(index.models).map(([name, entry]) => [name, unpack(bytes, entry, index.unit, index.stride)]));
}

async function loadPicture(url: string, colours: string = THREE.SRGBColorSpace): Promise<THREE.Texture> {
  const texture = await new THREE.TextureLoader().loadAsync(url);
  texture.colorSpace = colours;
  texture.anisotropy = 4;
  return texture;
}

/** A tall picture of squares becomes one texture with a layer per square. */
async function loadSurfaces(url: string): Promise<THREE.Texture> {
  const picture = await new THREE.ImageLoader().loadAsync(url);
  const side = picture.width;
  // WebGL reads the rows of a picture straight into the layers. The types of three.js only know arrays.
  const texture = new THREE.DataArrayTexture(picture as unknown as Uint8Array<ArrayBuffer>, side, side, picture.height / side);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Turns the packed 20-byte vertices into attributes, and the modelling axes (z up, front -y) into the scene's (y up, front +z). */
function unpack(bytes: ArrayBuffer, m: ModelEntry, unit: number, stride: number): Model {
  const data = new DataView(bytes, m.v, m.n * stride);
  const position = new Float32Array(m.n * 3);
  const normal = new Int8Array(m.n * 3);
  const colour = new Uint8Array(m.n * 4);
  const surface = new Uint8Array(m.n * 4);
  const sway = new Uint8Array(m.n);
  for (let i = 0; i < m.n; i++) {
    const at = i * stride;
    position[i * 3] = data.getInt16(at, true) / unit;
    position[i * 3 + 1] = data.getInt16(at + 4, true) / unit;
    position[i * 3 + 2] = -data.getInt16(at + 2, true) / unit;
    sway[i] = data.getUint8(at + 6);
    normal[i * 3] = data.getInt8(at + 8);
    normal[i * 3 + 1] = data.getInt8(at + 10);
    normal[i * 3 + 2] = -data.getInt8(at + 9);
    for (let j = 0; j < 4; j++) {
      colour[i * 4 + j] = data.getUint8(at + 12 + j);
      surface[i * 4 + j] = data.getUint8(at + 16 + j);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3, true));
  geometry.setAttribute('aColour', new THREE.BufferAttribute(colour, 4, true));
  geometry.setAttribute('aSurface', new THREE.BufferAttribute(surface, 4));
  geometry.setAttribute('aSway', new THREE.BufferAttribute(sway, 1, true));
  geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes.slice(m.i, m.i + m.k * 2)), 1));
  if (m.a !== undefined) {
    const motion = new DataView(bytes, m.a);
    const pivot = new Float32Array(m.n * 3);
    const kind = new Uint8Array(m.n * 4);
    for (let i = 0; i < m.n; i++) {
      const part = data.getUint8(i * stride + 7);
      if (part === 0) continue;
      const at = (part - 1) * 12;
      pivot[i * 3] = motion.getInt16(at, true) / unit;
      pivot[i * 3 + 1] = motion.getInt16(at + 4, true) / unit;
      pivot[i * 3 + 2] = -motion.getInt16(at + 2, true) / unit;
      for (let j = 0; j < 4; j++) kind[i * 4 + j] = motion.getUint8(at + 8 + j);
    }
    geometry.setAttribute('aPivot', new THREE.BufferAttribute(pivot, 3));
    geometry.setAttribute('aMotion', new THREE.BufferAttribute(kind, 4));
  }
  const radius = Math.hypot(Math.max(-m.lo[0], m.hi[0]), Math.max(-m.lo[1], m.hi[1]), m.hi[2]);
  return { geometry, height: m.hi[2], radius };
}
