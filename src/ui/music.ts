// The music, played live from noise and tones, like the score of a dark film. It never repeats exactly and follows the match.
// Slow waves roll through all of it (night.ts). In the menus and while a base is small they are alone with a piano and a guitar.
// As the base grows, a heartbeat, a pulse, strings and large drums build up under them, and a fight brings horns and war drums.
// The root note is 50 Hz, like the grid. When the frequency falls, the music sinks with it.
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
/** Bars one piece lasts before the next one takes over, about two minutes. */
export const PIECE_BARS = 64;
/** The drums rest for the last bars of a piece, unless there is a fight. */
const REST_BARS = 8;

/** Semitones above the root note. `root` is for the bass, `notes` for waves and echoes, `high` for the piano. */
export interface Chord { root: number; notes: number[]; high: number[] }
/** One sign per step, two bars. x: played, o: quiet, .: rest. */
interface Beat {
  /** Two beats close together, then a long wait. */
  heart: string;
  /** Always the root. What moves is how far it opens. */
  pulse: string;
  /** Lengths of the echo notes in steps. They do not add up to a bar, so the pattern keeps moving against the drums. */
  echo: number[];
  drums: string;
}

const BEATS: Beat[] = [
  { heart: 'x..o............x..o............', pulse: 'x.o.o.o.x.o.o.o.x.o.o.o.x.o.o.oo', echo: [6, 6, 4], drums: '........x.................o.x...' },
  { heart: 'x..o............x..o......o.....', pulse: 'x.ooo.oox.ooo.oox.ooo.oox.ooo.oo', echo: [6, 5, 5], drums: '........x.............x...x...o.' },
];
/** What the large drums play in a fight, and in the last two bars before the next chord. */
const WAR = 'x..o..x...o.x...x..o..x.o.o.x.oo';
const BUILD = '........o...o...o.o.o.o.xoxoxoxx';

/** From this level on a voice plays. A level of 1 is a full base or a heavy fight. `solo` is where piano and guitar fall silent. */
export const ENTERS = { heart: 0.16, pulse: 0.16, strings: 0.22, tick: 0.26, drums: 0.3, build: 0.45, solo: 0.5, horns: 0.62 };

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
  private readonly echoes: GainNode;
  /** One huge hall. What goes in here sounds as if it came from far away. */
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
  private pattern: Beat;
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
    this.pattern = BEATS[0]!;
    this.next = context.currentTime + 0.1;
    this.grid = this.filter('lowpass', 17_000, 0.4);
    this.grid.connect(out);
    this.pump = this.gain(1, this.grid);
    this.drums = this.gain(1, this.grid);

    const hall = context.createConvolver();
    hall.buffer = hallSound(context, chance, 4, 1.1);
    this.space = this.gain(1, hall);
    hall.connect(this.gain(0.45, this.pump));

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
    right.connect(this.gain(0.35, this.space));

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
      this.play(this.step, this.next);
      this.step++;
      this.next += STEP_SECONDS;
    }
  }

  private play(step: number, time: number): void {
    const { mood } = this;
    const bar = Math.floor(step / STEPS);
    const inPiece = bar % PIECE_BARS;
    const inBar = step % STEPS;
    if (inBar === 0) {
      this.level = levelOf(mood);
      const round = Math.floor(bar / PIECE_BARS);
      this.pattern = BEATS[round % BEATS.length]!;
      if (bar % 4 === 0) {
        this.now = NIGHTS[round % NIGHTS.length]![Math.floor(inPiece / PHRASE_BARS)]!;
        this.wave(this.now, time, reachOf(inPiece));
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

    // When the drums rest, piano and guitar come back for a moment.
    if (level < ENTERS.solo || resting) this.speak(step % (STEPS * PHRASE_BARS), time);
    if (level < ENTERS.pulse) this.throb(inBar, time, inPiece);
    else this.echo(step, time);
    // Wind that rises before the drums come back.
    if (resting && inPiece === PIECE_BARS - 2 && inBar === 0 && level >= ENTERS.heart) this.rise(time, STEP_SECONDS * STEPS * 2);

    const { pattern } = this;
    const s = step % 32;
    if (level >= ENTERS.pulse && (!resting || inPiece < PIECE_BARS - 4)) this.pulse(at(pattern.pulse, s), this.now.root, time, bar % 4 + inBar / STEPS);
    if (resting) return;
    // The first moment of a chord is the heaviest.
    if (step % (STEPS * PHRASE_BARS) === 0 && level >= ENTERS.drums) this.drum(time, 0.9, 0.6, 0);
    if (level >= ENTERS.heart) {
      const hard = at(pattern.heart, s);
      if (hard) this.beat(time, hard * (0.7 + level * 0.3));
    }
    // Like a clock in the next room.
    if (level >= ENTERS.tick && inBar % 4 === 2) this.hit('tick', time, 0.1 + level * 0.12, inBar % 8 === 2 ? 1 : 0.88, 0.3, 0.3);
    const build = level >= ENTERS.build && bar % PHRASE_BARS >= PHRASE_BARS - 2;
    const struck = level >= ENTERS.drums ? at(fight ? WAR : build ? BUILD : pattern.drums, s) : 0;
    if (struck) this.drum(time, struck * (build && !fight ? 0.3 + s * 0.012 : 0.45 + level * 0.25), [1, 0.8, 1.12][Math.floor(this.chance() * 3)]!, this.chance() - 0.5);
    if (level >= ENTERS.horns && inBar === 0 && bar % 2 === 0) this.horns(this.now, time, bar % 4 === 0);
  }

  /** A deep wave that rolls in and out over four bars. The further the piece has reached, the more it opens. */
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
    dark.frequency.exponentialRampToValueAtTime(520 + reach * 900 + this.level * 500, crest);
    dark.frequency.exponentialRampToValueAtTime(150, end);
    const loud = swell(end, 0.1 + this.level * 0.07);
    dark.connect(loud);
    loud.connect(this.pump);
    loud.connect(this.gain(0.5, this.space));
    notes.forEach((note, i) => {
      for (const side of [-1, 1]) this.voice('sawtooth', note, time, end, this.side(side * (0.15 + i * 0.25), dark), side * (6 + i * 2));
    });
    // The ground: a clean low note, and a rumble as from far away.
    const ground = swell(end, this.level < ENTERS.pulse ? 0.12 : 0.04);
    ground.connect(this.pump);
    this.voice('triangle', root + 12, time, end, ground);
    this.voice('sine', root, time, end, ground);
    const rumble = this.context.createBufferSource();
    rumble.buffer = this.noise;
    rumble.loop = true;
    rumble.connect(this.filter('lowpass', 95, 0.7)).connect(this.gain(1.1, ground));
    rumble.start(time);
    rumble.stop(end);
    // Strings join as the base grows, and lean into each wave.
    if (this.level >= ENTERS.strings) {
      const bows = this.filter('lowpass', 900 + this.level * 1500, 0.4);
      const strings = swell(end, 0.014 + this.level * 0.026);
      bows.connect(strings);
      strings.connect(this.gain(0.7, this.pump));
      strings.connect(this.gain(0.8, this.space));
      for (const [i, note] of [notes[2]! + 12, high[1]!, high[3]!].entries()) for (const cents of [-9, 9]) this.voice('sawtooth', note, time, end, this.side((i - 1) * 0.6 + cents / 40, bows), cents);
    }
    // The sky opens only in the second half of the piece.
    if (reach < 0.4) return;
    const sky = swell(end, 0.012 * reach);
    sky.connect(this.gain(0.4, this.pump));
    sky.connect(this.space);
    for (const [i, note] of [high[1]!, high[3]!, high[4]!].entries()) for (const cents of [-7, 7]) this.voice('triangle', note + 12, time, end, this.side((i - 1) * 0.8, sky), cents);
  }

  /** A low pulse under the waves, like something large that is running underground. */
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
    const { root, notes, high } = this.now;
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
    const { echo } = this.pattern;
    this.wait = echo[this.turn % echo.length]! - 1;
    const { notes } = this.now;
    const pick = [0, 2, 1, 3, 2, 0, 3, 1, 2][this.turn % 9]!;
    this.turn++;
    // Early on it stays sparse.
    if (this.chance() > 0.4 + this.level * 0.45) return;
    // Opens and closes slowly, over sixteen bars.
    const wave = 0.5 - 0.5 * Math.cos((step / (STEPS * 16)) * 2 * Math.PI);
    const top = 380 + wave * 800 + this.level * 700;
    const tone = this.filter('lowpass', top, 4);
    tone.frequency.setValueAtTime(top * 2.2, time);
    tone.frequency.exponentialRampToValueAtTime(top * 0.5, time + 0.16);
    const loud = this.pluck(time, 0.12 + this.level * 0.06, 0.34);
    tone.connect(loud);
    loud.connect(this.pump);
    loud.connect(this.gain(0.7, this.echoes));
    this.voice('sawtooth', notes[pick]! + 12, time, time + 0.4, tone, -5);
    this.voice('sawtooth', notes[pick]!, time, time + 0.4, tone, 5);
  }

  /** Always the same low note. It opens and closes with the wave above it, which is at its highest a little after half of the four bars. */
  private pulse(loud: number, root: number, time: number, bar: number): void {
    if (!loud) return;
    const hard = Math.max(this.mood.heat, this.level * 0.5);
    const long = 0.24;
    const wave = 0.5 - 0.5 * Math.cos((bar / 4) * 2 * Math.PI);
    const top = 130 + wave * 420 + hard * 700;
    const tone = this.filter('lowpass', top, 3 + hard * 4);
    tone.frequency.setValueAtTime(top * 1.8, time);
    tone.frequency.exponentialRampToValueAtTime(top * 0.6, time + long * 0.8);
    const gain = this.pluck(time, 0.15 * loud, long);
    tone.connect(this.rough(1.5 + hard * 3)).connect(gain).connect(this.pump);
    this.voice('sawtooth', root + 12, time, time + long + 0.05, tone, -7);
    this.voice('sawtooth', root + 12, time, time + long + 0.05, tone, 7);
    // The low end stays clean.
    this.voice('sine', root, time, time + long + 0.05, this.pluck(time, 0.2 * loud, long + 0.02, this.pump));
  }

  /** Horns from the far end of a valley: they swell for a bar and fall away. */
  private horns({ root }: Chord, time: number, high: boolean): void {
    const { heat } = this.mood;
    const bar = STEP_SECONDS * STEPS;
    const end = time + bar * 1.9;
    const tone = this.filter('lowpass', 120, 1.5);
    tone.frequency.setValueAtTime(120, time);
    tone.frequency.exponentialRampToValueAtTime(520 + heat * 900, time + bar * 0.8);
    tone.frequency.exponentialRampToValueAtTime(110, end);
    const loud = this.gain(0);
    loud.gain.setValueAtTime(0, time);
    loud.gain.linearRampToValueAtTime(0.09 + heat * 0.1, time + bar * 0.7);
    loud.gain.linearRampToValueAtTime(0, end);
    tone.connect(this.rough(2)).connect(loud);
    loud.connect(this.pump);
    loud.connect(this.gain(0.6, this.space));
    for (const note of [12, 19, high ? 24 : 26]) for (const cents of [-8, 8]) this.voice('sawtooth', root + note, time, end, tone, cents);
  }

  /** One beat of the heart. Everything else gives way a little. */
  private beat(time: number, loud: number): void {
    this.hit('heart', time, loud * 0.46, 1, 0, 0.08);
    this.pump.gain.setTargetAtTime(0.65, time, 0.015);
    this.pump.gain.setTargetAtTime(1, time + 0.1, 0.16);
  }

  private drum(time: number, loud: number, pace: number, side: number): void {
    this.hit('drum', time, loud * 0.5, pace * (0.98 + this.chance() * 0.04), side, 0.5);
  }

  private hit(name: Hit, time: number, loud: number, pace = 1, side = 0, far = 0): void {
    const source = this.context.createBufferSource();
    source.buffer = this.hits[name];
    source.playbackRate.value = pace;
    const gain = this.gain(loud, side ? this.side(side, this.drums) : this.drums);
    source.connect(gain);
    if (far) gain.connect(this.gain(far, this.space));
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
    loud.connect(this.gain(0.5, this.space));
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
