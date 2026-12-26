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
  props: Record<string, [number, number, number, number, number][]>;
}

export interface Assets {
  models: Map<string, Model>;
  ground: Ground;
  /** Close-up surfaces, in the order of `SURFACE` in materials.ts. */
  surfaces: THREE.Texture;
}

const fetchOk = async (url: string): Promise<Response> => {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`Could not load ${url} (${answer.status})`);
  return answer;
};

export async function loadAssets(base: string, map: string, progress: (share: number) => void): Promise<Assets> {
  let finished = 0;
  const count = <T>(work: Promise<T>): Promise<T> => work.then((result) => {
    progress(++finished / 8);
    return result;
  });
  const [index, bytes, place, heights, near, far, cover, surfaces] = await Promise.all([
    count(fetchOk(`${base}models.json`).then((r) => r.json() as Promise<{ unit: number; stride: number; models: Record<string, ModelEntry> }>)),
    count(fetchOk(`${base}models.bin`).then((r) => r.arrayBuffer())),
    count(fetchOk(`${base}${map}.json`).then((r) => r.json() as Promise<{ extent: number; origin: number; samples: number; near: [number, number]; props: Ground['props'] }>)),
    count(fetchOk(`${base}${map}-height.bin`).then((r) => r.arrayBuffer())),
    count(loadPicture(`${base}${map}-near.jpg`)),
    count(loadPicture(`${base}${map}-far.jpg`)),
    count(loadPicture(`${base}${map}-cover.webp`, THREE.NoColorSpace)),
    count(loadSurfaces(`${base}surfaces.webp`)),
  ]);
  const models = new Map<string, Model>();
  for (const [name, entry] of Object.entries(index.models)) models.set(name, unpack(bytes, entry, index.unit, index.stride));
  return {
    models,
    surfaces,
    ground: {
      extent: place.extent, origin: place.origin, samples: place.samples, nearRange: place.near, props: place.props, near, far, cover,
      heights: Float32Array.from(new Int16Array(heights), (cm) => cm / 100),
    },
  };
}

async function loadPicture(url: string, colours: string = THREE.SRGBColorSpace): Promise<THREE.Texture> {
  const texture = await new THREE.TextureLoader().loadAsync(url);
  texture.colorSpace = colours;
  texture.anisotropy = 8;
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
