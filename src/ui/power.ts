// What the player sees of the grid: the line at the top, and the panel beside the violet power view.
import type { Game } from '../app/game.ts';
import { rules } from '../data/index.ts';
import { windPermille } from '../sim/surroundings.ts';
import type { Order } from '../sim/types.ts';
import type { BuildingView, PlayerView } from '../sim/view.ts';
import { el, setText } from './dom.ts';
import { icon } from './icons.ts';
import { megawatts, nameOf, priceText, saleRate, several } from './words.ts';

type Island = PlayerView['grid']['islands'][number];

const { ticksPerSecond, lockdown, night } = rules.match;
const sum = <T>(list: T[], of: (item: T) => number): number => list.reduce((total, item) => total + of(item), 0);
const percent = (share: number): string => `${Math.max(0, Math.min(1, share)) * 100}%`;
/** Below this the grid is no longer steady, in mHz. */
const LOW_HZ = 49_500;

const hertz = (milliHz: number): string => `${(milliHz / 1000).toFixed(2)} Hz`;
/** The part of the grid that speaks for all of it: the largest that still runs. */
const mainOf = (islands: Island[]): Island | undefined => [...islands].sort((a, b) => Number(a.dark) - Number(b.dark) || b.members.length - a.members.length)[0];
/** One Battery Hall when it is full. */
const HALL_KW_TICKS = Object.values(rules.buildings).find((b) => b.lockdown)!.store!.capacityKwTicks;
const HALLS = Math.round(lockdown.storedKwTicks / HALL_KW_TICKS);
/** Rounded down, so that nobody reads "6 of 6" before it is true. */
const hallsFull = (view: PlayerView): string => {
  const halls = Math.floor((Math.min(view.lockdown.ownCharge, lockdown.storedKwTicks) / HALL_KW_TICKS) * 10) / 10;
  return halls % 1 ? halls.toFixed(1) : String(halls);
};

/** Buildings of the player that have no power because their part of the grid is dark. */
export function darkBuildings(view: PlayerView): BuildingView[] {
  const dark = new Set(view.grid.islands.flatMap((i) => (i.dark ? i.members : [])));
  return view.buildings.filter((b) => b.owner === view.player && dark.has(b.id));
}

/** The line at the top: what is left over, supply and need on one scale, the charge for a Grid Lockdown, frequency and weather. */
export class PowerBar {
  readonly root: HTMLElement;
  private readonly balance = el('b.balance');
  private readonly needed = el('span');
  private readonly made = el('span');
  private readonly parts = { supply: el('u.supply'), store: el('u.store'), need: el('u.need'), missing: el('u.missing'), moreSupply: el('u.more-supply'), moreNeed: el('u.more-need') };
  private readonly charge = el('i');
  private readonly halls = el('span');
  private readonly frequency = el('span.hertz', { title: 'Steady at 50 Hz. It falls when buildings want more power than there is. Below 49.0 buildings are switched off, below 47.5 the grid goes dark' });
  private readonly sky = el('span.sky');

  constructor() {
    const { supply, store, need, missing, moreSupply, moreNeed } = this.parts;
    this.root = el('section.power', { 'aria-label': 'Power' }, this.balance,
      el('div.flow', { title: 'Light: what your buildings need. Dark: what is left of your supply' }, this.needed, el('div.scale', {}, supply, store, moreSupply, need, missing, moreNeed), this.made),
      el('div.charge', { title: `Charge of your Battery Halls. ${HALLS} full ones win with a Grid Lockdown` }, el('div.gauge', {}, this.charge), this.halls), this.frequency, this.sky);
  }

  /** `plan`: a building the player is looking at or placing. The scale shows what it would change. */
  update(view: PlayerView, plan: string | undefined): void {
    const { islands } = view.grid;
    const live = islands.filter((i) => !i.dark);
    const main = mainOf(islands);
    const supply = sum(live, (i) => i.supplyKw);
    const stored = sum(live, (i) => i.storeKw);
    const wanted = sum(live, (i) => i.wantedKw);
    const missing = sum(live, (i) => i.wantedKw - i.usedKw);
    const change = effectOf(plan, view);
    const most = Math.max(supply + stored + change.supply, wanted + change.load, 1);
    const put = (node: HTMLElement, from: number, kw: number) => {
      node.style.left = percent(from / most);
      node.style.width = percent(kw / most);
    };
    const { parts } = this;
    put(parts.supply, 0, supply);
    put(parts.store, supply, stored);
    put(parts.need, 0, wanted - missing);
    put(parts.missing, wanted - missing, missing);
    put(parts.moreSupply, supply + stored, change.supply);
    put(parts.moreNeed, wanted, change.load);

    // The grid starts with the first tick. An online match counts down before that.
    const started = view.tick > 0;
    const dark = darkBuildings(view).length;
    setText(this.balance, !started ? 'Power' : dark > 0 ? `${dark} ${dark === 1 ? 'building' : 'buildings'} dark` : missing > 0 ? `${megawatts(missing)} MW missing` : stored > 500 ? `${megawatts(stored)} MW from storage` : `${megawatts(supply - wanted)} MW to spare`);
    this.balance.classList.toggle('bad', started && (dark > 0 || missing > 0));
    setText(this.needed, started ? `${megawatts(wanted)} needed` : '');
    setText(this.made, started ? `${megawatts(supply)} made` : '');

    const { wins, ownCharge } = view.lockdown;
    this.charge.style.height = percent(ownCharge / lockdown.storedKwTicks);
    const full = hallsFull(view);
    if (this.halls.dataset.full !== full + wins) {
      this.halls.dataset.full = full + wins;
      this.halls.replaceChildren(el('b', {}, wins ? `${full} of ${HALLS}` : full), el('span.long', {}, ' Battery Halls'), ' full');
    }
    const milliHz = main?.milliHz ?? 0;
    setText(this.frequency, !started ? '' : !main || main.dark ? 'Blackout' : hertz(milliHz));
    this.frequency.classList.toggle('bad', started && milliHz < LOW_HZ);

    const { sunPermille, phase, ticksLeft } = view.weather;
    const { twilight } = view;
    const until = (ticks: number) => `${Math.ceil(ticks / ticksPerSecond)} s`;
    const clouds = phase === 'warning';
    const dusk = twilight?.kind === 'dusk' && twilight.ticksLeft <= night.warningTicks;
    const turns = view.buildings.some((b) => b.owner === view.player && b.done && rules.buildings[b.type]!.windKw);
    const sun = view.daylightPermille === 0 && twilight ? `Night, sun in ${until(twilight.ticksLeft - night.twilightTicks)}` : `Sun ${Math.round(view.sunlightPermille / 10)}%`;
    const wind = turns ? `, wind ${Math.round(windPermille(rules.match, sunPermille) / 10)}%` : '';
    setText(this.sky, dusk ? `Night in ${until(twilight.ticksLeft)}` : clouds ? `Clouds in ${until(ticksLeft)}` : sun + wind);
    this.sky.classList.toggle('warn', dusk || clouds);
  }
}

/** One line of a list in the panel. */
interface Row {
  text: string;
  value: string;
  look?: string;
}

/** Writes rows into a list and only touches what changed. */
function fill(list: HTMLElement, rows: Row[]): void {
  rows.forEach(({ text, value, look = '' }, n) => {
    const row = list.children[n] ?? list.appendChild(el('li', {}, el('span'), el('b')));
    if (row.className !== look) row.className = look;
    setText(row.children[0] as HTMLElement, text);
    setText(row.children[1] as HTMLElement, value);
  });
  while (list.children.length > rows.length) list.lastElementChild!.remove();
}

/** A bar of several parts, as wide as the largest amount that is compared with it. */
function stack(bar: HTMLElement, parts: { kw: number; look: string }[], most: number): void {
  parts.forEach(({ kw, look }, n) => {
    const part = bar.children[n] ?? bar.appendChild(el('i'));
    if (part.className !== look) part.className = look;
    (part as HTMLElement).style.width = percent(kw / most);
  });
  while (bar.children.length > parts.length) bar.lastElementChild!.remove();
}

/** A titled part of the panel. */
function section(look: string, title: string, ...children: Node[]): { root: HTMLElement; figure: HTMLElement } {
  const figure = el('b');
  return { root: el(`section.${look}`, {}, el('h3', {}, el('span', {}, title), figure), ...children), figure };
}

const TRACE = { ticks: 60 * ticksPerSecond, every: ticksPerSecond / 2, width: 280, height: 24, spanMilliHz: 1000 };

export class PowerPanel {
  readonly root: HTMLElement;
  private readonly game: Game;
  private readonly lists = { made: el('ul'), needed: el('ul'), running: el('ul') };
  private readonly bars = { made: el('div.stack'), needed: el('div.stack') };
  private readonly made = section('made', 'Made', this.bars.made, this.lists.made);
  private readonly needed = section('needed', 'Needed', this.bars.needed, this.lists.needed);
  private readonly running = section('running', 'Still running', this.lists.running);
  private readonly darkText = el('p');
  private readonly dark = section('dark', 'Dark', this.darkText);
  private readonly cells = el('div.halls');
  private readonly stored = section('stored', 'Stored', this.cells);
  private readonly trace = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  private readonly frequency: { root: HTMLElement; figure: HTMLElement };
  private readonly title = el('h2');
  private readonly reason = el('p');
  private readonly price = el('span');
  private readonly rebuild = el('button.primary', { type: 'button' }, el('b', {}, 'Rebuild the hub'), this.price);
  private readonly trouble = el('section.trouble', { role: 'status' }, this.title, this.reason, this.rebuild);
  private readonly choices = el('section.choices');
  private readonly note = el('p.price');
  /** Only on a small screen: the lists and the frequency are hidden until somebody asks for them. */
  private readonly more = el('button.more', { type: 'button', title: 'Show or hide all figures', 'aria-label': 'All figures', 'aria-expanded': 'false' }, icon('up'));
  private choiceKey = '';
  /** Ticks and mHz of the last minute. */
  private past: [number, number][] = [];

  constructor(game: Game) {
    this.game = game;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${TRACE.width} ${TRACE.height}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.append(this.trace);
    this.frequency = section('frequency', 'Frequency, last minute', svg);
    this.rebuild.onclick = () => game.rebuildHub();
    this.more.onclick = () => this.expand(this.root.classList.contains('brief'));
    this.root = el('section.grid-panel.brief', { 'aria-label': 'Power view' }, this.more, this.trouble, this.made.root, this.needed.root, this.running.root, this.dark.root, this.stored.root, this.frequency.root, this.choices, this.note);
    this.root.hidden = true;
  }

  private expand(all: boolean): void {
    this.root.classList.toggle('brief', !all);
    this.more.setAttribute('aria-expanded', String(all));
  }

  reset(): void {
    this.expand(false);
    this.past = [];
    this.choiceKey = '';
  }

  update(view: PlayerView): void {
    const main = mainOf(view.grid.islands);
    const last = this.past[this.past.length - 1];
    if (main && (!last || view.tick >= last[0] + TRACE.every)) this.past.push([view.tick, main.dark ? 0 : main.milliHz]);
    while (this.past[0] && this.past[0][0] < view.tick - TRACE.ticks) this.past.shift();
    this.root.hidden = !this.game.power;
    if (this.root.hidden) return;

    const { islands } = view.grid;
    const own = this.game.ownBuildings.filter((b) => b.done);
    const dark = darkBuildings(view);
    const broken = this.updateTrouble(view, dark.length > 0);
    this.made.root.hidden = this.needed.root.hidden = this.frequency.root.hidden = broken;
    this.running.root.hidden = !broken;
    this.dark.root.hidden = dark.length === 0;
    if (broken) this.updateBroken(view, own, dark);
    else this.updateWhole(view, own);
    this.updateStored(view, own, new Set(dark.map((b) => b.id)));
    this.updateChoices(view, own, islands);
  }

  /** The blackout, and the hub that has to be built again. Returns whether there is one of both. */
  private updateTrouble(view: PlayerView, dark: boolean): boolean {
    const [lost] = this.game.lostHubs;
    this.trouble.hidden = !dark && !lost;
    if (this.trouble.hidden) return false;
    setText(this.title, dark ? 'Blackout' : 'Hub lost');
    const hub = lost && nameOf(lost.type);
    setText(this.reason, lost
      ? dark ? `The enemy destroyed a ${hub}, and what hung on it alone went dark.` : `The enemy destroyed a ${hub}. Everything it joined still has power.`
      : 'Your buildings needed more than there was, and the grid broke down. It restarts by itself once it has enough supply.');
    this.rebuild.hidden = !lost;
    if (!lost) return true;
    const { newHub } = this.game;
    const { credits } = rules.buildings[lost.type]!;
    this.rebuild.disabled = newHub !== undefined || view.credits < credits;
    setText(this.rebuild.firstElementChild as HTMLElement, newHub ? 'New hub' : 'Rebuild the hub');
    setText(this.price, newHub ? `${Math.floor(newHub.progress / 10)}% built` : `${credits.toLocaleString('en')} Credits`);
    return true;
  }

  private updateWhole(view: PlayerView, own: BuildingView[]): void {
    const { islands } = view.grid;
    const supply = sum(islands, (i) => i.supplyKw);
    const stored = sum(islands, (i) => i.storeKw);
    const wanted = sum(islands, (i) => i.wantedKw);
    const most = Math.max(supply + stored, wanted, 1);
    const sources = byType(own.filter((b) => b.outputKw > 0)).map(([type, list]) => ({ type, count: list.length, kw: sum(list, (b) => b.outputKw), look: sourceLook(type) }));
    if (stored > 500) sources.push({ type: '', count: 0, kw: stored, look: 'store' });
    stack(this.bars.made, sources, most);
    fill(this.lists.made, sources.map(({ type, count, kw, look }) => ({ text: type ? several(type, count) : 'From storage', value: megawatts(kw), look })));
    setText(this.made.figure, `${megawatts(supply + stored)} MW`);
    const loads = byType(own.filter((b) => rules.buildings[b.type]!.load && b.hackedTicks === 0)).map(([type, list]) => ({ type, count: list.length, kw: list.length * rules.buildings[type]!.load!.kw, look: 'need' })).sort((a, b) => b.kw - a.kw);
    stack(this.bars.needed, loads, most);
    const shown = loads.length > 6 ? loads.slice(0, 5) : loads;
    const rows: Row[] = shown.map(({ type, count, kw }) => ({ text: several(type, count), value: megawatts(kw) }));
    const rest = loads.slice(shown.length);
    if (rest.length) rows.push({ text: `${sum(rest, (l) => l.count)} others`, value: megawatts(sum(rest, (l) => l.kw)) });
    fill(this.lists.needed, rows);
    setText(this.needed.figure, `${megawatts(wanted)} MW`);
    setText(this.frequency.figure, hertz(mainOf(islands)?.milliHz ?? 0));
    const { ticks, width, height, spanMilliHz } = TRACE;
    this.trace.setAttribute('d', this.past.map(([tick, milliHz], i) => {
      const y = height / 2 - ((milliHz - 50_000) / spanMilliHz) * height;
      return `${i ? 'L' : 'M'}${(((tick - view.tick) / ticks + 1) * width).toFixed(1)} ${Math.max(1, Math.min(height - 1, y)).toFixed(1)}`;
    }).join(' '));
  }

  /** What still runs, part by part, and what waits in the dark. */
  private updateBroken(view: PlayerView, own: BuildingView[], dark: BuildingView[]): void {
    const { islands } = view.grid;
    fill(this.lists.running, islands.filter((i) => !i.dark).map((island) => {
      const members = own.filter((b) => island.members.includes(b.id));
      const needs = byType(members.filter((b) => rules.buildings[b.type]!.load)).sort(([a, x], [b, y]) => y.length * rules.buildings[b]!.load!.kw - x.length * rules.buildings[a]!.load!.kw);
      const [first] = needs.length ? needs : byType(members);
      const missing = island.wantedKw - island.usedKw;
      const value = missing > 0 ? `${megawatts(missing)} MW short, ${hertz(island.milliHz)}` : island.storeKw > 500 ? `${megawatts(island.storeKw)} MW from storage` : needs.length === 0 && members.some((b) => rules.buildings[b.type]!.steadyKw) ? 'Makes its own' : `${megawatts(island.supplyKw - island.wantedKw)} MW to spare`;
      return { text: first ? several(first[0], first[1].length) : 'Battery Truck', value, look: missing > 0 ? 'short' : '' };
    }));
    const back = islands.filter((i) => i.dark && i.backTicks !== undefined);
    const returning = new Set(back.flatMap((i) => i.members));
    const soon = dark.filter((b) => returning.has(b.id));
    const waiting = dark.filter((b) => !returning.has(b.id));
    const seconds = Math.ceil(Math.max(0, ...back.map((i) => i.backTicks!)) / ticksPerSecond);
    setText(this.dark.figure, soon.length === 0 ? '' : waiting.length === 0 ? `Back in ${seconds} s` : `${soon.length} of ${dark.length} back in ${seconds} s`);
    const names = (list: BuildingView[]) => byType(list).map(([type, same]) => (same.length === 1 ? nameOf(type) : `${same.length} ${several(type, same.length).replace(/, \d+$/, '')}`)).join(', ');
    setText(this.darkText, [soon.length ? `${names(soon)}.` : '', waiting.length ? `Without enough supply: ${names(waiting)}.` : ''].filter(Boolean).join(' '));
  }

  private updateStored(view: PlayerView, own: BuildingView[], dark: Set<number>): void {
    const share = (b: BuildingView) => b.chargeKwTicks / rules.buildings[b.type]!.store!.capacityKwTicks;
    const stores = own.filter((b) => rules.buildings[b.type]!.store);
    this.stored.root.hidden = stores.length === 0;
    if (stores.length === 0) return;
    const halls = stores.filter((b) => rules.buildings[b.type]!.lockdown);
    const full = hallsFull(view);
    setText(this.stored.figure, halls.length === 0 ? '' : view.lockdown.wins ? `${full} of ${HALLS} halls` : `${full} halls full`);
    // The Battery Halls count for a Grid Lockdown, so they come first. The rest has its name under it.
    const row = [...halls, ...stores.filter((b) => !halls.includes(b))].map((b) => ({ share: share(b), dark: dark.has(b.id), hall: halls.includes(b), type: b.type })).sort((a, b) => Number(b.hall) - Number(a.hall) || b.share - a.share);
    row.forEach((hall, n) => {
      const cell = (this.cells.children[n] ?? this.cells.appendChild(el('div', {}, el('i'), el('span')))) as HTMLElement;
      const look = `${hall.dark ? 'dark' : hall.share >= 0.995 ? 'full' : ''}${hall.hall ? '' : ' other'}`;
      if (cell.className !== look) cell.className = look;
      cell.style.setProperty('--share', percent(hall.share));
      const title = `${nameOf(hall.type)}, ${Math.round(hall.share * 100)}% stored`;
      if (cell.title !== title) cell.title = title;
      setText(cell.lastElementChild as HTMLElement, row.length > 10 ? '' : String(Math.round(hall.share * 100)));
    });
    while (this.cells.children.length > row.length) this.cells.lastElementChild!.remove();
  }

  private updateChoices(view: PlayerView, own: BuildingView[], islands: Island[]): void {
    const { defenceFirst, sellFirst } = view.grid;
    const linked = own.some((b) => rules.buildings[b.type]!.exportKw);
    const key = [defenceFirst, sellFirst, linked].join();
    if (key !== this.choiceKey) {
      this.choiceKey = key;
      const choice = (label: string, chosen: boolean, order: Order) => {
        const b = el('button', { type: 'button', 'aria-pressed': String(chosen) }, label);
        b.onclick = () => this.game.order(order);
        return b;
      };
      this.choices.replaceChildren(
        el('div', {}, el('p', {}, 'In a shortage, keep running'), el('div.pair', {}, choice('Defences', defenceFirst, { kind: 'priority', defenceFirst: true }), choice('Factories', !defenceFirst, { kind: 'priority', defenceFirst: false }))),
        ...(linked ? [el('div', {}, el('p', {}, 'Surplus goes first to'), el('div.pair', {}, choice('Batteries', !sellFirst, { kind: 'market', sellFirst: false }), choice('Market', sellFirst, { kind: 'market', sellFirst: true })))] : []));
    }
    const trucks = new Set(this.game.ownUnits.filter((u) => u.plugged).map((u) => u.id));
    const sizes = islands.map((i) => i.members.filter((id) => !trucks.has(id)).length);
    const buildings = (n: number) => `${n} ${n === 1 ? 'building' : 'buildings'}`;
    const whole = islands.length > 1 ? `${islands.length} separate parts with ${sizes.join(', ')} buildings` : `One grid, ${buildings(sizes[0] ?? 0)}`;
    setText(this.note, `${whole}. ${linked ? saleText(view) : `A Grid Link sells your surplus, now at ${priceText(view.priceMilli)} Credits per MW a minute`}`);
  }
}

function byType(buildings: BuildingView[]): [string, BuildingView[]][] {
  const kinds = new Map<string, BuildingView[]>();
  for (const b of buildings) kinds.set(b.type, [...(kinds.get(b.type) ?? []), b]);
  return [...kinds];
}

function sourceLook(type: string): string {
  const kind = rules.buildings[type]!;
  return kind.solarKw ? 'sun' : kind.windKw ? 'wind' : kind.fuelKw ? 'gas' : 'own';
}

export const soldBy = (view: PlayerView): number => sum(view.grid.islands, (i) => i.soldKw);

export function saleText(view: PlayerView): string {
  const sold = soldBy(view);
  const price = `${priceText(view.priceMilli)} Credits per MW`;
  return sold > 0 ? `Sells ${megawatts(sold)} MW at ${price}: +${saleRate(sold, view.priceMilli)} a minute` : `Nothing to sell right now, at ${price} a minute`;
}

/** What one more building of this type would add to supply and demand, in kW. */
export function effectOf(type: string | undefined, view: PlayerView): { supply: number; load: number } {
  const kind = type === undefined ? undefined : rules.buildings[type];
  if (!kind) return { supply: 0, load: 0 };
  const { sunPermille } = view.weather;
  const weather = (kind.solarKw ?? 0) * view.sunlightPermille + (kind.windKw ?? 0) * windPermille(rules.match, sunPermille);
  return { supply: Math.floor(weather / 1000) + (kind.fuelKw ?? 0), load: kind.load?.kw ?? 0 };
}
