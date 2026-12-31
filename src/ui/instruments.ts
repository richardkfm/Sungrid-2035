// What the music is played on: drums, a piano, a guitar and halls, all worked out from noise and tones. Nothing here is a recording.

/** The root note of the music, like the grid. */
export const ROOT_HZ = 50;

export type Hit = 'kick' | 'clap' | 'hat' | 'open' | 'wood' | 'ride' | 'snare';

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
  const rate = context.sampleRate;
  const white = () => chance() * 2 - 1;
  const metal = [317, 465, 541, 698, 811, 1047].map((hz) => hz * 6.3);
  const ring = (t: number, scale = 1) => metal.reduce((sum, hz) => sum + Math.sign(Math.sin(2 * Math.PI * hz * scale * t)), 0) / metal.length;
  let phase = 0;
  const [clap, hat, open, ride, snare] = [splitter(1500, 1.1, rate), splitter(8200, 0.8, rate), splitter(7400, 0.8, rate), splitter(5200, 0.9, rate), splitter(2200, 0.8, rate)];
  return {
    // Falls onto the root note.
    kick: buffer(context, 0.5, (t) => {
      phase += (2 * Math.PI * (ROOT_HZ + 120 * Math.exp(-t / 0.028) + 420 * Math.exp(-t / 0.0035))) / rate;
      return (Math.tanh(Math.sin(phase) * 2.2 * Math.min(1, Math.exp(-(t - 0.04) / 0.085))) + white() * 0.25 * Math.exp(-t / 0.002)) * 0.95;
    }),
    clap: buffer(context, 0.32, (t) => {
      const hands = [0, 0.011, 0.021].reduce((sum, start) => sum + (t >= start ? Math.exp(-(t - start) / 0.005) : 0), 0) + (t > 0.03 ? Math.exp(-(t - 0.03) / 0.06) * 0.8 : 0);
      return clap(white()).band * hands * 0.9;
    }),
    hat: buffer(context, 0.09, (t) => hat(white() * 0.6 + ring(t) * 0.6).high * Math.exp(-t / 0.014)),
    open: buffer(context, 0.34, (t) => open(white() * 0.6 + ring(t) * 0.6).high * Math.exp(-t / 0.075)),
    ride: buffer(context, 0.6, (t) => ride(ring(t, 0.83) + white() * 0.15).high * Math.exp(-t / 0.13)),
    wood: buffer(context, 0.14, (t) => Math.sin(2 * Math.PI * 600 * t + 2.4 * Math.sin(2 * Math.PI * 910 * t) * Math.exp(-t / 0.012)) * Math.exp(-t / 0.026)),
    snare: buffer(context, 0.2, (t) => (snare(white()).high * 0.7 + Math.sin(2 * Math.PI * 200 * t) * 0.5) * Math.exp(-t / 0.045)),
  };
}

/** A large hall: noise that fades and gets darker. `fade` is how long it takes to get much quieter. */
export function hallSound(context: BaseAudioContext, chance: () => number, seconds = 2.1, fade = 0.5): AudioBuffer {
  const { sampleRate } = context;
  const hall = context.createBuffer(2, Math.ceil(sampleRate * seconds), sampleRate);
  for (let side = 0; side < 2; side++) {
    const data = hall.getChannelData(side);
    let dark = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / sampleRate;
      dark += ((chance() * 2 - 1) - dark) * (0.08 + 0.5 * Math.exp(-t / fade));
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
  const rate = context.sampleRate / 2;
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
  const rate = context.sampleRate;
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
    });
    return { hz: rate / (length + dull), sound: level(sound) };
  });
}
