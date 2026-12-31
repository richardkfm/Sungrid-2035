// The music, played live from noise and tones. It never repeats exactly and follows the match: a slow, dark piece in the menus
// and while a base is small (night.ts), then steady techno, with drums and bass as the base grows and everything at once in a fight.
// Both share one clock and one root note, so that one can turn into the other. The root note is 50 Hz, like the grid.
// When the frequency falls, the music sinks with it.
import { buffer, drumHits, guitarNotes, hallSound, pianoNotes, ROOT_HZ, type Hit, type Tone } from './instruments.ts';
import { ANSWER_STEPS, NIGHTS, PHRASE_BARS, phrase, pulseLevel, reachOf, type Note } from './night.ts';

/** What the music follows. All from what the player can see. */
export interface Mood {
  /** How far the base has come, 0 to 1. */
  growth: number;
  /** How hard the fighting is, 0 to 1. */
  heat: number;
  /** Frequency of the player's grid. */
  milliHz: number;
  /** On the start screen and in the pause menu only the slow piece plays. */
  calm: boolean;
}

const BEATS_PER_MINUTE = 124;
export const STEP_SECONDS = 60 / BEATS_PER_MINUTE / 4;
const STEPS = 16;
/** Every second step comes a little late, so that it rolls instead of marching. */
const SWING = 0.14;
/** Bars one piece lasts before the next one takes over, about two minutes. */
export const PIECE_BARS = 64;
/** The drums rest for the last bars of a piece, unless there is a fight. */
const REST_BARS = 8;

/** Semitones above the root note. `root` is for the bass, `notes` for pads and echoes, `high` for the piano. */
export interface Chord { root: number; notes: number[]; high?: number[] }
interface Piece {
  /** Each lasts four bars. */
  chords: Chord[];
  /** One sign per step, two bars. x: played, o: quiet, .: rest. */
  kick: string;
  /** Two bars. 0: root, 8: an octave up, 5: a fifth up, .: rest. */
  bass: string;
  /** Lengths of the echo notes in steps. They do not add up to a bar, so the pattern keeps moving against the drums. */
  echo: number[];
  clap: string;
  wood: string;
}

const PIECES: Piece[] = [
  {
    chords: [{ root: 0, notes: [24, 31, 34, 38] }, { root: -4, notes: [24, 27, 31, 34] }, { root: 5, notes: [24, 29, 32, 39] }, { root: 3, notes: [22, 27, 31, 38] }],
    kick: 'x.....x...x.....x.....x..x....o.', bass: '0..0..8...0..0..0..0..8..0..5...', echo: [3, 3, 4, 3, 3, 2],
    clap: '....x.......x.......x.......x..o', wood: '..o....x..o.......o....x.o....o.',
  },
  {
    chords: [{ root: 0, notes: [26, 31, 34, 36] }, { root: 0, notes: [24, 31, 34, 39] }, { root: 1, notes: [25, 29, 32, 36] }, { root: -2, notes: [22, 29, 32, 36] }],
    kick: 'x..x..x...x...x.x..x..x.....x.o.', bass: '..0...0...0...0...0...0...0.0.8.', echo: [3, 2, 3, 3, 2],
    clap: '....x.......x.......x..o....x...', wood: 'o..x..o...x...o.o..x..o..x....o.',
  },
  {
    chords: [{ root: -4, notes: [24, 27, 31, 38] }, { root: -2, notes: [22, 26, 29, 36] }, { root: 0, notes: [24, 26, 31, 34] }, { root: 7, notes: [26, 29, 34, 36] }],
    kick: 'x...x...x...x..ox...x...x..x..x.', bass: '0.0..0.0..0.0..80.0..0.0..0.5.8.', echo: [5, 3, 5, 3],
    clap: '....x.......x.......x.......x.o.', wood: '...o..x....o..x....o..x..o.o..x.',
  },
  {
    chords: [{ root: 0, notes: [24, 27, 34, 38] }, { root: 3, notes: [27, 31, 34, 38] }, { root: -2, notes: [22, 29, 31, 38] }, { root: 5, notes: [24, 27, 32, 36] }],
    kick: 'x......x..x.....x.x....x..x...o.', bass: '0......0..8.0...0.0....0..5.3...', echo: [3, 3, 3, 3, 4],
    clap: '........x...............x.....o.', wood: '..x..o....x..o....x..o..x.o..o..',
  },
];
const FOUR = 'x...x...x...x...x...x...x...x.o.';

/** From this level on a voice plays. A level of 1 is a full base or a heavy fight. */
export const ENTERS = { shaker: 0.12, kick: 0.16, bass: 0.16, wood: 0.28, clap: 0.38, open: 0.5, choir: 0.3, four: 0.62, stab: 0.7, ride: 0.8 };

/** How loud everything is meant to play, 0 to 1. */
export function levelOf({ growth, heat, calm }: Mood): number {
  return calm ? 0 : Math.min(1, Math.max(growth, 0) * 0.72 + heat * 0.55);
}

/** What a falling frequency does: the pitch in cents, and how much of the high notes is left in Hz. */
export function sag(milliHz: number): { cents: number; open: number } {
  const hz = Math.min(50, Math.max(47, milliHz / 1000));
  // Small swings belong to a healthy grid.
  const low = Math.max(0, 49.7 - hz) / 2.7;
  return { cents: Math.max(-120, 1200 * Math.log2(hz / 50)), open: 17_000 * (420 / 17_000) ** Math.min(1, low * 1.15) };
}

const at = (pattern: string, step: number) => ({ x: 1, o: 0.4 })[pattern[step % pattern.length]!] ?? 0;

export class Music {
  readonly mood: Mood = { growth: 0, heat: 0, milliHz: 50_000, calm: true };
  private readonly context: BaseAudioContext;
  private readonly chance: () => number;
  private readonly hits: Record<Hit, AudioBuffer>;
  private readonly noise: AudioBuffer;
  /** Closes when power is short. */
  private readonly grid: BiquadFilterNode;
  /** Gives way for a moment whenever the kick plays. */
  private readonly pump: GainNode;
  private readonly drums: GainNode;
  private readonly hall: GainNode;
  private readonly echoes: GainNode;
  /** Much larger than the hall. What goes in here sounds as if it came from far above. */
  private readonly space: GainNode;
  private readonly piano: Tone[];
  private readonly guitar: Tone[];
  /** Pitch right now, in cents, and the long notes that have to follow when it changes. */
  private cents = 0;
  private readonly held = new Set<OscillatorNode>();
  private step = 0;
  private next: number;
  /** Level of the running bar. Changes only between bars. */
  private level = 0;
  private piece: Piece;
  /** The slow piece plays instead of the techno. Changes only between chords. */
  private night = true;
  private now: Chord = NIGHTS[0]![0]!;
  /** What piano and guitar play over eight bars. */
  private phrase: Note[] = [];
  /** Where the echo pattern is: steps until the next note, and which one it is. */
  private wait = 0;
  private turn = 0;

  constructor(context: BaseAudioContext, out: AudioNode, chance: () => number = Math.random) {
    this.context = context;
    this.chance = chance;
    this.hits = drumHits(context, chance);
    this.noise = buffer(context, 2, () => chance() * 2 - 1);
    this.piano = pianoNotes(context, chance);
    this.guitar = guitarNotes(context, chance);
    this.piece = PIECES[0]!;
    this.next = context.currentTime + 0.1;
    this.grid = this.filter('lowpass', 17_000, 0.4);
    this.grid.connect(out);
    this.pump = this.gain(1, this.grid);
    this.drums = this.gain(1, this.grid);

    const room = context.createConvolver();
    room.buffer = hallSound(context, chance);
    this.hall = this.gain(1, room);
    room.connect(this.gain(0.5, this.pump));

    const above = context.createConvolver();
    above.buffer = hallSound(context, chance, 4, 1.1);
    this.space = this.gain(1, above);
    above.connect(this.gain(0.45, this.pump));

    // Two echoes that throw the sound from side to side, darker each time.
    this.echoes = this.gain(1);
    const [left, right] = [context.createDelay(1), context.createDelay(1)];
    left.delayTime.value = STEP_SECONDS * 3;
    right.delayTime.value = STEP_SECONDS * 3;
    const back = this.gain(0.56);
    const dull = this.filter('lowpass', 2600, 0.3);
    const thin = this.filter('highpass', 260, 0.3);
    this.echoes.connect(left).connect(right).connect(dull).connect(thin).connect(back).connect(left);
    left.connect(this.side(-0.75, this.pump));
    right.connect(this.side(0.75, this.pump));
    right.connect(this.gain(0.35, this.hall));

    this.dust();
  }

  /** Plans everything that begins before this moment. */
  fill(until: number): void {
    // After a pause of the page, what was missed is left out.
    const late = this.context.currentTime - this.next;
    if (late > 0) {
      const missed = Math.ceil(late / STEP_SECONDS);
      this.step += missed;
      this.next += missed * STEP_SECONDS;
    }
    while (this.next < until) {
      this.play(this.step, this.next + (this.step % 2) * SWING * STEP_SECONDS);
      this.step++;
      this.next += STEP_SECONDS;
    }
  }

  private play(step: number, time: number): void {
    const { mood, piece } = this;
    const bar = Math.floor(step / STEPS);
    const inPiece = bar % PIECE_BARS;
    const inBar = step % STEPS;
    if (inBar === 0) {
      this.level = levelOf(mood);
      if (inPiece === 0) this.piece = PIECES[Math.floor(bar / PIECE_BARS) % PIECES.length]!;
      if (bar % 4 === 0) {
        this.night = this.level < ENTERS.kick;
        const night = NIGHTS[Math.floor(bar / PIECE_BARS) % NIGHTS.length]!;
        this.now = this.night ? night[Math.floor(inPiece / PHRASE_BARS)]! : this.piece.chords[Math.floor(bar / 4) % this.piece.chords.length]!;
        if (this.night) this.wave(this.now, time, reachOf(inPiece));
        else this.pad(this.now, time);
      }
      if (bar % PHRASE_BARS === 0) this.phrase = phrase(this.chance);
    }
    const { level } = this;
    const fight = mood.heat > 0.45;
    const resting = inPiece >= PIECE_BARS - REST_BARS && !fight;
    const { cents, open } = sag(mood.milliHz);
    if (Math.abs(cents - this.cents) > 2) {
      for (const source of this.held) source.detune.setTargetAtTime(cents, time, 0.3);
      this.cents = cents;
    }
    this.grid.frequency.setTargetAtTime(open, time, 0.3);

    // When the drums rest, the piano comes back for a moment.
    if (this.night || (resting && level >= ENTERS.kick)) this.speak(step % (STEPS * PHRASE_BARS), time);
    if (this.night) this.throb(inBar, time, inPiece);
    else this.echo(step, time);
    // Wind that rises before the drums come back.
    if (resting && inPiece === PIECE_BARS - 2 && inBar === 0 && level > ENTERS.kick) this.rise(time, STEP_SECONDS * STEPS * 2);
    if (level >= ENTERS.choir && !fight && inBar === 6 && bar % 4 === (inPiece < 32 ? 1 : 3)) this.choir(this.now, time, inPiece % 8 < 4);

    const drums = !resting;
    const s = step % 32;
    // The last beat of eight bars is left open.
    const hole = bar % 8 === 7 && inBar >= 12;
    if (drums && level >= ENTERS.kick && !hole) {
      const hard = at(level >= ENTERS.four || fight ? FOUR : piece.kick, s);
      if (hard) this.kick(time, hard * (0.78 + level * 0.22));
    }
    if (level >= ENTERS.bass && (drums || inPiece < PIECE_BARS - 4)) this.bass(piece.bass[s]!, this.now.root, time, inPiece);
    if (level >= ENTERS.shaker) {
      const soft = resting ? 0.4 : 1;
      this.hit('hat', time, [0.42, 0.2, 0.62, 0.26][inBar % 4]! * soft * (0.75 + this.chance() * 0.35) * (0.9 + level * 0.9), 0.94 + this.chance() * 0.12, 0.25);
    }
    if (!drums) return;
    if (level >= ENTERS.wood && at(piece.wood, s) && this.chance() < 0.86) this.hit('wood', time, at(piece.wood, s) * 0.42, [1, 1.19, 0.89][Math.floor(this.chance() * 3)]!, -0.4, 0.4);
    if (level >= ENTERS.clap && at(piece.clap, s)) this.hit('clap', time, at(piece.clap, s) * 1.05, 1, 0, 0.35);
    if (level >= ENTERS.open && inBar % 4 === 2) this.hit('open', time, 0.75, 1, 0.2);
    if (level >= ENTERS.ride && inBar % 2 === 0) this.hit('ride', time, inBar % 4 === 2 ? 0.55 : 0.32, 1, -0.3);
    if (level >= ENTERS.stab && [3, 6, 11, 14].includes(inBar) && (bar % 2 === 0 || fight)) this.stab(this.now, time, inBar);
    if (level >= ENTERS.clap && bar % 8 === 7 && inBar >= 8) this.hit('snare', time, 0.08 + (inBar - 8) * 0.045, 1 + (inBar - 8) * 0.02, 0, 0.2);
  }

  /** Wide and slow. Fades into the next one. */
  private pad({ root, notes }: Chord, time: number): void {
    const length = STEP_SECONDS * STEPS * 4;
    const end = time + length + 2.4;
    const dark = this.filter('lowpass', 380, 0.8);
    const bright = 900 + this.level * 1900;
    dark.frequency.setValueAtTime(320, time);
    dark.frequency.linearRampToValueAtTime(bright, time + length * 0.6);
    dark.frequency.linearRampToValueAtTime(320, end);
    const loud = this.gain(0);
    loud.gain.setValueAtTime(0, time);
    loud.gain.linearRampToValueAtTime(0.1 - this.level * 0.012, time + 2.2);
    loud.gain.setValueAtTime(0.1 - this.level * 0.012, time + length);
    loud.gain.linearRampToValueAtTime(0, end);
    dark.connect(loud);
    loud.connect(this.pump);
    loud.connect(this.gain(0.8, this.hall));
    notes.forEach((note, i) => {
      for (const side of [-1, 1]) this.voice('sawtooth', note, time, end, this.side(side * (0.3 + i * 0.18), dark), side * (5 + i));
    });
    // The hum of a transformer under it.
    const hum = this.gain(0, this.pump);
    hum.gain.setValueAtTime(0, time);
    hum.gain.linearRampToValueAtTime(this.level < ENTERS.bass ? 0.09 : 0.02, time + 2);
    hum.gain.linearRampToValueAtTime(0, end);
    this.voice('triangle', root + 12, time, end, hum);
  }

  /** The slow piece: a deep wave that rolls in and out over four bars. The further the piece has reached, the more it opens. */
  private wave({ root, notes, high }: Chord, time: number, reach: number): void {
    const length = STEP_SECONDS * STEPS * 4;
    const end = time + length + 3;
    const crest = time + length * 0.55;
    const swell = (to: number, loud: number): GainNode => {
      const gain = this.gain(0);
      gain.gain.setValueAtTime(0, time);
      gain.gain.linearRampToValueAtTime(loud, crest);
      gain.gain.linearRampToValueAtTime(loud * 0.4, time + length);
      gain.gain.linearRampToValueAtTime(0, to);
      return gain;
    };
    const dark = this.filter('lowpass', 150, 2.2);
    dark.frequency.setValueAtTime(150, time);
    dark.frequency.exponentialRampToValueAtTime(520 + reach * 900, crest);
    dark.frequency.exponentialRampToValueAtTime(150, end);
    const loud = swell(end, 0.1);
    dark.connect(loud);
    loud.connect(this.pump);
    loud.connect(this.gain(0.5, this.space));
    notes.forEach((note, i) => {
      for (const side of [-1, 1]) this.voice('sawtooth', note, time, end, this.side(side * (0.15 + i * 0.25), dark), side * (6 + i * 2));
    });
    // The ground: a clean low note, and a rumble as from far away.
    const ground = swell(end, 0.12);
    ground.connect(this.pump);
    this.voice('triangle', root + 12, time, end, ground);
    this.voice('sine', root, time, end, ground);
    const rumble = this.context.createBufferSource();
    rumble.buffer = this.noise;
    rumble.loop = true;
    rumble.connect(this.filter('lowpass', 95, 0.7)).connect(this.gain(1.1, ground));
    rumble.start(time);
    rumble.stop(end);
    // The sky opens only in the second half of the piece.
    if (reach < 0.4 || !high) return;
    const sky = swell(end, 0.012 * reach);
    sky.connect(this.gain(0.4, this.pump));
    sky.connect(this.space);
    for (const [i, note] of [high[1]!, high[3]!, high[4]!].entries()) for (const cents of [-7, 7]) this.voice('triangle', note + 12, time, end, this.side((i - 1) * 0.8, sky), cents);
  }

  /** A low pulse under the slow piece, like something large that is running underground. */
  private throb(inBar: number, time: number, inPiece: number): void {
    const loud = at('x..o..x...o.x...', inBar) * pulseLevel(inPiece);
    if (!loud) return;
    const tone = this.filter('lowpass', 420, 4);
    tone.frequency.setValueAtTime(420 + reachOf(inPiece) * 260, time);
    tone.frequency.exponentialRampToValueAtTime(130, time + 0.3);
    const gain = this.pluck(time, 0.1 * loud, 0.34);
    tone.connect(gain);
    gain.connect(this.pump);
    gain.connect(this.gain(0.12, this.echoes));
    this.voice('sawtooth', this.now.root + 12, time, time + 0.6, tone, 5);
    this.voice('sawtooth', this.now.root + 12, time, time + 0.6, tone, -5);
  }

  /** Piano and guitar, one after the other. The last note of the piano goes out and is answered, much later and from far away. */
  private speak(step: number, time: number): void {
    const { root, notes, high = notes.map((note) => note + 12) } = this.now;
    for (const { on, step: due, pick, loud, last } of this.phrase) {
      // Nobody plays exactly on time.
      const when = time + this.chance() * 0.025;
      if (due === step && on === 'guitar') {
        const out = this.sample(this.guitar, notes[pick % notes.length]! + (pick > 1 ? 12 : 0), when, loud * 0.3, 0.35 - pick * 0.2);
        out.connect(this.gain(0.6, this.echoes));
        out.connect(this.gain(0.45, this.space));
      } else if (due === step) {
        const out = this.sample(this.piano, high[pick % high.length]!, when, loud * 0.42, -0.25 + pick * 0.1);
        out.connect(this.gain(0.6, this.space));
        if (due < STEPS * 2) this.sample(this.piano, root + 24, when, loud * 0.26, -0.3).connect(this.gain(0.4, this.space));
      } else if (last && due + ANSWER_STEPS === step) {
        const far = this.gain(0);
        far.gain.setValueAtTime(0, time);
        far.gain.linearRampToValueAtTime(0.06, time + 0.25);
        far.gain.setTargetAtTime(0, time + 0.3, 0.5);
        far.connect(this.space);
        far.connect(this.gain(0.5, this.echoes));
        for (const cents of [-8, 8]) this.voice('sine', high[pick % high.length]! + 12, time, time + 3, far, cents);
      }
    }
  }

  /** Plays a note of an instrument, and returns it for the rooms it should ring in. */
  private sample(tones: Tone[], note: number, time: number, loud: number, side: number): GainNode {
    const hz = ROOT_HZ * 2 ** ((note + this.cents / 100) / 12);
    const off = (tone: Tone) => Math.abs(Math.log(tone.hz / hz));
    const tone = tones.reduce((best, other) => (off(other) < off(best) ? other : best));
    const source = this.context.createBufferSource();
    source.buffer = tone.sound;
    source.playbackRate.value = hz / tone.hz;
    const gain = this.gain(loud, this.side(side, this.pump));
    source.connect(gain);
    source.start(time);
    return gain;
  }

  /** Short notes that wander through the chord and leave a trail. */
  private echo(step: number, time: number): void {
    if (this.wait-- > 0) return;
    const { echo } = this.piece;
    this.wait = echo[this.turn % echo.length]! - 1;
    const { notes } = this.now;
    const pick = [0, 2, 1, 3, 2, 0, 3, 1, 2][this.turn % 9]!;
    const high = this.turn % 7 === 3 ? 12 : 0;
    this.turn++;
    // Early on it stays sparse.
    if (this.chance() > 0.55 + this.level * 0.45) return;
    // Opens and closes slowly, over sixteen bars.
    const wave = 0.5 - 0.5 * Math.cos((step / (STEPS * 16)) * 2 * Math.PI);
    const top = 800 + wave * 2400 + this.level * 1400;
    const tone = this.filter('lowpass', top, 6);
    tone.frequency.setValueAtTime(top * 2.2, time);
    tone.frequency.exponentialRampToValueAtTime(top * 0.5, time + 0.16);
    const loud = this.pluck(time, 0.15 + this.level * 0.07, 0.24);
    tone.connect(loud);
    loud.connect(this.pump);
    loud.connect(this.gain(0.75, this.echoes));
    this.voice('sawtooth', notes[pick]! + 12 + high, time, time + 0.3, tone, -4);
    this.voice('square', notes[pick]! + high, time, time + 0.3, tone, 4);
  }

  private bass(sign: string, root: number, time: number, inPiece: number): void {
    if (sign === '.') return;
    const note = root + Number(sign) + (sign === '8' ? 4 : sign === '5' ? 2 : 0);
    const { heat } = this.mood;
    const hard = Math.max(heat, this.level * 0.5);
    const long = 0.26;
    const wave = 0.5 - 0.5 * Math.cos((inPiece / 16) * 2 * Math.PI);
    const top = 220 + wave * 420 + hard * 1100;
    const tone = this.filter('lowpass', top, 5 + hard * 7);
    tone.frequency.setValueAtTime(top * 2.4, time);
    tone.frequency.exponentialRampToValueAtTime(top * 0.6, time + long * 0.8);
    const loud = this.pluck(time, 0.15, long);
    tone.connect(this.rough(1 + hard * 3)).connect(loud).connect(this.pump);
    this.voice('sawtooth', note + 12, time, time + long + 0.05, tone, -6);
    this.voice('square', note, time, time + long + 0.05, tone, 6);
    // The low end stays clean.
    this.voice('sine', note, time, time + long + 0.05, this.pluck(time, 0.2, long + 0.02, this.pump));
  }

  /** Something like a voice that was cut off, saying "oh" or "ah". */
  private choir({ notes }: Chord, time: number, oh: boolean): void {
    const loud = this.gain(0);
    loud.gain.setValueAtTime(0, time);
    loud.gain.linearRampToValueAtTime(0.7, time + 0.05);
    loud.gain.setValueAtTime(0.7, time + STEP_SECONDS * 3);
    loud.gain.linearRampToValueAtTime(0, time + STEP_SECONDS * 3.6);
    loud.connect(this.gain(0.35, this.pump));
    loud.connect(this.gain(0.8, this.hall));
    loud.connect(this.gain(0.6, this.echoes));
    for (const [hz, share] of oh ? [[430, 0.5], [820, 0.35], [2500, 0.06]] as const : [[760, 0.5], [1180, 0.34], [2650, 0.1]] as const) {
      const mouth = this.filter('bandpass', hz, 9);
      mouth.connect(this.gain(share, loud));
      for (const note of [notes[1]!, notes[3]!]) for (const side of [-9, 9]) this.voice('sawtooth', note, time, time + STEP_SECONDS * 4, mouth, side);
    }
  }

  /** Short, rough chord for fights. */
  private stab({ notes }: Chord, time: number, inBar: number): void {
    const { heat } = this.mood;
    const tone = this.filter('bandpass', 700 + heat * 900 + inBar * 40, 1.4);
    const loud = this.pluck(time, 0.13 + heat * 0.14, 0.15);
    tone.connect(this.rough(3)).connect(loud);
    loud.connect(this.pump);
    loud.connect(this.gain(0.4, this.echoes));
    for (const note of notes.slice(0, 3)) this.voice('sawtooth', note, time, time + 0.18, tone, note % 2 ? 8 : -8);
  }

  private kick(time: number, loud: number): void {
    this.hit('kick', time, loud * 0.62);
    this.pump.gain.setTargetAtTime(0.3, time, 0.006);
    this.pump.gain.setTargetAtTime(1, time + 0.07, 0.085);
  }

  private hit(name: Hit, time: number, loud: number, pace = 1, side = 0, wet = 0): void {
    const source = this.context.createBufferSource();
    source.buffer = this.hits[name];
    source.playbackRate.value = pace;
    const gain = this.gain(loud, side ? this.side(side, this.drums) : this.drums);
    source.connect(gain);
    if (wet) gain.connect(this.gain(wet, this.hall));
    source.start(time);
  }

  private rise(time: number, seconds: number): void {
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const tone = this.filter('bandpass', 300, 1.6);
    tone.frequency.setValueAtTime(300, time);
    tone.frequency.exponentialRampToValueAtTime(6000, time + seconds);
    const loud = this.gain(0, this.pump);
    loud.gain.setValueAtTime(0.0001, time);
    loud.gain.exponentialRampToValueAtTime(0.16, time + seconds * 0.95);
    loud.gain.linearRampToValueAtTime(0, time + seconds);
    source.connect(tone).connect(loud);
    loud.connect(this.gain(0.5, this.hall));
    source.start(time);
    source.stop(time + seconds);
  }

  /** A quiet crackle under everything, like an old record or a wet insulator. */
  private dust(): void {
    const source = this.context.createBufferSource();
    let ring = 0;
    source.buffer = buffer(this.context, 5, () => {
      if (this.chance() < 0.00016) ring = (this.chance() * 2 - 1) * (0.3 + this.chance() * 0.7);
      ring *= 0.86;
      return ring + (this.chance() * 2 - 1) * 0.006;
    });
    source.loop = true;
    source.connect(this.filter('highpass', 900, 0.5)).connect(this.gain(0.07, this.grid));
    source.start();
  }

  private voice(type: OscillatorType, note: number, from: number, to: number, into: AudioNode, cents = 0): void {
    const source = this.context.createOscillator();
    source.type = type;
    source.frequency.value = ROOT_HZ * 2 ** ((note + cents / 100) / 12);
    source.detune.value = this.cents;
    source.connect(into);
    source.start(from);
    source.stop(to);
    if (to - from < 1) return;
    this.held.add(source);
    source.onended = () => this.held.delete(source);
  }

  private pluck(time: number, loud: number, seconds: number, into?: AudioNode): GainNode {
    const gain = this.gain(0, into);
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(loud, time + 0.004);
    gain.gain.setTargetAtTime(0, time + 0.02, seconds / 4);
    return gain;
  }

  private rough(drive: number): WaveShaperNode {
    const shaper = this.context.createWaveShaper();
    shaper.curve = curveFor(Math.round(drive * 2) / 2);
    return shaper;
  }

  private filter(type: BiquadFilterType, hz: number, q: number): BiquadFilterNode {
    const filter = this.context.createBiquadFilter();
    filter.type = type;
    // Worked out once per block of samples. Once per sample would take several times as long, and nobody hears it.
    filter.frequency.automationRate = 'k-rate';
    filter.frequency.value = hz;
    filter.Q.value = q;
    return filter;
  }

  private gain(value: number, into?: AudioNode): GainNode {
    const gain = this.context.createGain();
    gain.gain.value = value;
    if (into) gain.connect(into);
    return gain;
  }

  private side(pan: number, into: AudioNode): StereoPannerNode {
    const panner = this.context.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    panner.connect(into);
    return panner;
  }
}

const curves = new Map<number, Float32Array<ArrayBuffer>>();
function curveFor(drive: number): Float32Array<ArrayBuffer> {
  let curve = curves.get(drive);
  if (!curve) {
    curve = Float32Array.from({ length: 513 }, (_, i) => Math.tanh((i / 256 - 1) * drive) / Math.tanh(drive));
    curves.set(drive, curve);
  }
  return curve;
}
