// The score of the music in a match: a murmur, breathing chords, a distant voice, a few notes of piano and guitar, and a lot of space.
// It is the same piece as "Signal from the Ground" on the start screen (tools/music/compose.py), a homage to "Abandoned" by
// Jameson Nathan Jones. It was written for this game: no melody, chord sequence or sample is taken from his or anybody's work.

/** One note of a voice: the beat within the chord, how many beats it lasts, and semitones above the root note. */
export type VoiceNote = [beat: number, beats: number, note: number];

/** One chord, which is one breath. Notes are semitones above the root note, a low G. */
export interface Chord {
  /** For the bass. */
  root: number;
  notes: number[];
  /** How close the chords stand together, 0: long gaps, 1: a wall. A large base closes the gaps earlier. */
  full: number;
  /** A distant voice, and a second one below it. */
  voice?: VoiceNote[];
  under?: VoiceNote[];
}

/** One breath is a little under seven seconds, eight slow beats. */
export const CHORD_BARS = 4;
export const BEATS = 8;
/** One phrase of piano and guitar goes over two chords. */
export const PHRASE_BARS = 8;

const NAMES: Record<string, number> = { C: 0, 'C#': 1, D: 2, Eb: 3, E: 4, F: 5, 'F#': 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
/** Semitones above the low G, which is 50 Hz. */
export const semitones = (name: string): number => NAMES[name.slice(0, -1)]! + 12 * Number(name.slice(-1)) - 19;
const chord = (root: string, notes: string, full = 0): Chord => ({ root: semitones(root), notes: notes.split(' ').map(semitones), full });
/** "2-6 D4, 0-4 G4": from the second beat on for six beats a D, and so on. */
const line = (text: string): VoiceNote[] => text.split(', ').map((part) => {
  const [when, name] = part.split(' ') as [string, string];
  const [beat, beats] = when.split('-').map(Number) as [number, number];
  return [beat, beats, semitones(name)];
});

/** The heart of the piece. */
const LOOP = [chord('G1', 'G2 D3 A3 Bb3 D4'), chord('C2', 'G2 Eb3 G3 D4 Eb4'), chord('Eb2', 'Bb2 G3 Bb3 D4 G4'), chord('D2', 'A2 F3 A3 C4 F4')];
/** Deeper and emptier, as if one had walked into the next room. */
const INTERLUDE = [chord('Eb2', 'Bb2 G3 Bb3'), chord('F1', 'C3 G3 A3'), chord('G1', 'D3 A3 Bb3'), chord('Bb1', 'D3 F3 C4'), chord('D2', 'A2 G3 A3')];
const WALL = [
  ...LOOP.slice(0, 3), chord('Ab1', 'Ab2 Eb3 G3 C4 D4'), chord('G1', 'G2 D3 Bb3 D4 F4'), chord('C2', 'G2 Eb3 G3 Bb3 D4'),
  chord('Eb2', 'G2 Bb2 F3 Bb3 D4'), chord('D2', 'A2 Eb3 G3 C4 D4'), ...LOOP.slice(0, 3),
];
/** A call upwards that is never answered. */
const CALL = ['2-6 D4', '0-4 D4, 4-4 G4', '2-6 F4', '0-5 A4', '2-2 D4, 4-4 A4', '0-5 G4, 5-3 Eb4', '1-3 F4, 4-4 Bb4', '0-8 A4'].map(line);
const OVER = [
  '0-3 D4, 3-5 A4', '0-4 Bb4, 4-4 G4', '0-3 F4, 3-5 D5', '0-5 C5, 5-3 G4', '0-4 A4, 4-4 D5', '0-3 Eb5, 3-5 D5',
  '0-4 Bb4, 4-4 F4', '0-6 G4, 6-2 A4', '0-8 D5', '0-4 C5, 4-4 Bb4', '0-8 G4',
].map(line);
const UNDER = ['0-8 Bb3', '4-4 C4', '0-8 Bb3', '2-6 C4', '0-8 D4', '2-6 Bb3', '0-8 D4', '0-8 C4', '2-6 A3', '0-8 G3', '2-6 D4'].map(line);

/** The loop, the interlude, the loop with a voice, the wall. In the last two breaths it falls apart again. */
export const PIECE: Chord[] = [
  ...[0.02, 0.02, 0.02, 0.02, 0.16, 0.16, 0.16, 0.16].map((full, i) => ({ ...LOOP[i % 4]!, full })),
  ...INTERLUDE.map((c) => ({ ...c, full: 0.42 })),
  ...CALL.map((voice, i) => ({ ...LOOP[i % 4]!, full: 0.22 + i * 0.03, voice })),
  ...WALL.map((c, i) => ({ ...c, full: i > 8 ? 0.3 - (i - 9) * 0.18 : Math.min(1, 0.85 + i * 0.05), voice: OVER[i]!, under: UNDER[i]! })),
];
/** Bars one round lasts before the next one begins, about three and a half minutes. */
export const PIECE_BARS = PIECE.length * CHORD_BARS;

/**
 * The murmur, one line for each ear. Their lengths do not fit each other, so that together they hardly ever repeat.
 * Only G, D and C, which go with every chord. `turns` is how many of them it takes to open and close.
 */
export const MURMUR: { notes: (number | undefined)[]; turns: number }[] = [
  { notes: 'G4 D4 . D5 G4 C5 . D5 G4 D5 C4'.split(' ').map((n) => (n === '.' ? undefined : semitones(n))), turns: 54 },
  { notes: 'D5 . G4 C5 D4 . G4'.split(' ').map((n) => (n === '.' ? undefined : semitones(n))), turns: 83 },
];

/** What the piano picks from: the notes of the chord in the octave from D4 on, from low to high. */
export function middle({ notes }: Chord): number[] {
  const low = semitones('D4');
  return [...new Set(notes.map((n) => low + ((((n - low) % 12) + 12) % 12)))].sort((a, b) => a - b);
}

/** `pick` counts through the notes, for the piano those of `middle`, for the guitar those of the chord. */
export interface Note { on: 'piano' | 'guitar'; step: number; pick: number; loud: number }

/** Step, pick, loudness. Eight steps are one slow beat. Few notes, far apart, and often none. */
type Shape = [number, number, number][];
const PIANO: Shape[] = [[[32, 0, 0.75], [44, 2, 0.9]], [[32, 0, 0.7], [44, 1, 0.85]], [[40, 2, 0.8]], [], []];
const GUITAR: Shape[] = [[[96, 1, 0.9], [104, 2, 0.7], [116, 1, 0.5]], [[96, 2, 0.8], [108, 1, 0.7]], [], []];

/** What piano and guitar play over two chords, one after the other. */
export function phrase(chance: () => number): Note[] {
  const play = (on: Note['on'], shapes: Shape[]): Note[] =>
    shapes[Math.floor(chance() * shapes.length)]!.map(([step, pick, loud]) => ({ on, step, pick, loud: loud * (0.8 + chance() * 0.3) }));
  return [...play('piano', PIANO), ...play('guitar', GUITAR)];
}
