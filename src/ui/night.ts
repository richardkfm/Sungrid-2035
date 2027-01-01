// The slow piece that runs through menus and matches: a murmur, breathing chords, a few notes of piano and guitar, and a lot of space.
// It starts low on the ground and reaches further up the longer it lasts. Inspired by the music of Jameson Nathan Jones,
// but written for this game: no melody, chord sequence or sample is taken from his or anybody's work.

/** Semitones above the root note. `root` is for the bass, `notes` for the chord, `high` for the piano and the long lines. */
export interface Chord { root: number; notes: number[]; high: number[] }

/** Bars one piece lasts before the next one begins, about three and a half minutes. It goes through eight chords four times. */
export const PIECE_BARS = 128;
/** One chord is one breath, about seven seconds. */
export const CHORD_BARS = 4;
/** One phrase of piano and guitar goes over two chords. */
export const PHRASE_BARS = 8;
/** Steps until the last note of the piano is answered from far away. */
export const ANSWER_STEPS = 28;

/** Eight chords each. They take turns. The piano picks from `high`, from low to high. */
export const NIGHTS: Chord[][] = [
  [
    { root: 0, notes: [12, 19, 26, 27], high: [31, 34, 38, 43, 46] },
    { root: -4, notes: [8, 15, 19, 26], high: [31, 34, 38, 43, 46] },
    { root: 5, notes: [17, 20, 24, 31], high: [27, 31, 36, 39, 43] },
    { root: 1, notes: [13, 20, 24, 31], high: [31, 36, 39, 43, 48] },
    { root: 3, notes: [15, 22, 26, 33], high: [33, 38, 41, 45, 50] },
    { root: -2, notes: [10, 17, 24, 31], high: [34, 36, 41, 43, 48] },
    { root: -5, notes: [14, 19, 22, 29], high: [31, 34, 36, 41, 48] },
    { root: 0, notes: [12, 19, 26, 33], high: [38, 43, 45, 50, 55] },
  ],
  [
    { root: 0, notes: [12, 19, 22, 29], high: [34, 36, 41, 43, 46] },
    { root: 1, notes: [13, 20, 27, 29], high: [32, 36, 39, 41, 48] },
    { root: -4, notes: [8, 15, 22, 24], high: [31, 34, 36, 43, 46] },
    { root: -7, notes: [17, 24, 27, 34], high: [34, 39, 41, 43, 51] },
    { root: 3, notes: [15, 22, 29, 31], high: [31, 34, 41, 43, 46] },
    { root: -2, notes: [10, 19, 24, 26], high: [36, 38, 41, 43, 50] },
    { root: -4, notes: [8, 19, 22, 27], high: [31, 34, 39, 43, 51] },
    { root: -5, notes: [14, 19, 24, 31], high: [31, 36, 38, 43, 50] },
  ],
];

/**
 * The murmur, one line for each ear. Their lengths do not fit each other, so that together they hardly ever repeat.
 * Only notes that go with every chord. `turns` is how many of them it takes to open and close.
 */
export const MURMUR: { notes: (number | null)[]; turns: number }[] = [
  { notes: [36, 43, 41, 48, 36, 46, 43], turns: 54 },
  { notes: [48, 41, 53, null, 46, 43, 41, 55, 43], turns: 83 },
];

/** `pick` counts through the notes of the chord. `last` marks the note that is answered. */
export interface Note { on: 'piano' | 'guitar'; step: number; pick: number; loud: number; last?: boolean }

/** Step, pick, loudness. Eight steps are one slow beat. */
type Shape = [number, number, number][];
const PIANO: Shape[] = [
  [[16, 0, 0.7], [24, 1, 0.6], [40, 3, 0.9]],
  [[8, 1, 0.6], [32, 2, 0.8], [44, 4, 0.85]],
  [[24, 0, 0.6], [30, 1, 0.5], [36, 2, 0.7], [56, 4, 0.9]],
  [[48, 3, 0.8]],
  [[12, 2, 0.7], [20, 1, 0.5], [28, 0, 0.6], [60, 3, 0.8]],
  [[16, 4, 0.7], [40, 2, 0.6], [46, 1, 0.55]],
];
const GUITAR: Shape[] = [
  [[72, 0, 0.9], [78, 1, 0.6], [84, 2, 0.75], [90, 3, 0.6], [108, 2, 0.5]],
  [[80, 3, 0.8], [86, 2, 0.6], [96, 1, 0.8]],
  [[76, 1, 0.8], [79, 2, 0.5], [100, 0, 0.9]],
  [],
];

/** What piano and guitar play over two chords. First one, then the other, and never everything that is written down. */
export function phrase(chance: () => number): Note[] {
  const one = (shapes: Shape[]) => shapes[Math.floor(chance() * shapes.length)]!;
  const play = (on: Note['on'], shape: Shape, skip: number): Note[] => shape.filter(() => chance() >= skip).map(([step, pick, loud]) => ({ on, step, pick, loud: loud * (0.8 + chance() * 0.3) }));
  const piano = play('piano', one(PIANO), 0.12);
  if (piano.length > 0) piano.at(-1)!.last = true;
  return [...piano, ...play('guitar', one(GUITAR), 0.1)];
}

/** How far up the piece has come, 0 to 1. Slowly up to a wall of sound, then back down to the ground. */
export function reachOf(bar: number): number {
  return Math.max(0, bar < 76 ? bar / 76 : 1 - (bar - 76) / 44);
}
