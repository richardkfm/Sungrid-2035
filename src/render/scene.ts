// The 3D picture of a match. It gets the player's view ten times a second and draws smooth movement in between.
import * as THREE from 'three';
import { maps, rules, type MapId } from '../data/index.ts';
import { worksAlone } from '../sim/grid.ts';
import { windPermille } from '../sim/surroundings.ts';
import { CELL_CM, type MapData } from '../sim/types.ts';
import type { BuildingView, PlayerView, UnitView } from '../sim/view.ts';
import type { GameEvent } from '../sim/world.ts';
import type { Assets, Ground } from './assets.ts';
import { CameraRig, TOWNS } from './camera.ts';
import { Crowd, PLAIN, type Info } from './crowd.ts';
import { Effects, spread } from './effects.ts';
import { FLOCK, cellOf, driftOf, flockOf, type Spot } from './flock.ts';
import { Markers, Ribbons, circle, type Ribbon } from './markers.ts';
import { ghostMaterial, groundMaterial, modelDepthMaterial, modelMaterial, sharedUniforms, waterMaterial, type Shared } from './materials.ts';
import { CLOCK, ease, follow, followTurn, recoil, settle, tiltFor, type Follower, type Pose, type Springs } from './rig.ts';
import { Lamps } from './lamps.ts';
import { Life } from './life.ts';
import { Pace } from './pace.ts';
import { Sharpener, shownSize } from './sharpen.ts';
import { SQUAD, dying, march, muster, poseOf, type Soldier } from './squad.ts';
import { showPower, useOwnTones } from './tone.ts';
import { Trails } from './trails.ts';
import { Wear } from './wear.ts';
import { HULK_MS, Wrecks, hullAt } from './wrecks.ts';

export type Quality = 'low' | 'medium' | 'high';
/** `pixels` is the most for each unit of the page in both directions, `budget` the most for the whole screen. */
const QUALITY = {
  low: { physical: false, shadows: 0, pixels: 1, budget: Infinity, antialias: false, smoke: 0.5 },
  // Sharp on a phone, whose small screen packs many pixels, without asking four times the work of a large one.
  medium: { physical: true, shadows: 1536, pixels: 2, budget: 2_000_000, antialias: true, smoke: 1 },
  high: { physical: true, shadows: 3072, pixels: 2, budget: Infinity, antialias: true, smoke: 1 },
};

/** Cables. Violet carries power, red leads to the market at a Grid Link, grey is dead. */
const LIVE: Omit<Ribbon, 'points'> = { colour: [0.561, 0.42, 1], pulse: [0.937, 0.91, 1], speed: 16, dashed: false };
const TO_MARKET: Omit<Ribbon, 'points'> = { colour: [0.878, 0.235, 0.153], pulse: [1, 0.84, 0.79], speed: 16, dashed: false };
const DEAD: Omit<Ribbon, 'points'> = { colour: [0.56, 0.545, 0.61], speed: 0, dashed: true, thin: 0.6 };
const ENEMY: Omit<Ribbon, 'points'> = { colour: [0.93, 0.66, 0.3], speed: 0, dashed: false, thin: 0.6 };

/** What the interface wants highlighted. */
export interface Highlights {
  selected: Set<number>;
  hovered: number;
  /** Shows the cables. */
  power: boolean;
  /** Turns the whole picture violet, so that only the grid stands out. */
  violet: boolean;
  /** Hubs that are gone, and the buildings they joined. */
  lost: { x: number; z: number; joined: number[] }[];
  /** Metres and radians, like everything below. */
  ghost: { type: string; x: number; z: number; ok: boolean; cables: number[] } | undefined;
  /** Recent orders, shown as a shrinking ring. */
  pings: { x: number; z: number; age: number; hostile: boolean }[];
}

interface Actor {
  x: Follower;
  z: Follower;
  y: number;
  /** Where the hull and the turret point. */
  hull: Follower;
  turret: Follower;
  /** Where the last shot went. Turrets turn there quickly, but not at once. */
  aim: number;
  /** How high the target of the last shot was, in radians. */
  aimHigh: number;
  aimUntil: number;
  /** An enemy who is close, although nobody fires yet: where it is, in metres. */
  watch: { x: number; z: number } | undefined;
  /** Fades after a hit, from 1 to 0. */
  flinch: number;
  /** How far the gun is raised. */
  raised: number;
  moving: boolean;
  /** Metres per second along the hull, smoothed. */
  pace: number;
  /** Metres driven on both sides, or the angle of the rotors and their tilt. For buildings: their clock. */
  left: number;
  right: number;
  steer: number;
  /** Slope of the ground under the hull: nose down, left side up. */
  slopeX: number;
  slopeZ: number;
  /** How fast the machines of a building run, and how busy its cranes and robots are, 0 to 1. */
  power: number;
  busy: number;
  firedAt: number;
  /** How far the bed of a hauler is tipped, or a door is open, 0 to 1. */
  tipped: number;
  tipUntil: number;
  /** Share of the bed that is full. */
  load: number;
  /** The loading crane: how far it is unfolded, and its turn. */
  crane: number;
  craneTurn: number;
  loadUntil: number;
  springs: Springs;
  /** The Swarm Hangar where a Swarm reloads, and how far its drones have settled into the cells, 0 to 1. */
  berth: Spot | undefined;
  parked: number;
  soldiers: Soldier[] | undefined;
  /** Soldiers of a squad, or drones of a Swarm, that stood at the last tick. */
  standing: number;
}

/**
 * How a vehicle carries its weight: how quickly it turns, how stiff its springs are and how soon they come to rest,
 * how much it feels a rough road, and how far it leans in a bend.
 */
interface Handling { turn: number; stiff: number; damp: number; rough: number; lean: number }
const WHEELS: Handling = { turn: 11, stiff: 130, damp: 8, rough: 0.3, lean: 0.45 };
const HANDLING: Record<string, Handling> = {
  tank: { turn: 9, stiff: 100, damp: 6.5, rough: 0.2, lean: 0.35 },
  railTank: { turn: 7, stiff: 90, damp: 6.5, rough: 0.15, lean: 0.3 },
  buggy: { turn: 13, stiff: 150, damp: 7, rough: 0.7, lean: 0.5 },
  raider: { turn: 12, stiff: 140, damp: 7.5, rough: 0.5, lean: 0.5 },
  carrier: { turn: 10, stiff: 110, damp: 7, rough: 0.3, lean: 0.5 },
  jammer: { turn: 10, stiff: 110, damp: 7, rough: 0.3, lean: 0.5 },
  swarmTruck: { turn: 9, stiff: 90, damp: 6, rough: 0.35, lean: 0.4 },
  batteryTruck: { turn: 9, stiff: 90, damp: 6, rough: 0.35, lean: 0.4 },
  hauler: { turn: 9, stiff: 90, damp: 6, rough: 0.35, lean: 0.4 },
  tanker: { turn: 9, stiff: 70, damp: 4.5, rough: 0.3, lean: 0.45 },
  drone: { turn: 7, stiff: 30, damp: 8, rough: 0, lean: 0 },
  swarm: { turn: 8, stiff: 40, damp: 8, rough: 0, lean: 0 },
  swarmDrone: { turn: 12, stiff: 40, damp: 8, rough: 0, lean: 0 },
};
/** How quickly the picture of a unit follows the simulation, per second. */
const GLIDE = 12;
/** Farther behind than this, a unit was out of sight and is simply there again. */
const LOST = 14;

const HAZE = 0xb9c6cc;
/** Where the haze begins and where it hides everything, in metres: in play, and at the start of a match, which shows the town. */
const USUAL_AIR = [380, 720] as const;
const CLEAR_AIR = [460, 1150] as const;
const SUNSHINE = 4.3;
const SKYLIGHT = 0.85;
/** The low picture has no reflections of the sky, so its plain light has to stand in for them. */
const PLAIN_SKYLIGHT = 1.5;
const DAY = new THREE.Color(HAZE);
/** Far away in the power view. */
const DARKNESS = new THREE.Color(0x110d1d);
const SUNNY = new THREE.Color(0xffe2b8);
const BLUE_SKY = new THREE.Color(0xb4cdf0);
const OVERCAST = new THREE.Color(0x93a7bb);
/** At night: the far haze, the moon and the sky. Dusk and dawn turn the sun orange on the way. */
const NIGHT_HAZE = new THREE.Color(0x0b121d);
const MOON = new THREE.Color(0x9db9ee);
const NIGHT_SKY = new THREE.Color(0x6685c0);
const LOW_SUN = new THREE.Color(0xffae76);
const MOONSHINE = 1.15;
const NIGHT_SKYLIGHT = 0.55;
const PLAIN_NIGHT_SKYLIGHT = 0.9;
/** What is left of the reflections of the bright sky. */
const NIGHT_MIRROR = 0.1;
const HEADLIGHT = [1, 0.92, 0.78] as const;
const LAMPLIGHT = [1, 0.7, 0.4] as const;
const FIRELIGHT = [1, 0.5, 0.18] as const;
const TORCHLIGHT = [0.8, 0.9, 1] as const;
/** Where the headlights of a vehicle sit: metres ahead of its middle, to each side, and above the ground. */
const HEADLIGHTS: Record<string, [ahead: number, aside: number, high: number]> = { tank: [3.45, 1.45, 1.25], railTank: [3.9, 1.45, 1.3], carrier: [3.95, 0.95, 1.42], jammer: [3.95, 0.95, 1.42], buggy: [2.3, 0.42, 0.95], raider: [3.1, 0.45, 0.92] };
/** All the others drive on the same lorry. */
const LORRY_HEADLIGHTS: [number, number, number] = [4.75, 0.72, 1.05];
/** Metres that headlights and torches reach. */
const BEAM = 34;
const TORCH = 13;
const METRE = 100;
/** Half the side of the map that is shown, in metres. */
let half = 0;
const FLIGHT = 17;
/** Pictures lag one simulation step behind, so there is always a next position to move to. */
const STEP_MS = 1000 / rules.match.ticksPerSecond;
/** Where the upper part of a model sits on the lower one. */
const TURRETS: Record<string, [y: number, z: number]> = { tank: [1.72, -0.17], railTank: [2.02, -0.2], jammer: [2.62, -0.83], carrier: [2.62, -0.83], buggy: [2.52, -0.34], raider: [1.5, -1.12], batteryTruck: [0, 0], hauler: [1.12, -3.8], gunTurret: [1.42, 0], laser: [1.86, 0] };

/** Where shots leave the weapon: metres in front of the unit and above the ground. */
const MUZZLES: Record<string, [reach: number, lift: number, hinge?: number]> = { tank: [7.05, 2.2, 1.5], railTank: [9.7, 2.7, 2.1], jammer: [0, 6.5], carrier: [2.8, 3], buggy: [1.4, 2.8], raider: [1.2, 2.9], rifle: [1.6, 2.2], missile: [1.3, 2.4] };
/** How long the barrel takes to come home, and how hard the shot shakes the hull. */
const KICKS: Record<string, [homeMs: number, shake: number]> = { tank: [900, 0.75], railTank: [1500, 1], carrier: [260, 0.12], buggy: [130, 0.1], raider: [700, 0.35] };
/** Half the distance between the wheels or tracks, for turning on the spot. */
const TRACK_HALF = 1.7;
/** Their left and right side run on their own. */
const TRACKED = new Set(['tank', 'railTank']);
/** A Raider lifts its launcher to fire over its cabin. */
const LAUNCHER_UP = 0.3;
/** Models that look different on a map with gas instead of oil. */
const OIL_LOOKS = new Map<string, string>();
const GAS_LOOKS = new Map([['fuelOutpost', 'frackingSite'], ['well', 'gasWell']]);
const BODY_MS = 3200;
const COLLAPSE_MS = 1500;

export const toScene = (cm: number): number => cm / METRE - half;
export const toMap = (metres: number): number => Math.round((metres + half) * METRE);

/** The part of a picture that holds what stands in front of the plain backdrop, with a little room around it: x, y, width, height. Thin things like aerials do not count. */
function frameOf({ data, width, height }: ImageData, shape: number): [number, number, number, number] {
  const [columns, rows] = [new Uint16Array(width), new Uint16Array(height)];
  for (let i = 0; i < width * height; i++) {
    // The first pixel is always backdrop.
    if (Math.abs(data[i * 4]! - data[0]!) + Math.abs(data[i * 4 + 1]! - data[1]!) + Math.abs(data[i * 4 + 2]! - data[2]!) < 16) continue;
    columns[i % width]!++;
    rows[Math.floor(i / width)]!++;
  }
  const seen = (n: number) => n > 4;
  const [left, right, top, bottom] = [columns.findIndex(seen), columns.findLastIndex(seen) + 1, rows.findIndex(seen), rows.findLastIndex(seen) + 1];
  if (left < 0 || top < 0) return [0, 0, width, height];
  const h = Math.max(bottom - top, (right - left) / shape) * 1.08;
  return [(left + right - h * shape) / 2, (top + bottom - h) / 2, h * shape, h];
}

export class GameScene {
  readonly rig: CameraRig;
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly assets: Assets;
  private readonly shared: Shared;
  private wear = new Wear(1);
  private readonly crowd: Crowd;
  private readonly effects: Effects;
  private readonly lamps: Lamps;
  private readonly markers = new Markers();
  private readonly cables: Ribbons;
  private readonly lines: Ribbons;
  private readonly pipes = new THREE.Group();
  private readonly ghost = new THREE.Mesh(new THREE.BufferGeometry(), ghostMaterial());
  private readonly sun = new THREE.DirectionalLight(SUNNY, SUNSHINE);
  private readonly sky = new THREE.HemisphereLight(BLUE_SKY, 0x8a7350, SKYLIGHT);
  private fog = { texture: new THREE.DataTexture(new Uint8Array(4), 1, 1), goal: new Uint8Array(0) };
  /** The map that is shown, its ground, and what is drawn of it. */
  private map: MapData = maps.italy;
  private ground!: Ground;
  private readonly land = new THREE.Group();
  /** Seconds that the windmills have turned. */
  private breeze = 0;
  private readonly actors = new Map<number, Actor>();
  private readonly fallen: { type: string; x: number; y: number; z: number; turn: number; phase: number; team: number; at: number }[] = [];
  private readonly ruins: { type: string; x: number; y: number; z: number; team: number; leanX: number; leanZ: number; at: number }[] = [];
  /** Destroyed vehicles, workers and birds, and the marks of wheels: only for the eye. */
  private readonly wrecks = new Wrecks((x, z) => this.heightAt(x, z));
  private readonly trails = new Trails((x, z) => this.heightAt(x, z));
  private life!: Life;
  /** The last state of units that are gone since the last tick. */
  private readonly gone = new Map<number, Actor>();
  /** Where hulls came to rest, by the scrap that is left of them. */
  private readonly resting = new Map<number, { x: number; z: number; turn: number }>();
  private before: PlayerView | undefined;
  private view: PlayerView | undefined;
  private readonly spot = new THREE.Vector3();
  private earlier = new Map<number, UnitView>();
  private viewAt = 0;
  private lastFrame = 0;
  private pipeSignature = '';
  private readonly quality: (typeof QUALITY)[Quality];
  private readonly canvas: HTMLCanvasElement;
  private readonly pace: Pace;
  private readonly level: Quality;
  /** Missing in the low picture, which goes straight to the page. */
  private readonly sharpener: Sharpener | undefined;
  /** What the sizes were last worked out for. */
  private sized = '';
  private shadowTurn = 0;
  /** The air was clearer than usual in the last frame. */
  private cleared = false;
  /** Where the picture is on the page. Read once per frame, because asking is slow. */
  private box = new DOMRect(0, 0, 1, 1);
  /** Called for sounds: what happened, and how close it is to the middle of the screen (0..1). */
  onEvent: ((event: GameEvent, near: number) => void) | undefined;

  constructor(canvas: HTMLCanvasElement, assets: Assets, quality: Quality) {
    this.canvas = canvas;
    this.assets = assets;
    this.level = quality;
    this.quality = QUALITY[quality];
    // Edges are smoothed where the picture is drawn, not once more on the page.
    this.sharpener = this.quality.antialias ? new Sharpener() : undefined;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    useOwnTones(this.renderer);
    this.renderer.info.autoReset = false;
    this.pace = new Pace(mostPixels(quality, window.devicePixelRatio, window.screen.width, window.screen.height));
    if (!this.quality.physical) assets.surfaces.anisotropy = 1;
    this.lamps = new Lamps(quality === 'low' ? 512 : 1024);
    this.shared = sharedUniforms(assets.surfaces, this.lamps.uniforms);
    this.crowd = new Crowd(assets, modelMaterial(this.shared, this.quality.physical), modelDepthMaterial(this.shared));
    this.effects = new Effects(this.shared.uNoise.value, this.shared.uNight);
    this.effects.onGlow = (x, z, size, strength) => this.lamps.pool(x, z, 4 + size * 3.5, FIRELIGHT, Math.min(0.5, strength * 0.35));
    this.effects.amount = this.quality.smoke;
    this.cables = new Ribbons(this.shared.uTime, 0.55, true);
    this.lines = new Ribbons(this.shared.uTime, 0.22, false);
    this.rig = new CameraRig((x, z) => this.heightAt(x, z));
    this.ghost.visible = false;
    this.scene.background = new THREE.Color(HAZE);
    // Only far away, where the ground ends. The usual camera never gets there.
    this.scene.fog = new THREE.Fog(HAZE, ...USUAL_AIR);
    if (this.quality.physical) this.scene.environment = this.skyLight();
    this.scene.add(this.land, this.crowd.group, this.trails.mesh, this.effects.group, this.markers.group, this.cables.mesh, this.lines.mesh, this.pipes, this.ghost, this.sky, this.sun, this.sun.target);
    this.renderer.shadowMap.enabled = this.quality.shadows > 0;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.sun.castShadow = this.quality.shadows > 0;
    this.sun.shadow.mapSize.setScalar(this.quality.shadows || 16);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.12;
  }

  /** Shows another map. What stood on the one before is gone. */
  useMap(id: MapId, ground: Ground): void {
    if (this.ground === ground) return;
    this.map = maps[id];
    half = (this.map.size * CELL_CM) / METRE / 2;
    for (const child of [...this.land.children] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
      this.land.remove(child);
      child.geometry.dispose();
      child.material.dispose();
    }
    // They stay in memory, but not on the graphics card.
    if (this.ground) for (const old of [this.ground.near, this.ground.far, this.ground.cover]) old.dispose();
    this.ground = ground;
    if (this.quality.physical) ground.near.anisotropy = ground.far.anisotropy = 8;
    this.assets.looks = this.map.fuel === 'gas' ? GAS_LOOKS : OIL_LOOKS;
    for (const old of [this.fog.texture, this.wear.texture]) old.dispose();
    const cells = this.map.size * this.map.size;
    const texture = new THREE.DataTexture(new Uint8Array(cells).fill(255), this.map.size, this.map.size, THREE.RedFormat);
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.unpackAlignment = 1;
    texture.needsUpdate = true;
    this.fog = { texture, goal: new Uint8Array(cells).fill(255) };
    this.wear = new Wear(half * 2);
    this.shared.uFog.value = texture;
    this.shared.uWear.value = this.wear.texture;
    this.shared.uMapSize.value = half * 2;
    this.land.add(this.groundMesh());
    if (ground.water.length > 0) this.land.add(this.waterMesh());
    const trees = Object.entries(ground.props).filter(([name]) => /^(olive|pine|cypress|elm|willow)/.test(name)).flatMap(([, places]) => places);
    this.life = new Life((x, z) => this.heightAt(x, z), (b) => this.placeOf(b), trees.map(([x, z]) => [x - half, z - half]));
    this.rig.useMap(half * 2, TOWNS[id]);
    this.pipeSignature = '-';
    this.reset();
  }

  /** Small pictures of buildings and units for the interface, made with the real models. */
  portraits(names: string[], width: number, height: number, backdrop: string): Map<string, string> {
    const out = new Map<string, string>();
    const paper = document.createElement('canvas');
    [paper.width, paper.height] = [width, height];
    const pen = paper.getContext('2d')!;
    // Drawn larger and from further away first, then cut to what can be seen, so that nothing is cropped and all of them fill their picture.
    const [wide, high] = [width * 2.5, height * 2.5];
    const draft = document.createElement('canvas');
    [draft.width, draft.height] = [wide, high];
    const sketch = draft.getContext('2d', { willReadFrequently: true })!;
    const camera = new THREE.PerspectiveCamera(20, width / height, 1, 400);
    const stage = new THREE.Scene();
    stage.background = new THREE.Color(backdrop);
    stage.environment = this.scene.environment;
    const crowd = new Crowd(this.assets, modelMaterial(this.shared, this.quality.physical), modelDepthMaterial(this.shared));
    const sun = new THREE.DirectionalLight(0xffe6c4, 3.8);
    sun.position.set(-2, 3, 2.4);
    const sky = new THREE.HemisphereLight(0xc4d8f4, 0x8a7a60);
    stage.add(crowd.group, sun, sky);
    this.lamps.begin(0);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(wide, high, false);
    this.sharpener?.setSize(wide, high, wide, 4);
    this.sized = '';
    for (const name of names) {
      const { radius, height: tall } = this.crowd.model(name);
      const squad = SQUAD[name]?.places;
      const flock = name === 'swarm';
      // Units wear dark colours and need more light to stand out from the dark cards.
      [sun.intensity, sky.intensity] = name in rules.units ? [7.5, 4] : [3.8, 1.7];
      const reach = squad ? 3.4 : flock ? 6.5 : radius * 1.2;
      camera.position.set(reach * 2.9, reach * 2.3 + tall * 0.4, reach * 3.6);
      camera.lookAt(0, tall * 0.36, 0);
      camera.updateMatrixWorld();
      crowd.begin(camera);
      const pose: Pose = [0.6, name in rules.buildings && !rules.buildings[name]!.windKw ? 1 : 0, squad ? 0 : rules.units[name]?.ammo ?? 0.7, squad ? 1 : name === 'solarField' ? 0.5 : 0];
      if (squad) for (const [x, z] of squad) crowd.add(name, x, 0, z, 0.3, [1, 1, 0, 1000], 1, 0, 0, pose);
      else if (flock) for (let i = 0; i < FLOCK; i++) crowd.add(name, driftOf(i, 1, 0).x, driftOf(i, 1, 0).y + 1.5, driftOf(i, 1, 0).z, 0.35, [1, 1, 0, 1000], 1, 0, 0, pose);
      else crowd.add(name, 0, 0, 0, name in rules.units ? 0.35 : 0, [1, 1, 0, 1000], 1, 0, 0, name === 'drone' || name in rules.buildings ? pose : undefined);
      const turret = TURRETS[name];
      if (turret) crowd.add(`${name}Top`, Math.sin(0.35) * turret[1], turret[0], Math.cos(0.35) * turret[1], 0.35, [1, 1, 0, 1000], 1, 0, 0, name === 'hauler' ? pose : undefined);
      crowd.end();
      this.show(stage, camera);
      sketch.drawImage(this.canvas, 0, 0, wide, high);
      const [x, y, w, h] = frameOf(sketch.getImageData(0, 0, wide, high), width / height);
      pen.fillStyle = backdrop;
      pen.fillRect(0, 0, width, height);
      pen.drawImage(draft, x, y, w, h, 0, 0, width, height);
      out.set(name, paper.toDataURL('image/jpeg', 0.86));
    }
    return out;
  }

  heightAt(x: number, z: number): number {
    const { origin, extent, samples, heights, decks } = this.ground;
    for (const [left, top, right, bottom, high] of decks) if (x + half >= left && x + half <= right && z + half >= top && z + half <= bottom) return high;
    const step = extent / (samples - 1);
    const gx = Math.max(0, Math.min(samples - 1.001, (x + half - origin) / step));
    const gz = Math.max(0, Math.min(samples - 1.001, (z + half - origin) / step));
    const i = Math.floor(gz) * samples + Math.floor(gx);
    const fx = gx % 1;
    const fz = gz % 1;
    return (heights[i]! * (1 - fx) + heights[i + 1]! * fx) * (1 - fz) + (heights[i + samples]! * (1 - fx) + heights[i + samples + 1]! * fx) * fz;
  }

  /** Starts over for a new match. */
  reset(): void {
    this.actors.clear();
    this.effects.clear();
    this.fallen.length = this.ruins.length = 0;
    this.wear.clear();
    this.wrecks.clear();
    this.resting.clear();
    this.trails.clear();
    this.life.clear();
    this.earlier.clear();
    this.before = this.view = undefined;
    this.breeze = 0;
  }

  update(view: PlayerView): void {
    this.before = this.view;
    this.view = view;
    this.viewAt = performance.now();
    this.earlier = new Map(this.before?.units.map((u) => [u.id, u]));
    const alive = new Set([...view.units, ...view.buildings].map((a) => a.id));
    this.gone.clear();
    for (const [id, a] of this.actors) {
      if (alive.has(id)) continue;
      this.gone.set(id, a);
      this.actors.delete(id);
      this.trails.forget(id);
    }
    this.notice(view);
    this.updateFog(view.sight);
    this.updatePipes(view);
    this.wear.update(view.buildings.map((b) => {
      const [w, d] = rules.buildings[b.type]!.size;
      const { x, z } = this.placeOf(b);
      return { id: b.id, x: x + half, z: z + half, halfWidth: w * 2, halfDepth: d * 2, done: b.done };
    }));
    for (const e of view.events) this.happen(e);
  }

  /** Hits that shake a unit, and enemies that come close: crews turn their guns to them before anybody fires. */
  private notice(view: PlayerView): void {
    for (const u of view.units) {
      const a = this.actors.get(u.id);
      if (!a) continue;
      const lost = (this.earlier.get(u.id)?.hp ?? u.hp) - u.hp;
      if (lost > 0) {
        const { hp } = rules.units[u.type]!;
        const push = Math.min(0.6, 0.12 + (lost / hp) * 2.5);
        a.flinch = 1;
        a.springs.speedX += spread(push);
        a.springs.speedZ += spread(push);
        if (!(u.type in SQUAD) && this.crowd.inView(a.x.at, a.y, a.z.at, 4)) this.effects.sparks(a.x.at + spread(1), a.y + 1.6, a.z.at + spread(1), 3 + push * 6);
      }
      // A third of them looks around in every tick.
      if ((u.id + view.tick) % 3 !== 0) continue;
      const range = rules.units[u.type]!.weapon?.rangeCm;
      a.watch = range && rules.units[u.type]!.move !== 'air' ? this.closest(view, u.owner, u.x, u.y, range * 1.3) : undefined;
    }
    for (const b of view.buildings) {
      const a = this.actors.get(b.id);
      const type = rules.buildings[b.type]!;
      const range = type.weapon?.rangeCm;
      if (!a || !range || (b.id + view.tick) % 3 !== 0) continue;
      a.watch = b.done && (b.lit || worksAlone(type)) ? this.closest(view, b.owner, toMap(a.x.at), toMap(a.z.at), range * 1.3) : undefined;
    }
  }

  /** The nearest unit of the other side, as far as the player sees it. */
  private closest(view: PlayerView, owner: number, x: number, y: number, range: number): { x: number; z: number } | undefined {
    let best: UnitView | undefined;
    let gap = range;
    for (const o of view.units) {
      if (o.owner === owner) continue;
      const far = Math.hypot(o.x - x, o.y - y);
      if (far < gap) [best, gap] = [o, far];
    }
    return best && { x: toScene(best.x), z: toScene(best.y) };
  }

  /** Where a point of the screen meets the ground, in scene metres. */
  groundAt(clientX: number, clientY: number): { x: number; z: number } {
    const ray = this.ray(clientX, clientY);
    const at = ray.origin.clone();
    const stride = ray.direction.clone().multiplyScalar(2);
    for (let i = 0; i < 400 && at.y > this.heightAt(at.x, at.z); i++) at.add(stride);
    stride.multiplyScalar(0.5);
    for (let i = 0; i < 8; i++) {
      at.addScaledVector(stride, at.y > this.heightAt(at.x, at.z) ? 1 : -1);
      stride.multiplyScalar(0.5);
    }
    return { x: Math.max(-half, Math.min(half - 0.01, at.x)), z: Math.max(-half, Math.min(half - 0.01, at.z)) };
  }

  /** The unit or building under the pointer. Units win over the building behind them. */
  pick(clientX: number, clientY: number, least = 16): number {
    let best = 0;
    let gap = Infinity;
    for (const u of this.view?.units ?? []) {
      const p = this.screenOf(u.id);
      if (!p) continue;
      const d = Math.hypot(p.x - clientX, p.y - clientY);
      const reach = Math.max(least, (rules.units[u.type]!.radiusCm / METRE) * p.pixelsPerMetre * 1.3);
      if (d < reach && d < gap) [best, gap] = [u.id, d];
    }
    if (best) return best;
    const ray = this.ray(clientX, clientY);
    const box = new THREE.Box3();
    const hit = new THREE.Vector3();
    for (const b of this.view?.buildings ?? []) {
      const [w, d] = rules.buildings[b.type]!.size;
      const { x, y, z } = this.placeOf(b);
      const tall = Math.min(9, this.crowd.model(b.type).height);
      box.min.set(x - w * 2, y - 1, z - d * 2);
      box.max.set(x + w * 2, y + tall, z + d * 2);
      if (!ray.intersectBox(box, hit)) continue;
      const far = hit.distanceTo(ray.origin);
      if (far < gap) [best, gap] = [b.id, far];
    }
    return best;
  }

  screenOf(unit: number): { x: number; y: number; pixelsPerMetre: number } | undefined {
    const a = this.actors.get(unit);
    return a && this.project(a.x.at, a.y + 1.2, a.z.at);
  }

  project(x: number, y: number, z: number): { x: number; y: number; pixelsPerMetre: number } | undefined {
    const away = this.rig.camera.position.distanceTo(this.spot.set(x, y, z));
    const p = this.spot.project(this.rig.camera);
    if (Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1 || p.z > 1) return undefined;
    const { box } = this;
    const pixelsPerMetre = box.height / (2 * away * Math.tan(THREE.MathUtils.degToRad(this.rig.camera.fov / 2)));
    return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height, pixelsPerMetre };
  }

  placeOf(b: { type: string; x: number; y: number }): { x: number; y: number; z: number } {
    const [w, d] = rules.buildings[b.type]!.size;
    const x = (b.x + w / 2) * (CELL_CM / METRE) - half;
    const z = (b.y + d / 2) * (CELL_CM / METRE) - half;
    return { x, y: this.heightAt(x, z), z };
  }

  /** The four corners of the picture on the ground, for the small map. */
  outline(): { x: number; z: number }[] {
    const { left, top, right, bottom } = this.box;
    return [[left, top], [right, top], [right, bottom], [left, bottom]].map(([x, y]) => this.groundAt(x!, y!));
  }

  get stats(): { calls: number; triangles: number; frameMs: number; pixelRatio: number } {
    const { calls, triangles } = this.renderer.info.render;
    return { calls, triangles, frameMs: this.pace.average, pixelRatio: this.pace.ratio };
  }

  frame(now: number, highlights: Highlights): void {
    const seconds = Math.min(0.1, (now - this.lastFrame) / 1000 || 0.016);
    this.pace.note(now - this.lastFrame);
    this.lastFrame = now;
    this.resize();
    this.shared.uTime.value = (this.shared.uTime.value + seconds) % 3600;
    const { uPower, uCloud } = this.shared;
    uPower.value += ((highlights.violet ? 1 : 0) - uPower.value) * Math.min(1, seconds * 9);
    showPower(this.renderer, uPower.value);
    // The power view is a map, and stays as clear as by day.
    const night = (1 - (this.view?.daylightPermille ?? 1000) / 1000) * (1 - uPower.value);
    this.lamps.begin(night < 0.01 ? 0 : night);
    (this.scene.background as THREE.Color).copy(DAY).lerp(NIGHT_HAZE, night).lerp(DARKNESS, uPower.value);
    this.scene.fog!.color.copy(this.scene.background as THREE.Color);
    const { clearSunPermille, cloudSunPermille } = rules.match.weather;
    const sun = this.view?.weather.sunPermille ?? clearSunPermille;
    uCloud.value = (clearSunPermille - sun) / (clearSunPermille - cloudSunPermille);
    this.sun.intensity = SUNSHINE * (1 - 0.88 * uCloud.value);
    this.sun.color.copy(SUNNY).lerp(OVERCAST, uCloud.value);
    this.sky.intensity = (this.quality.physical ? SKYLIGHT : PLAIN_SKYLIGHT) + 0.35 * uCloud.value;
    this.sky.color.copy(BLUE_SKY).lerp(OVERCAST, uCloud.value);
    if (night > 0) {
      this.sun.intensity += (MOONSHINE * (1 - 0.5 * uCloud.value) - this.sun.intensity) * night;
      this.sun.color.lerp(LOW_SUN, Math.min(1, night * 2.5)).lerp(MOON, Math.max(0, night * 2 - 1));
      this.sky.intensity += ((this.quality.physical ? NIGHT_SKYLIGHT : PLAIN_NIGHT_SKYLIGHT) - this.sky.intensity) * night;
      this.sky.color.lerp(NIGHT_SKY, night);
    }
    this.scene.environmentIntensity = 1 - (1 - NIGHT_MIRROR) * night;
    this.rig.step(seconds);
    const { clear } = this.rig;
    if (clear > 0 || this.cleared) {
      const [near, far] = USUAL_AIR.map((usual, i) => usual + (CLEAR_AIR[i]! - usual) * clear);
      Object.assign(this.scene.fog!, { near, far });
      this.cleared = clear > 0;
    }
    this.crowd.begin(this.rig.camera);
    this.markers.begin();
    this.drawProps(seconds);
    if (this.view) this.drawView(this.view, now, seconds, highlights);
    this.drawGhost(highlights);
    this.crowd.end();
    this.markers.end();
    this.effects.step(seconds);
    this.aimShadows();
    this.renderer.info.reset();
    const { target } = this.rig;
    this.lamps.draw(this.renderer, target.x, target.z, Math.min(210, 45 + target.distance * 0.95));
    this.show(this.scene, this.rig.camera);
  }

  private show(scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.sharpener) this.sharpener.render(this.renderer, scene, camera);
    else this.renderer.render(scene, camera);
  }

  private drawProps(seconds: number): void {
    this.breeze = (this.breeze + seconds) % CLOCK;
    for (const [name, places] of Object.entries(this.ground.props)) {
      // The sails of no two mills keep the same time.
      places.forEach(([x, z, y, turn, scale], i) => this.crowd.add(name, x - half, y, z - half, turn, PLAIN, scale, 0, 0, name === 'mill' ? [(this.breeze * (4 + (i % 3))) % CLOCK, 0, 0, 0] : undefined));
    }
  }

  private drawView(view: PlayerView, now: number, seconds: number, highlights: Highlights): void {
    const share = Math.min(1.5, (now - this.viewAt) / STEP_MS);
    for (const s of view.scrap) {
      const [x, z] = [toScene(s.x), toScene(s.y)];
      const left = 0.45 + 0.55 * Math.sqrt(s.amount / s.full);
      if (highlights.selected.has(s.id)) this.markers.ring(x, this.heightAt(x, z), z, 9, 9, 9, colourOf(true), 1);
      // The hull that was hit stands and burns first. Its wreck lies the same way.
      const hulk = s.wreck ? this.wrecks.near(x, z) : undefined;
      if (hulk) this.resting.set(s.id, hullAt(hulk, HULK_MS));
      if (hulk && now - hulk.at < HULK_MS - 700) continue;
      const rest = this.resting.get(s.id);
      this.crowd.add(s.wreck ? 'wreck' : `scrap${s.id % 3}`, rest?.x ?? x, this.heightAt(x, z) - (1 - left) * 1.5, rest?.z ?? z, rest?.turn ?? s.id * 2.4, s.wreck ? [0, 0, 0.5, 1000] : PLAIN, s.wreck ? 0.6 + 0.4 * left : left * 1.25);
    }
    for (const o of view.oil) {
      const x = (o.x + 0.5) * (CELL_CM / METRE) - half;
      const z = (o.y + 0.5) * (CELL_CM / METRE) - half;
      const y = this.heightAt(x, z);
      if (!view.buildings.some((b) => rules.buildings[b.type]!.offGrid === 'well' && Math.hypot(this.placeOf(b).x - x, this.placeOf(b).z - z) < 5)) this.crowd.add('well', x, Math.max(y, ...[[-6, 0], [6, 0], [0, -6], [0, 6]].map(([i, j]) => this.heightAt(x + i!, z + j!))) + 0.2, z, 0, PLAIN);
      if (o.burning > 0 && this.crowd.inView(x, y, z, 30)) {
        if (Math.random() < seconds * 40) this.effects.flame(x, y + 2 + Math.random() * 5, z, 4);
        if (Math.random() < seconds * 9) this.effects.smoke(x, y + 9, z, 5, 0.03, 5);
      }
    }
    for (const c of this.map.connections) {
      const x = (c.x + 0.5) * (CELL_CM / METRE) - half;
      const z = (c.y + 0.5) * (CELL_CM / METRE) - half;
      if (!view.buildings.some((b) => rules.buildings[b.type]!.exportKw && Math.hypot(this.placeOf(b).x - x, this.placeOf(b).z - z) < 5)) this.crowd.add('connection', x, Math.max(...[[-4, -4], [4, -4], [-4, 4], [4, 4]].map(([i, j]) => this.heightAt(x + i!, z + j!))), z, 0, PLAIN);
    }
    for (const b of view.buildings) this.drawBuilding(b, view, now, seconds, highlights);
    this.drawRuins(now);
    this.drawFallen(now);
    this.wrecks.draw(this.crowd, this.effects, now, seconds);
    this.trails.step(seconds);
    this.life.draw(view, this.crowd, this.effects, this.rig.target, now, seconds);
    for (const u of view.units) this.drawUnit(u, view, share, now, seconds, highlights);
    for (const p of highlights.pings) {
      const size = 3.2 * (1 - p.age) + 0.4;
      this.markers.ring(p.x, this.heightAt(p.x, p.z), p.z, size, size, size, colourOf(!p.hostile), 1 - p.age);
    }
    this.drawLines(view, highlights);
  }

  private drawBuilding(b: BuildingView, view: PlayerView, now: number, seconds: number, highlights: Highlights): void {
    const type = rules.buildings[b.type]!;
    const { x, y, z } = this.placeOf(b);
    const model = this.crowd.model(b.type);
    const health = b.hp / type.hp;
    const height = b.done ? 1000 : 0.4 + (model.height * b.progress) / 1000;
    const hurt = b.done ? Math.max(0, 1 - health * 1.15) : 0;
    const info: Info = [b.owner === view.player ? 1 : 2, b.done && b.lit && !b.remembered ? 1 : 0, hurt, height];
    const a = this.actor(b.id, x, y, z);
    // Machines run up and down slowly when the power comes and goes. Nobody knows what a remembered building does.
    const works = b.done && b.lit && !b.remembered;
    a.power += ((works ? 1 : 0) - a.power) * ease(seconds, 1.2);
    // A turbine shows how much wind there is.
    const pace = type.windKw ? windPermille(rules.match, view.weather.sunPermille) / 1000 : 1;
    a.left = (a.left + seconds * 9 * a.power * pace) % CLOCK;
    const inside = this.crowd.inView(x, y, z, 24);
    if (inside && works) this.exhaust(b, x, y, z, seconds);
    a.busy += ((works && this.hasWork(b, view) ? 1 : 0) - a.busy) * ease(seconds, 1);
    // A wind turbine has nobody to serve. It looks for the wind.
    const second = type.windKw ? 0.3 + 0.35 * Math.sin(this.shared.uTime.value * 0.05 + b.id) : a.busy;
    if (inside && b.hackedTicks > 0 && Math.random() < seconds * 7) this.effects.sparks(x + spread(type.size[0] * 1.6), y + Math.random() * Math.min(model.height, 8), z + spread(type.size[1] * 1.6), 3);
    if (this.lamps.on && !b.remembered) this.lightUp(b, a, x, z);
    if (inside && !b.remembered) this.sparks(b, a, x, y, z, height, seconds);
    this.crowd.add(b.type, x, y, z, 0, info, 1, 0, 0, [a.left, second, this.storeOf(b), b.type === 'solarField' ? this.sunTilt(b) : this.doorOf(b, a, now, seconds)]);
    const turret = TURRETS[b.type];
    if (turret && b.done) {
      const awake = b.lit || worksAlone(type);
      const aiming = now < a.aimUntil;
      // On watch it sweeps from side to side, and stops for a moment at each end.
      if (aiming) followTurn(a.turret, a.aim, 16, seconds);
      else if (a.watch && awake) {
        a.aim = Math.atan2(a.watch.x - x, a.watch.z - z);
        followTurn(a.turret, a.aim, 5, seconds);
      } else if (awake) followTurn(a.turret, a.aim + 1.3 * Math.sin(1.6 * Math.sin(this.shared.uTime.value * 0.3 + b.id)), 2, seconds);
      a.raised += ((aiming ? a.aimHigh : 0) - a.raised) * ease(seconds, 8);
      this.crowd.add(`${b.type}Top`, x, y + turret[0], z, a.turret.at, info, 1, 0, 0, [a.left, a.raised, recoil(now - a.firedAt, 220), 0]);
    }
    if (hurt > 0.35 && !b.remembered && this.crowd.inView(x, y, z, 14)) {
      const fire = hurt > 0.6;
      const [w, d] = type.size;
      const spot = (b.id * 7) % 5;
      const [fx, fz] = [x + (spot - 2) * w * 0.55, z + (((spot * 3) % 5) - 2) * d * 0.5];
      if (Math.random() < seconds * (fire ? 5 : 3)) this.effects.smoke(fx, y + model.height * 0.45, fz, fire ? 3 : 2, 0.09, 3.5);
      if (fire && Math.random() < seconds * 26) this.effects.flame(fx + spread(1.5), y + model.height * 0.4, fz + spread(1.5), 2.4);
    }
    const selected = highlights.selected.has(b.id);
    const [w, d] = type.size;
    if (selected || highlights.hovered === b.id) this.markers.corners(x, y, z, w * 2 + 1, d * 2 + 1, colourOf(b.owner === view.player), selected ? 1 : 0.5);
    const top = y + Math.min(model.height, 12) + 1.5;
    if (!b.done && !b.remembered) this.markers.bar(x, top, z, w * 3, b.progress / 1000, [0.98, 0.68, 0.16]);
    else if (selected || highlights.hovered === b.id || (health < 1 && !b.remembered && b.owner !== view.player)) this.markers.bar(x, top, z, w * 3, health, healthColour(health));
  }

  /** The yard around a building with power is lit, and dark without. Solar Fields have nobody who works there at night. */
  private lightUp(b: BuildingView, a: Actor, x: number, z: number): void {
    const { size: [w, d], solarKw } = rules.buildings[b.type]!;
    if (!b.done) this.lamps.pool(x, z, 6 + Math.max(w, d) * 2, LAMPLIGHT, 0.3);
    else if (!solarKw && a.power > 0.02) this.lamps.pool(x, z, 8 + Math.max(w, d) * 2.6, LAMPLIGHT, 0.42 * a.power);
  }

  /** Whether cranes, robots and turbines have something to do. What the enemy trains is not known, so theirs rest. */
  private hasWork(b: BuildingView, view: PlayerView): boolean {
    const { production, rearms, fuelKw, exportKw } = rules.buildings[b.type]!;
    if (rearms && view.units.some((u) => u.task === 'rearm' && u.owner === b.owner && Math.hypot(toScene(u.x) - this.placeOf(b).x, toScene(u.y) - this.placeOf(b).z) < 9)) return true;
    if (production) return b.queue.length > 0;
    if (exportKw && b.owner === view.player) return view.grid.islands.some((i) => i.soldKw > 0);
    return !fuelKw || b.owner !== view.player || b.outputKw > 0;
  }

  /** Welding: along the edge of a building that goes up, and on the hull in front of the Vehicle Works. */
  private sparks(b: BuildingView, a: Actor, x: number, y: number, z: number, height: number, seconds: number): void {
    const [w, d] = rules.buildings[b.type]!.size;
    if (!b.done && Math.random() < seconds * 9) {
      const [px, pz] = [x + spread(w * 1.8), z + spread(d * 1.8)];
      this.effects.weld(px, y + height, pz);
      if (Math.random() < 0.3) this.effects.dust(px, y, pz, 2.5);
    } else if (b.type === 'vehicleWorks' && a.busy > 0.7 && Math.random() < seconds * 5) this.effects.weld(x + spread(2), y + 1.6, z + 6.8 + spread(4));
  }

  /** Buildings that were destroyed lean over and sink into their own dust. */
  private drawRuins(now: number): void {
    while (this.ruins.length > 0 && now - this.ruins[0]!.at > COLLAPSE_MS) this.ruins.shift();
    for (const r of this.ruins) {
      const share = (now - r.at) / COLLAPSE_MS;
      const { height } = this.crowd.model(r.type);
      const lean = 0.16 * share * share;
      this.crowd.add(r.type, r.x, r.y - Math.min(height, 24) * share ** 2.4 - 0.12 * Math.sin(share * 60) * (1 - share), r.z, 0, [r.team, 0, 1, 1000], 1, lean * r.leanX, lean * r.leanZ);
    }
  }

  /** How full a store is, 0 to 1. The enemy's is not known, and stays dark. */
  private storeOf(b: BuildingView): number {
    const { store } = rules.buildings[b.type]!;
    return store ? b.chargeKwTicks / store.capacityKwTicks : 1;
  }

  /** Solar rows face the sun, and lie flat at night and under clouds, where light comes from everywhere. */
  private sunTilt(b: BuildingView): number {
    return b.done ? 0.5 - 0.42 * Math.max(this.shared.uCloud.value, this.shared.uNight.value) : 0;
  }

  /** The door opens for a vehicle that is nearly done, and stays open until it has left. */
  private doorOf(b: BuildingView, a: Actor, now: number, seconds: number): number {
    if (b.training > 930) a.tipUntil = now + 2500;
    a.tipped += ((now < a.tipUntil ? 1 : 0) - a.tipped) * ease(seconds, 3);
    return a.tipped;
  }

  /** Warm air over the two stacks of a Gas Plant that runs, and the small flare of a well. */
  private exhaust(b: BuildingView, x: number, y: number, z: number, seconds: number): void {
    if (b.type === 'gasPlant' && b.outputKw > 0 && Math.random() < seconds * 3) this.effects.smoke(x + 8.1, y + 14.4, z + (Math.random() < 0.5 ? 0.6 : -2.4), 1.5, 0.5, 3);
    if (b.type === 'fuelOutpost' && Math.random() < seconds * 14) this.effects.flame(x + 10.6, y + 9.5, z - 7.8, 0.7);
  }

  private drawUnit(u: UnitView, view: PlayerView, share: number, now: number, seconds: number, highlights: Highlights): void {
    const type = rules.units[u.type]!;
    const old = this.earlier.get(u.id) ?? u;
    const flies = type.move === 'air';
    const a = this.actor(u.id, toScene(old.x), this.heightAt(toScene(old.x), toScene(old.y)), toScene(old.y));
    this.steer(u, old, a, share, seconds, flies);
    const [x, z] = [a.x.at, a.z.at];
    const ground = this.heightAt(x, z);
    if (flies) a.y += (ground + FLIGHT * (u.task === 'idle' ? 0.35 : 1) - a.y) * ease(seconds, 4);
    else a.y = ground;
    const { y } = a;
    const health = u.hp / type.hp;
    // A parked vehicle is dark at night, apart from a little light that shows whose it is.
    const dim = type.move === 'wheels' && !u.lights ? 1 - 0.65 * this.shared.uNight.value : 1;
    const info: Info = [u.owner === view.player ? 1 : 2, dim, Math.max(0, 0.9 - health), 1000];
    const squad = u.type in SQUAD;
    a.flinch *= Math.exp(-seconds * 2.2);
    if (squad) this.moveSquad(u, old, a, info[0], now, seconds);
    if (!this.crowd.inView(x, y, z, 8)) return;
    if (this.lamps.on) this.headlights(u, a, flies, squad);
    if (squad) this.drawSquad(u, a, info, now, seconds);
    else if (u.type === 'swarm') this.drawFlock(u, view, a, info, seconds);
    else this.drawVehicle(u, old, a, health, info, now, seconds, flies);
    const selected = highlights.selected.has(u.id);
    const hovered = highlights.hovered === u.id;
    const own = u.owner === view.player;
    const size = Math.max(1.9, type.radiusCm / METRE + 0.5) + (squad ? 0.5 : 0.6);
    if (selected || hovered) this.markers.ring(x, ground, z, size, size, size, colourOf(own), selected ? 1 : 0.5);
    if (selected || hovered || health < 1) this.markers.bar(x, y + 4.4, z, size * 1.7, health, own ? healthColour(health) : [0.95, 0.3, 0.2], 0.009);
    if (type.cargo && own && u.cargo > 0) this.markers.bar(x, y + 5.3, z, size * 1.7, Math.min(1, u.cargo / type.cargo), [0.95, 0.75, 0.25], 0.007);
    if (type.store && own && (selected || hovered)) this.markers.bar(x, y + 5.3, z, size * 1.7, u.chargeKwTicks / type.store.capacityKwTicks, [0.35, 0.9, 0.5], 0.007);
    if (type.ammo && own && (selected || hovered)) this.markers.bar(x, y + 5.3, z, size * 1.7, u.ammo / type.ammo, [0.5, 0.8, 1], 0.007);
  }

  /** What a unit carries through the dark: headlights while it drives, torches, and the position lights of drones. */
  private headlights(u: UnitView, a: Actor, flies: boolean, squad: boolean): void {
    const [x, z, turn] = [a.x.at, a.z.at, a.hull.at];
    const [s, c] = [Math.sin(turn), Math.cos(turn)];
    const night = this.shared.uNight.value;
    if (flies) {
      this.lamps.pool(x, z, 7, TORCHLIGHT, 0.22);
      // A short white flash, each drone in its own time.
      const beat = (this.shared.uTime.value * 0.8 + u.id * 0.37) % 1;
      if (beat < 0.12 && a.parked < 0.5) this.effects.glare(x, a.y + 0.5, z, 1.1, 2.2 * night, 2.4 * night, 2.6 * night);
    } else if (squad) {
      this.lamps.pool(x, z, 5, TORCHLIGHT, 0.14);
      this.lamps.beam(x + s, z + c, turn, TORCH, TORCHLIGHT, 0.8);
    } else if (u.lights) {
      const [ahead, aside, high] = HEADLIGHTS[u.type] ?? LORRY_HEADLIGHTS;
      this.lamps.beam(x + s * ahead, z + c * ahead, turn, BEAM, HEADLIGHT, 1.7);
      for (const side of [-aside, aside]) this.effects.glare(x + s * ahead + c * side, a.y + high, z + c * ahead - s * side, 0.9, 2 * night, 1.7 * night, 1.2 * night);
    }
  }

  /** Follows the steps of the simulation with weight: gentle starts and stops, round bends, and a hull that rocks on its springs. */
  private steer(u: UnitView, old: UnitView, a: Actor, share: number, seconds: number, flies: boolean): void {
    const x = toScene(old.x + (u.x - old.x) * share);
    const z = toScene(old.y + (u.y - old.y) * share);
    const [stepX, stepZ] = [(u.x - old.x) / METRE, (u.y - old.y) / METRE];
    a.moving = Math.hypot(stepX, stepZ) > 0.12;
    if (Math.hypot(x - a.x.at, z - a.z.at) > LOST) [a.x.at, a.z.at] = [x, z];
    const [oldX, oldZ, facing, paceBefore] = [a.x.at, a.z.at, a.hull.at, a.pace];
    follow(a.x, x, (stepX * 1000) / STEP_MS, GLIDE, seconds);
    follow(a.z, z, (stepZ * 1000) / STEP_MS, GLIDE, seconds);
    const how = HANDLING[u.type] ?? WHEELS;
    followTurn(a.hull, a.moving ? Math.atan2(stepX, stepZ) : a.hull.at, how.turn, seconds);
    if (u.type in SQUAD) return;
    const turned = a.hull.at - facing;
    const way = (a.x.at - oldX) * Math.sin(a.hull.at) + (a.z.at - oldZ) * Math.cos(a.hull.at);
    a.pace += (Math.max(-40, Math.min(40, way / seconds)) - a.pace) * ease(seconds, 9);
    const gain = Math.max(-40, Math.min(40, (a.pace - paceBefore) / seconds));
    const { springs } = a;
    if (flies) {
      a.left = (a.left + seconds * 38) % (Math.PI * 2);
      springs.z -= turned * 0.22;
      springs.speedX += gain * seconds * 0.12;
      a.steer += (Math.max(-0.35, Math.min(0.35, a.pace * 0.008 + gain * 0.012)) - a.steer) * ease(seconds, 6);
    } else {
      a.left += way + turned * TRACK_HALF;
      a.right += way - turned * TRACK_HALF;
      a.steer += (Math.max(-0.55, Math.min(0.55, a.hull.speed * 0.35)) - a.steer) * ease(seconds, 8);
      // The nose lifts when it sets off and dips when it stops, the hull leans out of a bend, and a rough road shakes it.
      springs.speedX -= gain * seconds * 0.22;
      springs.speedZ += Math.max(-14, Math.min(14, a.hull.speed * a.pace * how.lean)) * seconds;
      const rough = how.rough * Math.min(1, Math.abs(a.pace) / 6) * seconds * 6;
      springs.speedX += (Math.sin(a.left * 1.7) + Math.sin(a.left * 0.63)) * rough * 0.7;
      springs.speedZ += (Math.sin(a.left * 1.1 + 1) + Math.sin(a.left * 0.47)) * rough * 0.7;
    }
    settle(springs, seconds, how.stiff, how.damp);
  }

  private moveSquad(u: UnitView, old: UnitView, a: Actor, team: number, now: number, seconds: number): void {
    a.soldiers ??= muster(u.type, u.id, a.x.at, a.z.at, a.hull.at);
    this.countFallen(u, old, a, a.soldiers, team);
    const orders = {
      x: a.x.at, z: a.z.at, speedX: a.x.speed, speedZ: a.z.speed, turn: a.hull.at, aim: now < a.aimUntil ? a.aim : undefined,
      watch: a.watch && Math.atan2(a.watch.x - a.x.at, a.watch.z - a.z.at), flinch: a.flinch, time: this.shared.uTime.value, working: mending(u, a),
    };
    for (let i = 0; i < a.standing; i++) march(a.soldiers[i]!, i, u.type, u.id, orders, seconds);
  }

  private drawSquad(u: UnitView, a: Actor, info: Info, now: number, seconds: number): void {
    const working = mending(u, a);
    for (let i = 0; i < a.standing; i++) {
      const man = a.soldiers![i]!;
      const [x, z] = [man.x.at, man.z.at];
      this.crowd.add(u.type, x, this.heightAt(x, z), z, man.face.at, [info[0], 1, 0, 1000], 0.95, 0, 0, poseOf(man, i, working, now - a.firedAt));
    }
    const { at } = a.soldiers![0]!.face;
    if (working && Math.random() < seconds * 7) this.effects.flash(a.x.at + Math.sin(at) * 1.1, a.y + 1.1, a.z.at + Math.cos(at) * 1.1, 0.35);
  }

  /** The drones of a Swarm, one by one. While it reloads they sit in the cells of the hangar. */
  private drawFlock(u: UnitView, view: PlayerView, a: Actor, info: Info, seconds: number): void {
    const hangar = u.task === 'rearm' ? view.buildings.find((b) => b.type === 'swarmHangar' && b.owner === u.owner && b.done && Math.hypot(this.placeOf(b).x - a.x.at, this.placeOf(b).z - a.z.at) < 9) : undefined;
    if (hangar) a.berth = this.placeOf(hangar);
    a.parked += ((hangar ? 1 : 0) - a.parked) * ease(seconds, 2.5);
    const time = this.shared.uTime.value;
    const left = flockOf(u.hp);
    const drone = (i: number): Spot => {
      const at = driftOf(i, u.id, time);
      const free = { x: a.x.at + at.x, y: a.y + at.y, z: a.z.at + at.z };
      if (!a.berth || a.parked < 0.01) return free;
      const cell = cellOf(i, u.id);
      const mix = (from: number, to: number) => from + (to - from) * a.parked;
      return { x: mix(free.x, a.berth.x + cell.x), y: mix(free.y, a.berth.y + cell.y), z: mix(free.z, a.berth.z + cell.z) };
    };
    for (let i = left; i < a.standing; i++) {
      const { x, y, z } = drone(i);
      this.effects.boom(x, y, z, 0.9);
    }
    a.standing = left;
    for (let i = 0; i < left; i++) {
      const { x, y, z } = drone(i);
      const calm = 1 - a.parked;
      // In its cell a drone looks out of the shelf, and its rotors rest.
      this.crowd.add('swarm', x, y, z, a.hull.at * calm + 0.25 * calm * Math.sin(time * 0.9 + i * 2), info, 1, a.springs.x + a.steer * calm, a.springs.z, [a.parked > 0.95 ? 0 : a.left + i, a.steer, 0, 0]);
    }
  }

  private drawVehicle(u: UnitView, old: UnitView, a: Actor, health: number, info: Info, now: number, seconds: number, flies: boolean): void {
    const type = rules.units[u.type]!;
    const { y, springs } = a;
    const [x, z] = [a.x.at, a.z.at];
    const [s, c] = [Math.sin(a.hull.at), Math.cos(a.hull.at)];
    const slope = (dx: number, dz: number, reach: number) => Math.atan2(this.heightAt(x - dx * reach, z - dz * reach) - this.heightAt(x + dx * reach, z + dz * reach), reach * 2);
    const time = this.shared.uTime.value;
    a.slopeX += ((flies ? a.pace * 0.012 : slope(s, c, 2.6)) - a.slopeX) * ease(seconds, 9);
    a.slopeZ += ((flies ? 0 : -slope(c, -s, 1.6)) - a.slopeZ) * ease(seconds, 9);
    const hover = flies ? 1 - Math.min(1, Math.abs(a.pace) / 8) : 0;
    const pitch = springs.x + a.slopeX + hover * 0.03 * Math.sin(time * 1.3 + u.id);
    const roll = springs.z + a.slopeZ + hover * 0.05 * Math.sin(time * 1.7 + u.id * 2);
    const lift = flies ? Math.sin(time * 2 + u.id) * 0.3 : 0;
    const back = recoil(now - a.firedAt, KICKS[u.type]?.[0] ?? 1);
    const aiming = now < a.aimUntil;
    // Cameras search the country on their own, and look at the target when there is one.
    const search = aiming || a.watch ? 0 : 1.3 * Math.sin(1.5 * Math.sin(time * 0.43 + u.id * 1.7));
    const pose: Pose = flies ? [a.left, a.steer, u.ammo, search] : [a.left, TRACKED.has(u.type) ? a.right : a.steer, springs.x, springs.z];
    this.crowd.add(u.type, x, y + lift, z, a.hull.at, info, 1, pitch, roll, pose);
    const top = TURRETS[u.type];
    if (top) {
      const [high, ahead] = top;
      // The upper part sits on the hull, so it moves along when the hull tilts.
      const [side, front] = [-roll * high, ahead + pitch * high];
      const at: [number, number, number] = [x + side * c + front * s, y + high - pitch * ahead, z - side * s + front * c];
      if (type.cargo) this.crowd.add(`${u.type}Top`, ...at, a.hull.at, info, 1, pitch - a.tipped * 0.75, roll, this.haul(u, old, a, type.cargo, now, seconds));
      // The fans turn while it works for the grid, and the lamps show the charge.
      else if (type.store) this.crowd.add(`${u.type}Top`, ...at, a.hull.at, info, 1, pitch, roll, [u.plugged ? (time * 9) % CLOCK : 0, 0, u.chargeKwTicks / type.store.capacityKwTicks, 0]);
      else {
        // At rest the gun sways a little to both sides of the way ahead.
        if (aiming) followTurn(a.turret, a.aim, 15, seconds);
        else if (a.watch) followTurn(a.turret, Math.atan2(a.watch.x - x, a.watch.z - z), 5, seconds);
        else followTurn(a.turret, a.hull.at + (a.moving ? 0.12 : 0.4) * Math.sin(time * 0.37 + u.id * 2.3), 4, seconds);
        a.raised += ((aiming ? a.aimHigh + (u.type === 'raider' ? LAUNCHER_UP : 0) : 0) - a.raised) * ease(seconds, aiming ? 12 : 3);
        const tilt = tiltFor(pitch, roll, a.turret.at - a.hull.at);
        // The gun stays level while the hull rocks below it.
        const level = 0.8 * tiltFor(springs.x, springs.z, a.turret.at - a.hull.at).pitch;
        this.crowd.add(`${u.type}Top`, ...at, a.turret.at, info, 1, tilt.pitch, tilt.roll, [0, a.raised + level, back, search]);
      }
    }
    if (!flies) {
      this.trails.drive(u.id, u.type, x, z, a.hull.at);
      // Each side throws up its own dust, more of it at speed and in a bend.
      const fast = Math.abs(a.pace) + Math.abs(a.hull.speed) * 2;
      if (fast > 1.5 && Math.random() < seconds * (3 + fast * 0.9)) {
        const side = Math.random() < 0.5 ? 1.2 : -1.2;
        this.effects.dust(x - s * 2.6 + c * side, y, z - c * 2.6 - s * side, 1.3 + fast * 0.06, -s * a.pace * 0.15, -c * a.pace * 0.15);
      }
      // What slides off the bed lands behind it.
      if (type.cargo && a.tipped > 0.5 && a.load > 0.05 && Math.random() < seconds * 16) this.effects.dirt(x - s * 5 + c * spread(1), y + 0.8, z - c * 5 - s * spread(1), 1.4);
    }
    if (health < 0.4 && Math.random() < seconds * 4) this.effects.smoke(x, y + 2, z, 1.4, 0.1, 2);
  }

  /** The bed of a hauler: its crane picks up scrap, and the bed tips it out through the tailgate. */
  private haul(u: UnitView, old: UnitView, a: Actor, room: number, now: number, seconds: number): Pose {
    // The simulation unloads quickly. The picture tips the bed, and the load slides off meanwhile.
    if (u.cargo < old.cargo) a.tipUntil = now + 1300;
    if (u.cargo > old.cargo) a.loadUntil = now + 400;
    const tipping = now < a.tipUntil;
    const loading = now < a.loadUntil && !a.moving;
    a.tipped += ((tipping ? 1 : 0) - a.tipped) * ease(seconds, tipping ? 3.2 : 1.8);
    a.load += (Math.min(1, u.cargo / room) - a.load) * ease(seconds, tipping ? 2.2 : 6);
    a.crane += ((loading ? 1 : 0) - a.crane) * ease(seconds, loading ? 2.5 : 4);
    // It starts and ends over the bed, where it also lies when it is folded.
    if (loading) a.craneTurn = (a.craneTurn + seconds * 2.3) % (Math.PI * 2);
    else if (a.crane < 0.02) a.craneTurn = Math.PI;
    return [a.craneTurn, a.crane, a.load, a.tipped * 0.95];
  }

  /** Soldiers that a squad lost since the last tick fall where they stood. */
  private countFallen(u: UnitView, old: UnitView, a: Actor, soldiers: Soldier[], team: number): void {
    const count = (hp: number) => Math.max(1, Math.ceil((hp / rules.units[u.type]!.hp) * soldiers.length));
    const now = count(u.hp);
    const before = Math.min(soldiers.length, a.standing || count(old.hp));
    for (let i = now; i < before; i++) this.fall(u.type, soldiers[i]!.x.at, soldiers[i]!.z.at, soldiers[i]!.face.at, soldiers[i]!.phase, team);
    a.standing = now;
  }

  private fall(type: string, x: number, z: number, turn: number, phase: number, team: number): void {
    if (this.fallen.length > 40) this.fallen.shift();
    this.fallen.push({ type, x, y: this.heightAt(x, z), z, turn, phase, team, at: performance.now() });
  }

  private drawFallen(now: number): void {
    while (this.fallen.length > 0 && now - this.fallen[0]!.at > BODY_MS) this.fallen.shift();
    for (const f of this.fallen) {
      const age = now - f.at;
      const { pitch, roll, lift, kneel } = dying(age, Math.round(f.phase * 10));
      const sunk = Math.max(0, age - BODY_MS + 900) / 900;
      this.crowd.add(f.type, f.x, f.y + lift - sunk * 0.8, f.z, f.turn, [f.team, 1, 0, 1000], 0.95, pitch, roll, [f.phase, 0, kneel, 0]);
    }
  }

  private drawLines(view: PlayerView, highlights: Highlights): void {
    if (!highlights.power && !highlights.ghost && highlights.selected.size === 0) {
      this.cables.hide();
      this.lines.hide();
      return;
    }
    const lines: Ribbon[] = [];
    const cables: Ribbon[] = [];
    const at = new Map(view.buildings.map((b) => [b.id, this.placeOf(b)]));
    for (const u of view.units) if (u.plugged) at.set(u.id, { x: toScene(u.x), y: 0, z: toScene(u.y) });
    const state = new Map<number, boolean>();
    for (const island of view.grid.islands) for (const id of island.members) state.set(id, island.dark);
    const links = new Set(view.buildings.filter((b) => rules.buildings[b.type]!.exportKw).map((b) => b.id));
    const cable = (a: number, b: number, look: Omit<Ribbon, 'points'>) => {
      const [p, q] = [at.get(a), at.get(b)];
      if (p && q) cables.push({ points: [[p.x, p.z], [q.x, q.z]], ...look });
    };
    if (highlights.power) {
      for (const [a, b] of view.grid.cables) {
        cable(a, b, state.get(a) || state.get(b) ? DEAD : links.has(a) || links.has(b) ? TO_MARKET : LIVE);
      }
      for (const [a, b] of view.enemyCables) cable(a, b, ENEMY);
      // What hung on a lost hub now ends in nothing, a little before the place where it stood.
      for (const { x, z, joined } of highlights.lost) {
        for (const id of joined) {
          const p = at.get(id);
          const long = p ? Math.hypot(p.x - x, p.z - z) : 0;
          if (p && long > 8) cables.push({ points: [[p.x, p.z], [x + ((p.x - x) * 5) / long, z + ((p.z - z) * 5) / long]], ...DEAD });
        }
      }
    }
    // A selected Battery Truck shows where it is plugged in.
    else for (const [a, b] of view.grid.cables) if (highlights.selected.has(b) && !view.buildings.some((o) => o.id === b)) cable(a, b, LIVE);
    const { ghost } = highlights;
    if (ghost) {
      for (const id of ghost.cables) {
        const p = at.get(id);
        if (p) cables.push({ points: [[ghost.x, ghost.z], [p.x, p.z]], colour: [0.98, 0.78, 0.3], speed: 0, dashed: false });
      }
      const { weapon, hubReachCm, sensorCm } = rules.buildings[ghost.type]!;
      const range = weapon?.rangeCm;
      if (sensorCm) lines.push({ points: circle(ghost.x, ghost.z, sensorCm / METRE), colour: [0.55, 0.95, 0.55], speed: 0, dashed: true });
      if (hubReachCm) lines.push({ points: circle(ghost.x, ghost.z, hubReachCm / METRE), colour: LIVE.colour, speed: 0, dashed: true });
      if (range) lines.push({ points: circle(ghost.x, ghost.z, range / METRE), colour: [1, 0.55, 0.3], speed: 0, dashed: true });
    }
    for (const b of view.buildings) {
      if (!highlights.selected.has(b.id)) continue;
      const p = at.get(b.id)!;
      const range = rules.buildings[b.type]!.weapon?.rangeCm;
      if (range) lines.push({ points: circle(p.x, p.z, range / METRE), colour: [1, 0.55, 0.3], speed: 0, dashed: true });
      if (b.rally) lines.push({ points: [[p.x, p.z], [toScene(b.rally[0]), toScene(b.rally[1])]], colour: [0.55, 0.95, 0.55], speed: 0, dashed: true });
    }
    const height = (x: number, z: number) => this.heightAt(x, z);
    this.cables.show(cables, height);
    this.lines.show(lines, height);
  }

  private drawGhost({ ghost }: Highlights): void {
    this.ghost.visible = ghost !== undefined;
    if (!ghost) return;
    const y = this.heightAt(ghost.x, ghost.z);
    this.ghost.geometry = this.crowd.model(ghost.type).geometry;
    this.ghost.position.set(ghost.x, y + 0.1, ghost.z);
    this.ghost.material.color.set(ghost.ok ? 0x8fd4ff : 0xff5038);
    const [w, d] = rules.buildings[ghost.type]!.size;
    this.markers.ring(ghost.x, y, ghost.z, w * 2, d * 2, 0.4, ghost.ok ? [0.6, 0.9, 1] : [1, 0.3, 0.2]);
  }

  /** A vehicle that was destroyed goes on from where it was in the picture. */
  private wreck(type: string, mapX: number, mapY: number, high: number): void {
    const u = [...this.earlier.values()].find((o) => o.type === type && this.gone.has(o.id) && Math.hypot(o.x - mapX, o.y - mapY) < 400);
    if (!u) return;
    const a = this.gone.get(u.id)!;
    this.gone.delete(u.id);
    const top = TURRETS[type];
    const speed = (v: number) => Math.max(-18, Math.min(18, v));
    // Of a Swarm only a few drones are seen falling.
    const fallen = type === 'swarm' ? [0, 3, 6, 9].map((i) => driftOf(i, u.id, this.shared.uTime.value)) : [{ x: 0, y: 0, z: 0 }];
    for (const off of fallen) this.wrecks.add({
      type, team: u.owner === this.view?.player ? 1 : 2, x: a.x.at + off.x, y: a.y + off.y, z: a.z.at + off.z, speedX: speed(a.x.speed), speedZ: speed(a.z.speed), turn: a.hull.at, high: high && Math.max(3, a.y - this.heightAt(a.x.at, a.z.at)),
      top: top && { name: `${type}Top`, high: top[0], ahead: top[1], turn: type === 'hauler' ? a.hull.at : a.turret.at, flies: type !== 'hauler' }, seed: Math.random() * 6, at: performance.now(),
    });
  }

  private happen(e: GameEvent): void {
    if (e.kind === 'alert') return this.onEvent?.(e, 1);
    const [x, z] = [toScene(e.x), toScene(e.y)];
    const { target } = this.rig;
    const near = Math.max(0, 1 - Math.hypot(x - target.x, z - target.z) / (target.distance * 0.9 + 25));
    this.onEvent?.(e, near);
    const y = this.heightAt(x, z);
    if (e.kind === 'boom') {
      const size = e.what === 'building' ? 4 + rules.buildings[e.type]!.size[0] : e.type in SQUAD ? 1 : 4;
      const high = rules.units[e.type]?.move === 'air' ? FLIGHT : 0;
      this.effects.boom(x, y + high, z, high ? 2.4 : size);
      if (near > 0) this.life.startle(x, z);
      const squad = SQUAD[e.type]?.places;
      if (squad) {
        const lost = [...this.earlier.values()].find((u) => u.type === e.type && Math.hypot(u.x - e.x, u.y - e.y) < 200);
        const team = lost ? (lost.owner === this.view?.player ? 1 : 2) : 0;
        for (const [ox, oz] of squad.slice(0, 2)) this.fall(e.type, x + ox, z + oz, spread(3), Math.random() * 6, team);
      }
      else if (e.what === 'unit') {
        this.effects.debris(x, y + high + 1, z, 2.5);
        this.wreck(e.type, e.x, e.y, high);
      }
      if (e.what === 'building') {
        const lost = this.before?.buildings.find((b) => b.type === e.type && b.done && Math.hypot(this.placeOf(b).x - x, this.placeOf(b).z - z) < 3);
        if (lost) this.ruins.push({ ...this.placeOf(lost), type: lost.type, team: lost.owner === this.view?.player ? 1 : 2, leanX: spread(2), leanZ: spread(2), at: performance.now() });
        for (let i = 0; i < 5; i++) this.effects.boom(x + spread(size), y + Math.random() * 3, z + spread(size), size * 0.5, i * 0.16 + Math.random() * 0.1);
        this.effects.debris(x, y + 1, z, size);
        for (let i = 0; i < 4; i++) this.wrecks.burn(x + spread(size * 0.6), z + spread(size * 0.6), 1.6 + Math.random() * 1.6, performance.now() + 900 + i * 250, 12000 + Math.random() * 9000);
        this.wear.burn(x + half, z + half, size * 1.5);
        this.rig.shake(near);
      }
      return;
    }
    const [tx, tz] = [toScene(e.toX), toScene(e.toY)];
    const shooter = this.actors.get(e.by);
    const kind = this.view?.units.find((u) => u.id === e.by)?.type ?? '';
    // Shots start where the shooter stands in the picture. For a squad that is one of its soldiers.
    const drone = kind === 'swarm' && shooter ? driftOf(Math.floor(Math.random() * Math.max(1, shooter.standing)), e.by, this.shared.uTime.value) : undefined;
    const man = shooter?.soldiers?.[Math.floor(Math.random() * shooter.standing)];
    const [fromX, fromZ] = man ? [man.x.at, man.z.at] : kind && shooter ? [shooter.x.at + (drone?.x ?? 0), shooter.z.at + (drone?.z ?? 0)] : [x, z];
    const angle = Math.atan2(tx - fromX, tz - fromZ);
    if (shooter) {
      const now = performance.now();
      shooter.aim = angle;
      const above = this.heightAt(tx, tz) + (e.toHigh ? FLIGHT : 0) - (y + (e.high ? FLIGHT : 0));
      // Guns point a little high, because shells drop on their way.
      shooter.aimHigh = Math.max(-0.08, Math.min(0.7, Math.atan2(above, Math.hypot(tx - fromX, tz - fromZ)) + 0.05));
      shooter.aimUntil = now + 1400;
      shooter.firedAt = now;
      const shake = KICKS[kind]?.[1] ?? 0;
      shooter.springs.speedX -= shake * Math.cos(shooter.aim - shooter.hull.at);
      shooter.springs.speedZ += shake * Math.sin(shooter.aim - shooter.hull.at);
    }
    if (near === 0) return;
    const [reach, lift, hinge = 0] = e.high ? [1, FLIGHT - 0.5] : MUZZLES[kind] ?? (e.weapon === 'laser' ? [1.6, 3.2] : [4.4, 2.2, 1.4]);
    // The mouth of a raised gun is higher and closer. It turns on a hinge that far in front of the centre. Soldiers and drones keep theirs level.
    const raised = shooter && !man && !e.high ? shooter.aimHigh : 0;
    const out = hinge + (reach - hinge) * Math.cos(raised);
    const from = new THREE.Vector3(fromX + Math.sin(angle) * out, y + lift + (reach - hinge) * Math.sin(raised) - (man ? man.kneel * 0.6 : 0) + (drone?.y ?? 0), fromZ + Math.cos(angle) * out);
    const blur = e.weapon === 'laser' || e.weapon === 'rail' ? 0.3 : 1.1;
    const to = new THREE.Vector3(tx + spread(blur), this.heightAt(tx, tz) + (e.toHigh ? FLIGHT : 1.4), tz + spread(blur));
    const hit = (size: number) => () => this.effects.boom(to.x, to.y - 0.5, to.z, size);
    if (e.weapon === 'laser') {
      this.effects.beam(from, to, 0.9, [3, 0.5, 0.25], 0);
      this.effects.flash(to.x, to.y, to.z, 3);
    } else if (e.weapon === 'pulse') this.jam(e.by, from);
    else if (e.weapon === 'ram') this.effects.beam(from, to, 0.5, [2.4, 1.2, 0.5], 45, { trail: true, arrive: hit(1.8) });
    else if (e.weapon === 'rail') {
      // It arrives at once and leaves a line of hot air.
      this.effects.flash(from.x, from.y, from.z, 3);
      this.effects.blast(from.x, from.y, from.z, y, angle, 2.4);
      this.effects.beam(from, to, 0.7, [0.7, 1.6, 3], 0);
      for (let i = 1; i < 9; i++) this.effects.puff({ ...from.clone().lerp(to, i / 9), vy: 0.4, from: 0.3, to: 1.3, life: 0.9, r: 0.6, g: 0.7, b: 0.8, alpha: 0.25 });
      this.effects.sparks(to.x, to.y, to.z, 12);
      hit(2.2)();
    } else if (e.weapon === 'missile') {
      // The blast comes out at the back.
      if (!e.high) for (let i = 1; i < 5; i++) this.effects.dust(fromX - Math.sin(angle) * (1 + i * 0.7), from.y - 0.8, fromZ - Math.cos(angle) * (1 + i * 0.7), 1.2 + i * 0.3, -Math.sin(angle) * 5, -Math.cos(angle) * 5);
      this.effects.beam(from, to, 0.5, [3, 1.8, 0.7], 62, { trail: true, rise: e.high ? 0 : from.distanceTo(to) * 0.07, arrive: hit(1.7) });
    } else if (e.weapon === 'shell') {
      this.effects.flash(from.x, from.y, from.z, 3.4);
      this.effects.blast(from.x, from.y, from.z, y, angle, 2);
      this.effects.beam(from, to, 0.42, [3, 2.1, 1], 150, { arrive: hit(1.6) });
    } else {
      this.effects.flash(from.x, from.y, from.z, e.weapon === 'cannon' ? 1.8 : 1);
      const heavy = e.weapon === 'cannon';
      // A short burst. Some rounds miss a little and hit the ground.
      for (let i = 0; i < (heavy ? 2 : 3); i++) {
        const end = i === 0 ? to : to.clone().add(new THREE.Vector3(spread(2), 0, spread(2)));
        const low = i > 0 && !e.toHigh;
        if (low) end.y = this.heightAt(end.x, end.z) + 0.2;
        this.effects.beam(from, end, heavy ? 0.3 : 0.18, [2.6, 1.7, 0.7], 130, {
          delay: i * 0.075,
          arrive: () => (low ? this.effects.dirt(end.x, end.y, end.z, heavy ? 1.8 : 1.1) : this.effects.flash(end.x, end.y, end.z, 0.9)),
        });
      }
      if (!e.high) this.effects.casing(fromX + Math.sin(angle) * 0.5, from.y, fromZ + Math.cos(angle) * 0.5, angle, heavy ? 0.26 : 0.17);
    }
  }

  /** A pulse reaches every enemy drone around the Jammer. The player sees which. */
  private jam(by: number, from: THREE.Vector3): void {
    const jammer = this.view?.units.find((u) => u.id === by);
    this.effects.puff({ x: from.x, y: from.y, z: from.z, from: 0.8, to: 5, life: 0.3, r: 0.25, g: 0.7, b: 1.1, alpha: 0.18, light: 1 });
    if (!jammer) return;
    const range = rules.units[jammer.type]!.weapon!.rangeCm;
    for (const u of this.view!.units) {
      const a = this.actors.get(u.id);
      if (!a || u.owner === jammer.owner || rules.units[u.type]!.move !== 'air' || Math.hypot(u.x - jammer.x, u.y - jammer.y) > range) continue;
      this.effects.beam(from, new THREE.Vector3(a.x.at, a.y, a.z.at), 0.3, [0.4, 1.2, 2], 0);
      this.effects.sparks(a.x.at, a.y, a.z.at, 2);
    }
  }

  private actor(id: number, x: number, y: number, z: number): Actor {
    let a = this.actors.get(id);
    if (!a) {
      const turn = Math.atan2(-x, -z);
      a = {
        x: { at: x, speed: 0 }, y, z: { at: z, speed: 0 }, hull: { at: turn, speed: 0 }, turret: { at: turn, speed: 0 }, aim: turn, aimHigh: 0, aimUntil: 0, watch: undefined, flinch: 0, raised: 0,
        moving: false, pace: 0, left: id % 7, right: id % 7, steer: 0, slopeX: 0, slopeZ: 0, power: 0, busy: 0, firedAt: -1e6, tipped: 0, tipUntil: 0, load: 0,
        crane: 0, craneTurn: Math.PI, loadUntil: 0, springs: { x: 0, z: 0, speedX: 0, speedZ: 0 }, berth: undefined, parked: 0, soldiers: undefined, standing: 0,
      };
      this.actors.set(id, a);
    }
    return a;
  }

  private updateFog(sight: Uint8Array): void {
    const { texture, goal } = this.fog;
    const { size } = this.map;
    const pixels = texture.image.data as Uint8Array;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let sum = 0;
        for (let j = Math.max(0, y - 1); j <= Math.min(size - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(size - 1, x + 1); i++) sum += sight[j * size + i]!;
        const n = (Math.min(size - 1, y + 1) - Math.max(0, y - 1) + 1) * (Math.min(size - 1, x + 1) - Math.max(0, x - 1) + 1);
        goal[y * size + x] = (sum / n) * 127.5;
      }
    }
    // A match begins with what its player can see, not with what was seen in the one before.
    const most = this.before ? 26 : 255;
    for (let i = 0; i < pixels.length; i++) pixels[i]! += Math.max(-most, Math.min(most, goal[i]! - pixels[i]!));
    texture.needsUpdate = true;
  }

  private updatePipes(view: PlayerView): void {
    const routes = view.buildings.filter((b) => b.route.length > 1);
    const signature = routes.map((b) => `${b.id}${b.done}`).join();
    if (signature === this.pipeSignature) return;
    this.pipeSignature = signature;
    for (const child of [...this.pipes.children]) {
      this.pipes.remove(child);
      const { geometry, material } = child as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      geometry.dispose();
      material.dispose();
    }
    for (const b of routes) {
      const points = b.route.map((cell) => {
        const x = ((cell % this.map.size) + 0.5) * (CELL_CM / METRE) - half;
        const z = (Math.floor(cell / this.map.size) + 0.5) * (CELL_CM / METRE) - half;
        return new THREE.Vector3(x, this.heightAt(x, z) + 0.55, z);
      });
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 3, 0.42, 6);
      const pipe = new THREE.Mesh(tube, new THREE.MeshLambertMaterial({ color: b.done ? 0xb9b2a2 : 0x8a7a52 }));
      pipe.castShadow = pipe.receiveShadow = true;
      this.pipes.add(pipe);
    }
  }

  private groundMesh(): THREE.Mesh {
    const { samples, extent, origin, heights, near, far, cover, nearRange } = this.ground;
    const step = extent / (samples - 1);
    const position = new Float32Array(samples * samples * 3);
    const index = new Uint32Array((samples - 1) * (samples - 1) * 6);
    for (let i = 0; i < samples * samples; i++) position.set([(i % samples) * step + origin - half, heights[i]!, Math.floor(i / samples) * step + origin - half], i * 3);
    let k = 0;
    for (let y = 0; y < samples - 1; y++) {
      for (let x = 0; x < samples - 1; x++) {
        const a = y * samples + x;
        index.set([a, a + samples, a + 1, a + 1, a + samples, a + samples + 1], k);
        k += 6;
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, groundMaterial(this.shared, this.quality.physical, near, far, cover, origin, extent, nearRange));
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }

  /** The canals: flat and still, a little below the banks. */
  private waterMesh(): THREE.Mesh {
    const { water } = this.ground;
    const position = new Float32Array(water.length * 12);
    const index: number[] = [];
    water.forEach(([left, top, right, bottom, high], i) => {
      position.set([left, high, top, left, high, bottom, right, high, bottom, right, high, top].map((v, k) => (k % 3 === 1 ? v : v - half)), i * 12);
      index.push(...[0, 1, 2, 0, 2, 3].map((k) => i * 4 + k));
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, waterMaterial(this.shared, this.quality.physical));
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }

  /** A plain sky for reflections on metal and glass. */
  private skyLight(): THREE.Texture {
    const sky = new THREE.Scene();
    sky.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 vAt; void main() { vAt = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vAt; void main() {
        vec3 c = mix(vec3(0.85, 0.82, 0.76), vec3(0.22, 0.42, 0.78), smoothstep(0.0, 0.6, vAt.y));
        c = mix(vec3(0.28, 0.23, 0.16), c, smoothstep(-0.05, 0.05, vAt.y));
        c += vec3(9.0, 6.5, 4.0) * smoothstep(0.96, 0.995, dot(vAt, normalize(vec3(-0.62, 0.62, 0.48))));
        gl_FragColor = vec4(c, 1.0); }`,
    })));
    const generator = new THREE.PMREMGenerator(this.renderer);
    const { texture } = generator.fromScene(sky, 0.02);
    generator.dispose();
    return texture;
  }

  /** Fits the shadow picture to what the camera sees and moves it in whole texels, so edges do not crawl. */
  private aimShadows(): void {
    const { target } = this.rig;
    const reach = Math.min(150, 26 + target.distance * 0.62);
    const direction = new THREE.Vector3(-0.62, 0.72, 0.42).normalize();
    const texel = (reach * 2) / (this.quality.shadows || 16) * 4;
    const x = Math.round(target.x / texel) * texel;
    const z = Math.round(target.z / texel) * texel;
    this.sun.target.position.set(x, target.y, z);
    this.sun.position.copy(direction).multiplyScalar(260).add(this.sun.target.position);
    this.sun.castShadow = this.quality.shadows > 0 && !this.pace.struggling;
    if (!this.sun.castShadow) return;
    const camera = this.sun.shadow.camera;
    const wide = Math.ceil(reach / 10) * 10;
    if (camera.right !== wide) {
      camera.left = camera.bottom = -wide;
      camera.right = camera.top = wide;
      camera.near = 60;
      camera.far = 460;
      camera.updateProjectionMatrix();
    }
    // Every second frame is enough for the eye and saves a fifth of the work.
    if (this.shadowTurn++ % 2 === 0) this.renderer.shadowMap.needsUpdate = true;
  }

  private resize(): void {
    this.box = this.canvas.getBoundingClientRect();
    const { clientWidth, clientHeight } = this.canvas;
    const density = window.devicePixelRatio;
    this.pace.limit(mostPixels(this.level, density, window.screen.width, window.screen.height));
    const { ratio } = this.pace;
    const wanted = [clientWidth, clientHeight, density, ratio].join();
    if (this.sized === wanted) return;
    this.sized = wanted;
    const width = Math.max(1, Math.round(clientWidth * ratio));
    const height = Math.max(1, Math.round(clientHeight * ratio));
    const [shownWidth, shownHeight] = this.sharpener ? shownSize(clientWidth, clientHeight, density, ratio) : [width, height];
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(shownWidth, shownHeight, false);
    // On a dense screen the steps of an edge are small already, and half the smoothing saves a lot of memory traffic.
    this.sharpener?.setSize(width, height, shownWidth, ratio >= 1.5 ? 2 : 4);
    this.rig.fit(clientWidth, clientHeight);
  }

  private ray(clientX: number, clientY: number): THREE.Ray {
    const { box } = this;
    const caster = new THREE.Raycaster();
    caster.setFromCamera(new THREE.Vector2(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2), this.rig.camera);
    return caster.ray;
  }
}

/** Pixels drawn for each unit of the page: as many as the screen has, up to the limits of the chosen quality. */
export function mostPixels(quality: Quality, density: number, width: number, height: number): number {
  const { pixels, budget } = QUALITY[quality];
  return Math.min(density, pixels, Math.max(1, Math.sqrt(budget / (width * height))));
}

/** An Engineer at work. */
const mending = (u: UnitView, a: Actor): boolean => u.type === 'engineer' && u.task === 'mend' && !a.moving;

const colourOf = (own: boolean): [number, number, number] => (own ? [0.914, 0.902, 0.875] : [0.878, 0.235, 0.153]);
const healthColour = (share: number): [number, number, number] => (share > 0.6 ? [0.42, 0.85, 0.42] : share > 0.3 ? [0.98, 0.75, 0.2] : [0.95, 0.28, 0.18]);
