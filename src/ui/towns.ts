// The maps on the start screen: each one is the print of its town. A swipe, a drag with the mouse or the arrows change to the next one.
import { maps, type MapId } from '../data/index.ts';
import { el, setText } from './dom.ts';
import { icon } from './icons.ts';
import netherlands from './prints/netherlands.webp';
import italy from './prints/town.webp';

/** Line prints of the real towns, made by tools/prints. */
export const TOWN_PRINTS: Record<MapId, string> = { italy, netherlands };
export const MAP_IDS = Object.keys(maps) as MapId[];
export const PLACES: Record<MapId, { name: string; about: string; land: string }> = {
  italy: { name: 'Italy', about: 'The southern hills', land: 'valley' },
  netherlands: { name: 'The Netherlands', about: 'The polder', land: 'polder' },
};

/** Share of the width after which a slow drag changes the map, and the speed (pixels in a ms) at which a short flick does. */
const FAR_ENOUGH = 0.22;
const FLICK = 0.35;
/** A swipe on a touchpad comes as many small steps. This many pixels count, and then it rests for so many ms. */
const WHEEL = 40;
const WHEEL_REST_MS = 600;

export class TownPicker {
  /** The sky with the sun, which stands still while the towns pass in front of it. */
  readonly sky: HTMLElement;
  /** The name of the map, between two arrows. */
  readonly bar: HTMLElement;
  private readonly strip: HTMLElement;
  private readonly name = el('strong');
  private readonly about = el('small');
  private readonly arrows: [HTMLButtonElement, HTMLButtonElement];
  private at: number;
  private readonly pick: (map: MapId) => void;
  private drag: { id: number; x: number; last: number; time: number; speed: number } | undefined;
  private rolled = 0;
  private rolledAt = 0;

  constructor(chosen: MapId, pick: (map: MapId) => void) {
    this.pick = pick;
    this.at = MAP_IDS.indexOf(chosen);
    this.strip = el('div.towns', {}, ...MAP_IDS.map((id, i) => {
      const town = el('div.town', {}, el('img', { src: TOWN_PRINTS[id], alt: '', draggable: 'false' }));
      town.style.setProperty('--i', String(i));
      return town;
    }));
    this.sky = el('div.sky.swipes', { 'aria-hidden': 'true' }, el('i'), this.strip);
    const arrow = (step: number, label: string) => {
      const b = el('button', { type: 'button', 'aria-label': label, class: step < 0 ? 'before' : '' }, icon('go'));
      b.onclick = () => this.go(this.at + step);
      return b;
    };
    this.arrows = [arrow(-1, 'Map before'), arrow(1, 'Next map')];
    this.bar = el('div.place', { role: 'group', 'aria-label': 'Map' }, this.arrows[0], el('p', { role: 'status' }, this.name, this.about), this.arrows[1]);
    this.sky.onpointerdown = (e) => this.grab(e);
    this.sky.onpointermove = (e) => this.move(e);
    this.sky.onpointerup = (e) => this.release(e);
    this.sky.onpointercancel = (e) => this.release(e, true);
    this.sky.addEventListener('wheel', (e) => this.roll(e), { passive: false });
    const keys = (e: KeyboardEvent) => {
      // The page was left.
      if (!this.sky.isConnected) return window.removeEventListener('keydown', keys);
      if (e.key === 'ArrowLeft') this.go(this.at - 1);
      if (e.key === 'ArrowRight') this.go(this.at + 1);
    };
    window.addEventListener('keydown', keys);
    this.show();
  }

  private go(to: number): void {
    const at = Math.max(0, Math.min(MAP_IDS.length - 1, to));
    const changed = at !== this.at;
    this.at = at;
    this.show();
    if (changed) this.pick(MAP_IDS[at]!);
  }

  private show(): void {
    const { name, about } = PLACES[MAP_IDS[this.at]!];
    this.strip.style.setProperty('--at', String(this.at));
    setText(this.name, name);
    setText(this.about, about);
    this.arrows[0].disabled = this.at === 0;
    this.arrows[1].disabled = this.at === MAP_IDS.length - 1;
  }

  private grab(e: PointerEvent): void {
    if (this.drag || e.button !== 0) return;
    this.drag = { id: e.pointerId, x: e.clientX, last: e.clientX, time: e.timeStamp, speed: 0 };
    this.sky.setPointerCapture(e.pointerId);
    this.strip.classList.add('held');
  }

  /** How many towns further the finger has pulled. Past the last one it gives way only a little. */
  private pulled(x: number): number {
    const share = (this.drag!.x - x) / this.sky.clientWidth;
    const to = this.at + share;
    return to < 0 || to > MAP_IDS.length - 1 ? share * 0.25 : share;
  }

  private move(e: PointerEvent): void {
    const { drag } = this;
    if (drag?.id !== e.pointerId) return;
    const time = Math.max(1, e.timeStamp - drag.time);
    drag.speed += ((drag.last - e.clientX) / time - drag.speed) * Math.min(1, time / 40);
    [drag.last, drag.time] = [e.clientX, e.timeStamp];
    this.strip.style.setProperty('--at', String(this.at + this.pulled(e.clientX)));
  }

  private release(e: PointerEvent, cancelled = false): void {
    const { drag } = this;
    if (drag?.id !== e.pointerId) return;
    const share = cancelled ? 0 : this.pulled(drag.last);
    // A finger that rested before it was lifted did not flick.
    const speed = e.timeStamp - drag.time > 80 ? 0 : drag.speed;
    this.drag = undefined;
    this.strip.classList.remove('held');
    const flicked = Math.abs(speed) > FLICK && speed * share > 0;
    this.go(this.at + (flicked || Math.abs(share) > FAR_ENOUGH ? Math.sign(share) : 0));
  }

  private roll(e: WheelEvent): void {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    // Otherwise the browser would go back a page.
    e.preventDefault();
    if (e.timeStamp - this.rolledAt < WHEEL_REST_MS) return;
    this.rolled += e.deltaX;
    if (Math.abs(this.rolled) < WHEEL) return;
    this.go(this.at + Math.sign(this.rolled));
    this.rolled = 0;
    this.rolledAt = e.timeStamp;
  }
}
