// Start screen, pause menu, help and the end of a match.
import { choices, levels, rules } from '../data/index.ts';
import { readOptions, sameOptions, USUAL, type MatchOptions } from '../data/options.ts';
import type { LevelId, SpeedId } from '../data/validate.ts';
import { NAME_LENGTH } from '../net/wire.ts';
import type { Quality } from '../render/scene.ts';
import type { FactionId } from '../sim/types.ts';
import type { PlayerView } from '../sim/view.ts';
import logo from './brand/logo.svg';
import { el, storage } from './dom.ts';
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
      options: readOptions(saved.options) ?? DEFAULTS.options,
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

  private settingsOpen = false;

  /** What the open menu of an online match says about the connection. */
  private saysWaiting: boolean | undefined;

  get open(): boolean {
    return !this.root.hidden;
  }

  hide(): void {
    if (this.failed) return;
    this.root.hidden = true;
  }

  showStart(): void {
    const [own, about] = [el('p.about', { role: 'status' }), el('p.about', { role: 'status' })];
    const tell = () => {
      const { faction, level, options } = this.settings;
      own.textContent = rules.factions[faction].about;
      about.textContent = `Leads the ${rules.factions[otherFaction(faction)].name}. ${levels[level].about}${sameOptions(options, USUAL) ? '' : ' You changed the match options in the settings.'}`;
    };
    tell();
    const factions = this.factionChoice(this.settings.faction, (faction) => {
      this.settings.faction = faction;
      this.save();
      tell();
    });
    const list = choice('levels', 'Opponent', Object.keys(levels) as LevelId[], (id) => levels[id].name, this.settings.level, (id) => {
      this.settings.level = id;
      this.save();
      tell();
    });
    const options = this.optionChoice(this.settings.options, (chosen) => {
      this.settings.options = chosen;
      this.save();
      tell();
    });
    const settings = el('div.more', {}, options, this.settingsRow(false), el('a', { href: './art-scene/index.html' }, 'Look at the art scene'));
    settings.hidden = !this.settingsOpen;
    const toggle = this.button('Settings', () => {
      this.settingsOpen = !this.settingsOpen;
      settings.hidden = !this.settingsOpen;
      toggle.setAttribute('aria-expanded', String(this.settingsOpen));
      // On a low screen they open below the edge.
      if (this.settingsOpen) settings.scrollIntoView({ block: 'nearest' });
    });
    toggle.setAttribute('aria-expanded', String(this.settingsOpen));
    this.show('start',
      el('div.title', {}, el('h1', {}, el('img', { src: logo, alt: 'Sungrid 2035' })), el('p.lead', {}, 'Two companies, one valley. Build the grid that powers it.')),
      el('div.begin', {},
        factions, own, list, about,
        this.button('Start match', () => this.onStart?.(this.settings.level), 'primary'),
        el('div.row', {}, this.button('Play online', () => this.onOnline?.()), this.button('How to play', () => this.showHelp(() => this.showStart())), toggle),
        settings));
  }

  /** `waiting`: the other player cannot be reached right now, so nobody can give up. */
  showPause(online = false, waiting = false): void {
    this.show('pause',
      el('h1', {}, online ? 'Menu' : 'Paused'),
      ...(online ? [el('p.lead', {}, waiting ? 'The match is waiting for the other player.' : 'The match goes on while this is open.')] : []),
      el('div.column', {},
        this.button('Continue', () => this.onResume?.(), 'primary'),
        this.button('How to play', () => this.showHelp(() => this.showPause(online, waiting))),
        waiting ? this.button('End the match without a result', () => this.onAbandon?.()) : this.button('Give up', () => this.onGiveUp?.()),
        this.button(online ? 'Give up and leave' : 'Leave to start screen', () => this.onQuit?.())),
      this.settingsRow(true));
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
      el('div.column', {},
        this.button('Keep waiting', () => this.onResume?.(), 'primary'),
        this.button('End the match without a result', () => this.onAbandon?.())));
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
    const line = (label: string, a: number, b: number) => el('tr', {}, el('th', { scope: 'row' }, label), el('td', {}, a.toLocaleString('en')), el('td', {}, b.toLocaleString('en')));
    this.show(won ? 'won' : 'lost',
      el('h1', {}, !result ? 'No result' : won ? 'Victory' : 'Defeat'),
      el('p.lead', {}, `${how} ${clock(view.tick)} minutes, ${against}.`),
      el('table', {}, el('tr', {}, el('td'), el('th', {}, 'You'), el('th', {}, 'Enemy')),
        line('Credits from scrap', own.earned, enemy.earned), line('Of these from wrecks', own.salvaged, enemy.salvaged), line('Credits from energy', Math.floor(own.milliSold / 1000), Math.floor(enemy.milliSold / 1000)), line('Credits from Data Centres', Math.floor(own.milliRented / 1000), Math.floor(enemy.milliRented / 1000)), line('Units lost', own.unitsLost, enemy.unitsLost), line('Buildings lost', own.lost, enemy.lost)),
      ...more,
      el('div.row', {}, this.button('Play again', again, 'primary'), this.button('Start screen', () => this.onQuit?.())));
  }

  showFailure(message: string): void {
    this.failed = true;
    this.show('lost', el('h1', {}, 'The game stopped'), el('p.lead', {}, `Something went wrong: ${message}`), this.button('Reload', () => location.reload(), 'primary'));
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
    const { hack, weather } = rules.match;
    const seconds = (ticks: number) => ticks / rules.match.ticksPerSecond;
    this.show('help',
      el('h1', {}, 'How to play'),
      el('div.help', {},
        el('div', {},
          el('h2', {}, 'Winning'),
          el('p', {}, `Win with a Grid Lockdown: charge as much as six full Battery Halls hold, and keep it for ${LOCKDOWN_SECONDS} seconds. With more halls you get there sooner. The enemy sees it coming from half charge on, so protect them with Gun Turrets. The match options in the settings can turn it off. A side also loses when all its buildings that make units are gone: Headquarters, Barracks, Vehicle Works, Drone Pads and Swarm Hangars.`),
          el('h2', {}, 'The grid'),
          el('p', {}, 'Every building joins the grid through underground cables, best through a hub: the large Switchyard of the Consortium, or the small Grid Nodes of the Assembly. When demand is higher than supply the frequency falls from 50 Hz, and buildings are switched off. Lose the only hub and everything it joined goes dark, then falls apart into islands. Factories stand still without power.'),
          el('h2', {}, 'Sources'),
          el('p', {}, `Solar Fields cost nothing to run, need a lot of ground and fade under clouds. The Assembly's Wind Turbines give less, but most of it under clouds. Gas gives 40 MW in any weather, but needs an outpost on an oil seep outside the base and ${rules.match.fuelCreditsPerMinute} Credits of fuel a minute.`),
          el('h2', {}, 'Bank or sell'),
          el('p', {}, `Surplus power charges your batteries, for the clouds or for a Grid Lockdown. With a Grid Link you can sell it instead, up to ${rules.buildings.gridLink!.exportKw! / 1000} MW. A MW brings ${rules.match.market.clearCredits} Credits a minute in the sun and ${rules.match.market.cloudCredits} under clouds, and less when you and the enemy sell a lot. The Grid Link goes on a connection point outside the base. What is already stored cannot be sold.`),
          el('h2', {}, 'Data Centre'),
          el('p', {}, `It comes after the Vehicle Works, earns ${rules.buildings.dataCentre!.earnsPerMinute} Credits a minute and steers the advanced units: the Rail Tank and the Swarm of the Consortium, which needs a Swarm Hangar, and the Swarm Truck of the Assembly. Without its power none can be built, and those you have shoot half as often. Swarms are stopped by Lasers, turrets and Jammers. Infantry beats a Rail Tank up close.`),
          el('p', {}, `It runs one of two programmes, chosen in its panel. Command allows a cyber attack for ${hack.credits} Credits after ${seconds(hack.chargeTicks)} seconds: pick an enemy building you have seen, and it is off for ${seconds(hack.ticks)} seconds, or ${seconds(hack.guardedTicks)} when the enemy has a running Data Centre. Forecast shows clouds ${seconds(weather.earlyWarningTicks)} seconds ahead instead of ${seconds(weather.warningTicks)}.`),
          el('h2', {}, 'Credits'),
          el('p', {}, `Haulers collect scrap by themselves. Wrecks of vehicles and buildings are worth ${rules.match.unitWreckPermille / 10}% and ${rules.match.buildingWreckPermille / 10}% of the price, and Haulers can fetch that too. Select a pile to see what is left in it. When the scrap near your base runs out, a second Salvage Yard further out keeps the money coming.`)),
        el('dl', {}, ...keys.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]))),
      this.button('Back', back, 'primary'));
  }

  private settingsRow(inMatch: boolean): HTMLElement {
    const { settings } = this;
    const quality = el('select', { id: 'quality' }, ...[['low', 'Low'], ['medium', 'Medium'], ['high', 'High']].map(([v, t]) => el('option', { value: v! }, t!)));
    quality.value = settings.quality;
    quality.disabled = inMatch;
    quality.title = inMatch ? 'Can be changed on the start screen' : 'Medium suits integrated graphics. High needs a graphics card';
    quality.onchange = () => {
      settings.quality = quality.value as Quality;
      this.save();
      location.reload();
    };
    const panels = el('select', { id: 'panels' }, el('option', { value: 'sidebar' }, 'Sidebar'), el('option', { value: 'corners' }, 'In the corners'));
    panels.value = settings.panels;
    panels.onchange = () => {
      settings.panels = panels.value as Settings['panels'];
      this.save();
    };
    const loudness = ([['volume', 'Sound'], ['voices', 'Voices'], ['music', 'Music']] as const).map(([id, name]) => {
      const slider = el('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(settings[id]), id });
      slider.oninput = () => {
        settings[id] = Number(slider.value);
        this.save();
      };
      return el('label', { for: id }, name, slider);
    });
    const edge = el('input', { type: 'checkbox', id: 'edge' });
    edge.checked = settings.edgeScroll;
    edge.onchange = () => {
      settings.edgeScroll = edge.checked;
      this.save();
    };
    const stats = el('input', { type: 'checkbox', id: 'stats' });
    stats.checked = settings.showStats;
    stats.onchange = () => {
      settings.showStats = stats.checked;
      this.save();
    };
    const guide = el('input', { type: 'checkbox', id: 'guide' });
    guide.checked = settings.guide;
    guide.onchange = () => {
      settings.guide = guide.checked;
      this.save();
    };
    return el('div.settings', {},
      el('label', { for: 'quality' }, 'Picture', quality), el('label.panels', { for: 'panels' }, 'Panels', panels), el('div.loudness', {}, ...loudness), el('label', { for: 'guide' }, guide, 'Show guide'), el('label', { for: 'edge' }, edge, 'Scroll at the screen edge'), el('label', { for: 'stats' }, stats, 'Show frame rate'));
  }

  factionChoice(chosen: FactionId, pick: (faction: FactionId) => void): HTMLElement {
    return choice('factions', 'You lead', Object.keys(rules.factions) as FactionId[], (id) => rules.factions[id].name, chosen, pick);
  }

  /** Speed, Credits and Grid Lockdown, side by side. */
  optionChoice(chosen: MatchOptions, pick: (options: MatchOptions) => void): HTMLElement {
    let now = chosen;
    const row = el('div.options', { role: 'group', 'aria-label': 'Match options' });
    const add = (id: string, label: string, list: [value: string, text: string][], value: string, change: (value: string) => Partial<MatchOptions>) => {
      const select = el('select', { id }, ...list.map(([v, t]) => el('option', { value: v }, t)));
      select.value = value;
      select.onchange = () => pick((now = { ...now, ...change(select.value) }));
      row.append(el('label', { for: id }, label, select));
    };
    add('speed', 'Game speed', Object.entries(choices.speeds).map(([id, { name }]) => [id, name]), chosen.speed, (v) => ({ speed: v as SpeedId }));
    add('credits', 'Starting Credits', choices.credits.map((c) => [String(c), c.toLocaleString('en')]), String(chosen.credits), (v) => ({ credits: Number(v) }));
    add('lockdown', 'Grid Lockdown', [['on', 'Wins'], ['off', 'Off']], chosen.lockdown ? 'on' : 'off', (v) => ({ lockdown: v === 'on' }));
    return row;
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

  show(look: string, ...children: Node[]): void {
    this.saysWaiting = undefined;
    this.root.hidden = false;
    this.root.className = `menu ${look}`;
    this.root.replaceChildren(el('div.sheet', { role: 'dialog' }, ...children));
  }
}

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
