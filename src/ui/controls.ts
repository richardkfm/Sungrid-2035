// Mouse, keyboard and touch: turns clicks, keys and fingers into selections, camera moves and orders.
import type { Game } from '../app/game.ts';
import { rules } from '../data/index.ts';
import type { GameScene, Highlights } from '../render/scene.ts';
import { toMap, toScene } from '../render/scene.ts';
import type { UnitView } from '../sim/view.ts';
import type { Minimap } from './minimap.ts';
import type { Sound } from './sound.ts';
import { Touch } from './touch.ts';
import { BUILD_ORDER, PANEL_KEYS, TRAIN_ORDER } from './words.ts';

const DRAG_PIXELS = 6;
const EDGE_PIXELS = 4;
/** The right button orders and scrolls. A short or small movement is still an order, because hands slip in a fight. */
const SCROLL_PIXELS = 16;
const SCROLL_AFTER_MS = 250;
const SCROLL_AT_ONCE_PIXELS = 60;
/** This far from where the right button went down, the map scrolls as fast as at the screen edge. */
const SCROLL_PACE_PIXELS = 120;
const SCROLL_FASTEST = 2.5;
/** Space let go sooner than this is a tap, even if the mouse was moving. */
const TAP_MS = 200;

interface Drag {
  x: number;
  y: number;
  button: number;
  at: number;
  moved: boolean;
  /** The right button scrolls until it is let go, and gives no order. */
  scrolls: boolean;
  /** It began with Space held, so it only pulls the map. */
  grabs: boolean;
}
/** A fingertip covers more than the tip of an arrow. */
const FINGER_PIXELS = 30;

export class Controls {
  readonly pings: Highlights['pings'] = [];
  hovered = 0;
  /** Where the pointer meets the ground, in scene metres. */
  pointer = { x: 0, z: 0 };
  edgeScroll = true;
  /** The last press came from a finger. */
  touch = false;
  /** Set while menus cover the game. */
  blocked = true;
  onMenu: (() => void) | undefined;
  private readonly game: Game;
  private readonly scene: GameScene;
  private readonly sound: Sound;
  private readonly canvas: HTMLCanvasElement;
  private readonly box: HTMLElement;
  private readonly held = new Set<string>();
  private mouse = { x: 0, y: 0, inside: false };
  private drag: Drag | undefined;
  /** Space is held: since when, from where, and whether the map was moved with it. */
  private space: { x: number; y: number; at: number; used: boolean } | undefined;
  private lastClick = { at: 0, id: 0 };
  /** The building a place was last looked for, so that a finger gets one offered once. */
  private offered: string | undefined;
  private lastDigit = { at: 0, key: '' };
  /** The button or finger that is down ended the opening of a match, and does nothing else. */
  private skips = false;
  /** Camera places the player saved, by key. */
  private readonly places = new Map<string, { x: number; z: number; distance: number; yaw: number }>();

  constructor(game: Game, scene: GameScene, canvas: HTMLCanvasElement, box: HTMLElement, sound: Sound) {
    this.game = game;
    this.scene = scene;
    this.canvas = canvas;
    this.box = box;
    this.sound = sound;
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    window.addEventListener('pointermove', (e) => this.move(e));
    window.addEventListener('pointerup', (e) => this.up(e));
    window.addEventListener('pointerdown', (e) => {
      this.touch = e.pointerType !== 'mouse';
      if (this.touch) this.mouse.inside = false;
      document.body.classList.toggle('touch', this.touch);
      this.skips = scene.rig.gliding;
      scene.rig.arrive();
    }, { capture: true });
    // The panels appear while the finger is still down. Lifting it must not press what has come up under it.
    window.addEventListener('click', (e) => {
      if (!this.skips || e.detail === 0) return;
      this.skips = false;
      e.stopPropagation();
      e.preventDefault();
    }, { capture: true });
    new Touch(canvas, {
      ready: () => !this.blocked && !this.skips,
      hold: (x, y) => this.onGhost(x, y),
      tap: (x, y) => this.tap(x, y),
      drag: (ax, ay, bx, by, held) => {
        const [a, b] = [scene.groundAt(ax, ay), scene.groundAt(bx, by)];
        if (held) this.pointer = { x: this.pointer.x + b.x - a.x, z: this.pointer.z + b.z - a.z };
        else scene.rig.slide(a.x - b.x, a.z - b.z);
      },
      pinch: (factor) => scene.rig.zoom(factor),
      frame: (corners, done) => {
        this.showBox(done || game.busy ? undefined : corners);
        if (done && corners && !game.busy) game.select(this.inBox(...corners));
      },
    });
    window.addEventListener('contextmenu', (e) => {
      // Text fields keep their menu for copying and pasting.
      if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
    });
    document.addEventListener('pointerleave', () => (this.mouse.inside = false));
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.blocked) return;
      if (scene.rig.gliding) return scene.rig.arrive();
      scene.rig.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0024));
    }, { passive: false });
    window.addEventListener('keydown', (e) => {
      if (!scene.rig.gliding) return this.key(e);
      e.preventDefault();
      scene.rig.arrive();
    });
    window.addEventListener('keyup', (e) => {
      this.held.delete(e.code);
      if (e.code === 'Space') this.endSpace();
    });
    window.addEventListener('blur', () => {
      this.held.clear();
      // Whatever is let go while the window is away is never reported.
      this.drag = undefined;
      this.space = undefined;
      this.box.hidden = true;
      this.mouse.inside = false;
    });
  }

  useMinimap(map: Minimap): void {
    let sliding = false;
    const go = (e: PointerEvent) => {
      const at = map.locate(e.clientX, e.clientY);
      this.scene.rig.lookAt(toScene(at.x), toScene(at.y));
    };
    map.canvas.addEventListener('pointerdown', (e) => {
      if (this.blocked) return;
      const at = map.locate(e.clientX, e.clientY);
      if (e.button === 2) this.send(toScene(at.x), toScene(at.y), 0, false);
      else if (this.game.aiming) this.send(toScene(at.x), toScene(at.y), 0, true);
      else {
        sliding = true;
        map.canvas.setPointerCapture(e.pointerId);
        go(e);
      }
    });
    map.canvas.addEventListener('pointermove', (e) => sliding && go(e));
    map.canvas.addEventListener('pointerup', () => (sliding = false));
  }

  /** Once per frame: scrolling, and what lies under the pointer. */
  step(seconds: number): void {
    for (const p of this.pings) p.age += seconds * 1.8;
    while (this.pings[0] && this.pings[0].age >= 1) this.pings.shift();
    if (this.blocked) return;
    const { rig } = this.scene;
    const speed = rig.goal.distance * 0.85 * seconds;
    const at = this.mouse;
    const edge = this.edgeScroll && !rig.gliding && at.inside && !this.drag && !this.space?.used;
    const go = (key: string, close: boolean) => (this.held.has(key) || (edge && close) ? speed : 0);
    rig.pan(
      go('ArrowRight', at.x >= window.innerWidth - EDGE_PIXELS) - go('ArrowLeft', at.x <= EDGE_PIXELS - 1),
      go('ArrowUp', at.y <= EDGE_PIXELS - 1) - go('ArrowDown', at.y >= window.innerHeight - EDGE_PIXELS),
    );
    const { drag } = this;
    if (drag && this.scrolls(drag)) {
      const [dx, dy] = [at.x - drag.x, at.y - drag.y];
      const far = Math.hypot(dx, dy);
      const pull = far > 0 ? (speed * Math.min(SCROLL_FASTEST, far / SCROLL_PACE_PIXELS)) / far : 0;
      rig.pan(dx * pull, -dy * pull);
    }
    if (this.held.has('Comma')) rig.goal.yaw -= seconds * 1.6;
    if (this.held.has('Period')) rig.goal.yaw += seconds * 1.6;
    if (this.touch) this.offerPlace();
    else this.pointer = this.scene.groundAt(at.x, at.y);
    this.hovered = at.inside && !drag?.moved && !this.grabbing && !this.game.placing && document.elementFromPoint(at.x, at.y) === this.canvas ? this.scene.pick(at.x, at.y) : 0;
    this.canvas.dataset.cursor = this.cursor();
  }

  private cursor(): string {
    const { game } = this;
    if (this.grabbing) return 'grab';
    if (this.drag?.scrolls) return 'scroll';
    if (game.placing) return 'place';
    if (game.aiming) return 'attack';
    if (game.tool) return !game.fitsTool(this.hovered) ? 'no' : game.tool === 'hack' ? 'attack' : 'tool';
    if (!this.hovered) return '';
    const owner = (game.unit(this.hovered) ?? game.building(this.hovered))?.owner;
    return owner === game.view?.player ? 'own' : game.squad.some((u) => rules.units[u.type]!.weapon) ? 'attack' : 'own';
  }

  /** The ground sticks to the pointer: with Space alone, or with a button pressed while Space was held. */
  private get grabbing(): boolean {
    return this.drag ? this.drag.grabs : this.space !== undefined;
  }

  /** Whether this press has become scrolling. Once it has, it stays so. */
  private scrolls(drag: Drag): boolean {
    if (drag.button !== 2 || drag.grabs) return false;
    const far = Math.hypot(this.mouse.x - drag.x, this.mouse.y - drag.y);
    drag.scrolls ||= far > SCROLL_AT_ONCE_PIXELS || (far > SCROLL_PIXELS && performance.now() - drag.at > SCROLL_AFTER_MS);
    return drag.scrolls;
  }

  /** A tap on Space jumps to the last alert. Holding it was for moving the map. */
  private endSpace(): void {
    const { space, game } = this;
    this.space = undefined;
    if (!space || this.blocked || (space.used && performance.now() - space.at > TAP_MS)) return;
    if (game.lastAlert) this.scene.rig.lookAt(toScene(game.lastAlert.x), toScene(game.lastAlert.y));
  }

  /** With a finger there is no pointer to follow, so a new building starts on a good place in the middle of the picture. */
  private offerPlace(): void {
    const { placing } = this.game;
    if (placing === this.offered) return;
    this.offered = placing;
    if (!placing) return;
    const middle = this.scene.groundAt(this.canvas.clientWidth / 2, this.canvas.clientHeight / 2);
    const free = this.game.freePlace(placing, toMap(middle.x), toMap(middle.z));
    this.pointer = free ? { x: toScene(free.x), z: toScene(free.y) } : middle;
    if (free?.far) this.scene.rig.lookAt(this.pointer.x, this.pointer.z);
  }

  /** Whether a finger is on the building in hand. */
  private onGhost(x: number, y: number): boolean {
    const { placing } = this.game;
    if (!placing) return false;
    const at = this.scene.groundAt(x, y);
    const [w, d] = rules.buildings[placing]!.size;
    return Math.hypot(at.x - this.pointer.x, at.z - this.pointer.z) < Math.max(w, d) * 2 + 4;
  }

  /** Orders the building where it stands. For the button under the thumb. */
  placeHere(): void {
    if (this.game.placing && this.game.place(toMap(this.pointer.x), toMap(this.pointer.z), false)) this.sound.placed();
  }

  /** One finger does what two mouse buttons do: own things are selected, everything else is a target for the units in hand. */
  private tap(x: number, y: number): void {
    const { game, scene } = this;
    if (this.blocked || !game.view) return;
    const at = scene.groundAt(x, y);
    const id = scene.pick(x, y, FINGER_PIXELS);
    if (game.placing) this.pointer = at;
    else if (game.aiming) this.send(at.x, at.z, id, true);
    else if (game.tool) this.useTool(id);
    else if (game.squad.length === 0 || this.selects(id)) this.click(id || (game.scrapAt(toMap(at.x), toMap(at.z))?.id ?? 0), false);
    else this.send(at.x, at.z, id, false);
  }

  private selects(id: number): boolean {
    const { game } = this;
    const own = game.ownUnits.find((u) => u.id === id) ?? game.ownBuildings.find((b) => b.id === id);
    if (!own) return false;
    const kind = rules.buildings[own.type] ?? rules.units[own.type]!;
    const hurt = own.hp < kind.hp;
    const mends = hurt && game.squad.every((u) => rules.units[u.type]!.repairPerTick);
    const delivers = rules.buildings[own.type]?.dropOff && game.squad.every((u) => rules.units[u.type]!.cargo);
    return !mends && !delivers;
  }

  /** Fighters on the screen. Asked again, or when there are none, all of them. */
  selectArmy(): void {
    const { game } = this;
    const all = game.ownUnits.filter((u) => rules.units[u.type]!.weapon);
    const near = all.filter((u) => this.onScreen(u));
    const again = near.length === game.squad.length && near.every((u) => game.selected.has(u.id));
    const taken = near.length > 0 && !again ? near : all;
    if (taken.length === 0) return game.onRefused?.('No fighters yet');
    game.select(taken.map((u) => u.id));
    this.sound.click();
  }

  private showBox(corners: [number, number, number, number] | undefined): void {
    this.box.hidden = !corners;
    if (!corners) return;
    const [ax, ay, bx, by] = corners;
    this.box.style.transform = `translate(${Math.min(ax, bx)}px, ${Math.min(ay, by)}px)`;
    this.box.style.width = `${Math.abs(bx - ax)}px`;
    this.box.style.height = `${Math.abs(by - ay)}px`;
  }

  private down(e: PointerEvent): void {
    if (this.blocked || this.skips || e.pointerType !== 'mouse') return;
    this.canvas.setPointerCapture(e.pointerId);
    this.drag = { x: e.clientX, y: e.clientY, button: e.button, at: performance.now(), moved: false, scrolls: false, grabs: this.space !== undefined };
    if (this.space) this.space.used = true;
    this.track(e);
    if (e.button === 1) e.preventDefault();
  }

  private track(e: PointerEvent): void {
    this.mouse = { x: e.clientX, y: e.clientY, inside: true };
  }

  private move(e: PointerEvent): void {
    if (e.pointerType !== 'mouse') return;
    const { drag, space } = this;
    if (space && Math.hypot(e.clientX - space.x, e.clientY - space.y) > DRAG_PIXELS) space.used = true;
    if (this.grabbing) {
      if (!this.blocked && (drag || space?.used)) {
        const [a, b] = [this.scene.groundAt(this.mouse.x, this.mouse.y), this.scene.groundAt(e.clientX, e.clientY)];
        this.scene.rig.slide(a.x - b.x, a.z - b.z);
      }
    } else if (drag) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > DRAG_PIXELS) drag.moved = true;
      if (drag.button === 1 && drag.moved) this.scene.rig.goal.yaw -= (e.clientX - this.mouse.x) * 0.006;
      const frame = drag.button === 0 && drag.moved && !this.game.busy;
      this.showBox(frame ? [drag.x, drag.y, e.clientX, e.clientY] : undefined);
    }
    this.track(e);
  }

  private up(e: PointerEvent): void {
    if (e.pointerType !== 'mouse') return;
    const { drag, game } = this;
    this.track(e);
    const scrolled = drag !== undefined && this.scrolls(drag);
    this.drag = undefined;
    this.box.hidden = true;
    if (!drag || drag.grabs || scrolled || this.blocked || !game.view) return;
    const at = this.scene.groundAt(e.clientX, e.clientY);
    if (drag.button === 2) {
      if (game.busy) game.dropTools();
      else if (e.altKey && game.squad.length > 0) this.go(at.x, at.z);
      else this.send(at.x, at.z, this.scene.pick(e.clientX, e.clientY), false);
      return;
    }
    if (drag.button !== 0) return;
    if (game.placing) {
      if (game.place(toMap(at.x), toMap(at.z), e.shiftKey)) this.sound.placed();
    } else if (game.aiming) this.send(at.x, at.z, this.scene.pick(e.clientX, e.clientY), true);
    else if (game.tool) this.useTool(this.scene.pick(e.clientX, e.clientY));
    else if (drag.moved) game.select(this.inBox(drag.x, drag.y, e.clientX, e.clientY), e.shiftKey);
    else this.click(this.scene.pick(e.clientX, e.clientY) || (game.scrapAt(toMap(at.x), toMap(at.z))?.id ?? 0), e.shiftKey);
  }

  private click(id: number, add: boolean): void {
    const { game } = this;
    const twice = id !== 0 && id === this.lastClick.id && performance.now() - this.lastClick.at < 350;
    this.lastClick = { at: performance.now(), id };
    const unit = game.ownUnits.find((u) => u.id === id);
    if (unit && twice) game.select(game.ownUnits.filter((u) => u.type === unit.type && this.onScreen(u)).map((u) => u.id));
    else game.select(id ? [id] : [], add, add);
    if (id) this.sound.click();
  }

  private onScreen(u: UnitView): boolean {
    const p = this.scene.screenOf(u.id);
    return p !== undefined && p.x >= 0 && p.y >= 0 && p.x <= this.canvas.clientWidth && p.y <= this.canvas.clientHeight;
  }

  /** Units inside the frame. Fighters are preferred, so haulers are not dragged into battle by accident. */
  private inBox(ax: number, ay: number, bx: number, by: number): number[] {
    const inside = this.game.ownUnits.filter((u) => {
      const p = this.scene.screenOf(u.id);
      return p && p.x >= Math.min(ax, bx) - 4 && p.x <= Math.max(ax, bx) + 4 && p.y >= Math.min(ay, by) - 4 && p.y <= Math.max(ay, by) + 4;
    });
    const armed = inside.filter((u) => rules.units[u.type]!.weapon);
    return (armed.length > 0 ? armed : inside).map((u) => u.id);
  }

  /** The order that fits the target. `attack`: an attack-move instead of a plain move. */
  private send(x: number, z: number, target: number, attack: boolean): void {
    const { game } = this;
    const { view } = game;
    game.aiming = false;
    if (!view) return;
    const [cx, cy] = [toMap(x), toMap(z)];
    const squad = game.squad;
    const base = game.chosenBuilding;
    if (squad.length === 0) {
      if (base?.owner === view.player && rules.buildings[base.type]!.trains) {
        game.order({ kind: 'rally', building: base.id, x: cx, y: cy });
        this.ping(x, z, false);
      }
      return;
    }
    const units = squad.map((u) => u.id);
    const enemy = [...view.units, ...view.buildings].find((a) => a.id === target && a.owner !== view.player);
    const friend = [...view.units, ...view.buildings].find((a) => a.id === target && a.owner === view.player);
    if (enemy) {
      const armed = squad.filter((u) => rules.units[u.type]!.weapon).map((u) => u.id);
      if (armed.length > 0) {
        game.order({ kind: 'attack', units: armed, target });
        return this.ping(x, z, true);
      }
    }
    const haulers = squad.filter((u) => rules.units[u.type]!.cargo).map((u) => u.id);
    const scrap = game.scrapAt(cx, cy);
    const menders = squad.filter((u) => rules.units[u.type]!.repairPerTick).map((u) => u.id);
    const busy = new Set<number>();
    if (haulers.length > 0 && (scrap || (friend && rules.buildings[friend.type]?.dropOff))) {
      game.order({ kind: 'harvest', units: haulers, scrap: scrap?.id ?? 0 });
      for (const id of haulers) busy.add(id);
    }
    if (menders.length > 0 && friend && !squad.some((u) => u.id === friend.id)) {
      game.order({ kind: 'mend', units: menders, target: friend.id });
      for (const id of menders) busy.add(id);
    }
    const rest = units.filter((id) => !busy.has(id));
    if (rest.length > 0) game.order({ kind: 'move', units: rest, x: cx, y: cy, attack });
    this.ping(x, z, attack);
  }

  /** Only moves, whatever is there: past an enemy, or away from the scrap. */
  private go(x: number, z: number): void {
    const { game } = this;
    game.order({ kind: 'move', units: game.squad.map((u) => u.id), x: toMap(x), y: toMap(z), attack: false });
    this.ping(x, z, false);
  }

  private useTool(id: number): void {
    if (this.game.useTool(id)) this.sound.order();
  }

  /** Units of the selected types on the screen. Asked again, or when there are no more there, on the whole map. */
  selectAlike(): void {
    const { game } = this;
    const types = new Set(game.squad.map((u) => u.type));
    if (types.size === 0) return;
    const all = game.ownUnits.filter((u) => types.has(u.type));
    const near = all.filter((u) => this.onScreen(u));
    const more = near.some((u) => !game.selected.has(u.id));
    game.select((more ? near : all).map((u) => u.id), more);
    this.sound.click();
  }

  private ping(x: number, z: number, hostile: boolean): void {
    this.pings.push({ x, z, age: 0, hostile });
    this.sound.order();
  }

  private key(e: KeyboardEvent): void {
    const { game } = this;
    if (e.metaKey || (e.ctrlKey && e.altKey)) return;
    if (e.ctrlKey || e.altKey) return this.chord(e);
    if (e.key === 'Escape') {
      if (!this.blocked && game.busy) game.dropTools();
      else if (!this.blocked && game.power) game.power = false;
      else this.onMenu?.();
      return;
    }
    if (this.blocked) return;
    if (e.code.startsWith('Arrow') || e.code === 'Comma' || e.code === 'Period') {
      this.held.add(e.code);
      e.preventDefault();
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) this.space = { x: this.mouse.x, y: this.mouse.y, at: performance.now(), used: false };
      return;
    }
    if (e.repeat) return;
    const digit = /^Digit([1-9])$/.exec(e.code)?.[1];
    if (digit) return this.group(digit, e.shiftKey);
    if (/^F[1-4]$/.test(e.code)) {
      e.preventDefault();
      return this.place(e.code, e.shiftKey);
    }
    if (e.code === 'Home') return this.lookAtUnits(game.squad);
    // On some keyboards the digits need Shift, so the place of the key counts.
    const key = e.code === 'Digit0' ? '0' : e.key.toLowerCase().replace('y', 'z');
    if (key === 'tab') e.preventDefault();
    if (key === 'a') {
      if (game.squad.length > 0) game.aim();
    } else if (key === 's') this.stop();
    else if (key === 'n') this.selectAlike();
    else if (key === 'k') game.takeTool('repair');
    else if (key === 'l') game.takeTool('sell');
    else if (key === 'g') game.power = !game.power;
    else if (key === 'm') game.switchMarket();
    else if (key === 'b') game.open('build');
    else if (key === 'v') game.open('train');
    else if (key === 'h') this.goHome();
    else {
      const slot = PANEL_KEYS.indexOf(key);
      const list = game.tab === 'build' ? BUILD_ORDER[game.faction] : TRAIN_ORDER[game.faction];
      const type = list[slot];
      if (!type) return;
      this.sound.click();
      if (game.tab === 'build') game.startPlacing(type);
      else for (let i = 0; i < (e.shiftKey ? 5 : 1); i++) game.train(type);
    }
  }

  /** Keys together with Ctrl or Alt. All others stay with the browser. */
  private chord(e: KeyboardEvent): void {
    if (this.blocked) return;
    const digit = /^Digit([1-9])$/.exec(e.code)?.[1];
    const all = e.ctrlKey && e.key.toLowerCase() === 'a';
    // Alt alone would open the menu bar of some browsers when a forced move is over.
    if (digit || all || e.key === 'Alt') e.preventDefault();
    if (e.repeat) return;
    if (all) this.selectArmy();
    else if (digit && e.ctrlKey) this.group(digit, true);
    else if (digit) this.lookAtUnits(this.groupOf(digit));
  }

  private place(key: string, save: boolean): void {
    const { rig } = this.scene;
    if (save) {
      const { x, z, distance, yaw } = rig.goal;
      this.places.set(key, { x, z, distance, yaw });
      this.sound.click();
    } else Object.assign(rig.goal, this.places.get(key));
  }

  /** What the player set up in one match means nothing in the next. */
  reset(): void {
    this.places.clear();
  }

  stop(): void {
    this.game.order({ kind: 'stop', units: this.game.squad.map((u) => u.id) });
  }

  goHome(atOnce = false): void {
    const home = this.game.ownBuildings.find((b) => b.type === 'headquarters') ?? this.game.ownBuildings[0];
    if (!home) return;
    const { x, z } = this.scene.placeOf(home);
    this.scene.rig.lookAt(x, z, atOnce);
  }

  private group(digit: string, assign: boolean): void {
    const { game } = this;
    if (assign) {
      game.groups.set(digit, game.squad.map((u) => u.id));
      return;
    }
    const alive = this.groupOf(digit);
    if (alive.length === 0) return;
    game.select(alive.map((u) => u.id));
    const twice = this.lastDigit.key === digit && performance.now() - this.lastDigit.at < 400;
    this.lastDigit = { key: digit, at: performance.now() };
    if (twice) this.lookAtUnits(alive);
  }

  private groupOf(digit: string): UnitView[] {
    return this.game.ownUnits.filter((u) => this.game.groups.get(digit)?.includes(u.id));
  }

  private lookAtUnits(units: UnitView[]): void {
    if (units.length === 0) return;
    const middle = (axis: 'x' | 'y') => units.reduce((sum, u) => sum + u[axis], 0) / units.length;
    this.scene.rig.lookAt(toScene(middle('x')), toScene(middle('y')));
  }
}
