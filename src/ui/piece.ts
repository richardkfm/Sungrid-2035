// "Signal from the Ground", the recording that plays on the start screen. It comes from tools/music/compose.py.
// It is streamed, not unpacked as a whole: five minutes of sound would take over 100 MB.

/** Brings the recording to the level of the live music in a match. */
const LEVEL = 0.75;
/** So many seconds it takes to come and to go. */
const FADE_SECONDS = 0.8;
/** After this time it has faded out and stops loading. */
const GONE_MS = 4000;

export class Piece {
  private readonly context: AudioContext;
  private readonly loud: GainNode;
  private readonly player = new Audio();
  private wanted = false;
  private leaving: ReturnType<typeof setTimeout> | undefined;
  /** When it was asked to play without being heard yet. */
  private since = 0;

  constructor(context: AudioContext, out: AudioNode, url: string) {
    this.context = context;
    this.loud = context.createGain();
    this.loud.gain.value = 0;
    this.loud.connect(out);
    this.player.loop = true;
    this.player.preload = 'none';
    this.player.src = url;
    context.createMediaElementSource(this.player).connect(this.loud);
  }

  /** It can be heard, or is on its way out. */
  get running(): boolean {
    return !this.player.paused && this.player.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA;
  }

  /** For how many seconds it should have been playing and is not, because it is loading, missing or not allowed. */
  get missing(): number {
    return this.wanted && !this.running ? (performance.now() - this.since) / 1000 : 0;
  }

  /** From the first notes on, unless it is playing already. Browsers may refuse until the player has clicked, so ask again at each click. */
  play(): void {
    if (!this.wanted) {
      this.wanted = true;
      this.since = performance.now();
      clearTimeout(this.leaving);
      this.loud.gain.setTargetAtTime(LEVEL, this.context.currentTime, FADE_SECONDS / 3);
    }
    if (this.player.paused) this.player.play().catch(() => undefined);
  }

  /** `rewind`: the next time it begins anew. */
  stop(rewind: boolean): void {
    if (!this.wanted) return;
    this.wanted = false;
    this.loud.gain.setTargetAtTime(0, this.context.currentTime, FADE_SECONDS);
    clearTimeout(this.leaving);
    this.leaving = setTimeout(() => {
      this.player.pause();
      if (rewind) this.player.currentTime = 0;
    }, GONE_MS);
  }
}
