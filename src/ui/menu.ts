// Start screen, pause menu, help and the end of a match.
import { choices, levels, rules, type MapId } from '../data/index.ts';
import { readOptions, USUAL, type MatchOptions } from '../data/options.ts';
import type { SaveInfo } from '../app/saves.ts';
import type { LevelId, SpeedId } from '../data/validate.ts';
import { NAME_LENGTH } from '../net/wire.ts';
import type { Quality } from '../render/scene.ts';
import type { FactionId } from '../sim/types.ts';
import type { PlayerView } from '../sim/view.ts';
import mark from './brand/mark.svg';
import { el, setText, storage } from './dom.ts';
import { icon } from './icons.ts';
import assemblyNetherlands from './prints/assembly-netherlands.webp';
import assembly from './prints/assembly.webp';
import consortiumNetherlands from './prints/consortium-netherlands.webp';
import consortium from './prints/consortium.webp';
import { MAP_IDS, PLACES, TOWN_PRINTS, TownPicker } from './towns.ts';
import { clock } from './words.ts';

export interface Settings {
  level: LevelId;
  /** Who the player leads. */
  faction: FactionId;
  /** For matches against the computer, and online when this player opens the game. */
  options: MatchOptions;
  quality: Quality;
  volume: number;
  voices: number;
  music: number;
  edgeScroll: boolean;
  /** Where map and cards are on a large screen: in a bar on the right, or in the corners. A phone has a layout of its own. */
  panels: 'sidebar' | 'corners';
  showStats: boolean;
  /** The list in a match that says what to do next. */
  guide: boolean;
  /** Shown to the other player online. */
  name: string;
}

/** Line prints of a base of each side on each map, made by tools/prints. */
const POSTERS: Record<MapId, Record<FactionId, string>> = {
  italy: { consortium, assembly },
  netherlands: { consortium: consortiumNetherlands, assembly: assemblyNetherlands },
};
const LOCKDOWN_SECONDS = rules.match.lockdown.ticks / rules.match.ticksPerSecond;
const KEY = 'sungrid.settings';
// The guide was once turned off under a key of its own. Whoever did that keeps it off.
const DEFAULTS: Settings = { level: 'easy', faction: 'consortium', options: USUAL, quality: 'medium', volume: 0.6, voices: 0.7, music: 0.6, edgeScroll: true, panels: 'sidebar', showStats: false, guide: storage.read('sungrid.steps') !== 'off', name: '' };

/** Against the computer, every match shows both. */
export const otherFaction = (faction: FactionId): FactionId => (faction === 'assembly' ? 'consortium' : 'assembly');

export function loadSettings(): Settings {
  try {
    const saved = { ...DEFAULTS, ...(JSON.parse(storage.read(KEY) ?? '{}') as Partial<Settings>) };
    return {
      level: saved.level in levels ? saved.level : DEFAULTS.level,
      faction: Object.hasOwn(rules.factions, saved.faction) ? saved.faction : DEFAULTS.faction,
      // What was saved before an option existed keeps the rest.
      options: readOptions({ ...USUAL, ...saved.options }) ?? DEFAULTS.options,
      quality: ['low', 'medium', 'high'].includes(saved.quality) ? saved.quality : DEFAULTS.quality,
      volume: Number.isFinite(saved.volume) ? saved.volume : DEFAULTS.volume,
      voices: Number.isFinite(saved.voices) ? saved.voices : DEFAULTS.voices,
      music: Number.isFinite(saved.music) ? saved.music : DEFAULTS.music,
      edgeScroll: saved.edgeScroll !== false,
      panels: saved.panels === 'corners' ? 'corners' : 'sidebar',
      showStats: saved.showStats === true,
      guide: saved.guide === true,
      name: typeof saved.name === 'string' ? saved.name.slice(0, NAME_LENGTH) : '',
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export class Menu {
  readonly root = el('div.menu');
  readonly settings: Settings;
  onStart: ((level: LevelId) => void) | undefined;
  onContinue: ((save: SaveInfo) => void) | undefined;
  /** A map was chosen and has to be loaded. Resolves when it can be played. */
  onMap: ((map: MapId) => Promise<void>) | undefined;
  onOnline: (() => void) | undefined;
  onResume: (() => void) | undefined;
  onGiveUp: (() => void) | undefined;
  /** Stop waiting for a player who cannot be reached. */
  onAbandon: (() => void) | undefined;
  onQuit: (() => void) | undefined;
  /** Volume, scrolling, panels or guide changed. A new picture quality reloads the page by itself. */
  onSettings: (() => void) | undefined;

  constructor(settings: Settings) {
    this.settings = settings;
  }

  /** The game has stopped for good; only a reload helps. */
  failed = false;

  /** What the open menu of an online match says about the connection. */
  private saysWaiting: boolean | undefined;

  /** The match that can go on. */
  private saved: SaveInfo | undefined;
  /** Draws the buttons of the start screen again. */
  private offer: (() => void) | undefined;

  useSave(save: SaveInfo | undefined): void {
    this.saved = save;
    this.offer?.();
  }

  get open(): boolean {
    return !this.root.hidden;
  }

  /** Whether nothing of the match can be seen behind it, so that nobody has to draw it. */
  get covers(): boolean {
    return this.open && !this.root.classList.contains('pause');
  }

  hide(): void {
    if (this.failed) return;
    this.offer = undefined;
    this.root.hidden = true;
  }

  /** The town that was chosen, also behind the other pages. */
  private sky(): HTMLElement {
    return skyOf(this.settings.options.map);
  }

  showStart(): void {
    const { options } = this.settings;
    const lead = el('p.lead');
    const tell = (map: MapId) => lead.replaceChildren(`Two companies, one ${PLACES[map].land}. `, el('br'), 'Build the grid that powers it.');
    tell(options.map);
    const towns = new TownPicker(options.map, (map) => {
      this.settings.options = { ...this.settings.options, map };
      this.save();
      tell(map);
      // Already on its way while the player looks around. Trouble shows when the match starts.
      this.onMap?.(map).catch(() => undefined);
    });
    const begin = el('div.begin');
    this.show('start',
      towns.sky,
      el('h1', {}, 'Sungrid ', el('br'), '2035'),
      el('img.mark', { src: mark, alt: '' }),
      lead, towns.bar,
      begin);
    this.offer = () => {
      begin.replaceChildren(...this.offers());
      // One line more needs the room of something else.
      this.root.classList.toggle('saved', this.saved !== undefined);
    };
    this.offer();
  }

  /** What the start screen leads to. With a saved match that comes first. */
  private offers(): HTMLElement[] {
    const { saved } = this;
    const { faction, level } = this.settings;
    const fresh = [() => this.showNewMatch(), `${rules.factions[faction].name} against ${levels[level].name}`] as const;
    return [
      saved ? this.goLoading('Continue', () => saved.options.map, () => this.onContinue?.(saved), `${PLACES[saved.options.map].name}, ${clock(saved.tick)} minutes, against ${levels[saved.level].name}`) : this.go('New match', ...fresh),
      el('nav.list', { 'aria-label': 'Start' },
        ...(saved ? [this.item('New match', ...fresh)] : []),
        this.item('Play online', () => this.onOnline?.(), 'Invite somebody with a link'),
        this.item('How to play', () => this.showHelp(() => this.showStart()), 'Win by holding the whole grid'),
        this.item('Settings', () => this.showSettings(() => this.showStart()), 'Picture, sound, controls')),
    ];
  }

  private showNewMatch(): void {
    const about = el('p.about', { role: 'status' });
    const against = el('p', { role: 'status' });
    const tell = () => {
      const { faction, level } = this.settings;
      about.textContent = rules.factions[faction].about;
      against.textContent = `${levels[level].name} leads the ${rules.factions[otherFaction(faction)].name}. ${levels[level].about}`;
    };
    tell();
    const keep = (change: Partial<Settings>) => {
      Object.assign(this.settings, change);
      this.save();
      tell();
    };
    const posters = choice('posters', 'You lead', Object.keys(rules.factions) as FactionId[], (id) => rules.factions[id].name, this.settings.faction, (faction) => keep({ faction }));
    const prints = (Object.keys(rules.factions) as FactionId[]).map((id, i) => {
      const print = el('img', { alt: '' });
      posters.querySelectorAll('button')[i]!.prepend(print);
      return { id, print };
    });
    const hang = (map: MapId) => {
      posters.dataset.map = map;
      for (const { id, print } of prints) print.src = POSTERS[map][id];
    };
    hang(this.settings.options.map);
    const options = this.optionChoice(this.settings.options, (chosen) => {
      if (chosen.map !== this.settings.options.map) hang(chosen.map);
      keep({ options: chosen });
    });
    options.prepend(choice('level', 'Opponent', Object.keys(levels) as LevelId[], (id) => levels[id].name, this.settings.level, (level) => keep({ level })));
    const start = this.goLoading('Start match', () => this.settings.options.map, () => this.onStart?.(this.settings.level));
    this.show('setup', this.back(() => this.showStart()), posters, about, options,
      el('div.foot', {}, el('div', {}, against, ...(this.saved ? [el('p.replaces', {}, 'This replaces your saved match.')] : [])), start));
  }

  /** Leads into a match, once its map has been loaded. */
  private goLoading(text: string, map: () => MapId, run: () => void, more = ''): HTMLButtonElement {
    const b = this.go(text, async () => {
      b.disabled = true;
      setText(b.querySelector('span')!, 'Loading the map');
      try {
        await this.onMap?.(map());
      } catch (error) {
        return this.showFailure(error instanceof Error ? error.message : String(error));
      }
      // The player may have gone back meanwhile.
      if (b.isConnected) run();
    }, more);
    return b;
  }

  /** `waiting`: the other player cannot be reached right now, so nobody can give up. */
  /** `soFar`: how the match stands, because a phone has no room for it in the match. */
  showPause(online = false, waiting = false, soFar = ''): void {
    const again = () => this.showPause(online, waiting, soFar);
    this.show('pause',
      el('h1', {}, online ? 'Menu' : 'Paused'),
      ...(online ? [el('p.lead', {}, waiting ? 'The match is waiting for the other player.' : 'The match goes on while this is open.')] : soFar ? [el('p.lead', {}, soFar)] : []),
      el('div.begin', {},
        this.go('Continue', () => this.onResume?.()),
        el('div.list', {},
          this.item('How to play', () => this.showHelp(again)),
          this.item('Settings', () => this.showSettings(again, true)),
          waiting ? this.item('End the match without a result', () => this.onAbandon?.()) : this.item('Give up', () => this.onGiveUp?.()),
          this.item(online ? 'Give up and leave' : 'Save and leave', () => this.onQuit?.()))));
    if (online) this.saysWaiting = waiting;
  }

  /** The connection may come and go while the menu is open. */
  followConnection(waiting: boolean): void {
    if (this.open && this.saysWaiting !== undefined && this.saysWaiting !== waiting) this.showPause(true, waiting);
  }

  /** The other player has been unreachable for a while. */
  showStillWaiting(opponent: string): void {
    this.show('pause',
      el('h1', {}, `Wait for ${opponent}?`),
      el('p.lead', {}, `The connection to ${opponent} has been gone for a minute. The match can wait as long as you like and goes on when they are back.`),
      el('div.begin', {},
        this.go('Keep waiting', () => this.onResume?.()),
        el('div.list', {}, this.item('End the match without a result', () => this.onAbandon?.()))));
  }

  /** `against` ends the sentence about the match, `left` says that the opponent went away. Without a result the connection was lost. */
  showEnd(view: PlayerView, against: string, again: () => void, left = false, ...more: Node[]): void {
    const { result } = view;
    const won = result?.winner === view.player;
    const how = !result ? 'The connection was lost, so nobody wins.' : {
      destruction: won ? 'Every enemy building that made units is gone.' : 'You lost every building that made units.',
      lockdown: won ? 'Your Battery Halls held the whole grid. The enemy was locked out.' : 'The enemy held the grid long enough to lock you out.',
      surrender: won ? (left ? 'The other player left the match.' : 'The enemy gave up.') : 'You gave up.',
    }[result.how];
    const { own, enemy } = view.stats;
    const row = (label: string, a: number, b: number) => el('tr', {}, el('th', { scope: 'row' }, label), el('td', {}, a.toLocaleString('en')), el('td', {}, b.toLocaleString('en')));
    this.show(won ? 'won' : 'lost',
      el('div.top', {}, this.sky(),
        el('h1', {}, !result ? 'No result' : won ? 'Victory' : 'Defeat'),
        el('p.lead', {}, how),
        el('p', {}, `${clock(view.tick)} minutes, ${against}`)),
      el('table', {}, el('tr', {}, el('td'), el('th', { scope: 'col' }, 'You'), el('th', { scope: 'col' }, 'Enemy')),
        row('Credits from scrap', own.earned, enemy.earned), row('Of these from wrecks', own.salvaged, enemy.salvaged), row('Credits from energy', Math.floor(own.milliSold / 1000), Math.floor(enemy.milliSold / 1000)), row('Credits from Data Centres', Math.floor(own.milliRented / 1000), Math.floor(enemy.milliRented / 1000)), row('Units lost', own.unitsLost, enemy.unitsLost), row('Buildings lost', own.lost, enemy.lost)),
      el('div.foot', {}, ...more, this.button('Start screen', () => this.onQuit?.()), this.go('Play again', again)));
  }

  showFailure(message: string): void {
    this.failed = true;
    this.show('lost',
      el('div.top', {}, this.sky(), el('h1', {}, 'The game stopped'), el('p.lead', {}, `Something went wrong: ${message}`)),
      el('div.foot', {}, this.go('Reload', () => location.reload())));
  }

  private showHelp(back: () => void): void {
    const fingers: [string, string][] = [
      ['Tap', 'Select. With units selected: move, attack, collect scrap or repair'],
      ['Tap twice', 'Select all of that type on screen'],
      ['Drag', 'Move the map'],
      ['Pinch', 'Zoom'],
      ['Hold, then drag', 'Draw a frame around units'],
      ['Army', 'Select the fighters on screen. Again: all of them'],
      ['Build', 'Tap a card, then Build. Move the building with your finger, then Build here'],
      ['Power', 'Cables, supply and use'],
    ];
    const keys: [string, string][] = window.matchMedia('(pointer: coarse)').matches ? fingers : [
      ['Left click, drag', 'Select. Double click takes all of that type on screen, Shift adds'],
      ['Right click', 'Move, attack, collect scrap, repair, or set a gathering point. With Alt, only move'],
      ['A, then click', 'Attack-move: fight everything on the way'],
      ['S', 'Stop'],
      ['B, V', 'Build panel, train panel. Letters on the cards order them'],
      ['G', 'Power view: cables, supply and use'],
      ['K, L', 'Repair, sell: click your buildings one after another'],
      ['Ctrl + A, N', 'All fighters, all of the selected type: on screen, again on the whole map'],
      ['Ctrl + 1 to 9', 'Save a group (Shift works too). The number selects it, twice or with Alt jumps to it'],
      ['M', 'With a Grid Link: surplus power to the market first, or into the batteries first'],
      ['Tap Space, H, Home', 'Jump to the last alert, to your base, to the selected units'],
      ['Shift + F1 to F4', 'Save a camera place. F1 to F4 jump to it'],
      ['Hold right button', 'Scroll the way you move the mouse, faster the further you move it'],
      ['Hold Space', 'Pull the map along with the mouse'],
      ['Arrows, screen edge', 'Move the camera. Mouse wheel zooms, comma, full stop or the middle button turn it'],
      ['Esc', 'Cancel, or pause'],
    ];
    const { hack, weather, night } = rules.match;
    const seconds = (ticks: number) => ticks / rules.match.ticksPerSecond;
    const minutes = (ticks: number) => seconds(ticks) / 60;
    this.spread('help', 'How to play', this.back(back),
      line('Winning',
        el('p', {}, `Win with a Grid Lockdown: charge as much as six full Battery Halls hold, and keep it for ${LOCKDOWN_SECONDS} seconds. With more halls you get there sooner. The enemy sees it coming from half charge on, so protect them with Gun Turrets and the power for them. You can turn it off when you set up a match. A side also loses when all its buildings that make units are gone: Headquarters, Barracks, Vehicle Works, Drone Pads and Swarm Hangars.`)),
      line('The grid',
        el('p', {}, `Every building joins the grid through underground cables, best through a hub: the large Switchyard of the Consortium, or the small Grid Nodes of the Assembly. When demand is higher than supply the frequency falls from 50 Hz, and buildings are switched off. Lose the only hub and everything it joined goes dark, then falls apart into islands. Factories and Lasers stand still without power, and Gun Turrets shoot at ${rules.buildings.gunTurret!.unpoweredPermille! / 10}% speed.`)),
      line('Sources',
        el('p', {}, `Solar Fields cost nothing to run, need a lot of ground, fade under clouds and give nothing at night. The Assembly's Wind Turbines give less, but most of it under clouds, and they turn at night, too. Gas gives 40 MW at any time, but needs an outpost on an oil seep outside the base, in the Netherlands a Fracking Site on a gas source, and ${rules.match.fuelCreditsPerMinute} Credits of fuel a minute.`)),
      line('Night',
        el('p', {}, `The first night comes after ${minutes(night.dayTicks)} minutes and lasts ${seconds(night.nightTicks + 2 * night.twilightTicks)} seconds with dusk and dawn. You are warned ${seconds(night.warningTicks)} seconds before. Solar Fields stop, so charge a Battery Hall by day. Units and buildings see only ${night.sightPermille / 10}% as far, except a Sensor Mast with power. Vehicles drive with their lights on, and those are seen as far as by day. Parked vehicles, infantry and drones stay in the dark. You can turn nights off when you set up a match.`)),
      line('Bank or sell',
        el('p', {}, `Surplus power charges your batteries, for the clouds, for the night or for a Grid Lockdown. With a Grid Link you can sell it instead, up to ${rules.buildings.gridLink!.exportKw! / 1000} MW. A MW brings ${rules.match.market.clearCredits} Credits a minute in the sun and ${rules.match.market.cloudCredits} under clouds and at night, and less when you and the enemy sell a lot. The Grid Link goes on a connection point outside the base. What is already stored cannot be sold.`)),
      line('Data Centre',
        el('p', {}, `It comes after the Vehicle Works, earns ${rules.buildings.dataCentre!.earnsPerMinute} Credits a minute and steers the advanced units: the Rail Tank and the Swarm of the Consortium, which needs a Swarm Hangar, and the Swarm Truck of the Assembly. Without its power none can be built, and those you have shoot half as often. Swarms are stopped by Lasers, turrets and Jammers. Infantry beats a Rail Tank up close.`),
        el('p', {}, `It runs one of two programmes, chosen in its panel. Command allows a cyber attack for ${hack.credits} Credits after ${seconds(hack.chargeTicks)} seconds: pick an enemy building you have seen, and it is off for ${seconds(hack.ticks)} seconds, or ${seconds(hack.guardedTicks)} when the enemy has a running Data Centre. Forecast shows clouds ${seconds(weather.earlyWarningTicks)} seconds ahead instead of ${seconds(weather.warningTicks)}.`)),
      line('Credits',
        el('p', {}, `Haulers collect scrap by themselves. Wrecks of vehicles and buildings are worth ${rules.match.unitWreckPermille / 10}% and ${rules.match.buildingWreckPermille / 10}% of the price, and Haulers can fetch that too. Select a pile to see what is left in it. When the scrap near your base runs out, a second Salvage Yard further out keeps the money coming.`)),
      line(window.matchMedia('(pointer: coarse)').matches ? 'Touch' : 'Mouse and keys', el('dl', {}, ...keys.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]))),
      line('Music',
        el('p', {}, '“Signal from the Ground” is a homage to “Abandoned” by Jameson Nathan Jones. It was written for this game, and he had no part in it. In a match it is played live and follows your base, your fights and your grid.')));
  }

  private showSettings(back: () => void, inMatch = false): void {
    const { settings } = this;
    const keep = (change: Partial<Settings>) => {
      Object.assign(settings, change);
      this.save();
    };
    const picture = choice('quality', 'Picture', ['low', 'medium', 'high'] as Quality[], (id) => ({ low: 'Low', medium: 'Medium', high: 'High' })[id], settings.quality, (quality) => {
      keep({ quality });
      location.reload();
    });
    if (inMatch) for (const b of picture.querySelectorAll('button')) b.disabled = true;
    const panels = line('Build menu', choice('panels', 'Build menu', ['sidebar', 'corners'] as Settings['panels'][], (id) => ({ sidebar: 'Sidebar', corners: 'Corners' })[id], settings.panels, (panels) => keep({ panels })));
    // A phone has a layout of its own.
    panels.classList.add('large');
    const loudness = ([['volume', 'Sound'], ['voices', 'Voices'], ['music', 'Music']] as const).map(([id, name]) => {
      const slider = el('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(settings[id]), id, 'aria-label': name });
      const share = el('output', { for: id });
      const tell = () => {
        share.textContent = `${Math.round(settings[id] * 100)}%`;
        slider.style.setProperty('--share', String(settings[id]));
      };
      tell();
      slider.oninput = () => {
        keep({ [id]: Number(slider.value) });
        tell();
      };
      return line(name, slider, share);
    });
    const check = (id: 'guide' | 'edgeScroll' | 'showStats', text: string) => {
      const box = el('input', { type: 'checkbox', id });
      box.checked = settings[id];
      box.onchange = () => keep({ [id]: box.checked });
      return el('label.check', { for: id }, box, text);
    };
    this.spread('settings', 'Settings', this.back(back),
      line('Picture', picture, el('small', {}, inMatch ? 'Can be changed on the start screen' : 'Medium suits integrated graphics. High needs a graphics card')),
      panels, ...loudness,
      line('In a match', check('guide', 'Guide'), check('edgeScroll', 'Scroll at the edge'), check('showStats', 'Frame rate')),
      ...(inMatch ? [] : [line('Models', el('a', { href: './art-scene/index.html' }, 'Look at the art scene'))]));
  }

  factionChoice(chosen: FactionId, pick: (faction: FactionId) => void): HTMLElement {
    return choice('factions', 'You lead', Object.keys(rules.factions) as FactionId[], (id) => rules.factions[id].name, chosen, pick);
  }

  /** Map, speed, nights, Credits and Grid Lockdown, side by side. */
  optionChoice(chosen: MatchOptions, pick: (options: MatchOptions) => void): HTMLElement {
    let now = chosen;
    const change = (part: Partial<MatchOptions>) => pick((now = { ...now, ...part }));
    return el('div.options', { role: 'group', 'aria-label': 'Match options' },
      choice('map', 'Map', MAP_IDS, (id) => PLACES[id].name.replace('The ', ''), chosen.map, (map) => {
        change({ map });
        this.onMap?.(map).catch(() => undefined);
      }),
      choice('speed', 'Speed', Object.keys(choices.speeds) as SpeedId[], (id) => choices.speeds[id].name, chosen.speed, (speed) => change({ speed })),
      choice('nights', 'Nights', ['on', 'off'], (id) => (id === 'on' ? 'On' : 'Off'), chosen.nights ? 'on' : 'off', (id) => change({ nights: id === 'on' })),
      choice('credits', 'Starting Credits', choices.credits.map(String), (c) => Number(c).toLocaleString('en'), String(chosen.credits), (c) => change({ credits: Number(c) })),
      choice('lockdown', 'Grid Lockdown', ['on', 'off'], (id) => (id === 'on' ? 'Wins' : 'Off'), chosen.lockdown ? 'on' : 'off', (id) => change({ lockdown: id === 'on' })));
  }

  save(): void {
    storage.write(KEY, JSON.stringify(this.settings));
    this.onSettings?.();
  }

  button(text: string, run: () => void, look = ''): HTMLButtonElement {
    const b = el('button', { type: 'button', class: look }, text);
    b.onclick = run;
    return b;
  }

  /** The one button a screen leads to. */
  go(text: string, run: () => void, more = ''): HTMLButtonElement {
    const b = this.button('', run, 'go');
    b.append(el('span', {}, text), ...(more ? [el('small', {}, more)] : []), icon('go'));
    b.setAttribute('aria-label', text);
    if (more) b.setAttribute('aria-description', more);
    return b;
  }

  /** A line of a list. */
  item(text: string, run: () => void, more = ''): HTMLButtonElement {
    const b = this.button('', run, 'item');
    b.append(el('span', {}, text), ...(more ? [el('small', {}, more)] : []));
    b.setAttribute('aria-label', text);
    if (more) b.setAttribute('aria-description', more);
    return b;
  }

  back(run: () => void, text = 'Back'): HTMLButtonElement {
    const b = this.button('', run, 'back');
    b.append(icon('back'), text);
    return b;
  }

  /** A page with its title on the printed sky, and what it is about beside it. */
  spread(look: string, title: string, back: HTMLElement, ...children: Node[]): void {
    this.show(`spread ${look}`, el('div.side', {}, this.sky(), back, el('h1', {}, title)), el('div.page', {}, ...children));
  }

  show(look: string, ...children: Node[]): void {
    this.offer = undefined;
    this.saysWaiting = undefined;
    this.root.hidden = false;
    this.root.className = `menu ${look}`;
    this.root.replaceChildren(el('div.sheet', { role: 'dialog' }, ...children));
  }
}

/** The town of a map in front of the sun. */
const skyOf = (map: MapId): HTMLElement => el('div.sky', { 'aria-hidden': 'true' }, el('i'), el('img', { src: TOWN_PRINTS[map], alt: '' }));

/** A ruled line: what it is about on the left, the rest beside it. */
export const line = (what: string, ...children: Node[]): HTMLElement => el('div.line', {}, el('h2', {}, what), el('div', {}, ...children));

/** A row of buttons of which one is pressed. */
function choice<T extends string>(look: string, label: string, ids: T[], name: (id: T) => string, chosen: T, pick: (id: T) => void): HTMLElement {
  const row = el(`div.choice.${look}`, { role: 'radiogroup', 'aria-label': label }, el('span', {}, label));
  for (const id of ids) {
    const b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(id === chosen) }, name(id));
    b.onclick = () => {
      for (const other of row.querySelectorAll('button')) other.setAttribute('aria-checked', String(other === b));
      pick(id);
    };
    row.append(b);
  }
  return row;
}
