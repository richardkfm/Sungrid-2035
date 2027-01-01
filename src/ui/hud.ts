// The panels around the picture. Built once, then only the parts that changed are written.
import type { Game, ScrapView } from '../app/game.ts';
import type { NetState } from '../app/messages.ts';
import { rules } from '../data/index.ts';
import { worksAlone } from '../sim/grid.ts';
import { CELL_CM, type BuildingType } from '../sim/types.ts';
import type { BuildingView, PlayerView, UnitView } from '../sim/view.ts';
import type { GameEvent } from '../sim/world.ts';
import { el, setText } from './dom.ts';
import { Guide } from './guide.ts';
import { icon } from './icons.ts';
import { PowerBar, PowerPanel, darkBuildings, effectOf, saleText, soldBy } from './power.ts';
import type { Sound } from './sound.ts';
import { ALERT_TONE, BUILD_ORDER, PANEL_KEYS, TRAINERS, TRAIN_ORDER, aboutOf, alertText, clock, megawatts, nameOf, priceText } from './words.ts';

interface Card {
  button: HTMLButtonElement;
  badge: HTMLElement;
  key: HTMLElement;
  bar: HTMLElement;
  needs: HTMLElement;
}

/** A small window or a phone: the cards open from large buttons at the edge. Same limits as in style.css. */
const COMPACT = window.matchMedia('(max-width: 899px), (max-height: 499px)');
/** Earnings are shown over this many ticks. */
const INCOME_TICKS = 60 * rules.match.ticksPerSecond;

/** Shorter hiccups are not worth a message. */
export const SHORT_WAIT_MS = 1200;

export class Hud {
  readonly root = el('div.hud');
  readonly mapSlot = el('div.map-slot');
  readonly selectionBox = el('div.selection-box');
  private readonly game: Game;
  private readonly sound: Sound;
  private readonly portraits: Map<string, string>;
  private readonly power = new PowerBar();
  private readonly gridPanel: PowerPanel;
  private readonly numbers: Record<'credits' | 'income' | 'units' | 'time', HTMLElement> = { credits: el('b'), income: el('span'), units: el('b'), time: el('b') };
  /** Ticks and the Credits earned until then. */
  private earnings: [number, number][] = [];
  private readonly versus = el('div.versus', { title: 'The other player, and how long an order takes to reach both computers' });
  private readonly cards = new Map<string, Card>();
  private readonly tabs: Record<'build' | 'train', HTMLButtonElement[]> = { build: [], train: [] };
  private readonly powerButtons: HTMLButtonElement[] = [];
  private readonly panels: Record<'build' | 'train', HTMLElement>;
  private readonly dock: HTMLElement;
  /** On a small screen the cards are only there while somebody chooses. */
  private dockOpen = false;
  private readonly tip = el('section.tip', { 'aria-live': 'polite' });
  /** The card whose details are open, and the parts of them that change. */
  private looking: { type: string; effect: HTMLElement; order: HTMLButtonElement | undefined; undo: HTMLButtonElement | undefined } | undefined;
  /** Buttons for a finger while a building or an attack waits for a place. */
  private readonly confirm = el('div.confirm');
  private readonly placeButton = el('button.primary', { type: 'button' }, 'Build here');
  private readonly feed = el('div.feed', { 'aria-live': 'polite' });
  private readonly chosen = el('section.chosen');
  private readonly lockdown = el('div.lockdown');
  /** Is there while a cyber attack waits for its target, so that nobody has to look for the Data Centre in a fight. */
  private readonly hack = el('button.hack', { type: 'button', title: 'Choose an enemy building that goes off for a while' }, icon('hack'), `Cyber attack (${rules.match.hack.credits})`);
  private readonly mode = el('div.mode');
  private readonly labels = el('div.labels');
  private readonly banner = el('div.banner', { role: 'status' });
  /** Name of the other player in an online match. */
  opponent: string | undefined;
  /** Whether the player wants the guide. It is one of the settings. */
  guide = true;
  onGuideOff: (() => void) | undefined;
  private readonly guidePanel = el('section.guide.panel');
  private guideKey = '';
  private readonly steps = new Guide();
  private chosenKey = '';
  /** Parts of the selection panel that change all the time. They are written in place, so no click gets lost. */
  private live: { facts: HTMLElement; health: HTMLElement; training: HTMLElement | undefined } | undefined;
  /** Why something did not work. The time it stays begins when it is shown, or a page that hangs for a moment would swallow it. */
  private refusal: { text: string; until: number | undefined } = { text: '', until: 0 };
  private shownCredits = 0;
  /** Why the building in hand cannot stand under the pointer. */
  placeProblem: string | undefined;
  placeJoins = true;
  private readonly labelPool: HTMLElement[] = [];
  onMenu: (() => void) | undefined;
  onStop: (() => void) | undefined;
  onArmy: (() => void) | undefined;
  onPlaceHere: (() => void) | undefined;
  onAlertClick: ((x: number, y: number) => void) | undefined;

  constructor(game: Game, sound: Sound, portraits: Map<string, string>) {
    this.game = game;
    this.sound = sound;
    this.portraits = portraits;
    this.gridPanel = new PowerPanel(game);
    const { numbers, tabs } = this;
    const menu = el('button.menu-button', { type: 'button', title: 'Pause and menu (Esc)', 'aria-label': 'Menu' }, icon('menu'));
    menu.onclick = () => this.onMenu?.();
    const pick = (tab: 'build' | 'train') => {
      const b = el('button', { type: 'button', title: tab === 'build' ? 'Buildings (B)' : 'Units (V)' }, icon(tab), tab === 'build' ? 'Build' : 'Train');
      b.onclick = () => {
        this.dockOpen = !(this.dockOpen && game.tab === tab);
        game.open(tab);
        this.look(undefined);
      };
      tabs[tab].push(b);
      return b;
    };
    const powerView = () => {
      const b = el('button', { type: 'button', title: 'Shows cables, supply and use of every building (G)' }, icon('power'), 'Power');
      b.onclick = () => {
        game.power = !game.power;
        this.dockOpen = false;
        this.look(undefined);
      };
      this.powerButtons.push(b);
      return b;
    };
    const army = el('button', { type: 'button', title: 'All fighters on the screen. Again: all you have (Ctrl+A)' }, icon('army'), 'Army');
    army.onclick = () => {
      this.dockOpen = false;
      this.look(undefined);
      this.onArmy?.();
    };
    this.panels = { build: el('div.cards'), train: el('div.cards') };
    for (const tab of ['build', 'train'] as const) {
      Object.values(tab === 'build' ? BUILD_ORDER : TRAIN_ORDER).forEach((order) => order.forEach((type) => this.cards.has(type) || this.panels[tab].append(this.card(tab, type))));
    }
    // On a small screen the cards are one row. A finger swipes it, a wheel turns it.
    for (const row of Object.values(this.panels)) row.addEventListener('wheel', (e) => COMPACT.matches && (row.scrollLeft += e.deltaY), { passive: true });
    this.dock = el('aside.dock', { 'aria-label': 'Build and train' }, el('div.tabs', {}, pick('build'), pick('train'), powerView()), this.panels.build, this.panels.train, this.gridPanel.root, this.tip);
    const cancel = el('button', { type: 'button' }, 'Cancel');
    cancel.onclick = () => {
      game.dropTools();
    };
    this.hack.onclick = () => {
      sound.click();
      game.takeTool('hack');
    };
    this.placeButton.onclick = () => this.onPlaceHere?.();
    this.confirm.append(cancel, this.placeButton);
    this.confirm.hidden = this.tip.hidden = true;
    const purse = el('section.purse', { 'aria-label': 'Credits, units and time' },
      el('div.money', { title: 'Credits. Haulers and a Grid Link bring more; running Gas Plants use them up' }, numbers.credits, ' Credits', numbers.income),
      el('span.count', { title: 'Units and the most you may have' }, numbers.units, ' units'), numbers.time, menu);
    this.selectionBox.hidden = this.chosen.hidden = this.guidePanel.hidden = this.lockdown.hidden = this.banner.hidden = this.versus.hidden = true;
    // The map and the selection come after the dock, because the open dock hides them on a small screen.
    this.root.append(this.labels, this.selectionBox, el('div.topline', {}, this.power.root, purse), el('div.left', {}, this.versus, this.lockdown, this.hack, this.feed, this.guidePanel), this.mode, this.banner,
      this.dock, el('div.shelf', {}, this.mapSlot, this.chosen), el('nav.pads', {}, pick('build'), pick('train'), powerView(), army), this.confirm);
    // Clicks on panels must not leave the keyboard focus on a button, or Space would press it again.
    this.root.addEventListener('click', () => (document.activeElement as HTMLElement | null)?.blur());
  }

  reset(): void {
    this.mapSlot.title = `Yellow: scrap. Small orange dots: wrecks. White rings: ${this.game.land.fuel === 'gas' ? 'gas sources' : 'oil seeps'}. Yellow diamonds: connection points for a Grid Link. Blue: you. Red: enemy`;
    // In the order of the keys on them. The other faction's cards wait outside of the page.
    for (const [tab, order] of [['build', BUILD_ORDER], ['train', TRAIN_ORDER]] as const) this.panels[tab].replaceChildren(...order[this.game.faction].map((type, i) => {
      const { button, key } = this.cards.get(type)!;
      setText(key, PANEL_KEYS[i]!.toUpperCase());
      // The map decides what some of them are called and look like.
      setText(button.querySelector<HTMLElement>('.name')!, nameOf(type));
      button.querySelector('img')!.src = this.portraits.get(type) ?? '';
      return button;
    }));
    for (const row of Object.values(this.panels)) row.scrollLeft = 0;
    this.feed.replaceChildren();
    this.shownCredits = 0;
    this.refusal = { text: '', until: 0 };
    this.earnings = [];
    this.dockOpen = false;
    this.look(undefined);
    this.steps.reset();
    this.chosenKey = this.guideKey = '';
    this.gridPanel.reset();
  }

  /** With every frame, also while no news comes from the match. `startsIn` counts down to the first tick, in ms. */
  showOnline(net: NetState | undefined, startsIn: number): void {
    const { opponent } = this;
    this.versus.hidden = opponent === undefined;
    const waiting = net?.waiting ?? 0;
    setText(this.versus, net ? `Against ${opponent}, ${net.delay} ms` : `Against ${opponent}`);
    this.versus.classList.toggle('bad', waiting > SHORT_WAIT_MS);
    const text = !opponent ? '' : startsIn > 0 ? `Against ${opponent}. Starts in ${Math.ceil(startsIn / 1000)}` : waiting > SHORT_WAIT_MS ? `Waiting for ${opponent} for ${Math.floor(waiting / 1000)} s. The match goes on when the connection is back` : '';
    this.banner.hidden = text === '';
    setText(this.banner, text);
  }

  refuse(why: string): void {
    this.refusal = { text: why, until: undefined };
    this.sound.refuse(why);
  }

  events(events: GameEvent[]): void {
    for (const e of events) {
      if (e.kind !== 'alert' || e.alert === 'unitReady' || e.alert === 'hackReady') continue;
      const text = alertText(e.alert, e.type);
      // The same news again replaces the older line instead of filling the list.
      for (const old of [...this.feed.children]) if (old.textContent === text) old.remove();
      const line = el(`button.alert.${ALERT_TONE[e.alert] ?? 'plain'}`, { type: 'button' }, icon(ALERT_TONE[e.alert] ?? 'plain'), text);
      // The power view shows what is wrong with the grid, and what helps.
      if (e.alert === 'blackout' || e.alert === 'shortage') line.onclick = () => (this.game.power = true);
      else if (e.x || e.y) line.onclick = () => this.onAlertClick?.(e.x, e.y);
      this.tell(line);
    }
  }

  private tell(line: HTMLElement): void {
    this.feed.prepend(line);
    while (this.feed.children.length > (COMPACT.matches ? 2 : 5)) this.feed.lastElementChild!.remove();
    setTimeout(() => line.remove(), 9000);
  }

  update(view: PlayerView): void {
    const n = this.numbers;
    this.shownCredits += (view.credits - this.shownCredits) * 0.5;
    if (Math.abs(view.credits - this.shownCredits) < 2) this.shownCredits = view.credits;
    setText(n.credits, Math.round(this.shownCredits).toLocaleString('en'));
    this.power.update(view, this.game.placing ?? this.looking?.type);
    this.updateIncome(view);
    setText(n.units, String(view.unitCount));
    n.units.classList.toggle('bad', view.unitCount >= rules.match.unitLimit);
    setText(n.time, clock(view.tick));
    this.updateLockdown(view);
    this.hack.hidden = !view.online || view.gridProgramme || view.hackCharge < rules.match.hack.chargeTicks;
    this.hack.setAttribute('aria-pressed', String(this.game.tool === 'hack'));
    this.updateCards(view);
    this.updateTip(view);
    this.updateChosen(view);
    this.gridPanel.update(view);
    this.root.classList.toggle('powered', this.game.power);
    this.dock.classList.toggle('open', this.dockOpen || (this.game.power && this.chosen.hidden === true));
    this.updateGuide(view);
    const { placing, aiming, tool } = this.game;
    const touch = document.body.classList.contains('touch');
    this.confirm.hidden = !touch || !this.game.busy;
    this.placeButton.hidden = !placing;
    this.placeButton.disabled = this.placeProblem !== undefined;
    this.mode.hidden = false;
    this.refusal.until ??= performance.now() + 1800;
    if (performance.now() < this.refusal.until) this.showMode(this.refusal.text, true);
    else if (placing && this.placeProblem) this.showMode(`${nameOf(placing)}: ${this.placeProblem}`, true);
    else if (placing && !this.placeJoins) this.showMode(`${nameOf(placing)}: no cable reaches this place, it will not join your grid`, true);
    else if (placing) this.showMode(touch ? `Move the ${nameOf(placing)} with your finger, or tap a place` : `Choose a place for the ${nameOf(placing)}. Shift keeps building, right click cancels`, false);
    else if (aiming) this.showMode(this.game.squad.length === 0 ? 'Choose where new units gather' : `${touch ? 'Tap' : 'Click'} where to attack. Units fight everything on the way`, false);
    else if (tool === 'hack') this.showMode(`Cyber attack: ${touch ? 'tap' : 'click'} an enemy building. Hubs and the Headquarters are out of reach`, false);
    else if (tool) this.showMode(`${tool === 'sell' ? 'Sell' : 'Repair'}: ${touch ? 'tap' : 'click'} your buildings${touch ? '' : '. Right click ends it'}`, false);
    else this.mode.hidden = true;
  }

  /** Power figures over the buildings, moved with every frame. `place` gives the screen position of a building, `ground` that of a spot in cm. */
  drawLabels(place: (b: BuildingView) => { x: number; y: number } | undefined, ground: (spot: { x: number; y: number }) => { x: number; y: number } | undefined): void {
    const { view, power } = this.game;
    let used = 0;
    const write = (text: string, look: string, at: { x: number; y: number } | undefined, share = 0) => {
      if (!at) return;
      const label = (this.labelPool[used] ??= this.labels.appendChild(el('span')));
      used++;
      label.hidden = false;
      label.className = look;
      label.style.setProperty('--share', `${share * 100}%`);
      setText(label, text);
      label.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px) translate(-50%, -50%)`;
    };
    if (view) {
      const dark = power ? new Set(darkBuildings(view).map((b) => b.id)) : undefined;
      for (const b of view.buildings) {
        if (!b.done || (b.owner !== view.player && b.hackedTicks === 0)) continue;
        const kind = rules.buildings[b.type]!;
        // Without the power view only trouble is marked.
        const text = b.hackedTicks > 0 ? ([`Hacked, ${secondsOf(b.hackedTicks)} s`, 'off'] as const) : dark ? powerText(b, kind, dark.has(b.id), view) : kind.load && !b.lit ? ([worksAlone(kind) ? 'No power, slow' : 'No power', 'off'] as const) : undefined;
        if (text) write(text[0], text[1], place(b), kind.store ? b.chargeKwTicks / kind.store.capacityKwTicks : 0);
      }
      if (power) for (const { middle } of this.game.lostHubs) write('Hub lost', 'lost', ground(middle));
    }
    for (let i = used; i < this.labelPool.length; i++) this.labelPool[i]!.hidden = true;
  }

  private showMode(text: string, bad: boolean): void {
    setText(this.mode, text);
    this.mode.classList.toggle('bad', bad);
  }

  private card(tab: 'build' | 'train', type: string): HTMLElement {
    const kind = rules.buildings[type] ?? rules.units[type]!;
    const badge = el('em');
    const key = el('kbd');
    const bar = el('i');
    // The building that has to stand first, shown on a phone.
    const needs = el('span');
    const button = el('button.card', { type: 'button', 'data-type': type },
      bar, el('img', { src: this.portraits.get(type) ?? '', alt: '', draggable: 'false' }),
      el('span.name', {}, nameOf(type)), el('span.cost', {}, kind.credits.toLocaleString('en')), powerMark(type), el('span.needs', {}, icon('locked'), needs), key, badge);
    button.onclick = (e) => {
      this.sound.click();
      // A finger cannot hover, so the first tap shows what the card is.
      if (COMPACT.matches || (e as PointerEvent).pointerType === 'touch') this.look(this.looking?.type === type ? undefined : type, true);
      else this.give(tab, type, e.shiftKey ? 5 : 1);
    };
    button.oncontextmenu = (e) => {
      e.preventDefault();
      if (tab === 'train' && (e as PointerEvent).pointerType !== 'touch') this.game.cancel(type);
    };
    button.onpointerenter = (e) => e.pointerType === 'mouse' && !COMPACT.matches && this.look(type);
    button.onpointerleave = (e) => e.pointerType === 'mouse' && !COMPACT.matches && this.look(undefined);
    this.cards.set(type, { button, badge, key, bar, needs });
    return button;
  }

  private give(tab: 'build' | 'train', type: string, times: number): void {
    if (tab === 'train') for (let i = 0; i < times; i++) this.game.train(type);
    else {
      this.game.startPlacing(type);
      if (this.game.placing) this.dockOpen = false;
    }
  }

  /** Opens the details of a card. `ask`: with buttons, for fingers. */
  private look(type: string | undefined, ask = false): void {
    this.looking = undefined;
    this.tip.hidden = type === undefined;
    if (type === undefined) return;
    // A card at the edge of the row on a phone comes into sight as a whole.
    if (ask) this.cards.get(type)!.button.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    const b = rules.buildings[type];
    const u = rules.units[type];
    const kind = (b ?? u)!;
    const facts: string[] = [];
    if (b?.solarKw) facts.push(`+${megawatts(b.solarKw)} MW in full sun`);
    if (b?.windKw) facts.push(`+${windRange(b.windKw)} MW, most under clouds`);
    if (b?.hubReachCm) facts.push(`Joins what is within ${b.hubReachCm / 100} m`);
    if (b?.fuelKw) facts.push(`+${megawatts(b.fuelKw)} MW, ${rules.match.fuelCreditsPerMinute} Credits a minute`);
    if (b?.earnsPerMinute) facts.push(`+${b.earnsPerMinute} Credits a minute`);
    if (b?.exportKw && this.game.view) facts.push(`A MW brings ${priceText(this.game.view.priceMilli)} Credits a minute right now`);
    if (b?.lockdown && this.game.view?.lockdown.wins === false) facts.push('This match is played without Grid Lockdown');
    if (b?.sensorCm) facts.push(`Sees ${b.sensorCm / 100} m`);
    if (u?.store) facts.push(`Holds enough for ${Math.round(u.store.capacityKwTicks / u.store.dischargeKw / rules.match.ticksPerSecond)} s at full power`);
    if (b?.load) facts.push(`Uses ${megawatts(b.load.kw)} MW`);
    if (u?.weapon) {
      const best = (['infantry', 'light', 'heavy', 'air', 'building'] as const).filter((a) => u.weapon!.vs[a] >= 1000).map((a) => ({ infantry: 'infantry', light: 'light vehicles', heavy: 'tanks', air: 'drones', building: 'buildings' })[a]);
      facts.push(`Strong against ${best.join(', ')}`);
    }
    if (u) facts.push(`From the ${nameOf(TRAINERS[type]!)}${u.offlinePermille ? ', with a running Data Centre' : ''}`);
    if (u && !ask) facts.push('Shift orders five, right click cancels');
    facts.push(`Takes ${kind.buildTicks / rules.match.ticksPerSecond} s`);
    const effect = el('p.effect');
    this.tip.replaceChildren(el('div', {}, el('h2', {}, nameOf(type), ...(ask ? [] : [el('span', {}, kind.credits.toLocaleString('en'))])), el('p', {}, aboutOf(type)), el('p.facts', {}, `${facts.join('. ')}.`), effect));
    let order: HTMLButtonElement | undefined;
    let undo: HTMLButtonElement | undefined;
    if (ask) {
      undo = el('button', { type: 'button' }, 'Cancel one');
      undo.onclick = () => this.game.cancel(type);
      order = el('button.primary', { type: 'button' }, el('b', {}, b ? 'Build' : 'Train'), el('span', {}, `${kind.credits.toLocaleString('en')} Credits`));
      order.onclick = () => {
        this.sound.click();
        this.give(b ? 'build' : 'train', type, 1);
        if (this.game.placing) this.look(undefined);
      };
      this.tip.append(el('div.actions', {}, order, undo));
    }
    this.looking = { type, effect, order, undo };
    if (this.game.view) this.updateTip(this.game.view);
  }

  private updateTip(view: PlayerView): void {
    const { looking } = this;
    if (!looking) return;
    const { type, effect, order, undo } = looking;
    const why = rules.buildings[type] ? this.game.lockedBecause(type) : this.game.untrainableBecause(type);
    const { supply, load } = effectOf(type, view);
    const spare = view.grid.islands.reduce((sum, i) => sum + i.supplyKw - i.wantedKw, 0);
    const words = (kw: number) => (kw < 0 ? `${megawatts(-kw)} MW missing` : `${megawatts(kw)} MW to spare`);
    setText(effect, why ?? (supply || load ? `${words(spare)} now, ${words(spare + supply - load)} with it` : ''));
    effect.classList.toggle('bad', why !== undefined || (load > 0 && spare < load));
    if (order) order.disabled = why !== undefined;
    if (undo) undo.hidden = !this.game.ownBuildings.some((b) => b.queue[b.queue.length - 1] === type);
  }

  private updateIncome(view: PlayerView): void {
    const { earnings } = this;
    const last = earnings[earnings.length - 1];
    // Once in two seconds is enough. A slow page does not get to see every tick.
    if (last && view.tick < last[0] + 20) return;
    const earned = view.stats.own.earned + (view.stats.own.milliSold + view.stats.own.milliRented) / 1000;
    earnings.push([view.tick, earned]);
    while (earnings[0]![0] < view.tick - INCOME_TICKS) earnings.shift();
    const [since, before] = earnings[0]!;
    // In the first seconds a single load would look like riches.
    if (view.tick - since < INCOME_TICKS / 2) return setText(this.numbers.income, '');
    const burning = this.game.ownBuildings.filter((b) => rules.buildings[b.type]!.fuelKw && b.outputKw > 0).length;
    const rate = Math.round(((earned - before) * INCOME_TICKS) / (view.tick - since) / 10) * 10 - burning * rules.match.fuelCreditsPerMinute;
    setText(this.numbers.income, `${rate < 0 ? '−' : '+'}${Math.abs(rate).toLocaleString('en')} a minute`);
  }

  private updateLockdown(view: PlayerView): void {
    const { ticks } = rules.match.lockdown;
    const { ownTicks, enemyTicks } = view.lockdown;
    const left = (t: number) => Math.ceil((ticks - t) / rules.match.ticksPerSecond);
    const text = enemyTicks > 0
      ? `Enemy Grid Lockdown: ${left(enemyTicks)} s. Destroy a Battery Hall`
      : ownTicks > 0 ? `Grid Lockdown: hold for ${left(ownTicks)} s`
      : '';
    this.lockdown.hidden = text === '';
    setText(this.lockdown, text);
    this.lockdown.className = `lockdown${enemyTicks > 0 ? ' bad' : ''}`;
  }

  private updateCards(view: PlayerView): void {
    const { tab, placing, power } = this.game;
    for (const b of this.powerButtons) b.setAttribute('aria-pressed', String(power));
    for (const t of ['build', 'train'] as const) {
      for (const b of this.tabs[t]) b.setAttribute('aria-pressed', String(!power && tab === t && (this.dockOpen || !COMPACT.matches)));
      this.panels[t].hidden = power || tab !== t;
    }
    for (const [type, { button, badge, bar, needs }] of this.cards) {
      const b = rules.buildings[type];
      /** The building that is missing for this card. */
      let missing: string | undefined;
      let count = 0;
      let share = 0;
      if (b) {
        if (!view.unlocked.includes(type)) missing = b.needs ?? 'headquarters';
        const rising = this.game.ownBuildings.filter((o) => o.type === type && !o.done);
        count = rising.length;
        share = rising[0] ? rising[0].progress / 1000 : 0;
      } else {
        if (!this.game.ownBuildings.some((o) => o.done && o.type === TRAINERS[type])) missing = TRAINERS[type];
        else if (!view.online && rules.units[type]!.offlinePermille !== undefined) missing = 'dataCentre';
        for (const o of this.game.ownBuildings) {
          count += o.queue.filter((q) => q === type).length;
          if (o.queue[0] === type) share = Math.max(share, o.training / 1000);
        }
      }
      button.classList.toggle('locked', missing !== undefined);
      if (missing) setText(needs, nameOf(missing));
      button.classList.toggle('poor', !missing && view.credits < (b ?? rules.units[type]!).credits);
      button.classList.toggle('active', placing === type || (this.looking?.type === type && this.looking.order !== undefined));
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
    const scrap = game.selected.size === 1 ? game.scrap(only!) : undefined;
    let key: string;
    if (squad.length > 1) key = squad.map((u) => u.type).join();
    else if (unit) key = String(unit.id);
    else if (scrap) key = String(scrap.id);
    else if (building) {
      const { type, done, hp, queue, running, repairing } = building;
      key = [building.id, done, done && hp >= rules.buildings[type]!.hp, queue, running, repairing, view.grid.sellFirst, view.gridProgramme, this.hasPipeline(building), view.credits >= rules.buildings.pipeline!.credits].join();
    }
    else key = '';
    if (key !== this.chosenKey) {
      this.chosenKey = key;
      this.live = undefined;
      chosen.hidden = key === '';
      if (squad.length > 1) this.showSquad(squad.map((u) => u.type));
      else if (unit) this.showUnit(unit.type, unit.owner === view.player);
      else if (scrap) this.showScrap(scrap.wreck);
      else if (building) this.showBuilding(building, view);
    }
    if (!this.live) return;
    const [facts, share] = unit ? this.unitFacts(unit, view) : scrap ? this.scrapFacts(scrap, view) : building ? this.buildingFacts(building, view) : ['', 0];
    setText(this.live.facts, facts);
    setBar(this.live.health, share);
    if (building && this.live.training) setBar(this.live.training, building.training / 1000);
  }

  private showSquad(types: string[]): void {
    const kinds = TRAIN_ORDER[this.game.faction].filter((t) => types.includes(t));
    const row = el('div.kinds');
    for (const type of kinds) {
      const b = el('button', { type: 'button', title: `Select only: ${nameOf(type)}` }, el('img', { src: this.portraits.get(type) ?? '', alt: nameOf(type) }), el('em', {}, String(types.filter((t) => t === type).length)));
      b.onclick = () => this.game.select(this.game.squad.filter((u) => u.type === type).map((u) => u.id));
      row.append(b);
    }
    this.chosen.replaceChildren(el('div.head', {}, el('h2', {}, `${types.length} units`), this.closeButton()), row, this.unitButtons());
  }

  private closeButton(): HTMLElement {
    const close = el('button.close', { type: 'button', title: 'Select nothing', 'aria-label': 'Select nothing' }, icon('close'));
    close.onclick = () => this.game.select([]);
    return close;
  }

  private unitButtons(): HTMLElement {
    const attack = el('button', { type: 'button', title: 'Move and fight everything on the way' }, 'Attack', el('kbd', {}, 'A'));
    attack.onclick = () => this.game.aim();
    const stop = el('button', { type: 'button' }, 'Stop', el('kbd', {}, 'S'));
    stop.onclick = () => this.onStop?.();
    return el('div.actions', {}, attack, stop);
  }

  private unitFacts(u: UnitView, view: PlayerView): [string, number] {
    const kind = rules.units[u.type]!;
    const facts = [`${u.hp} / ${kind.hp} health`];
    if (u.owner === view.player && kind.cargo) facts.push(`${u.cargo} Credits of scrap`);
    if (u.owner === view.player && kind.ammo) facts.push(`${u.ammo} / ${kind.ammo} ${kind.salvo ? 'drones' : 'missiles'}`);
    if (u.owner === view.player && kind.store) facts.push(`${Math.round((u.chargeKwTicks / kind.store.capacityKwTicks) * 100)}% charged`, u.plugged ? 'part of your grid' : 'park it beside a building');
    if (u.owner === view.player && kind.offlinePermille && !view.online) facts.push('slow without a Data Centre');
    return [facts.join(' · '), u.hp / kind.hp];
  }

  private buildingFacts(b: BuildingView, view: PlayerView): [string, number] {
    const kind = rules.buildings[b.type]!;
    if (!b.done) return [`Under construction, ${Math.floor(b.progress / 10)}%`, b.progress / 1000];
    const facts = [`${Math.max(0, b.hp)} / ${kind.hp} health`];
    if (b.owner === view.player) {
      if (b.hackedTicks > 0) facts.push(`hacked, back in ${secondsOf(b.hackedTicks)} s`);
      else if (!b.lit) facts.push(worksAlone(kind) ? 'no power, shoots slowly' : 'no power');
      if (kind.brain && b.lit) facts.push(programmeText(view));
      if (kind.store) facts.push(`${Math.round((b.chargeKwTicks / kind.store.capacityKwTicks) * 100)}% charged`);
      if (kind.fuelKw) facts.push(`${megawatts(b.outputKw)} MW`);
      if (kind.earnsPerMinute && b.lit) facts.push(`+${kind.earnsPerMinute} Credits a minute`);
      if (kind.exportKw) facts.push(saleText(view));
    }
    return [facts.join(' · '), b.hp / kind.hp];
  }

  private showUnit(type: string, own: boolean): void {
    this.chosen.replaceChildren(this.head(type, own), el('p', {}, aboutOf(type)), ...(own && type !== 'tanker' && !rules.units[type]!.oneWay ? [this.unitButtons()] : []));
  }

  private showBuilding(b: BuildingView, view: PlayerView): void {
    const kind = rules.buildings[b.type]!;
    const own = b.owner === view.player;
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
      if (kind.trains && b.done) {
        act('Gather', 'Where new units gather. With a mouse, a right click on the ground sets it too', () => game.aim());
      }
      if (b.done) act(b.repairing ? 'Stop repair' : 'Repair', 'Costs a few Credits while it runs. K repairs several with a click each', () => game.order({ kind: 'repair', building: b.id, on: !b.repairing }), !b.repairing && b.hp >= kind.hp);
      if (kind.fuelKw && b.done) act(b.running ? 'Shut down' : 'Start up', 'A stopped Gas Plant burns no fuel and costs nothing', () => game.order({ kind: 'setRunning', building: b.id, running: !b.running }));
      if (kind.exportKw && b.done) act(view.grid.sellFirst ? 'Fill batteries first' : 'To market first', view.grid.sellFirst ? 'Fill your stores first and sell the rest (M)' : 'Sell surplus first, and store only the rest (M)', () => game.switchMarket());
      if (kind.brain && b.done) {
        const { hack, weather } = rules.match;
        const other = (label: string, title: string, grid: boolean) => {
          act(label, title, () => game.order({ kind: 'programme', grid }));
          actions.lastElementChild!.setAttribute('aria-pressed', String(view.gridProgramme === grid));
        };
        other('Command', `Prepares a cyber attack in ${secondsOf(hack.chargeTicks)} s. It switches an enemy building off for ${secondsOf(hack.ticks)} s, or for ${secondsOf(hack.guardedTicks)} s when the enemy has a running Data Centre`, false);
        other('Forecast', `Warns of clouds ${secondsOf(weather.earlyWarningTicks)} s ahead instead of ${secondsOf(weather.warningTicks)} s. What was prepared for a cyber attack is lost`, true);
      }
      if (kind.offGrid === 'well' && b.done && !this.hasPipeline(b)) {
        const { credits, about } = rules.buildings.pipeline!;
        act(`Lay pipeline (${credits})`, about, () => (game.ownBuildings.some((o) => rules.buildings[o.type]!.fuelKw) ? game.order({ kind: 'pipeline', outpost: b.id }) : this.refuse('Needs a Gas Plant')), view.credits < credits);
      }
      if (b.type !== 'headquarters') act('Sell', `Returns ${rules.match.sellPermille / 10}% of the price. L sells several with a click each`, () => game.order({ kind: 'sell', building: b.id }));
    }
    const queue = el('div.queue');
    if (own && b.queue.length) {
      const training = bar();
      b.queue.forEach((type, i) => queue.append(el('span', {}, el('img', { src: this.portraits.get(type) ?? '', alt: nameOf(type) }), ...(i === 0 ? [training] : []))));
      const undo = el('button', { type: 'button', title: 'Take back the last one in full' }, 'Cancel last');
      undo.onclick = () => game.order({ kind: 'cancelTraining', building: b.id });
      queue.append(undo);
    }
    this.chosen.replaceChildren(this.head(b.type, own), el('p', {}, aboutOf(b.type)), queue, actions);
    if (this.live) this.live.training = queue.querySelector<HTMLElement>('.bar') ?? undefined;
  }

  private showScrap(wreck: boolean): void {
    const facts = el('p');
    const left = bar();
    this.live = { facts, health: left, training: undefined };
    this.chosen.replaceChildren(el('div.head', {}, el('div', {}, el('h2', {}, wreck ? 'Wreck' : 'Scrap pile'), facts, left), this.closeButton()),
      el('p', {}, wreck ? `Send a Hauler with a right click or a tap. It loads ${rules.match.wreckLoad} times as much here as at a scrap pile, then clears the wrecks around. They rust away with time.` : 'Haulers turn it into Credits. It does not fill up again.'));
  }

  /** Out of sight there is no news, because the amount would show what the enemy takes. */
  private scrapFacts(s: ScrapView, view: PlayerView): [string, number] {
    if (view.sight[Math.floor(s.y / CELL_CM) * this.game.land.size + Math.floor(s.x / CELL_CM)] !== 2) return ['Out of sight', 0];
    return [`${s.amount.toLocaleString('en')} of ${s.full.toLocaleString('en')} Credits left`, s.amount / s.full];
  }

  private hasPipeline(b: BuildingView): boolean {
    return this.game.ownBuildings.some((o) => o.outpost === b.id);
  }

  private head(type: string, own: boolean): HTMLElement {
    const facts = el('p');
    const health = bar();
    this.live = { facts, health, training: undefined };
    return el('div.head', {}, el('img', { src: this.portraits.get(type) ?? '', alt: '' }), el('div', {}, el('h2', {}, own ? nameOf(type) : `Enemy ${nameOf(type)}`), facts, health), this.closeButton());
  }

  /** What to do next on the way to a Grid Lockdown. */
  private updateGuide(view: PlayerView): void {
    const { ownBuildings: buildings, ownUnits: units, faction } = this.game;
    const open = this.steps.open({ faction, buildings, units, lockdown: view.lockdown.wins, nights: view.twilight !== undefined, touch: document.body.classList.contains('touch') });
    const key = !this.guide || this.game.power ? '' : open.join();
    if (key === this.guideKey) return;
    this.guideKey = key;
    this.guidePanel.hidden = key === '';
    if (!key) return;
    const off = el('button', { type: 'button', title: 'The settings in the menu turn it on again' }, 'Turn off');
    off.onclick = () => {
      this.onGuideOff?.();
      this.tell(el('button.alert.plain', { type: 'button' }, icon('plain'), 'Guide turned off. The settings in the menu turn it on again'));
    };
    // The next three steps and the goal. More would only be in the way.
    this.guidePanel.replaceChildren(el('div.title', {}, el('h2', {}, 'Guide'), off),
      el('ol', {}, ...open.filter((_, i) => i < 3 || i === open.length - 1).map((text, i) => el('li', { class: i === 0 ? 'next' : '' }, text))));
  }
}

const secondsOf = (ticks: number): number => Math.ceil(ticks / rules.match.ticksPerSecond);

function programmeText(view: PlayerView): string {
  if (view.gridProgramme) return 'forecasts clouds';
  const left = rules.match.hack.chargeTicks - view.hackCharge;
  return left > 0 ? `cyber attack in ${secondsOf(left)} s` : 'cyber attack ready';
}

/** How a building changes the grid, for the corner of its card. */
function powerMark(type: string): HTMLElement {
  const unit = el('small', {}, ' MW');
  const kind = rules.buildings[type];
  const made = kind?.solarKw ?? kind?.fuelKw;
  if (kind?.windKw) return el('span.mark.range', {}, `+${windRange(kind.windKw, '–')}`, unit);
  if (made) return el('span.mark', {}, `+${megawatts(made)}`, unit);
  if (kind?.store) return el('span.mark', {}, 'Stores');
  if (kind?.exportKw) return el('span.mark', {}, 'Sells');
  return el('span.mark', {}, ...(kind?.load ? [`−${megawatts(kind.load.kw)}`, unit] : []));
}

/** What a turbine gives in clear weather and under clouds. */
function windRange(windKw: number, to = ' to '): string {
  const { clearWindPermille, cloudWindPermille } = rules.match.weather;
  return `${megawatts((windKw * clearWindPermille) / 1000)}${to}${megawatts((windKw * cloudWindPermille) / 1000)}`;
}

const bar = (): HTMLElement => el('div.bar', {}, el('i'));

function setBar(node: HTMLElement, share: number): void {
  (node.firstElementChild as HTMLElement).style.width = `${Math.max(0, Math.min(1, share)) * 100}%`;
  node.classList.toggle('low', share < 0.35 && !node.closest('.queue'));
}

/** Text and look of a building's label in the power view. */
function powerText(b: BuildingView, kind: BuildingType, dark: boolean, view: PlayerView): [string, string] | undefined {
  if (kind.offGrid) return undefined;
  if (dark) return ['Dark', 'dark'];
  if (kind.exportKw) return [soldBy(view) > 0 ? `Sells ${megawatts(soldBy(view))} MW` : 'Grid Link', 'link'];
  if (kind.solarKw || kind.windKw) return [`+${megawatts(b.outputKw)} MW`, 'gives'];
  if (kind.fuelKw) return !b.running ? ['Shut down', 'dark'] : b.outputKw === 0 ? ['No fuel', 'off'] : [`Gas +${megawatts(b.outputKw)} MW`, 'gives'];
  if (kind.store) return [`${Math.round((b.chargeKwTicks / kind.store.capacityKwTicks) * 100)}%`, 'stores'];
  if (kind.hubReachCm) return ['Hub', 'hub'];
  if (kind.steadyKw) return [`Makes its own ${megawatts(kind.steadyKw)} MW`, 'takes'];
  if (!kind.load) return undefined;
  return b.lit ? [`−${megawatts(kind.load.kw)} MW`, 'takes'] : [worksAlone(kind) ? 'No power, slow' : 'Switched off', 'off'];
}
