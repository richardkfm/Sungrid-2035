// Fingers on the picture: tells a tap from a drag, a pinch and a long press. What they mean is decided in controls.ts.
export interface Gestures {
  /** Whether the game takes touches right now. */
  ready(): boolean;
  /** A finger came down. True when it takes hold of something instead of moving the map. */
  hold(x: number, y: number): boolean;
  tap(x: number, y: number): void;
  /** From one place to the next. `held`: with what `hold` took. */
  drag(fromX: number, fromY: number, x: number, y: number, held: boolean): void;
  pinch(factor: number): void;
  /** A frame drawn after a long press. `done` when the finger is lifted, `undefined` when the frame is given up. */
  frame(corners: [number, number, number, number] | undefined, done: boolean): void;
}

/** A finger never stays quite still. */
const STILL_PIXELS = 10;
const LONG_PRESS_MS = 380;

interface Point {
  x: number;
  y: number;
}

export class Touch {
  private readonly fingers = new Map<number, Point>();
  private readonly gestures: Gestures;
  private start = { x: 0, y: 0, at: 0 };
  /** The frame of a long press is there, but the finger has not moved since. */
  private fresh = false;
  private state: 'idle' | 'pressed' | 'drag' | 'held' | 'pinch' | 'frame' = 'idle';
  private takes = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(target: HTMLElement, gestures: Gestures) {
    this.gestures = gestures;
    target.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || !gestures.ready()) return;
      target.setPointerCapture(e.pointerId);
      this.down(e);
    });
    target.addEventListener('pointermove', (e) => this.fingers.has(e.pointerId) && this.move(e));
    target.addEventListener('pointerup', (e) => this.fingers.has(e.pointerId) && this.up(e, true));
    target.addEventListener('pointercancel', (e) => this.fingers.has(e.pointerId) && this.up(e, false));
  }

  private down(e: PointerEvent): void {
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    clearTimeout(this.timer);
    if (this.fingers.size > 1) {
      if (this.state === 'frame') this.gestures.frame(undefined, true);
      this.state = 'pinch';
      return;
    }
    this.start = { x: e.clientX, y: e.clientY, at: e.timeStamp };
    this.state = 'pressed';
    this.takes = this.gestures.hold(e.clientX, e.clientY);
    if (this.takes) return;
    this.timer = setTimeout(() => {
      this.state = 'frame';
      this.fresh = true;
      const { x, y } = this.start;
      this.gestures.frame([x - 20, y - 20, x + 20, y + 20], false);
    }, LONG_PRESS_MS);
  }

  private move(e: PointerEvent): void {
    const was = this.fingers.get(e.pointerId)!;
    const now = { x: e.clientX, y: e.clientY };
    if (this.state === 'frame' && this.fresh) {
      // On a slow device the timer can come before news of a finger that has long been moving. The time of the event tells.
      if (e.timeStamp - this.start.at < LONG_PRESS_MS) {
        this.gestures.frame(undefined, true);
        this.state = 'pressed';
      } else this.fresh = false;
    }
    if (this.state === 'pressed') {
      if (Math.hypot(now.x - this.start.x, now.y - this.start.y) < STILL_PIXELS) return;
      clearTimeout(this.timer);
      this.state = this.takes ? 'held' : 'drag';
    }
    const [middle, gap] = this.spread();
    this.fingers.set(e.pointerId, now);
    if (this.state === 'frame') this.gestures.frame([this.start.x, this.start.y, now.x, now.y], false);
    else if (this.state === 'drag' || this.state === 'held') this.gestures.drag(was.x, was.y, now.x, now.y, this.state === 'held');
    else if (this.state === 'pinch' && this.fingers.size > 1) {
      const [newMiddle, newGap] = this.spread();
      this.gestures.drag(middle.x, middle.y, newMiddle.x, newMiddle.y, false);
      this.gestures.pinch(Math.max(20, gap) / Math.max(20, newGap));
    }
  }

  private up(e: PointerEvent, meant: boolean): void {
    clearTimeout(this.timer);
    this.fingers.delete(e.pointerId);
    const { state, start } = this;
    // The finger that is left after a pinch does nothing until it is lifted too.
    if (this.fingers.size > 0) return;
    this.state = 'idle';
    const late = state === 'frame' && this.fresh && e.timeStamp - start.at < LONG_PRESS_MS;
    if (late) this.gestures.frame(undefined, true);
    if ((state === 'pressed' || late) && meant) this.gestures.tap(e.clientX, e.clientY);
    if (state !== 'frame' || late) return;
    const drawn = meant && Math.hypot(e.clientX - start.x, e.clientY - start.y) > STILL_PIXELS;
    this.gestures.frame(drawn ? [start.x, start.y, e.clientX, e.clientY] : undefined, true);
  }

  /** Middle and distance of the first two fingers. */
  private spread(): [Point, number] {
    const [a, b] = [...this.fingers.values()];
    if (!a || !b) return [a ?? this.start, 1];
    return [{ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, Math.hypot(a.x - b.x, a.y - b.y)];
  }
}
