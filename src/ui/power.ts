// The instrument at the top: supply by source and demand on one scale, and the frequency of the grid.
import { rules } from '../data/index.ts';
import { windPermille } from '../sim/surroundings.ts';
import type { PlayerView } from '../sim/view.ts';
import { el, setText } from './dom.ts';
import { megawatts, saleRate } from './words.ts';

/** The dial shows this much below and above 50 Hz, in mHz. */
const DIAL_SPAN = 2500;
const DIAL_DEGREES = 80;
const DIAL = `<svg viewBox="0 0 84 44" aria-hidden="true"><g fill="none" stroke-width="7"><path class="low" d="M6 42a36 36 0 0 1 20-32"/><path class="steady" d="M29 8.5a36 36 0 0 1 26 0"/><path class="high" d="M58 10a36 36 0 0 1 20 32"/></g><line x1="42" y1="42" x2="42" y2="13"/></svg>`;

const parts = (): Record<'sun' | 'wind' | 'own' | 'gas' | 'store', HTMLElement> => ({ sun: el('u.sun', {}, 'Solar'), wind: el('u.wind', {}, 'Wind'), own: el('u.own', {}, 'HQ'), gas: el('u.gas', {}, 'Gas'), store: el('u.store', {}, 'Stored') });

export class PowerPanel {
  readonly root: HTMLElement;
  private readonly balance = el('b');
  private readonly sums = el('span');
  private readonly sources = parts();
  private readonly planned = el('u.planned');
  private readonly need = el('i.need');
  private readonly needThen = el('i.need-then');
  private readonly scale: HTMLElement;
  private readonly sun = el('span');
  private readonly stored = el('span');
  private readonly sold = el('span');
  private readonly dark = el('span.bad');
  private readonly frequency = el('b');
  private readonly needle: SVGLineElement;

  constructor() {
    const dial = el('div.dial', { title: 'Steady at 50 Hz. It falls when buildings want more power than there is. Below 49.0 buildings are switched off, below 47.5 the grid goes dark' });
    dial.innerHTML = DIAL;
    dial.append(this.frequency);
    this.needle = dial.querySelector('line')!;
    const { sun, wind, own, gas, store } = this.sources;
    this.scale = el('div.scale', { title: 'Supply by source. The line shows what your buildings want' }, sun, wind, own, gas, store, this.planned, this.needThen, this.need);
    this.root = el('section.power.panel', { 'aria-label': 'Power' },
      el('div', {}, el('div.balance', {}, this.balance, this.sums), this.scale, el('div.sky', {}, this.sun, this.stored, this.sold, this.dark)), dial);
  }

  /** `plan`: a building the player is looking at or placing. The scale shows what it would change. */
  update(view: PlayerView, plan: string | undefined): void {
    const { islands } = view.grid;
    // The largest part that is still running speaks for the grid.
    const main = [...islands].sort((a, b) => Number(a.dark) - Number(b.dark) || b.members.length - a.members.length)[0];
    const members = new Set(main?.members);
    const own = view.buildings.filter((b) => b.owner === view.player && members.has(b.id));
    const output = (field: 'solarKw' | 'windKw' | 'steadyKw' | 'fuelKw') => own.reduce((sum, b) => sum + (rules.buildings[b.type]![field] ? b.outputKw : 0), 0);
    const amounts = { sun: output('solarKw'), wind: output('windKw'), own: output('steadyKw'), gas: output('fuelKw'), store: main?.storeKw ?? 0 };
    const made = main?.supplyKw ?? 0;
    const wanted = main?.wantedKw ?? 0;
    const change = effectOf(plan, view);
    const most = Math.max(made + amounts.store, made + change.supply, wanted + change.load, 60_000) * 1.06;
    const width = this.scale.clientWidth;
    const put = (node: HTMLElement, from: number, kw: number) => {
      node.style.left = `${(from / most) * 100}%`;
      node.style.width = `${(kw / most) * 100}%`;
    };
    let at = 0;
    for (const key of ['sun', 'wind', 'own', 'gas', 'store'] as const) {
      const node = this.sources[key];
      put(node, at, amounts[key]);
      node.classList.toggle('narrow', (amounts[key] / most) * width < node.textContent!.length * 8 + 6);
      at += amounts[key];
    }
    put(this.planned, at, change.supply);
    put(this.need, wanted, 0);
    put(this.needThen, wanted, change.load);
    this.needThen.hidden = change.load === 0;

    const missing = islands.reduce((sum, i) => sum + i.wantedKw - i.usedKw, 0);
    // The grid starts with the first tick. An online match counts down before that.
    const started = view.tick > 0;
    setText(this.balance, !started ? 'Power' : missing > 0 ? `${megawatts(missing)} MW missing` : amounts.store > 500 ? `${megawatts(amounts.store)} MW from storage` : `${megawatts(made - wanted)} MW to spare`);
    setText(this.sums, started ? `${megawatts(made)} MW made, ${megawatts(wanted)} needed` : '');
    this.root.classList.toggle('short', started && missing > 0);
    const milliHz = main?.milliHz ?? 0;
    setText(this.frequency, !started ? '–' : !main || main.dark ? 'Blackout' : `${(milliHz / 1000).toFixed(2)} Hz`);
    this.frequency.classList.toggle('bad', started && milliHz < 49_500);
    const swing = started ? Math.max(-1, Math.min(1, (milliHz - 50_000) / DIAL_SPAN)) : 0;
    this.needle.style.transform = `rotate(${swing * DIAL_DEGREES}deg)`;

    const { sunPermille, phase, ticksLeft } = view.weather;
    const turns = own.some((b) => rules.buildings[b.type]!.windKw);
    const sun = `Sun ${Math.round(sunPermille / 10)}%${turns ? `, wind ${Math.round(windPermille(rules.match, sunPermille) / 10)}%` : ''}`;
    setText(this.sun, phase === 'warning' ? `${sun}, clouds in ${Math.ceil(ticksLeft / rules.match.ticksPerSecond)} s` : sun);
    this.sun.classList.toggle('warn', phase !== 'clear');
    const stores = own.filter((b) => rules.buildings[b.type]!.store);
    const charge = stores.reduce((sum, b) => sum + b.chargeKwTicks, 0);
    const room = stores.reduce((sum, b) => sum + rules.buildings[b.type]!.store!.capacityKwTicks, 0);
    setText(this.stored, room ? `Stored ${Math.round((charge / room) * 100)}%` : '');
    const sold = islands.reduce((sum, i) => sum + i.soldKw, 0);
    setText(this.sold, sold > 0 ? `Selling ${megawatts(sold)} MW, +${saleRate(sold, view.priceMilli)} a minute` : '');
    const dark = islands.filter((i) => i.dark).length;
    setText(this.dark, dark ? `${dark} ${dark === 1 ? 'part' : 'parts'} dark` : '');
  }
}

/** What one more building of this type would add to supply and demand, in kW. */
export function effectOf(type: string | undefined, view: PlayerView): { supply: number; load: number } {
  const kind = type === undefined ? undefined : rules.buildings[type];
  if (!kind) return { supply: 0, load: 0 };
  const { sunPermille } = view.weather;
  const weather = (kind.solarKw ?? 0) * sunPermille + (kind.windKw ?? 0) * windPermille(rules.match, sunPermille);
  return { supply: Math.floor(weather / 1000) + (kind.fuelKw ?? 0), load: kind.load?.kw ?? 0 };
}
