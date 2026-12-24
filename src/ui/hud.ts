// The panels around the picture. Built once, then only the parts that changed are written.
import type { Game } from '../app/game.ts';
import { rules } from '../data/index.ts';
import type { BuildingType } from '../sim/types.ts';
import type { BuildingView, PlayerView } from '../sim/view.ts';
import type { GameEvent } from '../sim/world.ts';
import { el, setText } from './dom.ts';
import type { Sound } from './sound.ts';
import { ALERT_TONE, BUILD_ORDER, PANEL_KEYS, TRAINERS, TRAIN_ORDER, alertText, clock, megawatts, nameOf } from './words.ts';

interface Card {
  button: HTMLButtonElement;
  badge: HTMLElement;
  bar: HTMLElement;
}

export class Hud {
  readonly root = el('div.hud');
  readonly mapSlot = el('div.map-slot');
  readonly selectionBox = el('div.selection-box');
  private readonly game: Game;
  private readonly sound: Sound;
  private readonly portraits: Map<string, string>;
  private readonly numbers: Record<'credits' | 'power' | 'hz' | 'store' | 'sky' | 'units' | 'time', HTMLElement>;
  private readonly meter = el('i');
  private readonly needle = el('i');
  private readonly storeBar = el('i');
  private readonly cards = new Map<string, Card>();
  private readonly tabs: Record<'build' | 'train', HTMLButtonElement>;
  private readonly panels: Record<'build' | 'train', HTMLElement>;
  private readonly tip = el('div.tip', { role: 'tooltip' });
  private readonly feed = el('div.feed', { 'aria-live': 'polite' });
  private readonly chosen = el('section.chosen');
  private readonly lockdown = el('div.lockdown');
  private readonly mode = el('div.mode');
  private readonly labels = el('div.labels');
  private readonly gridPanel = el('section.grid-panel');
  private readonly steps = el('section.steps');
  private stepsOff = false;
  private stepsKey = '';
  private chosenKey = '';
  private gridKey = '';
  private refusal = { text: '', until: 0 };
  private shownCredits = 0;
  /** Why the building in hand cannot stand under the pointer. */
  placeProblem: string | undefined;
  placeJoins = true;
  private readonly labelPool: HTMLElement[] = [];
  onMenu: (() => void) | undefined;
  onStop: (() => void) | undefined;
  onAlertClick: ((x: number, y: number) => void) | undefined;

  constructor(game: Game, sound: Sound, portraits: Map<string, string>) {
    this.game = game;
    this.sound = sound;
    this.portraits = portraits;
    const number = () => el('b');
    this.numbers = { credits: number(), power: number(), hz: number(), store: number(), sky: number(), units: number(), time: number() };
    const item = (label: string, value: HTMLElement, title: string, ...more: Node[]) => el('div.stat', { title }, el('span', {}, label), value, ...more);
    const powerButton = el('button.power-button', { type: 'button', title: 'Shows cables, supply and use of every building (G)' }, 'Power view', el('kbd', {}, 'G'));
    powerButton.onclick = () => (game.power = !game.power);
    const menu = el('button.menu-button', { type: 'button', title: 'Pause and menu (Esc)' }, 'Menu');
    menu.onclick = () => this.onMenu?.();
    const top = el('header.top', {},
      item('Credits', this.numbers.credits, 'Credits. Haulers bring more; running Gas Plants use them up'),
      item('Power MW', this.numbers.power, 'Available supply without batteries / wanted by your buildings', el('div.meter', {}, this.meter)),
      item('Grid Hz', this.numbers.hz, 'Steady at 50 Hz. It falls when buildings want more power than there is. Below 49.0 buildings are switched off, below 47.5 the grid goes dark', el('div.dial', {}, this.needle)),
      item('Stored', this.numbers.store, 'Energy in your Battery Halls and Hydrogen Plants', el('div.meter.store', {}, this.storeBar)),
      item('Sun', this.numbers.sky, 'How much of its full output a Solar Field gives right now'),
      item('Units', this.numbers.units, 'Units and the most you may have'),
      item('Time', this.numbers.time, 'Length of the match'),
      powerButton, menu);
    this.tabs = {
      build: el('button', { type: 'button', role: 'tab' }, 'Build', el('kbd', {}, 'B')),
      train: el('button', { type: 'button', role: 'tab' }, 'Train', el('kbd', {}, 'V')),
    };
    this.panels = { build: el('div.cards', { role: 'tabpanel' }), train: el('div.cards', { role: 'tabpanel' }) };
    for (const tab of ['build', 'train'] as const) {
      this.tabs[tab].onclick = () => (game.tab = tab);
      (tab === 'build' ? BUILD_ORDER : TRAIN_ORDER).forEach((type, i) => this.panels[tab].append(this.card(tab, type, PANEL_KEYS[i]!)));
    }
    const side = el('aside.side', {}, this.mapSlot, el('div.tabs', { role: 'tablist' }, this.tabs.build, this.tabs.train), this.panels.build, this.panels.train);
    this.selectionBox.hidden = this.chosen.hidden = this.gridPanel.hidden = this.steps.hidden = this.lockdown.hidden = true;
    this.root.append(this.labels, this.selectionBox, top, el('div.left', {}, this.lockdown, this.feed, this.gridPanel, this.steps), this.mode, this.chosen, side, this.tip);
    // Clicks on panels must not leave the keyboard focus on a button, or Space would press it again.
    this.root.addEventListener('click', () => (document.activeElement as HTMLElement | null)?.blur());
  }

  reset(): void {
    this.feed.replaceChildren();
    this.shownCredits = 0;
    this.chosenKey = this.gridKey = this.stepsKey = '';
    this.stepsOff = localStorage.getItem('sungrid.steps') === 'off';
  }

  refuse(why: string): void {
    this.refusal = { text: why, until: performance.now() + 1800 };
    this.sound.refuse();
  }

  events(events: GameEvent[]): void {
    for (const e of events) {
      if (e.kind !== 'alert' || e.alert === 'unitReady') continue;
      const line = el(`button.alert.${ALERT_TONE[e.alert] ?? 'plain'}`, { type: 'button' }, alertText(e.alert, e.type));
      if (e.x || e.y) line.onclick = () => this.onAlertClick?.(e.x, e.y);
      this.feed.prepend(line);
      while (this.feed.children.length > 5) this.feed.lastElementChild!.remove();
      setTimeout(() => line.remove(), 9000);
    }
  }

  update(view: PlayerView): void {
    const n = this.numbers;
    this.shownCredits += (view.credits - this.shownCredits) * 0.5;
    if (Math.abs(view.credits - this.shownCredits) < 2) this.shownCredits = view.credits;
    setText(n.credits, Math.round(this.shownCredits).toLocaleString('en'));
    const all = view.grid.islands;
    const sum = (key: 'supplyKw' | 'wantedKw' | 'usedKw' | 'storeKw') => all.reduce((s, i) => s + i[key], 0);
    const [supply, wanted] = [sum('supplyKw'), sum('wantedKw')];
    setText(n.power, `${megawatts(supply)} / ${megawatts(wanted)}`);
    n.power.parentElement!.classList.toggle('bad', supply < wanted);
    this.meter.style.width = `${Math.min(100, (supply / Math.max(1, supply, wanted)) * 100)}%`;
    const home = view.buildings.find((b) => b.owner === view.player && b.type === 'headquarters');
    const main = all.find((i) => home && i.members.includes(home.id)) ?? all[0];
    const worst = all.reduce((low, i) => Math.min(low, i.milliHz), 50000);
    setText(n.hz, main?.dark || worst < 47500 ? 'Blackout' : (worst / 1000).toFixed(2));
    n.hz.parentElement!.classList.toggle('bad', worst < 49500);
    this.needle.style.left = `${Math.max(0, Math.min(100, ((worst - 47500) / 3000) * 100))}%`;
    const halls = this.game.ownBuildings.filter((b) => b.done && rules.buildings[b.type]!.store);
    const charge = halls.reduce((s, b) => s + b.chargeKwTicks, 0);
    const room = halls.reduce((s, b) => s + rules.buildings[b.type]!.store!.capacityKwTicks, 0);
    setText(n.store, halls.length ? `${Math.round((charge / room) * 100)}%` : '–');
    this.storeBar.style.width = `${room ? (charge / room) * 100 : 0}%`;
    const sun = `${Math.round(view.weather.sunPermille / 10)}%`;
    setText(n.sky, view.weather.phase === 'warning' ? `${sun}, clouds in ${Math.ceil(view.weather.ticksLeft / rules.match.ticksPerSecond)} s` : sun);
    n.sky.parentElement!.classList.toggle('warn', view.weather.phase !== 'clear');
    setText(n.units, `${view.unitCount} / ${rules.match.unitLimit}`);
    setText(n.time, clock(view.tick));
    this.updateLockdown(view);
    this.updateCards(view);
    this.updateChosen(view);
    this.updateGrid(view);
    this.updateSteps(view);
    const { placing, aiming } = this.game;
    this.mode.hidden = false;
    if (performance.now() < this.refusal.until) this.showMode(this.refusal.text, true);
    else if (placing && this.placeProblem) this.showMode(`${nameOf(placing)}: ${this.placeProblem}`, true);
    else if (placing && !this.placeJoins) this.showMode(`${nameOf(placing)}: no cable reaches this place, it will not join your grid`, true);
    else if (placing) this.showMode(`Choose a place for the ${nameOf(placing)}. Shift keeps building, right click cancels`, false);
    else if (aiming) this.showMode('Click where to attack. Units fight everything on the way', false);
    else this.mode.hidden = true;
  }

  /** Power figures over the buildings, moved with every frame. `place` gives the screen position of a building. */
  drawLabels(place: (b: BuildingView) => { x: number; y: number } | undefined): void {
    const { view, power } = this.game;
    let used = 0;
    if (view && power) {
      const dark = new Set(view.grid.islands.filter((i) => i.dark).flatMap((i) => i.members));
      for (const b of view.buildings) {
        if (b.owner !== view.player || !b.done) continue;
        const text = powerText(b, rules.buildings[b.type]!, view, dark.has(b.id));
        const at = text && place(b);
        if (!at) continue;
        const label = (this.labelPool[used] ??= this.labels.appendChild(el('span')));
        used++;
        label.hidden = false;
        label.className = text[1];
        setText(label, text[0]);
        label.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px) translate(-50%, -50%)`;
      }
    }
    for (let i = used; i < this.labelPool.length; i++) this.labelPool[i]!.hidden = true;
  }

  private showMode(text: string, bad: boolean): void {
    setText(this.mode, text);
    this.mode.classList.toggle('bad', bad);
  }

  private card(tab: 'build' | 'train', type: string, key: string): HTMLElement {
    const kind = rules.buildings[type] ?? rules.units[type]!;
    const badge = el('em');
    const bar = el('i');
    const button = el('button.card', { type: 'button', 'data-type': type },
      el('img', { src: this.portraits.get(type) ?? '', alt: '', draggable: 'false' }),
      el('span.name', {}, kind.name), el('span.cost', {}, String(kind.credits)), el('kbd', {}, key.toUpperCase()), badge, bar);
    button.onclick = (e) => {
      this.sound.click();
      if (tab === 'build') this.game.startPlacing(type);
      else for (let i = 0; i < (e.shiftKey ? 5 : 1); i++) this.game.train(type);
    };
    button.oncontextmenu = (e) => {
      e.preventDefault();
      if (tab === 'train') this.game.cancel(type);
    };
    button.onmouseenter = () => this.showTip(type, button);
    button.onmouseleave = () => this.tip.classList.remove('on');
    this.cards.set(type, { button, badge, bar });
    return button;
  }

  private showTip(type: string, by: HTMLElement): void {
    const b = rules.buildings[type];
    const u = rules.units[type];
    const facts: string[] = [];
    if (b) {
      if (b.solarKw) facts.push(`+${megawatts(b.solarKw)} MW in full sun`);
      if (b.fuelKw) facts.push(`+${megawatts(b.fuelKw)} MW`);
      if (b.load) facts.push(`Uses ${megawatts(b.load.kw)} MW`);
      if (b.needs) facts.push(`Needs a ${nameOf(b.needs)}`);
    }
    if (u?.weapon) {
      const best = (['infantry', 'light', 'heavy', 'air', 'building'] as const).filter((a) => u.weapon!.vs[a] >= 1000).map((a) => ({ infantry: 'infantry', light: 'light vehicles', heavy: 'tanks', air: 'drones', building: 'buildings' })[a]);
      facts.push(`Strong against ${best.join(', ')}`);
    }
    if (u) facts.push(`From the ${nameOf(TRAINERS[type]!)}`, 'Shift orders five, right click cancels');
    facts.push(`${(b ?? u)!.buildTicks / rules.match.ticksPerSecond} s`);
    this.tip.replaceChildren(el('strong', {}, (b ?? u)!.name), el('p', {}, (b ?? u)!.about), el('p.facts', {}, facts.join(' · ')));
    this.tip.style.top = `${by.getBoundingClientRect().top}px`;
    this.tip.classList.add('on');
  }

  private updateLockdown(view: PlayerView): void {
    const { ticks, storedKwTicks } = rules.match.lockdown;
    const { ownTicks, ownCharge, enemyTicks } = view.lockdown;
    const left = (t: number) => Math.ceil((ticks - t) / rules.match.ticksPerSecond);
    const text = enemyTicks > 0
      ? `Enemy Grid Lockdown: ${left(enemyTicks)} s. Destroy a Battery Hall`
      : ownTicks > 0 ? `Grid Lockdown: hold for ${left(ownTicks)} s`
      : ownCharge * 4 >= storedKwTicks ? `Grid Lockdown charge: ${Math.min(100, Math.floor((ownCharge / storedKwTicks) * 100))}%` : '';
    this.lockdown.hidden = text === '';
    setText(this.lockdown, text);
    this.lockdown.className = `lockdown${enemyTicks > 0 ? ' bad' : ''}`;
  }

  private updateCards(view: PlayerView): void {
    const { tab, placing } = this.game;
    for (const t of ['build', 'train'] as const) {
      this.tabs[t].setAttribute('aria-selected', String(tab === t));
      this.panels[t].hidden = tab !== t;
    }
    for (const [type, { button, badge, bar }] of this.cards) {
      const b = rules.buildings[type];
      let locked: boolean;
      let count = 0;
      let share = 0;
      if (b) {
        locked = !view.unlocked.includes(type);
        const rising = this.game.ownBuildings.filter((o) => o.type === type && !o.done);
        count = rising.length;
        share = rising[0] ? rising[0].progress / 1000 : 0;
      } else {
        locked = !this.game.ownBuildings.some((o) => o.done && o.type === TRAINERS[type]);
        for (const o of this.game.ownBuildings) {
          count += o.queue.filter((q) => q === type).length;
          if (o.queue[0] === type) share = Math.max(share, o.training / 1000);
        }
      }
      button.classList.toggle('locked', locked);
      button.classList.toggle('poor', !locked && view.credits < (b ?? rules.units[type]!).credits);
      button.classList.toggle('active', placing === type);
      setText(badge, count ? String(count) : '');
      bar.style.width = `${share * 100}%`;
    }
  }

  private updateChosen(view: PlayerView): void {
    const { game, chosen } = this;
    const squad = game.squad;
    const building = game.chosenBuilding;
    const [only] = game.selected;
    const unit = game.selected.size === 1 ? game.unit(only!) : undefined;
    let key: string;
    if (squad.length > 1) key = squad.map((u) => `${u.type}${Math.ceil(u.hp / 20)}`).join();
    else if (unit) key = `${unit.id} ${unit.hp} ${unit.cargo} ${unit.ammo}`;
    else if (building) key = `${building.id} ${building.hp} ${building.done} ${building.progress >> 4} ${building.lit} ${building.queue} ${building.training >> 4} ${building.running} ${building.repairing} ${building.chargeKwTicks >> 18} ${this.hasPipeline(building)} ${view.credits >= rules.buildings.pipeline!.credits}`;
    else key = '';
    if (key === this.chosenKey) return;
    this.chosenKey = key;
    chosen.hidden = key === '';
    if (squad.length > 1) return this.showSquad(squad.map((u) => u.type));
    if (unit) return this.showUnit(unit.type, unit.owner === view.player, unit.hp, unit.cargo, unit.ammo);
    if (building) this.showBuilding(building, view);
  }

  private showSquad(types: string[]): void {
    const kinds = TRAIN_ORDER.filter((t) => types.includes(t));
    const row = el('div.kinds');
    for (const type of kinds) {
      const b = el('button', { type: 'button', title: `Select only: ${nameOf(type)}` }, el('img', { src: this.portraits.get(type) ?? '', alt: nameOf(type) }), el('em', {}, String(types.filter((t) => t === type).length)));
      b.onclick = () => this.game.select(this.game.squad.filter((u) => u.type === type).map((u) => u.id));
      row.append(b);
    }
    this.chosen.replaceChildren(el('h2', {}, `${types.length} units`), row, this.unitButtons());
  }

  private unitButtons(): HTMLElement {
    const attack = el('button', { type: 'button', title: 'Move and fight everything on the way' }, 'Attack-move', el('kbd', {}, 'A'));
    attack.onclick = () => (this.game.aiming = true);
    const stop = el('button', { type: 'button' }, 'Stop', el('kbd', {}, 'S'));
    stop.onclick = () => this.onStop?.();
    return el('div.actions', {}, attack, stop);
  }

  private showUnit(type: string, own: boolean, hp: number, cargo: number, ammo: number): void {
    const kind = rules.units[type]!;
    const facts = [`${hp} / ${kind.hp} health`];
    if (own && kind.cargo) facts.push(`${cargo} / ${kind.cargo} scrap`);
    if (own && kind.ammo) facts.push(`${ammo} / ${kind.ammo} missiles`);
    this.chosen.replaceChildren(this.head(type, own, facts.join(' · '), hp / kind.hp), el('p', {}, kind.about), ...(own && type !== 'tanker' ? [this.unitButtons()] : []));
  }

  private showBuilding(b: BuildingView, view: PlayerView): void {
    const kind = rules.buildings[b.type]!;
    const own = b.owner === view.player;
    const facts = [b.done ? `${Math.max(0, b.hp)} / ${kind.hp} health` : `Under construction, ${Math.floor(b.progress / 10)}%`];
    if (own && b.done && !b.lit) facts.push('no power');
    if (own && kind.store) facts.push(`${Math.round((b.chargeKwTicks / kind.store.capacityKwTicks) * 100)}% charged`);
    const actions = el('div.actions');
    const act = (label: string, title: string, run: () => void, off = false) => {
      const button = el('button', { type: 'button', title }, label);
      button.disabled = off;
      button.onclick = () => {
        this.sound.click();
        run();
      };
      actions.append(button);
    };
    const { game } = this;
    if (own) {
      if (b.done) act(b.repairing ? 'Stop repair' : 'Repair', 'Costs a few Credits while it runs', () => game.order({ kind: 'repair', building: b.id, on: !b.repairing }), !b.repairing && b.hp >= kind.hp);
      if (kind.fuelKw && b.done) act(b.running ? 'Shut down' : 'Start up', 'A stopped Gas Plant burns no fuel and costs nothing', () => game.order({ kind: 'setRunning', building: b.id, running: !b.running }));
      if (kind.offGrid === 'well' && b.done && !this.hasPipeline(b)) {
        const { credits, about } = rules.buildings.pipeline!;
        act(`Lay pipeline (${credits})`, about, () => (game.ownBuildings.some((o) => rules.buildings[o.type]!.fuelKw) ? game.order({ kind: 'pipeline', outpost: b.id }) : this.refuse('Needs a Gas Plant')), view.credits < credits);
      }
      if (b.type !== 'headquarters') act('Sell', `Returns ${rules.match.sellPermille / 10}% of the price`, () => game.order({ kind: 'sell', building: b.id }));
    }
    const queue = el('div.queue');
    if (own && b.queue.length) {
      b.queue.forEach((type, i) => queue.append(el('span', {}, el('img', { src: this.portraits.get(type) ?? '', alt: nameOf(type) }), ...(i === 0 ? [bar(b.training / 1000)] : []))));
      const undo = el('button', { type: 'button', title: 'Take back the last one in full' }, 'Cancel last');
      undo.onclick = () => game.order({ kind: 'cancelTraining', building: b.id });
      queue.append(undo);
    } else if (own && kind.trains && b.done) queue.append(el('p', {}, 'Right click on the ground sets where new units gather'));
    this.chosen.replaceChildren(this.head(b.type, own, facts.join(' · '), b.done ? b.hp / kind.hp : b.progress / 1000), el('p', {}, kind.about), queue, actions);
  }

  private hasPipeline(b: BuildingView): boolean {
    return this.game.ownBuildings.some((o) => o.outpost === b.id);
  }

  private head(type: string, own: boolean, facts: string, share: number): HTMLElement {
    return el('div.head', {}, el('img', { src: this.portraits.get(type) ?? '', alt: '' }), el('div', {}, el('h2', {}, own ? nameOf(type) : `Enemy ${nameOf(type)}`), el('p.facts', {}, facts), bar(share)));
  }

  /** What the power view explains besides the picture. */
  private updateGrid(view: PlayerView): void {
    const { islands, defenceFirst } = view.grid;
    const key = this.game.power ? JSON.stringify([defenceFirst, islands.map((i) => [i.members.length, i.dark, i.supplyKw >> 10, i.wantedKw >> 10, i.usedKw >> 10, i.storeKw >> 10])]) : '';
    if (key === this.gridKey) return;
    this.gridKey = key;
    this.gridPanel.hidden = key === '';
    if (!key) return;
    const rows = islands.map((i, n) => el(`li${i.dark ? '.dark' : ''}` as 'li', {},
      el('b', {}, islands.length > 1 ? `Island ${n + 1}, ${i.members.length} buildings` : `One grid, ${i.members.length} buildings`),
      el('span', {}, i.dark ? 'Dark. It restarts by itself once it has supply' : `${megawatts(i.supplyKw)} MW supply, ${megawatts(i.usedKw)} of ${megawatts(i.wantedKw)} MW used${i.storeKw > 500 ? `, ${megawatts(i.storeKw)} MW from storage` : ''}`)));
    const choice = (label: string, value: boolean) => {
      const b = el('button', { type: 'button', 'aria-pressed': String(defenceFirst === value) }, label);
      b.onclick = () => this.game.order({ kind: 'priority', defenceFirst: value });
      return b;
    };
    this.gridPanel.replaceChildren(el('h2', {}, 'Power'), el('ul', {}, ...rows), el('p', {}, 'In a shortage, keep running:'), el('div.actions', {}, choice('Lasers', true), choice('Factories', false)));
  }

  /** A short list for the first minutes. It ticks itself off. */
  private updateSteps(view: PlayerView): void {
    const { ownBuildings: b, ownUnits: u } = this.game;
    const has = (...types: string[]) => types.some((t) => b.some((o) => o.type === t));
    const list: [string, boolean][] = [
      ['Build a second Solar Field', b.filter((o) => o.type === 'solarField').length > 1],
      ['Build a Barracks and train a few squads', has('barracks') && u.filter((o) => o.type === 'rifle' || o.type === 'missile').length > 3],
      ['Train a third Hauler for more Credits', u.filter((o) => o.type === 'hauler').length > 2],
      ['Build a Vehicle Works. It needs 24 MW', has('vehicleWorks')],
      ['Add a Battery Hall for cloudy spells', has('batteryHall') || has('gasPlant')],
      ['Find the enemy base with a Scout Buggy', view.buildings.some((o) => o.owner !== view.player)],
      ['Destroy every building that makes units', false],
    ];
    const next = list.findIndex(([, done]) => !done);
    const key = this.stepsOff || view.tick > 9000 ? '' : list.map(([, done]) => done).join();
    if (key === this.stepsKey) return;
    this.stepsKey = key;
    this.steps.hidden = key === '';
    if (!key) return;
    const close = el('button', { type: 'button', title: 'Do not show again' }, 'Hide');
    close.onclick = () => {
      this.stepsOff = true;
      localStorage.setItem('sungrid.steps', 'off');
    };
    this.steps.replaceChildren(el('div.title', {}, el('h2', {}, 'First steps'), close),
      el('ol', {}, ...list.map(([text, done], i) => el('li', { class: done ? 'done' : i === next ? 'next' : '' }, text))));
  }
}

const bar = (share: number): HTMLElement => {
  const i = el('i');
  i.style.width = `${Math.max(0, Math.min(1, share)) * 100}%`;
  return el(`div.bar${share < 0.35 ? '.low' : ''}`, {}, i);
};

/** Text and look of a building's label in the power view. */
function powerText(b: BuildingView, kind: BuildingType, view: PlayerView, dark: boolean): [string, string] | undefined {
  if (kind.offGrid) return undefined;
  if (dark) return ['Dark', 'off'];
  if (kind.solarKw) return [`+${megawatts((kind.solarKw * view.weather.sunPermille) / 1000)} MW`, 'gives'];
  if (kind.fuelKw) return b.running ? [`Gas ${megawatts(kind.fuelKw)} MW`, 'gives'] : ['Shut down', 'off'];
  if (kind.store) return [`${Math.round((b.chargeKwTicks / kind.store.capacityKwTicks) * 100)}% stored`, 'stores'];
  if (kind.hub) return ['Hub', 'plain'];
  if (kind.steadyKw) return ['Own generator', 'plain'];
  if (!kind.load) return undefined;
  return b.lit ? [`−${megawatts(kind.load.kw)} MW`, 'takes'] : ['Switched off', 'off'];
}
