// The print of the town at the start of a match. It lies exactly over the real town and fades, so that everybody sees where the menu picture comes from.
import type { MapId } from '../data/index.ts';
import { townFrame, TOWNS } from '../render/camera.ts';
import { el } from './dom.ts';
import { TOWN_PRINTS } from './towns.ts';

export class Opening {
  private readonly picture = el('img', { alt: '' });
  /** Carries the print and the sun behind it. */
  private readonly sheet = el('div', {}, el('i'), this.picture);
  readonly root = el('div.print', { hidden: '', 'aria-hidden': 'true' }, this.sheet);
  private sized = '';
  private map: MapId = 'italy';

  /** Called before the match, or the print would appear late. */
  useMap(map: MapId): void {
    this.map = map;
    this.sized = '';
    this.picture.src = TOWN_PRINTS[map];
    void this.picture.decode().catch(() => undefined);
  }

  /** `strength`: 1 hides the real town, 0 shows only that. The size is that of the picture. */
  show(strength: number, width: number, height: number): void {
    this.root.hidden = strength === 0;
    if (strength === 0) return;
    this.root.style.opacity = strength.toFixed(3);
    const size = `${width},${height}`;
    if (size === this.sized) return;
    this.sized = size;
    const frame = townFrame(TOWNS[this.map], width, height);
    for (const key of ['left', 'top', 'width', 'height'] as const) this.sheet.style[key] = `${frame[key]}px`;
  }
}
