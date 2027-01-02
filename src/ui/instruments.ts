// What the music is played on: drums, a piano, a guitar and halls, all worked out from noise and tones. Nothing here is a recording.

/** The root note of the music, like the grid. */
export const ROOT_HZ = 50;

/**
 * Samples per second of everything the player hears. Half of the usual takes less than half of the work, which a phone needs for
 * the picture, and a sound that is worked out too late crackles. What is lost lies above 12 kHz, where neither voices nor music have anything.
 */
export const SOUND_RATE = 24_000;
/** The instruments are worked out with this many samples, whatever they are played at. */
const FINE_RATE = 48_000;

/** How loud noise has to be to sound the same at every sample rate: with fewer samples, more of it lies in what can be heard. */
export const noiseLevel = (rate: number): number => Math.sqrt(rate / FINE_RATE);

export type Hit = 'heart' | 'tick' | 'drum';

/** One note of an instrument. Others are played faster or slower from the nearest one. */
export interface Tone { hz: number; sound: AudioBuffer }

export function buffer(context: BaseAudioContext, seconds: number, sample: (t: number, i: number) => number, sampleRate = context.sampleRate): AudioBuffer {
  const result = context.createBuffer(1, Math.ceil(seconds * sampleRate), sampleRate);
  const data = result.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = sample(i / sampleRate, i);
  // No click at the end.
  for (let i = 0; i < 64; i++) data[data.length - 1 - i]! *= i / 64;
  return result;
}

/** A filter for one sample at a time: what is above, around and below a frequency. */
function splitter(hz: number, q: number, rate: number): (x: number) => { low: number; band: number; high: number } {
  const g = Math.tan(Math.PI * Math.min(0.45, hz / rate));
  const k = 1 / q;
  let [a, b] = [0, 0];
  return (x) => {
    const high = (x - (g + k) * a - b) / (1 + g * (g + k));
    const band = g * high + a;
    const low = g * band + b;
    a = g * high + band;
    b = g * band + low;
    return { low, band, high };
  };
}

export function drumHits(context: BaseAudioContext, chance: () => number): Record<Hit, AudioBuffer> {
  const rate = FINE_RATE;
  const white = () => chance() * 2 - 1;
  const [skin, wood] = [splitter(420, 0.8, rate), splitter(3200, 2.5, rate)];
  let [slow, deep] = [0, 0];
  return {
    // Falls onto the root note, without a click.
    heart: buffer(context, 0.6, (t) => {
      slow += (2 * Math.PI * (ROOT_HZ + 45 * Math.exp(-t / 0.03))) / rate;
      return Math.tanh(Math.sin(slow) * 1.8) * Math.min(1, t / 0.004) * Math.exp(-t / 0.12);
    }, rate),
    tick: buffer(context, 0.08, (t) => wood(white()).band * Math.exp(-t / 0.009), rate),
    // A drum as large as a person, with loose skin.
    drum: buffer(context, 1.4, (t) => {
      deep += (2 * Math.PI * (72 + 38 * Math.exp(-t / 0.045))) / rate;
      return Math.tanh((Math.sin(deep) * Math.exp(-t / 0.26) + Math.sin(deep * 1.59) * 0.35 * Math.exp(-t / 0.12) + skin(white()).low * 1.4 * Math.exp(-t / 0.035)) * 1.3) * Math.min(1, t / 0.002);
    }, rate),
  };
}

/** A large hall: noise that fades and gets darker. `fade` is how long it takes to get much quieter. */
export function hallSound(context: BaseAudioContext, chance: () => number, seconds: number, fade: number): AudioBuffer {
  const { sampleRate } = context;
  const hall = context.createBuffer(2, Math.ceil(sampleRate * seconds), sampleRate);
  // The filter takes larger steps when there are fewer samples, so that the hall is equally dark.
  const step = FINE_RATE / sampleRate;
  for (let side = 0; side < 2; side++) {
    const data = hall.getChannelData(side);
    let dark = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / sampleRate;
      dark += ((chance() * 2 - 1) - dark) * (1 - (0.92 - 0.5 * Math.exp(-t / fade)) ** step);
      data[i] = dark * Math.exp(-t / fade) * Math.min(1, t / 0.012);
    }
  }
  return hall;
}

/** Evens out how loud the notes of an instrument are. */
function level(sound: AudioBuffer): AudioBuffer {
  const data = sound.getChannelData(0);
  const peak = data.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
  for (let i = 0; i < data.length; i++) data[i]! /= peak;
  return sound;
}

/** A piano with felt between hammer and strings: soft, dark, and slightly out of tune with itself. */
export function pianoNotes(context: BaseAudioContext, chance: () => number): Tone[] {
  // It has no high notes, so half the samples are enough.
  const rate = FINE_RATE / 2;
  return [18, 30, 42].map((note) => {
    const hz = ROOT_HZ * 2 ** (note / 12);
    // Each overtone is a swinging pair of numbers, much cheaper than a sine per sample.
    const strings: { turn: number; now: number; before: number; loud: number; fade: number }[] = [];
    for (let k = 1; k <= 12; k++) {
      // Stiff strings ring a little sharp towards the top.
      const at = hz * k * Math.sqrt(1 + 0.0004 * k * k);
      for (const apart of [0.9996, 1.0005]) {
        const angle = (2 * Math.PI * at * apart) / rate;
        strings.push({ turn: 2 * Math.cos(angle), now: 0, before: -Math.sin(angle), loud: 1 / k ** (1.5 + note / 60), fade: Math.exp(-(0.55 + k * 0.42 + note / 40) / rate) });
      }
    }
    let felt = 0;
    const sound = buffer(context, 4.5, (t) => {
      let sum = 0;
      for (const s of strings) {
        const next = s.turn * s.now - s.before;
        s.before = s.now;
        s.now = next;
        s.loud *= s.fade;
        sum += next * s.loud;
      }
      felt += (chance() * 2 - 1 - felt) * 0.08;
      return (sum * Math.min(1, t / 0.007) + felt * 1.6 * Math.exp(-t / 0.03)) * Math.min(1, (4.5 - t) / 0.6);
    }, rate);
    return { hz, sound: level(sound) };
  });
}

/** An electric guitar, plucked softly near the neck: a burst of noise that runs round and round in a string. */
export function guitarNotes(context: BaseAudioContext, chance: () => number): Tone[] {
  const rate = FINE_RATE;
  const dull = 0.42;
  return [10, 20, 30, 40].map((note) => {
    const length = Math.round(rate / (ROOT_HZ * 2 ** (note / 12)) - dull);
    const string = new Float32Array(length);
    let soft = 0;
    for (let i = 0; i < length; i++) string[i] = soft += (chance() * 2 - 1 - soft) * 0.35;
    // Where the string is plucked, some overtones go missing.
    const pluck = Float32Array.from(string, (x, i) => x - string[(i + Math.round(length * 0.27)) % length]!);
    const middle = pluck.reduce((sum, x) => sum + x, 0) / length;
    for (let i = 0; i < length; i++) string[i] = pluck[i]! - middle;
    const keep = Math.exp(-length / rate / 1.5);
    let last = 0;
    let warm = 0;
    const sound = buffer(context, 3.5, (t, i) => {
      const x = string[i % length]!;
      string[i % length] = keep * (x * (1 - dull) + last * dull);
      last = x;
      // The tone control of the guitar, nearly closed.
      warm += (Math.tanh(x * 2.5) - warm) * (8000 / rate);
      return warm * Math.min(1, (3.5 - t) / 0.5);
    }, rate);
    return { hz: rate / (length + dull), sound: level(sound) };
  });
}
