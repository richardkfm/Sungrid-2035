// The print of the town at the start of a match. It lies exactly over the real town and fades, so that everybody sees where the menu picture comes from.
import { townFrame } from '../render/camera.ts';
import { el } from './dom.ts';
import town from './prints/town.webp';

export class Opening {
  private readonly picture = el('img', { src: town, alt: '' });
  /** Carries the print and the sun behind it. */
  private readonly sheet = el('div', {}, el('i'), this.picture);
  readonly root = el('div.print', { hidden: '', 'aria-hidden': 'true' }, this.sheet);
  /** Any click, key or touch skips the flight, but nobody would know without a button. */
  readonly skip = el('button.skip', { type: 'button' }, 'Skip');
  private sized = '';

  constructor() {
    // Ready before the first match, or the print would appear late.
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
    const frame = townFrame(width, height);
    for (const key of ['left', 'top', 'width', 'height'] as const) this.sheet.style[key] = `${frame[key]}px`;
  }
}
