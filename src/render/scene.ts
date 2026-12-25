// The 3D picture of a match. It gets the player's view ten times a second and draws smooth movement in between.
import * as THREE from 'three';
import { italy, rules } from '../data/index.ts';
import { CELL_CM } from '../sim/types.ts';
import type { BuildingView, PlayerView, UnitView } from '../sim/view.ts';
import type { GameEvent } from '../sim/world.ts';
import type { Assets } from './assets.ts';
import { CameraRig } from './camera.ts';
import { Crowd, PLAIN, type Info } from './crowd.ts';
import { Effects, spread } from './effects.ts';
import { Markers, Ribbons, circle, type Ribbon } from './markers.ts';
import { ghostMaterial, groundMaterial, modelDepthMaterial, modelMaterial, sharedUniforms, type Shared } from './materials.ts';
import { Wear } from './wear.ts';

export type Quality = 'low' | 'medium' | 'high';
const QUALITY = {
  low: { physical: false, shadows: 0, pixels: 1, antialias: false, smoke: 0.5 },
  medium: { physical: true, shadows: 1536, pixels: 1, antialias: true, smoke: 1 },
  high: { physical: true, shadows: 3072, pixels: 2, antialias: true, smoke: 1 },
};

/** What the interface wants highlighted. */
export interface Highlights {
  selected: Set<number>;
  hovered: number;
  power: boolean;
  /** Metres and radians, like everything below. */
  ghost: { type: string; x: number; z: number; ok: boolean; cables: number[] } | undefined;
  /** Recent orders, shown as a shrinking ring. */
  pings: { x: number; z: number; age: number; hostile: boolean }[];
}

interface Actor {
  x: number;
  z: number;
  y: number;
  turn: number;
  turret: number;
  aimUntil: number;
  moving: boolean;
}

const HAZE = 0xb9c6cc;
const SUNNY = new THREE.Color(0xffe2b8);
const BLUE_SKY = new THREE.Color(0xb4cdf0);
const OVERCAST = new THREE.Color(0x93a7bb);
const METRE = 100;
const HALF = (italy.size * CELL_CM) / METRE / 2;
const FLIGHT = 17;
/** Pictures lag one simulation step behind, so there is always a next position to move to. */
const STEP_MS = 1000 / rules.match.ticksPerSecond;
const SQUAD: Record<string, [number, number][]> = {
  rifle: [[0, 1.1], [-1.4, 0.2], [1.4, 0.1], [-0.8, -1.3], [0.9, -1.4]],
  missile: [[0, 0.9], [-1.2, -0.6], [1.2, -0.7]],
  engineer: [[0, 0]],
};
const TURRETS: Record<string, [y: number, z: number]> = { tank: [0, 0], carrier: [2.1, 0.3], buggy: [1.7, -0.3], gunTurret: [1.4, 0], laser: [1.7, 0] };

export const toScene = (cm: number): number => cm / METRE - HALF;
export const toMap = (metres: number): number => Math.round((metres + HALF) * METRE);

export class GameScene {
  readonly rig: CameraRig;
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly assets: Assets;
  private readonly shared: Shared;
  private readonly wear = new Wear();
  private readonly crowd: Crowd;
  private readonly effects: Effects;
  private readonly markers = new Markers();
  private readonly cables: Ribbons;
  private readonly lines: Ribbons;
  private readonly pipes = new THREE.Group();
  private readonly ghost = new THREE.Mesh(new THREE.BufferGeometry(), ghostMaterial());
  private readonly sun = new THREE.DirectionalLight(0xffe2b8, 3.4);
  private readonly sky = new THREE.HemisphereLight(0xb4cdf0, 0x8a7350, 1.35);
  private readonly fog: { texture: THREE.DataTexture; goal: Uint8Array };
  private readonly actors = new Map<number, Actor>();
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
  private shadowTurn = 0;
  /** Where the picture is on the page. Read once per frame, because asking is slow. */
  private box = new DOMRect(0, 0, 1, 1);
  /** Called for sounds: what happened, and how close it is to the middle of the screen (0..1). */
  onEvent: ((event: GameEvent, near: number) => void) | undefined;

  constructor(canvas: HTMLCanvasElement, assets: Assets, quality: Quality) {
    this.canvas = canvas;
    this.assets = assets;
    this.quality = QUALITY[quality];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.quality.antialias, powerPreference: 'high-performance', stencil: false });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.info.autoReset = false;
    this.pace = new Pace(Math.min(window.devicePixelRatio, this.quality.pixels));
    const cells = italy.size * italy.size;
    const texture = new THREE.DataTexture(new Uint8Array(cells).fill(255), italy.size, italy.size, THREE.RedFormat);
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.unpackAlignment = 1;
    texture.needsUpdate = true;
    this.fog = { texture, goal: new Uint8Array(cells).fill(255) };
    if (!this.quality.physical) assets.surfaces.anisotropy = 1;
    this.shared = sharedUniforms(HALF * 2, texture, assets.surfaces, this.wear.texture);
    this.crowd = new Crowd(assets, modelMaterial(this.shared, this.quality.physical), modelDepthMaterial(this.shared));
    this.effects = new Effects(this.shared.uNoise.value);
    this.effects.amount = this.quality.smoke;
    this.cables = new Ribbons(this.shared.uTime, 0.55, true);
    this.lines = new Ribbons(this.shared.uTime, 0.22, false);
    this.rig = new CameraRig((x, z) => this.heightAt(x, z), HALF * 2);
    this.ghost.visible = false;
    this.scene.background = new THREE.Color(HAZE);
    // Only far away, where the ground ends. The usual camera never gets there.
    this.scene.fog = new THREE.Fog(HAZE, 380, 720);
    if (this.quality.physical) this.scene.environment = this.skyLight();
    this.scene.add(this.groundMesh(), this.crowd.group, this.effects.group, this.markers.group, this.cables.mesh, this.lines.mesh, this.pipes, this.ghost, this.sky, this.sun, this.sun.target);
    this.renderer.shadowMap.enabled = this.quality.shadows > 0;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.sun.castShadow = this.quality.shadows > 0;
    this.sun.shadow.mapSize.setScalar(this.quality.shadows || 16);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.12;
  }

  /** Small pictures of buildings and units for the interface, made with the real models. */
  portraits(names: string[], width: number, height: number, backdrop: string): Map<string, string> {
    const out = new Map<string, string>();
    const paper = document.createElement('canvas');
    [paper.width, paper.height] = [width, height];
    const pen = paper.getContext('2d')!;
    const camera = new THREE.PerspectiveCamera(24, width / height, 1, 400);
    const stage = new THREE.Scene();
    stage.background = new THREE.Color(backdrop);
    stage.environment = this.scene.environment;
    const crowd = new Crowd(this.assets, modelMaterial(this.shared, this.quality.physical), modelDepthMaterial(this.shared));
    const sun = new THREE.DirectionalLight(0xffe6c4, 3.8);
    sun.position.set(-2, 3, 2.4);
    stage.add(crowd.group, sun, new THREE.HemisphereLight(0xc4d8f4, 0x8a7a60, 1.7));
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    for (const name of names) {
      const { radius, height: tall } = this.crowd.model(name);
      const squad = SQUAD[name];
      const reach = squad ? 2.6 : radius * 0.92;
      camera.position.set(reach * 2.9, reach * 2.3 + tall * 0.4, reach * 3.6);
      camera.lookAt(0, tall * 0.36, 0);
      camera.updateMatrixWorld();
      crowd.begin(camera);
      if (squad) for (const [x, z] of squad) crowd.add(name, x, 0, z, 0.3, [1, 1, 0, 1000]);
      else crowd.add(name, 0, 0, 0, name in rules.units ? 0.35 : 0, [1, 1, 0, 1000]);
      const turret = TURRETS[name];
      if (turret) crowd.add(`${name}Top`, 0, turret[0], turret[1], 0.35, [1, 1, 0, 1000]);
      crowd.end();
      this.renderer.render(stage, camera);
      pen.drawImage(this.canvas, 0, 0, width, height);
      out.set(name, paper.toDataURL('image/jpeg', 0.86));
    }
    return out;
  }

  heightAt(x: number, z: number): number {
    const { origin, extent, samples, heights } = this.assets.ground;
    const step = extent / (samples - 1);
    const gx = Math.max(0, Math.min(samples - 1.001, (x + HALF - origin) / step));
    const gz = Math.max(0, Math.min(samples - 1.001, (z + HALF - origin) / step));
    const i = Math.floor(gz) * samples + Math.floor(gx);
    const fx = gx % 1;
    const fz = gz % 1;
    return (heights[i]! * (1 - fx) + heights[i + 1]! * fx) * (1 - fz) + (heights[i + samples]! * (1 - fx) + heights[i + samples + 1]! * fx) * fz;
  }

  /** Starts over for a new match. */
  reset(): void {
    this.actors.clear();
    this.effects.clear();
    this.wear.clear();
    this.earlier.clear();
    this.before = this.view = undefined;
  }

  update(view: PlayerView): void {
    this.before = this.view;
    this.view = view;
    this.viewAt = performance.now();
    this.earlier = new Map(this.before?.units.map((u) => [u.id, u]));
    const alive = new Set([...view.units, ...view.buildings].map((a) => a.id));
    for (const id of this.actors.keys()) if (!alive.has(id)) this.actors.delete(id);
    this.updateFog(view.sight);
    this.updatePipes(view);
    this.wear.update(view.buildings.map((b) => {
      const [w, d] = rules.buildings[b.type]!.size;
      const { x, z } = this.placeOf(b);
      return { id: b.id, x: x + HALF, z: z + HALF, halfWidth: w * 2, halfDepth: d * 2, done: b.done };
    }));
    for (const e of view.events) this.happen(e);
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
    return { x: Math.max(-HALF, Math.min(HALF - 0.01, at.x)), z: Math.max(-HALF, Math.min(HALF - 0.01, at.z)) };
  }

  /** The unit or building under the pointer. Units win over the building behind them. */
  pick(clientX: number, clientY: number): number {
    let best = 0;
    let gap = Infinity;
    for (const u of this.view?.units ?? []) {
      const p = this.screenOf(u.id);
      if (!p) continue;
      const d = Math.hypot(p.x - clientX, p.y - clientY);
      const reach = Math.max(16, (rules.units[u.type]!.radiusCm / METRE) * p.pixelsPerMetre * 1.3);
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
    return a && this.project(a.x, a.y + 1.2, a.z);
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
    const x = (b.x + w / 2) * (CELL_CM / METRE) - HALF;
    const z = (b.y + d / 2) * (CELL_CM / METRE) - HALF;
    return { x, y: this.heightAt(x, z), z };
  }

  /** The four corners of the picture on the ground, for the small map. */
  outline(): { x: number; z: number }[] {
    const { left, top, right, bottom } = this.box;
    return [[left, top], [right, top], [right, bottom], [left, bottom]].map(([x, y]) => this.groundAt(x!, y!));
  }

  get stats(): { calls: number; triangles: number; frameMs: number; pixelRatio: number } {
    const { calls, triangles } = this.renderer.info.render;
    return { calls, triangles, frameMs: this.pace.average, pixelRatio: this.renderer.getPixelRatio() };
  }

  frame(now: number, highlights: Highlights): void {
    const seconds = Math.min(0.1, (now - this.lastFrame) / 1000 || 0.016);
    this.pace.note(now - this.lastFrame);
    this.lastFrame = now;
    this.resize();
    this.shared.uTime.value = (this.shared.uTime.value + seconds) % 3600;
    const { uPower, uCloud } = this.shared;
    uPower.value += ((highlights.power ? 1 : 0) - uPower.value) * Math.min(1, seconds * 9);
    const { clearSunPermille, cloudSunPermille } = rules.match.weather;
    const sun = this.view?.weather.sunPermille ?? clearSunPermille;
    uCloud.value = (clearSunPermille - sun) / (clearSunPermille - cloudSunPermille);
    this.sun.intensity = 3.4 - 3 * uCloud.value;
    this.sun.color.copy(SUNNY).lerp(OVERCAST, uCloud.value);
    this.sky.intensity = 1.35 - 0.3 * uCloud.value;
    this.sky.color.copy(BLUE_SKY).lerp(OVERCAST, uCloud.value);
    this.rig.step(seconds);
    this.crowd.begin(this.rig.camera);
    this.markers.begin();
    this.drawProps();
    if (this.view) this.drawView(this.view, now, seconds, highlights);
    this.drawGhost(highlights);
    this.crowd.end();
    this.markers.end();
    this.effects.step(seconds);
    this.aimShadows();
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.rig.camera);
  }

  private drawProps(): void {
    for (const [name, places] of Object.entries(this.assets.ground.props)) {
      for (const [x, z, y, turn, scale] of places) this.crowd.add(name, x - HALF, y, z - HALF, turn, PLAIN, scale);
    }
  }

  private drawView(view: PlayerView, now: number, seconds: number, highlights: Highlights): void {
    const share = Math.min(1.5, (now - this.viewAt) / STEP_MS);
    for (const s of view.scrap) {
      const [x, z] = [toScene(s.x), toScene(s.y)];
      const left = 0.45 + 0.55 * Math.sqrt(s.amount / s.full);
      this.crowd.add(s.wreck ? 'wreck' : `scrap${s.id % 3}`, x, this.heightAt(x, z) - (1 - left) * 1.5, z, s.id * 2.4, s.wreck ? [0, 0, 1, 1.15] : PLAIN, s.wreck ? 0.55 + 0.4 * left : left * 1.25);
    }
    for (const o of view.oil) {
      const x = (o.x + 0.5) * (CELL_CM / METRE) - HALF;
      const z = (o.y + 0.5) * (CELL_CM / METRE) - HALF;
      const y = this.heightAt(x, z);
      if (!view.buildings.some((b) => rules.buildings[b.type]!.offGrid === 'well' && Math.hypot(this.placeOf(b).x - x, this.placeOf(b).z - z) < 5)) this.crowd.add('well', x, Math.max(y, ...[[-6, 0], [6, 0], [0, -6], [0, 6]].map(([i, j]) => this.heightAt(x + i!, z + j!))) + 0.2, z, 0, PLAIN);
      if (o.burning > 0 && this.crowd.inView(x, y, z, 30)) {
        if (Math.random() < seconds * 40) this.effects.flame(x, y + 2 + Math.random() * 5, z, 4);
        if (Math.random() < seconds * 9) this.effects.smoke(x, y + 9, z, 5, 0.03, 5);
      }
    }
    for (const b of view.buildings) this.drawBuilding(b, view, now, seconds, highlights);
    for (const u of view.units) this.drawUnit(u, view, share, now, seconds, highlights);
    for (const p of highlights.pings) {
      const size = 3.2 * (1 - p.age) + 0.4;
      this.markers.ring(p.x, this.heightAt(p.x, p.z), p.z, size, size, size, p.hostile ? [1, 0.25, 0.12] : [0.55, 0.95, 0.55], 1 - p.age);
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
    this.crowd.add(b.type, x, y, z, 0, info);
    const turret = TURRETS[b.type];
    if (turret && b.done) {
      const a = this.actor(b.id, x, y, z);
      if (now > a.aimUntil && (b.lit || !type.load)) a.turret += seconds * 0.25;
      this.crowd.add(`${b.type}Top`, x, y + turret[0], z, a.turret, info);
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
    if (selected || highlights.hovered === b.id) this.markers.ring(x, y, z, w * 2 + 0.8, d * 2 + 0.8, 1.2, colourOf(b.owner === view.player), selected ? 1 : 0.45);
    const top = y + Math.min(model.height, 12) + 1.5;
    if (!b.done && !b.remembered) this.markers.bar(x, top, z, w * 3, b.progress / 1000, [0.98, 0.68, 0.16]);
    else if (selected || highlights.hovered === b.id || (health < 1 && !b.remembered && b.owner !== view.player)) this.markers.bar(x, top, z, w * 3, health, healthColour(health));
  }

  private drawUnit(u: UnitView, view: PlayerView, share: number, now: number, seconds: number, highlights: Highlights): void {
    const type = rules.units[u.type]!;
    const old = this.earlier.get(u.id) ?? u;
    const x = toScene(old.x + (u.x - old.x) * share);
    const z = toScene(old.y + (u.y - old.y) * share);
    const flies = type.move === 'air';
    const ground = this.heightAt(x, z);
    const a = this.actor(u.id, x, ground, z);
    const dx = u.x - old.x;
    const dz = u.y - old.y;
    a.moving = Math.hypot(dx, dz) > 12;
    if (a.moving) a.turn = turnTo(a.turn, Math.atan2(dx, dz), seconds * (flies ? 5 : 7));
    [a.x, a.z] = [x, z];
    if (flies) a.y += (ground + FLIGHT * (u.task === 'idle' ? 0.35 : 1) - a.y) * (1 - Math.exp(-seconds * 5));
    else a.y = ground;
    const { y } = a;
    const health = u.hp / type.hp;
    const info: Info = [u.owner === view.player ? 1 : 2, 1, Math.max(0, 0.9 - health), 1000];
    if (!this.crowd.inView(x, y, z, 8)) return;
    const squad = SQUAD[u.type];
    const time = this.shared.uTime.value;
    if (squad) {
      const alive = Math.max(1, Math.ceil(health * squad.length));
      const [c, s] = [Math.cos(a.turn), Math.sin(a.turn)];
      for (let i = 0; i < alive; i++) {
        const [ox, oz] = squad[i]!;
        const px = x + ox * c + oz * s;
        const pz = z - ox * s + oz * c;
        const stride = time * 11 + i * 2.1;
        const walk = a.moving ? 1 : 0;
        const face = now < a.aimUntil ? a.turret : a.turn + (walk ? 0 : Math.sin(u.id * 3 + i * 2) * 0.5);
        this.crowd.add(u.type, px, this.heightAt(px, pz) + Math.abs(Math.sin(stride)) * 0.16 * walk, pz, face, [info[0], 1, 0, 1000], 0.95, walk * 0.1, Math.sin(stride) * 0.06 * walk);
      }
    } else {
      const reach = 2.2;
      const [s, c] = [Math.sin(a.turn), Math.cos(a.turn)];
      const pitch = flies ? (a.moving ? 0.16 : 0) : Math.atan2(this.heightAt(x - s * reach, z - c * reach) - this.heightAt(x + s * reach, z + c * reach), reach * 2);
      const lift = flies ? Math.sin(time * 2 + u.id) * 0.3 : 0;
      this.crowd.add(u.type, x, y + lift, z, a.turn, info, 1, pitch);
      const turret = TURRETS[u.type];
      if (turret) {
        if (now > a.aimUntil) a.turret = turnTo(a.turret, a.turn, seconds * 3);
        this.crowd.add(`${u.type}Top`, x + s * turret[1], y + turret[0], z + c * turret[1], a.turret, info, 1, pitch * Math.cos(a.turret - a.turn));
      }
      if (a.moving && !flies && Math.random() < seconds * 5) this.effects.dust(x - s * 3, y, z - c * 3, 2);
      if (health < 0.4 && Math.random() < seconds * 4) this.effects.smoke(x, y + 2, z, 1.4, 0.1, 2);
    }
    const selected = highlights.selected.has(u.id);
    const hovered = highlights.hovered === u.id;
    const own = u.owner === view.player;
    const size = Math.max(1.9, type.radiusCm / METRE + 0.5) + (squad ? 0.5 : 0.6);
    if (selected || hovered) this.markers.ring(x, ground, z, size, size, size, colourOf(own), selected ? 1 : 0.5);
    if (selected || hovered || health < 1) this.markers.bar(x, y + 4.4, z, size * 1.7, health, own ? healthColour(health) : [0.95, 0.3, 0.2], 0.009);
    if (type.cargo && own && u.cargo > 0) this.markers.bar(x, y + 5.3, z, size * 1.7, u.cargo / type.cargo, [0.95, 0.75, 0.25], 0.007);
    if (type.ammo && own && (selected || hovered)) this.markers.bar(x, y + 5.3, z, size * 1.7, u.ammo / type.ammo, [0.5, 0.8, 1], 0.007);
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
    const state = new Map<number, boolean>();
    for (const island of view.grid.islands) for (const id of island.members) state.set(id, island.dark);
    const cable = (a: number, b: number, look: Omit<Ribbon, 'points'>) => {
      const [p, q] = [at.get(a), at.get(b)];
      if (p && q) cables.push({ points: [[p.x, p.z], [q.x, q.z]], ...look });
    };
    if (highlights.power) {
      for (const [a, b] of view.grid.cables) {
        const dark = state.get(a) || state.get(b);
        cable(a, b, dark ? { colour: [1, 0.2, 0.12], speed: 0, dashed: true } : { colour: [0.2, 0.85, 1], speed: 16, dashed: false });
      }
      for (const [a, b] of view.enemyCables) cable(a, b, { colour: [1, 0.5, 0.25], speed: 0, dashed: false });
    }
    const { ghost } = highlights;
    if (ghost) {
      for (const id of ghost.cables) {
        const p = at.get(id);
        if (p) cables.push({ points: [[ghost.x, ghost.z], [p.x, p.z]], colour: [0.98, 0.78, 0.3], speed: 0, dashed: false });
      }
      const range = rules.buildings[ghost.type]!.weapon?.rangeCm;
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
      this.effects.boom(x, y + high, z, size);
      if (e.what === 'building') {
        for (let i = 0; i < 5; i++) this.effects.boom(x + spread(size), y + Math.random() * 3, z + spread(size), size * 0.5, i * 0.16 + Math.random() * 0.1);
        this.effects.debris(x, y + 1, z, size);
        this.wear.burn(x + HALF, z + HALF, size * 1.5);
        this.rig.shake(near);
      }
      return;
    }
    const [tx, tz] = [toScene(e.toX), toScene(e.toY)];
    const shooter = this.actors.get(e.by);
    if (shooter) {
      shooter.turret = Math.atan2(tx - shooter.x, tz - shooter.z);
      shooter.aimUntil = performance.now() + 1400;
    }
    if (near === 0) return;
    const angle = Math.atan2(tx - x, tz - z);
    const kind = this.view?.units.find((u) => u.id === e.by)?.type ?? '';
    const [reach, lift] = e.high ? [0, FLIGHT - 1] : kind in SQUAD ? [1.4, 1.9] : e.weapon === 'laser' ? [3, 4] : [5, 2.6];
    const from = new THREE.Vector3(x + Math.sin(angle) * reach, y + lift, z + Math.cos(angle) * reach);
    const blur = e.weapon === 'laser' ? 0.3 : 1.1;
    const to = new THREE.Vector3(tx + spread(blur), this.heightAt(tx, tz) + (e.toHigh ? FLIGHT : 1.4), tz + spread(blur));
    const hit = (size: number) => () => this.effects.boom(to.x, to.y - 0.5, to.z, size);
    if (e.weapon === 'laser') {
      this.effects.beam(from, to, 0.9, [3, 0.5, 0.25], 0);
      this.effects.flash(to.x, to.y, to.z, 3);
    } else if (e.weapon === 'missile') this.effects.beam(from, to, 0.5, [3, 1.8, 0.7], 62, { trail: true, arrive: hit(1.7) });
    else if (e.weapon === 'shell') {
      this.effects.flash(from.x, from.y, from.z, 3.4);
      this.effects.beam(from, to, 0.42, [3, 2.1, 1], 150, { arrive: hit(1.6) });
    } else {
      this.effects.flash(from.x, from.y, from.z, e.weapon === 'cannon' ? 1.8 : 1);
      this.effects.beam(from, to, e.weapon === 'cannon' ? 0.3 : 0.18, [2.6, 1.7, 0.7], 130, { arrive: () => this.effects.flash(to.x, to.y, to.z, 0.9) });
    }
  }

  private actor(id: number, x: number, y: number, z: number): Actor {
    let a = this.actors.get(id);
    if (!a) {
      a = { x, y, z, turn: Math.atan2(-x, -z), turret: Math.atan2(-x, -z), aimUntil: 0, moving: false };
      this.actors.set(id, a);
    }
    return a;
  }

  private updateFog(sight: Uint8Array): void {
    const { texture, goal } = this.fog;
    const { size } = italy;
    const pixels = texture.image.data as Uint8Array;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let sum = 0;
        for (let j = Math.max(0, y - 1); j <= Math.min(size - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(size - 1, x + 1); i++) sum += sight[j * size + i]!;
        const n = (Math.min(size - 1, y + 1) - Math.max(0, y - 1) + 1) * (Math.min(size - 1, x + 1) - Math.max(0, x - 1) + 1);
        goal[y * size + x] = (sum / n) * 127.5;
      }
    }
    for (let i = 0; i < pixels.length; i++) pixels[i]! += Math.max(-26, Math.min(26, goal[i]! - pixels[i]!));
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
        const x = ((cell % italy.size) + 0.5) * (CELL_CM / METRE) - HALF;
        const z = (Math.floor(cell / italy.size) + 0.5) * (CELL_CM / METRE) - HALF;
        return new THREE.Vector3(x, this.heightAt(x, z) + 0.55, z);
      });
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 3, 0.42, 6);
      const pipe = new THREE.Mesh(tube, new THREE.MeshLambertMaterial({ color: b.done ? 0xb9b2a2 : 0x8a7a52 }));
      pipe.castShadow = pipe.receiveShadow = true;
      this.pipes.add(pipe);
    }
  }

  private groundMesh(): THREE.Mesh {
    const { samples, extent, origin, heights, near, far, cover, nearRange } = this.assets.ground;
    const step = extent / (samples - 1);
    const position = new Float32Array(samples * samples * 3);
    const index = new Uint32Array((samples - 1) * (samples - 1) * 6);
    for (let i = 0; i < samples * samples; i++) position.set([(i % samples) * step + origin - HALF, heights[i]!, Math.floor(i / samples) * step + origin - HALF], i * 3);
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
    const mesh = new THREE.Mesh(geometry, groundMaterial(this.shared, near, far, cover, origin, extent, nearRange));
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
    const ratio = this.pace.ratio;
    const width = Math.floor(clientWidth * ratio);
    const height = Math.floor(clientHeight * ratio);
    if (this.canvas.width === width && this.canvas.height === height) return;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.rig.camera.aspect = clientWidth / clientHeight;
    this.rig.camera.updateProjectionMatrix();
  }

  private ray(clientX: number, clientY: number): THREE.Ray {
    const { box } = this;
    const caster = new THREE.Raycaster();
    caster.setFromCamera(new THREE.Vector2(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2), this.rig.camera);
    return caster.ray;
  }
}

/** Keeps the frame rate up by drawing fewer pixels when frames take too long, and more again when there is room. */
class Pace {
  ratio: number;
  average = 16;
  /** Even the fewest pixels are too slow: do without shadows for a while. */
  struggling = false;
  private readonly most: number;
  private readonly least: number;
  private ceiling: number;
  private since = 0;
  private frames = 0;
  private calm = 0;
  private slow = 0;
  /** Frame time before the last cut, to see whether it helped. */
  private before = 0;
  private gapBefore = false;
  /** Frames come at a fixed slower beat, for example in a battery saver. Fewer pixels would not help. */
  private capped = false;

  constructor(most: number) {
    this.most = this.ceiling = this.ratio = most;
    this.least = 0.6 * Math.min(1, most);
  }

  note(frameMs: number): void {
    if (!(frameMs > 0)) return;
    // A single long gap is a hidden tab or a hiccup. Several in a row are a computer that is far too slow.
    const gap = frameMs > 400;
    const alone = gap && !this.gapBefore;
    this.gapBefore = gap;
    if (alone) return;
    frameMs = Math.min(frameMs, 1000);
    this.average += (frameMs - this.average) * 0.05;
    this.since += frameMs;
    this.frames++;
    // Forty frames for a fair average, or four seconds when they are very slow.
    if (this.since < 1000 || (this.frames < 40 && this.since < 4000)) return;
    const mean = this.since / this.frames;
    this.frames = this.since = 0;
    if (mean > 21 && !(this.capped && mean < 35)) this.tooSlow(mean);
    else if (mean < 17.6) this.roomLeft();
  }

  private tooSlow(mean: number): void {
    this.calm = 0;
    if (this.before > 0 && Math.abs(mean - 33.3) < 1 && Math.abs(this.before - 33.3) < 1) {
      this.capped = true;
      this.ratio = this.most;
      return;
    }
    this.before = mean;
    if (this.ratio > this.least) {
      this.ceiling = this.ratio;
      this.ratio = Math.max(this.least, this.ratio * Math.max(0.75, Math.sqrt(18 / mean)));
    } else if (mean > 30 && ++this.slow >= 3) this.struggling = true;
  }

  private roomLeft(): void {
    this.before = this.slow = 0;
    this.capped = false;
    if (++this.calm <= 8 || (this.ratio >= this.most && !this.struggling)) return;
    // Stay below the last size that was too slow for a long while.
    const next = Math.min(this.most, this.ratio * 1.12);
    if (next >= this.ceiling && this.calm <= 45) return;
    if (this.struggling) this.struggling = false;
    else this.ratio = next;
    this.calm = 0;
    this.ceiling = this.most * 1.01;
  }
}

function turnTo(from: number, to: number, most: number): number {
  const gap = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-most, Math.min(most, gap));
}

const colourOf = (own: boolean): [number, number, number] => (own ? [0.6, 0.95, 0.6] : [1, 0.35, 0.22]);
const healthColour = (share: number): [number, number, number] => (share > 0.6 ? [0.42, 0.85, 0.42] : share > 0.3 ? [0.98, 0.75, 0.2] : [0.95, 0.28, 0.18]);
