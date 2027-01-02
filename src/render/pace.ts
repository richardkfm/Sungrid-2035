// Decides how many pixels are drawn: fewer when frames take too long, as long as that helps, and more again when there is room.

/** A cut has to save at least this part of what it would save if the pixels were all of the work. */
const WORTH_IT = 0.4;
/** Frames that take longer than this are too slow, in ms: fewer than about 53 a second. */
const TOO_SLOW = 19;
/** After so many seconds of slow frames, try fewer pixels again although they did not help. Twice as long after every time in vain. */
const AGAIN_SECONDS = 20;
/** Frames this much slower than when cutting was given up are a new situation, such as a large fight. */
const WORSE = 1.3;

export class Pace {
  ratio: number;
  average = 16;
  /** Even the fewest pixels are too slow, or pixels are not what takes the time: do without shadows for a while. */
  struggling = false;
  private most: number;
  private least: number;
  private ceiling: number;
  private since = 0;
  private readonly times: number[] = [];
  private calm = 0;
  private slow = 0;
  /** The last cut: how many pixels there were before it, and how long a frame took. */
  private cut: { ratio: number; mean: number } | undefined;
  /** Fewer pixels did not help at this frame time, so the picture stays sharp. */
  private useless = Infinity;
  /** Seconds of slow frames since then, and how many it takes to try again. */
  private waited = 0;
  private patience = AGAIN_SECONDS;
  private gapBefore = false;
  /** Frames come at a fixed slower beat, for example in a battery saver. Fewer pixels would not help. */
  private capped = false;

  constructor(most: number) {
    this.most = this.ceiling = this.ratio = most;
    this.least = 0.6 * Math.min(1, most);
  }

  /** The window moved to another screen, or the page was zoomed. Keeps the share of pixels that was found to be right. */
  limit(most: number): void {
    if (most === this.most) return;
    const change = most / this.most;
    this.most = most;
    this.least = 0.6 * Math.min(1, most);
    this.ratio = Math.max(this.least, Math.min(most, this.ratio * change));
    this.ceiling *= change;
    this.cut = undefined;
  }

  note(frameMs: number): void {
    if (!(frameMs > 0)) return;
    // A single long gap is a hidden tab or a hiccup. Several in a row are a computer that is far too slow.
    const gap = frameMs > 400;
    const alone = gap && !this.gapBefore;
    this.gapBefore = gap;
    if (alone) return;
    frameMs = Math.min(frameMs, 1000);
    this.average += (frameMs - this.average) * 0.05;
    this.since += frameMs;
    this.times.push(frameMs);
    // Forty frames for a fair average, or four seconds when they are very slow.
    if (this.since < 1000 || (this.times.length < 40 && this.since < 4000)) return;
    // The slowest tenth does not count: a model that shows up for the first time stops the picture for a moment,
    // and that is no reason to blur it for the next minute.
    const kept = this.times.sort((a, b) => a - b).slice(0, Math.ceil(this.times.length * 0.9));
    const mean = kept.reduce((sum, t) => sum + t, 0) / kept.length;
    const seconds = this.since / 1000;
    this.times.length = this.since = 0;
    if (mean > TOO_SLOW && !(this.capped && mean < 35)) this.tooSlow(mean, seconds);
    else if (mean < 17.6) this.roomLeft();
    else this.cut = undefined;
  }

  private tooSlow(mean: number, seconds: number): void {
    this.calm = 0;
    const { cut } = this;
    this.cut = undefined;
    if (cut && Math.abs(mean - 33.3) < 1 && Math.abs(cut.mean - 33.3) < 1) {
      this.capped = true;
      this.ratio = this.most;
      return;
    }
    if (cut && cut.mean - mean < cut.mean * (1 - (this.ratio / cut.ratio) ** 2) * WORTH_IT) {
      this.ratio = cut.ratio;
      if (this.waited > 0) this.patience *= 2;
      this.useless = Math.max(mean, cut.mean);
      this.waited = 0;
      return;
    }
    if (cut) this.patience = AGAIN_SECONDS;
    if (mean > this.useless * WORSE) this.useless = Infinity;
    // It may have looked useless only because something else held up the frames just then.
    else if (this.useless !== Infinity && (this.waited += seconds) >= this.patience) this.useless = Infinity;
    if (this.ratio > this.least && this.useless === Infinity) {
      this.cut = { ratio: this.ratio, mean };
      this.ceiling = this.ratio;
      this.ratio = Math.max(this.least, this.ratio * Math.max(0.75, Math.sqrt(18 / mean)));
    } else if (mean > 30 && ++this.slow >= 3) this.struggling = true;
  }

  private roomLeft(): void {
    this.cut = undefined;
    this.useless = Infinity;
    this.slow = 0;
    this.capped = false;
    if (++this.calm <= 8 || (this.ratio >= this.most && !this.struggling)) return;
    // Stay below the last size that was too slow for a long while.
    const next = Math.min(this.most, this.ratio * 1.12);
    if (next >= this.ceiling && this.calm <= 45) return;
    if (this.struggling) this.struggling = false;
    else this.ratio = next;
    this.calm = 0;
    this.ceiling = this.most * 1.01;
  }
}
