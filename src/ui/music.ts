// The music of a match, played live from noise and tones. It follows the piece on the start screen (night.ts holds its score),
// never repeats exactly, and reacts to the match. A quiet murmur of short notes never stops. Over it, large warm chords breathe:
// each one swells, then leaves a gap. While a base is small, only piano, guitar and a distant voice join them. As the base grows, the
// gaps close to a wall of sound, and a heartbeat, a pulse and large drums build up. A fight brings horns and war drums.
// The root note is 50 Hz, like the grid. When the frequency falls, the music sinks with it.
import { buffer, drumHits, guitarNotes, hallSound, noiseLevel, pianoNotes, ROOT_HZ, type Hit, type Tone } from './instruments.ts';
import { BEATS, CHORD_BARS, middle, MURMUR, PHRASE_BARS, phrase, PIECE, PIECE_BARS, type Chord, type Note, type VoiceNote } from './night.ts';

/** What the music follows. All from what the player can see. */
export interface Mood {
  /** How far the base has come, 0 to 1. */
  growth: number;
  /** How hard the fighting is, 0 to 1. */
  heat: number;
  /** Frequency of the player's grid. */
  milliHz: number;
  /** In the pause menu and after a match only the slow piece plays. */
  calm: boolean;
}

/** Everything moves at half of this. */
const BEATS_PER_MINUTE = 144;
export const STEP_SECONDS = 60 / BEATS_PER_MINUTE / 4;
const STEPS = 16;
/** The drums rest for the last bars of a piece, unless there is a fight. */
const REST_BARS = 8;

/** One sign per step, two bars. x: played, o: quiet, .: rest. */
interface Beat {
  /** Two beats close together, then a long wait. */
  heart: string;
  /** Always the root. What moves is how far it opens. */
  pulse: string;
  drums: string;
}

const DRUMMING: Beat[] = [
  { heart: 'x..o............x..o............', pulse: 'x.o.o.o.x.o.o.o.x.o.o.o.x.o.o.oo', drums: '........x.................o.x...' },
  { heart: 'x..o............x..o......o.....', pulse: 'x.ooo.oox.ooo.oox.ooo.oox.ooo.oo', drums: '........x.............x...x...o.' },
];
/** What the large drums play in a fight, and in the last two bars before the next chord. */
const WAR = 'x..o..x...o.x...x..o..x.o.o.x.oo';
const BUILD = '........o...o...o.o.o.o.xoxoxoxx';

/** From this level on a voice plays. A level of 1 is a full base or a heavy fight. `solo` is where piano and guitar fall silent. */
export const ENTERS = { heart: 0.16, pulse: 0.16, wall: 0.3, tick: 0.26, drums: 0.3, build: 0.45, solo: 0.5, horns: 0.62 };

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
  /** Where the two lines of the murmur come from. */
  private readonly ears: GainNode[];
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
  private now: Chord = PIECE[0]!;
  /** What piano and guitar play over eight bars. */
  private phrase: Note[] = [];

  constructor(context: BaseAudioContext, out: AudioNode, chance: () => number = Math.random) {
    this.context = context;
    this.chance = chance;
    this.hits = drumHits(context, chance);
    this.noise = buffer(context, 2, () => (chance() * 2 - 1) * noiseLevel(context.sampleRate));
    this.piano = pianoNotes(context, chance);
    this.guitar = guitarNotes(context, chance);
    this.pattern = DRUMMING[0]!;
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

    this.ears = [-0.95, 0.95].map((side) => {
      const ear = this.gain(1, this.side(side, this.pump));
      ear.connect(this.gain(0.5, this.echoes));
      ear.connect(this.gain(0.35, this.space));
      return ear;
    });
    this.hiss();
  }

  /** A match begins: back to the murmur before the first chord. */
  restart(): void {
    this.step = 0;
    this.next = this.context.currentTime + 0.1;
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
      this.pattern = DRUMMING[round % DRUMMING.length]!;
      if (bar % CHORD_BARS === 0) {
        const breath = inPiece / CHORD_BARS;
        this.now = PIECE[breath]!;
        // It begins with nothing but the murmur.
        if (this.level >= ENTERS.pulse || breath > 0) this.wave(this.now, time);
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
    this.murmur(step, time);
    // Wind that rises before the drums come back.
    if (resting && inPiece === PIECE_BARS - 2 && inBar === 0 && level >= ENTERS.heart) this.rise(time, STEP_SECONDS * STEPS * 2);

    const { pattern } = this;
    const s = step % 32;
    if (level >= ENTERS.pulse && (!resting || inPiece < PIECE_BARS - 4)) this.pulse(at(pattern.pulse, s), this.now.root, time, bar % CHORD_BARS + inBar / STEPS);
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

  /**
   * One breath: a large, warm chord swells, holds, and stops before the next one, so that only the murmur and the hall are left.
   * The further the piece has reached, or the larger the base, the shorter the gap, until there is none.
   */
  private wave({ root, notes, full: written, voice, under }: Chord, time: number): void {
    const length = STEP_SECONDS * STEPS * CHORD_BARS;
    const full = Math.max(written, this.level);
    const end = time + length + 1 + full * 1.6;
    const swell = (loud: number, left: number, rise = 1.5): GainNode => {
      const gain = this.gain(0);
      gain.gain.setValueAtTime(0, time);
      gain.gain.linearRampToValueAtTime(loud, time + rise);
      gain.gain.linearRampToValueAtTime(loud * (left + (1 - left) * 0.5), time + length * 0.55);
      gain.gain.linearRampToValueAtTime(loud * left, time + length);
      gain.gain.linearRampToValueAtTime(0, end);
      return gain;
    };
    const warm = this.filter('lowpass', 240, 0.9);
    warm.frequency.setValueAtTime(240, time);
    warm.frequency.exponentialRampToValueAtTime(660 + full * 400, time + 1.9);
    warm.frequency.exponentialRampToValueAtTime(430 + full * 320, time + length * 0.6);
    warm.frequency.exponentialRampToValueAtTime(220 + full * 200, end);
    const loud = swell(0.12 + full * 0.03, 0.15 + full * 0.75);
    warm.connect(loud);
    loud.connect(this.pump);
    loud.connect(this.gain(0.5, this.space));
    // The higher the note, the further apart its two voices stand.
    const near = [this.side(-0.25, warm), this.side(0.25, warm)];
    const far = [this.side(-0.75, warm), this.side(0.75, warm)];
    notes.forEach((note, i) => {
      for (const side of [0, 1]) this.voice('sawtooth', note, time, end, (i < 2 ? near : far)[(side + i) % 2]!, (side * 2 - 1) * (6 + i * 2));
    });
    // The ground under it, in the middle. It leaves before the chord does.
    const dark = this.filter('lowpass', 110, 0.5);
    dark.frequency.setValueAtTime(110, time);
    dark.frequency.exponentialRampToValueAtTime(300 + full * 260, time + 1.3);
    dark.frequency.exponentialRampToValueAtTime(110 + full * 120, end);
    const ground = swell(0.135, 0.03 + full * 0.85, 1.1);
    dark.connect(ground);
    ground.connect(this.pump);
    this.voice('sawtooth', root, time, end, dark);
    this.voice('sawtooth', root + 12, time, end, this.gain(0.7, dark), 5);
    this.voice('sine', root, time, end, this.gain(0.5, ground));
    if (voice) this.sing(voice, time, 1100 + written * 250, 0.15 + written * 0.1);
    if (under) this.sing(under, time, 800, -0.3);
    // The wall: the same notes an octave higher, without beginning or end.
    if (full < ENTERS.wall) return;
    const high = this.filter('lowpass', 900, 0.4);
    const wide = swell(0.018 * Math.min(1, (full - ENTERS.wall) * 2), 0.9, 2.2);
    high.connect(wide);
    wide.connect(this.pump);
    wide.connect(this.gain(0.8, this.space));
    const edges = [this.side(-0.8, high), this.side(0.8, high)];
    for (const note of notes.slice(1, 4)) for (const side of [0, 1]) this.voice('sawtooth', note + 12, time, end, edges[side]!, side * 20 - 10);
  }

  /** A voice from far away that slides from note to note. It has no words. */
  private sing(line: VoiceNote[], time: number, bright: number, side: number): void {
    const beat = (STEP_SECONDS * STEPS * CHORD_BARS) / BEATS;
    const [first] = line;
    const [lastBeat, lasts] = line.at(-1)!;
    const from = time + first![0] * beat;
    const until = time + (lastBeat + lasts) * beat;
    const end = until + 2.4;
    const throat = this.filter('lowpass', bright * 0.55, 0.8);
    throat.frequency.setValueAtTime(bright * 0.55, from);
    throat.frequency.exponentialRampToValueAtTime(bright, from + 1.4);
    throat.frequency.exponentialRampToValueAtTime(bright * 0.5, end);
    const loud = this.gain(0);
    loud.gain.setValueAtTime(0, from);
    loud.gain.linearRampToValueAtTime(0.062, from + 0.8);
    loud.gain.setTargetAtTime(0, until, 0.7);
    throat.connect(loud);
    loud.connect(this.side(side, this.pump));
    loud.connect(this.gain(0.9, this.space));
    loud.connect(this.gain(0.25, this.echoes));
    // It begins to tremble when a note lasts.
    const shake = this.gain(0);
    shake.gain.setValueAtTime(0, from + 1.2);
    shake.gain.linearRampToValueAtTime(5, from + 3);
    const tremble = this.context.createOscillator();
    tremble.frequency.value = 4.7;
    tremble.connect(shake);
    tremble.start(from);
    tremble.stop(end);
    for (const cents of [-6, 5]) {
      const source = this.voice('sawtooth', first![2], from, end, throat, cents);
      // Once per block of samples is enough for a slow tremble.
      source.detune.automationRate = 'k-rate';
      shake.connect(source.detune);
      for (const [on, , note] of line.slice(1)) source.frequency.setTargetAtTime(ROOT_HZ * 2 ** ((note + cents / 100) / 12), time + on * beat, 0.05);
    }
  }

  /** The thread of the music: short notes that run on through every chord and every gap, each ear with a line of its own. */
  private murmur(step: number, time: number): void {
    const ear = step % 2;
    const line = MURMUR[ear]!;
    const turn = Math.floor(step / 2);
    const note = line.notes[turn % line.notes.length];
    // Now and then a note is missing, so that it never ticks like a clock.
    if (note === undefined || this.chance() < 0.12) return;
    // Each line opens and closes at its own pace, so that they never do it together for long.
    const open = 0.5 - 0.5 * Math.cos((turn / line.turns) * 2 * Math.PI);
    const top = (700 + open * 1500) * (0.7 + this.chance() * 0.6);
    const long = 0.5 + this.chance() * 0.9;
    const tone = this.filter('lowpass', top, 3);
    tone.frequency.setValueAtTime(top * 1.3, time);
    tone.frequency.exponentialRampToValueAtTime(top * 0.5, time + long * 0.6);
    const loud = this.pluck(time, 0.042 * (0.35 + this.chance() * 0.8), long, this.ears[ear]);
    tone.connect(loud);
    this.voice('sawtooth', note, time, time + long * 1.3, tone, this.chance() * 12 - 6);
  }

  /** Piano and guitar, one after the other. */
  private speak(step: number, time: number): void {
    const { root, notes } = this.now;
    for (const { on, step: due, pick, loud } of this.phrase) {
      if (due !== step) continue;
      // Nobody plays exactly on time.
      const when = time + this.chance() * 0.025;
      if (on === 'guitar') {
        const out = this.sample(this.guitar, notes[pick % notes.length]!, when, loud * 0.3, 0.35 - pick * 0.2);
        out.connect(this.gain(0.6, this.echoes));
        out.connect(this.gain(0.45, this.space));
      } else {
        const keys = middle(this.now);
        this.sample(this.piano, keys[pick % keys.length]!, when, loud * 0.42, -0.25 + pick * 0.1).connect(this.gain(0.6, this.space));
        if (pick === 0) this.sample(this.piano, root + 24, when, loud * 0.26, -0.3).connect(this.gain(0.4, this.space));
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

  /** Always the same low note. It opens and closes with the wave above it, which is at its highest a little after half of the four bars. */
  private pulse(loud: number, root: number, time: number, bar: number): void {
    if (!loud) return;
    const hard = Math.max(this.mood.heat, this.level * 0.5);
    const long = 0.24;
    const wave = 0.5 - 0.5 * Math.cos((bar / CHORD_BARS) * 2 * Math.PI);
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

  /** The hiss of an old tape in an empty room. */
  private hiss(): void {
    const source = this.context.createBufferSource();
    source.buffer = buffer(this.context, 5, () => (this.chance() * 2 - 1) * noiseLevel(this.context.sampleRate));
    source.loop = true;
    source.connect(this.filter('highpass', 900, 0.3)).connect(this.filter('lowpass', 6000, 0.3)).connect(this.gain(0.006, this.grid));
    source.start();
  }

  private voice(type: OscillatorType, note: number, from: number, to: number, into: AudioNode, cents = 0): OscillatorNode {
    const source = this.context.createOscillator();
    source.type = type;
    source.frequency.value = ROOT_HZ * 2 ** ((note + cents / 100) / 12);
    source.detune.value = this.cents;
    source.connect(into);
    source.start(from);
    source.stop(to);
    if (to - from >= 1) {
      this.held.add(source);
      source.onended = () => this.held.delete(source);
    }
    return source;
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
