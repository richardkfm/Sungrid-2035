// What a building sounds like when the player selects it. Only noise and tones, put together from short layers.

interface Layer {
  /** A tone of this shape, or noise through this filter. */
  tone?: OscillatorType;
  noise?: BiquadFilterType;
  /** Where it begins and where it ends, in Hz. */
  hz: [number, number];
  /** Seconds until it begins, how long it lasts, and how long it takes to swell. */
  at?: number;
  long: number;
  swell?: number;
  loud: number;
  /** Narrowness of the filter. */
  q?: number;
  /** Times a second it gets quieter and louder. */
  beat?: number;
  /** Played this often, this far apart. */
  times?: [count: number, apart: number];
}

const clank = (at: number, hz: number, loud: number): Layer[] => [
  ...[1, 2.76, 4.07, 5.4].map((part, i): Layer => ({ tone: 'sine', hz: [hz * part, hz * part * 0.995], at, long: 0.34 / (i + 1), loud: loud / (i + 1) })),
  { noise: 'highpass', hz: [3000, 3000], at, long: 0.025, loud },
];
const relay = (at: number): Layer[] => [{ noise: 'bandpass', hz: [2400, 1200], q: 1.5, at, long: 0.03, loud: 0.5 }, { tone: 'sine', hz: [180, 90], at, long: 0.07, loud: 0.22 }];
/** Mains hum: twice the 50 Hz of the grid, because small speakers cannot play less. */
const hum = (long: number, loud: number): Layer[] => [1, 2, 3, 5].map((part) => ({ tone: 'sawtooth', hz: [100 * part, 100 * part], long, swell: 0.08, loud: loud / part ** 1.4 }));
const rotor = (hz: [number, number], beat: number, long: number, loud: number): Layer[] => [
  { tone: 'sawtooth', hz, long, swell: long * 0.35, loud, beat },
  { noise: 'bandpass', hz: [hz[0] * 6, hz[1] * 6], q: 1.2, long, swell: long * 0.35, loud: loud * 1.6, beat },
];

/** Brings a building to the loudness of the others. */
const turn = (by: number, layers: Layer[]): Layer[] => layers.map((layer) => ({ ...layer, loud: layer.loud * by }));

export const SIGNATURES: Record<string, Layer[]> = {
  headquarters: [
    ...[400, 500, 600].map((hz, i): Layer => ({ tone: 'triangle', hz: [hz, hz], at: i * 0.07, long: 0.5, loud: 0.13 })),
    { noise: 'bandpass', hz: [1800, 1800], q: 2, at: 0.3, long: 0.22, loud: 0.09, beat: 17 },
  ],
  switchyard: [...relay(0), ...hum(0.75, 0.13), { noise: 'highpass', hz: [3500, 5500], at: 0.12, long: 0.03, loud: 0.13, times: [5, 0.07] }],
  gridNode: [...relay(0), ...hum(0.4, 0.09), { tone: 'sine', hz: [800, 1200], at: 0.08, long: 0.16, loud: 0.07 }],
  windTurbine: turn(1.35, [{ noise: 'bandpass', hz: [300, 900], q: 0.9, long: 0.42, swell: 0.2, loud: 0.6, times: [3, 0.36] }, { tone: 'triangle', hz: [130, 138], long: 1.1, swell: 0.3, loud: 0.08 }]),
  solarField: turn(1.4, [
    ...[1000, 1500, 2000, 2500].map((hz, i): Layer => ({ tone: 'sine', hz: [hz, hz], at: i * 0.055, long: 0.55 - i * 0.05, loud: 0.075 })),
    { tone: 'sine', hz: [3950, 4000], long: 0.7, swell: 0.3, loud: 0.018 },
  ]),
  batteryHall: [...relay(0), ...relay(0.11), { tone: 'triangle', hz: [100, 300], at: 0.12, long: 0.7, swell: 0.4, loud: 0.17 }, { tone: 'sine', hz: [200, 600], at: 0.12, long: 0.7, swell: 0.4, loud: 0.09 }],
  hydrogenPlant: [{ noise: 'highpass', hz: [5200, 2600], long: 0.5, swell: 0.02, loud: 0.17 }, ...clank(0.42, 340, 0.08), { noise: 'bandpass', hz: [500, 420], q: 8, at: 0.1, long: 0.6, swell: 0.1, loud: 0.5, beat: 11 }],
  gasPlant: turn(1.9, [{ noise: 'lowpass', hz: [180, 700], long: 1, swell: 0.22, loud: 0.62, beat: 23 }, { tone: 'sawtooth', hz: [70, 110], long: 0.9, swell: 0.4, loud: 0.09 }, { noise: 'highpass', hz: [2500, 2500], long: 0.02, loud: 0.18, times: [3, 0.06] }]),
  fuelOutpost: turn(1.7, [{ noise: 'lowpass', hz: [500, 160], long: 0.2, loud: 0.7, times: [3, 0.32] }, { tone: 'sine', hz: [330, 270], at: 0.16, long: 0.14, swell: 0.05, loud: 0.09, times: [3, 0.32] }]),
  pipeline: turn(2.2, [{ noise: 'bandpass', hz: [380, 700], q: 5, long: 0.7, swell: 0.25, loud: 0.7, beat: 7 }, ...clank(0, 260, 0.06)]),
  gridLink: turn(1.6, [...hum(0.6, 0.08), { tone: 'triangle', hz: [300, 1200], at: 0.05, long: 0.5, swell: 0.3, loud: 0.11 }, ...[1600, 2000].map((hz, i): Layer => ({ tone: 'sine', hz: [hz, hz], at: 0.5 + i * 0.07, long: 0.3, loud: 0.08 }))]),
  salvageYard: turn(0.75, [...clank(0, 410, 0.16), ...clank(0.17, 285, 0.18), ...clank(0.27, 530, 0.08), { noise: 'bandpass', hz: [900, 500], q: 0.8, at: 0.3, long: 0.4, loud: 0.3, beat: 30 }]),
  barracks: turn(1.5, [{ noise: 'lowpass', hz: [900, 240], long: 0.09, loud: 0.7, times: [4, 0.15] }, { noise: 'bandpass', hz: [1700, 1700], q: 2.2, at: 0.62, long: 0.16, loud: 0.22, beat: 19 }]),
  vehicleWorks: turn(0.7, [{ tone: 'sawtooth', hz: [520, 700], long: 0.32, swell: 0.02, loud: 0.07, beat: 27 }, { noise: 'bandpass', hz: [2600, 3200], q: 1.4, long: 0.32, loud: 0.28, beat: 27 }, ...clank(0.42, 230, 0.2)]),
  dataCentre: turn(3.6, [
    ...[1200, 1600, 1000, 2000, 1500, 2400].map((hz, i): Layer => ({ tone: 'square', hz: [hz, hz], at: i * 0.062, long: 0.045, loud: 0.034 })),
    { noise: 'bandpass', hz: [600, 780], q: 1, long: 0.9, swell: 0.3, loud: 0.2 },
  ]),
  swarmHangar: turn(4, [...rotor([240, 420], 31, 0.8, 0.045), ...rotor([330, 510], 37, 0.8, 0.04), ...rotor([410, 640], 43, 0.8, 0.03)]),
  dronePad: turn(3.3, [...rotor([95, 210], 21, 0.85, 0.09), { tone: 'sine', hz: [1500, 1500], at: 0.6, long: 0.08, loud: 0.07, times: [2, 0.12] }]),
  sensorMast: [{ tone: 'sine', hz: [1250, 1200], long: 0.7, loud: 0.17 }, { tone: 'sine', hz: [1250, 1200], at: 0.34, long: 0.5, loud: 0.06 }, { tone: 'sine', hz: [1250, 1200], at: 0.68, long: 0.4, loud: 0.025 }],
  gunTurret: [{ tone: 'sawtooth', hz: [210, 340], long: 0.26, swell: 0.05, loud: 0.07 }, { noise: 'bandpass', hz: [1500, 1900], q: 3, long: 0.26, loud: 0.14 }, ...clank(0.3, 620, 0.1), ...clank(0.4, 470, 0.13)],
  laser: turn(2.3, [{ tone: 'sawtooth', hz: [180, 1700], long: 0.6, swell: 0.45, loud: 0.05 }, { tone: 'sine', hz: [360, 3400], long: 0.6, swell: 0.45, loud: 0.07 }, { tone: 'sine', hz: [3400, 3300], at: 0.58, long: 0.3, loud: 0.05 }]),
};
/** Without power it only winds down. */
export const NO_POWER: Layer[] = [...relay(0), { tone: 'triangle', hz: [260, 52], long: 0.7, loud: 0.2 }, { tone: 'sawtooth', hz: [130, 40], long: 0.55, loud: 0.05 }];
export const BUILDING_SITE: Layer[] = [...clank(0, 520, 0.12), ...clank(0.2, 520, 0.1), ...clank(0.4, 430, 0.12)];
/** Set down on the ground. */
export const PLACED: Layer[] = [{ noise: 'lowpass', hz: [420, 70], long: 0.34, loud: 0.8 }, { tone: 'sine', hz: [130, 48], long: 0.26, loud: 0.4 }, ...clank(0.05, 310, 0.05)];

/** Plays the layers and returns when they are over, in seconds from now. */
export function playLayers(context: BaseAudioContext, out: AudioNode, noise: AudioBuffer, layers: Layer[]): number {
  let over = 0;
  for (const { tone, noise: filter, hz: [from, to], at = 0, long, swell = 0.004, loud, q = 0.7, beat, times: [count, apart] = [1, 0] } of layers) {
    for (let i = 0; i < count; i++) {
      const start = context.currentTime + at + i * apart;
      const end = start + long;
      over = Math.max(over, at + i * apart + long);
      const gain = context.createGain();
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(loud, start + swell);
      gain.gain.linearRampToValueAtTime(loud * 0.35, start + swell + (long - swell) * 0.4);
      gain.gain.linearRampToValueAtTime(0, end);
      gain.connect(out);
      let into: AudioNode = gain;
      if (beat) {
        const wave = context.createOscillator();
        const share = context.createGain();
        const depth = context.createGain();
        wave.frequency.value = beat;
        depth.gain.value = 0.45;
        share.gain.value = 0.55;
        wave.connect(depth).connect(share.gain);
        share.connect(gain);
        wave.start(start);
        wave.stop(end);
        into = share;
      }
      if (tone) {
        const source = context.createOscillator();
        source.type = tone;
        source.frequency.setValueAtTime(from, start);
        source.frequency.exponentialRampToValueAtTime(to, end);
        source.connect(into);
        source.start(start);
        source.stop(end);
      } else {
        const source = context.createBufferSource();
        const sieve = context.createBiquadFilter();
        source.buffer = noise;
        source.loop = true;
        sieve.type = filter!;
        sieve.Q.value = q;
        sieve.frequency.setValueAtTime(from, start);
        sieve.frequency.exponentialRampToValueAtTime(to, end);
        source.connect(sieve).connect(into);
        source.start(start, Math.random() * 0.8);
        source.stop(end);
      }
    }
  }
  return over;
}
