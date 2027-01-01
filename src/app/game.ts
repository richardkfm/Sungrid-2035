// One running match as the player sees it: the latest view, what is selected, and what the next click means.
import { maps, rules } from '../data/index.ts';
import { USUAL, type MatchOptions } from '../data/options.ts';
import type { Packet } from '../net/wire.ts';
import { cablesFor, cornerFor, placementProblem, usesGrid } from '../sim/construction.ts';
import { worksAlone } from '../sim/grid.ts';
import { hackable } from '../sim/programmes.ts';
import { GameMap } from '../sim/map.ts';
import { CELL_CM, type FactionId, type MapData, type Order } from '../sim/types.ts';
import type { BuildingView, PlayerView, UnitView } from '../sim/view.ts';
import type { AlertKind } from '../sim/world.ts';
import { TRAINERS } from '../ui/words.ts';
import type { FromSimulation, NetState, Opponent, ToSimulation } from './messages.ts';
import type { SaveInfo } from './saves.ts';

export type Tab = 'build' | 'train';
/** What clicks on buildings do until the player puts it away: on own ones, or on an enemy one for a cyber attack. */
export type Tool = 'repair' | 'sell' | 'hack';

/** How close to the middle of a scrap pile a click has to be. */
const SCRAP_REACH_CM = 900;

/** How long the power view shows a lost hub, even when nothing went dark. */
const HUB_NEWS_TICKS = 300;

/** A hub the enemy destroyed. */
export interface LostHub {
  id: number;
  type: string;
  /** In cm. */
  middle: { x: number; y: number };
  /** What its cables led to. */
  joined: number[];
  tick: number;
  /** What was built later has a higher number. */
  newestId: number;
}

export type ScrapView = PlayerView['scrap'][number];

export class Game {
  view: PlayerView | undefined;
  /** Who the player leads. */
  faction: FactionId = 'consortium';
  readonly selected = new Set<number>();
  readonly groups = new Map<string, number[]>();
  /** Building type waiting for a place. */
  placing: string | undefined;
  /** The next left click is an attack-move. */
  aiming = false;
  tool: Tool | undefined;
  power = false;
  tab: Tab = 'build';
  paused = false;
  /** Where the last alert happened, in cm. */
  lastAlert: { x: number; y: number } | undefined;
  /** Hubs that nothing has replaced yet, the latest first. */
  lostHubs: LostHub[] = [];
  onView: ((view: PlayerView) => void) | undefined;
  onFailure: ((message: string) => void) | undefined;
  /** There is a newer saved match, or none any more. */
  onSaved: ((save: SaveInfo | undefined) => void) | undefined;
  /** Orders for the other player's computer. */
  onPacket: ((match: number, packet: Packet) => void) | undefined;
  /** The match has a result. Comes before the view that shows it. */
  onOver: (() => void) | undefined;
  /** State of the connection. Only in online matches. */
  net: NetState | undefined;
  private online: number | undefined;
  onRefused: ((why: string) => void) | undefined;
  /** The player has selected something, or gave an order. For sounds only. */
  onSelect: (() => void) | undefined;
  onOrder: ((order: Order) => void) | undefined;
  private readonly worker: Worker;
  /** The ground of this match, as it is before anybody builds. */
  land: MapData = maps[USUAL.map];
  private map = new GameMap(this.land);
  private matchNumber = 0;
  /** Place the player was warned about, so the second click counts. */
  private warnedAt = '';
  private standing = new Map<number, string>();

  constructor() {
    this.worker = new Worker(new URL('./simulation.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }: MessageEvent<FromSimulation>) => {
      if (data.kind === 'failed') this.onFailure?.(data.message);
      else if (data.kind === 'saved') this.onSaved?.(data.save);
      else if (data.match !== this.matchNumber) return;
      else if (data.kind === 'packet') this.onPacket?.(this.online!, data.packet);
      else if (data.kind === 'over') this.onOver?.();
      else if (data.kind === 'net') this.net = data.state;
      else {
        this.take(data.view);
        const { match } = data;
        requestAnimationFrame(() => this.say({ kind: 'shown', match }));
      }
    };
    this.worker.onerror = (e) => this.onFailure?.(e.message || 'The simulation could not start');
  }

  /** Leaves the match. What still arrives from it is ignored. */
  stop(): void {
    this.clear();
    this.online = undefined;
    this.matchNumber++;
    this.say({ kind: 'stop' });
  }

  /** `factions`: by player. */
  start(against: Opponent, seed: number, factions: [FactionId, FactionId], speed = 1, options: MatchOptions = USUAL): void {
    this.faction = factions[against.kind === 'online' ? against.start.player : 0];
    this.online = against.kind === 'online' ? against.start.match : undefined;
    this.land = maps[options.map];
    this.clear();
    if (against.kind === 'saved') for (const [key, units] of against.save.groups) this.groups.set(key, units);
    this.say({ kind: 'start', match: ++this.matchNumber, seed, speed, against, factions, options });
  }

  private clear(): void {
    this.view = this.net = undefined;
    this.selected.clear();
    this.groups.clear();
    this.dropTools();
    this.power = this.paused = false;
    this.tab = 'build';
    this.lastAlert = undefined;
    this.lostHubs = [];
    this.map = new GameMap(this.land);
    this.standing.clear();
  }

  /** Saves the selected units as a group. */
  group(key: string): void {
    this.groups.set(key, this.squad.map((u) => u.id));
    this.say({ kind: 'groups', groups: [...this.groups] });
  }

  order(order: Order): void {
    this.onOrder?.(order);
    this.say({ kind: 'order', order });
  }

  /** From the other player's computer. `match` is the number both players know it by. */
  receive(match: number, packet: Packet): void {
    if (match === this.online) this.say({ kind: 'packet', match: this.matchNumber, packet });
  }

  sendAgain(): void {
    this.say({ kind: 'sendAgain' });
  }

  opponentLeft(): void {
    this.say({ kind: 'opponentLeft' });
  }

  pause(paused: boolean): void {
    if (paused === this.paused || this.online !== undefined) return;
    this.paused = paused;
    this.say({ kind: 'pause', paused });
  }

  unit(id: number): UnitView | undefined {
    return this.view?.units.find((u) => u.id === id);
  }

  building(id: number): BuildingView | undefined {
    return this.view?.buildings.find((b) => b.id === id);
  }

  get ownUnits(): UnitView[] {
    return this.view?.units.filter((u) => u.owner === this.view!.player && u.type !== 'tanker' && !rules.units[u.type]!.oneWay) ?? [];
  }

  get ownBuildings(): BuildingView[] {
    return this.view?.buildings.filter((b) => b.owner === this.view!.player) ?? [];
  }

  scrap(id: number): ScrapView | undefined {
    return this.view?.scrap.find((s) => s.id === id);
  }

  /** The scrap somebody means who points at this place (cm). */
  scrapAt(x: number, y: number): ScrapView | undefined {
    const away = (s: ScrapView) => Math.hypot(s.x - x, s.y - y);
    return this.view?.scrap.filter((s) => away(s) < SCRAP_REACH_CM).sort((a, b) => away(a) - away(b))[0];
  }

  /** Selected units that take orders. */
  get squad(): UnitView[] {
    return this.ownUnits.filter((u) => this.selected.has(u.id));
  }

  /** The one selected building, or none. */
  get chosenBuilding(): BuildingView | undefined {
    const [id] = this.selected;
    return this.selected.size === 1 ? this.building(id!) : undefined;
  }

  /** `add` keeps the present selection, `toggle` also takes out what was already in it. */
  select(ids: Iterable<number>, add = false, toggle = false): void {
    if (!add) this.selected.clear();
    for (const id of ids) {
      if (toggle && this.selected.has(id)) this.selected.delete(id);
      else this.selected.add(id);
    }
    // Buildings and enemies are looked at one at a time.
    if (this.selected.size > 1) {
      const own = new Set(this.ownUnits.map((u) => u.id));
      for (const id of this.selected) if (!own.has(id)) this.selected.delete(id);
    }
    const b = this.chosenBuilding;
    if (b?.owner === this.view?.player && b && rules.buildings[b.type]!.trains) this.tab = 'train';
    this.onSelect?.();
  }

  startPlacing(type: string): void {
    const problem = this.lockedBecause(type);
    if (problem) return this.onRefused?.(problem);
    const next = this.placing === type ? undefined : type;
    this.dropTools();
    this.placing = next;
  }

  /** Whether the next click has a special meaning. */
  get busy(): boolean {
    return this.placing !== undefined || this.aiming || this.tool !== undefined;
  }

  /** Clicks mean what they usually do again. */
  dropTools(): void {
    this.placing = this.tool = undefined;
    this.aiming = false;
  }

  aim(): void {
    this.dropTools();
    this.aiming = true;
  }

  /** Takes a tool in hand, or puts it away when it already is. */
  takeTool(tool: Tool): void {
    const problem = tool === 'hack' ? this.hackProblem : undefined;
    if (problem) return this.onRefused?.(problem);
    const next = this.tool === tool ? undefined : tool;
    this.dropTools();
    this.tool = next;
  }

  /** Uses the tool on whatever was clicked. True when that did something. */
  useTool(id: number): boolean {
    if (this.tool === 'hack') return this.hack(id);
    const b = this.ownBuildings.find((o) => o.id === id);
    if (!b) return false;
    const problem = this.tool === 'sell'
      ? (b.type === 'headquarters' ? 'The Headquarters cannot be sold' : undefined)
      : !b.done ? 'Still under construction' : !b.repairing && b.hp >= rules.buildings[b.type]!.hp ? 'Nothing to repair' : undefined;
    if (problem) {
      this.onRefused?.(problem);
      return false;
    }
    this.order(this.tool === 'sell' ? { kind: 'sell', building: id } : { kind: 'repair', building: id, on: !b.repairing });
    return true;
  }

  /** Whether the tool in hand does something with this building. */
  fitsTool(id: number): boolean {
    const b = this.building(id);
    if (!b) return false;
    return this.tool === 'hack' ? b.owner !== this.view!.player && b.done && hackable(rules.buildings[b.type]!) : b.owner === this.view!.player;
  }

  /** Why there can be no cyber attack right now. */
  get hackProblem(): string | undefined {
    const { view } = this;
    const { chargeTicks, credits } = rules.match.hack;
    if (!view?.online) return this.ownBuildings.some((b) => b.done && rules.buildings[b.type]!.brain) ? 'The Data Centre has no power' : 'Needs a Data Centre';
    if (view.gridProgramme) return 'The Data Centre works on the weather forecast';
    if (view.hackCharge < chargeTicks) return `Ready in ${Math.ceil((chargeTicks - view.hackCharge) / rules.match.ticksPerSecond)} s`;
    return view.credits < credits ? 'Not enough Credits' : undefined;
  }

  private hack(id: number): boolean {
    const b = this.building(id);
    if (!b || b.owner === this.view!.player) return false;
    const kind = rules.buildings[b.type]!;
    const problem = this.hackProblem ?? (!b.done ? 'Still under construction' : !this.fitsTool(id) ? `A cyber attack cannot reach a ${((this.land.fuel === 'gas' && kind.onGas) || kind).name}` : undefined);
    if (problem) {
      this.onRefused?.(problem);
      return false;
    }
    this.order({ kind: 'hack', target: id });
    this.dropTools();
    return true;
  }

  /** Shows the cards for buildings or units. They take the place of the power view. */
  open(tab: Tab): void {
    this.tab = tab;
    this.power = false;
  }

  /** The hub under construction that takes the place of a lost one. */
  get newHub(): BuildingView | undefined {
    const [lost] = this.lostHubs;
    return lost && this.ownBuildings.find((b) => b.id > lost.newestId && !b.done && rules.buildings[b.type]!.hubReachCm);
  }

  /** Builds the hub that was lost last once more, on the same place if that is free. Otherwise the player looks for one. */
  rebuildHub(): void {
    const [lost] = this.lostHubs;
    if (!lost) return;
    const why = this.lockedBecause(lost.type);
    if (why) return this.onRefused?.(why);
    const { x, y } = lost.middle;
    const { cx, cy, problem } = this.preview(lost.type, x, y);
    if (problem) this.startPlacing(lost.type);
    else this.order({ kind: 'build', type: lost.type, x: cx, y: cy });
  }

  /** Surplus power goes to the market first, or into the stores first. */
  switchMarket(): void {
    const { view } = this;
    if (!view) return;
    if (!this.ownBuildings.some((b) => b.done && rules.buildings[b.type]!.exportKw)) return this.onRefused?.('Needs a Grid Link');
    this.order({ kind: 'market', sellFirst: !view.grid.sellFirst });
  }

  /** Why a building cannot be ordered at all right now. */
  lockedBecause(type: string): string | undefined {
    const kind = rules.buildings[type]!;
    if (!this.view) return 'Not ready';
    if (kind.limit && this.ownBuildings.filter((b) => b.type === type).length >= kind.limit) return `You have your ${kind.name} already`;
    if (!this.view.unlocked.includes(type)) return kind.needs ? `Needs a ${rules.buildings[kind.needs]!.name}` : 'Needs a Headquarters';
    return this.view.credits < kind.credits ? 'Not enough Credits' : undefined;
  }

  /** The ghost of a building with its middle on this spot (cm). */
  preview(type: string, xCm: number, yCm: number): { cx: number; cy: number; problem: string | undefined; cables: number[] } {
    let cx = Math.floor(xCm / CELL_CM);
    let cy = Math.floor(yCm / CELL_CM);
    const view = this.view!;
    if (rules.buildings[type]!.offGrid === 'well') {
      // Snaps to the seep, because it has to stand on it exactly.
      const seep = view.oil.find((o) => Math.hypot(o.x - cx, o.y - cy) < 6);
      if (seep) [cx, cy] = [seep.x, seep.y];
    }
    if (rules.buildings[type]!.exportKw) {
      const point = this.land.connections.find((c) => Math.hypot(c.x - cx, c.y - cy) < 6);
      if (point) [cx, cy] = [point.x, point.y];
    }
    const buildings = view.buildings.map((b) => ({ id: b.id, type: b.type, owner: b.owner, x: b.x, y: b.y, done: b.done }));
    const plan = { rules, map: this.map, buildings, oil: view.oil, scrap: this.land.scrap, connections: this.land.connections, player: view.player, sees: (cell: number) => view.sight[cell] === 2, occupied: (cell: number) => this.map.buildingAt[cell] !== 0 };
    const [left, top] = cornerFor(rules, type, cx, cy);
    return { cx, cy, problem: placementProblem(plan, type, cx, cy), cables: cablesFor(rules, buildings, view.player, type, left, top) };
  }

  /** The nearest place (cm) where this building can stand and joins the grid. `far`: it is outside of what one looks at. */
  freePlace(type: string, xCm: number, yCm: number): { x: number; y: number; far: boolean } | undefined {
    const [cx, cy] = [Math.floor(xCm / CELL_CM), Math.floor(yCm / CELL_CM)];
    const good = (x: number, y: number) => {
      const spot = this.preview(type, (x + 0.5) * CELL_CM, (y + 0.5) * CELL_CM);
      return !spot.problem && this.joins(type, spot.cables);
    };
    const at = (x: number, y: number, far: boolean) => ({ x: (x + 0.5) * CELL_CM, y: (y + 0.5) * CELL_CM, far });
    const { offGrid, exportKw } = rules.buildings[type]!;
    if (offGrid === 'well' || exportKw) {
      const seeps: { x: number; y: number }[] = [...(exportKw ? this.land.connections : (this.view?.oil ?? []))].sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
      const seep = seeps.find((o) => good(o.x, o.y));
      return seep && at(seep.x, seep.y, true);
    }
    for (let r = 0; r <= 24; r++) {
      for (let a = 0; a < Math.max(1, r * 4); a++) {
        const angle = (a / (r * 4 || 1)) * 2 * Math.PI;
        const [x, y] = [cx + Math.round(Math.cos(angle) * r), cy + Math.round(Math.sin(angle) * r)];
        if (good(x, y)) return at(x, y, r > 5);
      }
    }
    return undefined;
  }

  /** Whether a building at this place gets into the grid, if it needs one at all. */
  joins(type: string, cables: number[]): boolean {
    return cables.length > 0 || !usesGrid(rules.buildings[type]!);
  }

  /** Orders the placed building. True when the click did something. */
  place(xCm: number, yCm: number, keepGoing: boolean): boolean {
    const type = this.placing!;
    const { cx, cy, problem, cables } = this.preview(type, xCm, yCm);
    const why = problem ?? this.lockedBecause(type);
    if (why) {
      this.onRefused?.(why);
      return false;
    }
    if (!this.joins(type, cables) && this.warnedAt !== `${type} ${cx} ${cy}`) {
      this.warnedAt = `${type} ${cx} ${cy}`;
      this.onRefused?.(`No cable reaches this place${worksAlone(rules.buildings[type]!) ? ', so it will shoot slowly' : ''}. Click again to build it anyway`);
      return false;
    }
    this.order({ kind: 'build', type, x: cx, y: cy });
    if (!keepGoing) this.placing = undefined;
    return true;
  }

  /** The building that will train this unit soonest: the selected one if it can, otherwise the one with the shortest queue. */
  trainerFor(unit: string): BuildingView | undefined {
    const able = this.ownBuildings.filter((b) => b.done && rules.buildings[b.type]!.trains?.includes(unit));
    const chosen = this.chosenBuilding;
    if (chosen && able.includes(chosen)) return chosen;
    return able.sort((a, b) => a.queue.length - b.queue.length || Number(b.lit) - Number(a.lit))[0];
  }

  train(unit: string): void {
    const problem = this.untrainableBecause(unit);
    if (problem) return this.onRefused?.(problem);
    this.order({ kind: 'train', building: this.trainerFor(unit)!.id, unit });
  }

  /** Why a unit cannot be ordered right now. */
  untrainableBecause(unit: string): string | undefined {
    const trainer = this.trainerFor(unit);
    const { view } = this;
    if (!view) return 'Not ready';
    if (!trainer) return `Needs a ${rules.buildings[TRAINERS[unit]!]!.name}`;
    if (rules.units[unit]!.offlinePermille && !view.online) return this.ownBuildings.some((b) => b.done && rules.buildings[b.type]!.brain) ? 'The Data Centre has no power' : 'Needs a Data Centre';
    if (trainer.queue.length >= rules.match.queueLimit) return 'The queue is full';
    if (view.credits < rules.units[unit]!.credits) return 'Not enough Credits';
    return view.unitCount >= rules.match.unitLimit ? `Unit limit of ${rules.match.unitLimit} reached` : undefined;
  }

  /** Takes the last unit of this type out of a queue. The simulation always removes from the end. */
  cancel(unit: string): void {
    const chosen = this.chosenBuilding;
    const queues = this.ownBuildings.filter((b) => b.queue[b.queue.length - 1] === unit);
    const b = chosen && queues.includes(chosen) ? chosen : queues[0];
    if (b) this.order({ kind: 'cancelTraining', building: b.id });
  }

  /** The view only shows what is there, so a hub that is gone has to be remembered from the view before. */
  private rememberHubs(view: PlayerView): void {
    const before = this.view;
    if (!before) return;
    const there = new Set(view.buildings.map((b) => b.id));
    const newestId = Math.max(0, ...before.buildings.map((b) => b.id));
    for (const b of this.ownBuildings) {
      const { hubReachCm, size } = rules.buildings[b.type]!;
      // A sold one was given up on purpose.
      if (!hubReachCm || !b.done || there.has(b.id) || !view.events.some((e) => e.kind === 'alert' && e.alert === 'buildingLost' && e.type === b.type)) continue;
      const joined = before.grid.cables.filter((c) => c.includes(b.id)).map(([one, two]) => (one === b.id ? two : one));
      this.lostHubs.unshift({ id: b.id, type: b.type, joined, middle: { x: (b.x + size[0] / 2) * CELL_CM, y: (b.y + size[1] / 2) * CELL_CM }, tick: view.tick, newestId });
    }
    if (this.lostHubs.length === 0) return;
    const dark = new Set(view.grid.islands.flatMap((i) => (i.dark ? i.members : [])));
    const newest = Math.max(0, ...view.buildings.filter((b) => b.owner === view.player && b.done && rules.buildings[b.type]!.hubReachCm).map((b) => b.id));
    this.lostHubs = this.lostHubs.filter((h) => newest <= h.newestId && (view.tick < h.tick + HUB_NEWS_TICKS || h.joined.some((id) => dark.has(id))));
  }

  private take(view: PlayerView): void {
    this.rememberHubs(view);
    this.view = view;
    for (const e of view.events) if (e.kind === 'alert' && (e.x || e.y) && !QUIET.includes(e.alert)) this.lastAlert = { x: e.x, y: e.y };
    const now = new Map(view.buildings.map((b) => [b.id, `${b.type} ${b.x} ${b.y}`]));
    const mark = (key: string, id: number) => {
      const [type, x, y] = key.split(' ') as [string, string, string];
      this.map.setBuilding(id, Number(x), Number(y), ...rules.buildings[type]!.size);
    };
    for (const [id, key] of this.standing) if (!now.has(id)) mark(key, 0);
    for (const [id, key] of now) if (!this.standing.has(id)) mark(key, id);
    this.standing = now;
    const there = new Set([...view.units, ...view.buildings, ...view.scrap].map((a) => a.id));
    for (const id of this.selected) if (!there.has(id)) this.selected.delete(id);
    this.onView?.(view);
  }

  private say(message: ToSimulation): void {
    this.worker.postMessage(message);
  }
}

/** Good news is not worth jumping to. */
const QUIET: AlertKind[] = ['unitReady', 'buildingDone', 'unitLimit'];
