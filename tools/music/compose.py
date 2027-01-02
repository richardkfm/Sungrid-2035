"""Composes and renders "Signal from the Ground", a homage to "Abandoned" by Jameson Nathan Jones.

Everything is worked out from the score below and from waves and noise. Pace, form, density and sound follow measurements of his track:
a loop of four breathing chords, a quiet interlude, the loop with a voice, a long wall of sound, and almost nothing at the end.
The notes are our own: chords, voices and murmur were written for this piece and checked to differ from his. No recording is used.
The start screen plays it. In a match, src/ui/music.ts plays the same score live: after changing notes here, change src/ui/night.ts too.

    python compose.py                writes public/game/music/signal-from-the-ground.mp3. Needs numpy and ffmpeg, takes about a minute
    python compose.py out.wav        writes the piece uncompressed
"""
import subprocess
import sys
import wave
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

OUT = Path(__file__).resolve().parents[2] / 'public/game/music/signal-from-the-ground.mp3'
RATE = 44100
BEAT = 60 / 72
BREATH = 8 * BEAT  # two bars: one chord swells and fades
NAMES = {'C': 0, 'Db': 1, 'D': 2, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'Ab': 8, 'A': 9, 'Bb': 10, 'B': 11}


def hz(name):
    """The low G is 50 Hz, like the grid."""
    return 50 * 2 ** ((NAMES[name[:-1]] + 12 * int(name[-1]) - 19) / 12)


# --- The score ---------------------------------------------------------------------------------------------------------------------

# Bass and chord. The loop is the heart of the piece: its highest notes climb D, E flat, G and lean back to F.
LOOP = [('G1', 'G2 D3 A3 Bb3 D4'), ('C2', 'G2 Eb3 G3 D4 Eb4'), ('Eb2', 'Bb2 G3 Bb3 D4 G4'), ('D2', 'A2 F3 A3 C4 F4')]
# Deeper and emptier, as if one had walked into the next room.
INTERLUDE = [('Eb2', 'Bb2 G3 Bb3'), ('F1', 'C3 G3 A3'), ('G1', 'D3 A3 Bb3'), ('Bb1', 'D3 F3 C4'), ('D2', 'A2 G3 A3')]
# The wall: the loop again, with the chords closer together and one that darkens it.
WALL = [LOOP[0], LOOP[1], LOOP[2], ('Ab1', 'Ab2 Eb3 G3 C4 D4'), ('G1', 'G2 D3 Bb3 D4 F4'), ('C2', 'G2 Eb3 G3 Bb3 D4'), ('Eb2', 'G2 Bb2 F3 Bb3 D4'), ('D2', 'A2 Eb3 G3 C4 D4'), *LOOP[:3]]
REST = ('G1', 'G2 D3 A3')

# Beat within the breath, length in beats, note. Long, plain notes: a call upwards that is never answered.
VOICE = [  # over the second loop
    [(2, 6, 'D4')], [(0, 4, 'D4'), (4, 4, 'G4')], [(2, 6, 'F4')], [(0, 5, 'A4')],
    [(2, 2, 'D4'), (4, 4, 'A4')], [(0, 5, 'G4'), (5, 3, 'Eb4')], [(1, 3, 'F4'), (4, 4, 'Bb4')], [(0, 8, 'A4')],
]
OVER = [  # over the wall
    [(0, 3, 'D4'), (3, 5, 'A4')], [(0, 4, 'Bb4'), (4, 4, 'G4')], [(0, 3, 'F4'), (3, 5, 'D5')], [(0, 5, 'C5'), (5, 3, 'G4')],
    [(0, 4, 'A4'), (4, 4, 'D5')], [(0, 3, 'Eb5'), (3, 5, 'D5')], [(0, 4, 'Bb4'), (4, 4, 'F4')], [(0, 6, 'G4'), (6, 2, 'A4')],
    [(0, 8, 'D5')], [(0, 4, 'C5'), (4, 4, 'Bb4')], [(0, 8, 'G4')],
]
UNDER = [  # a second voice in the wall, slower and lower
    [(0, 8, 'Bb3')], [(4, 4, 'C4')], [(0, 8, 'Bb3')], [(2, 6, 'C4')], [(0, 8, 'D4')], [(2, 6, 'Bb3')], [(0, 8, 'D4')], [(0, 8, 'C4')],
    [(2, 6, 'A3')], [(0, 8, 'G3')], [(2, 6, 'D4')],
]
# One line for each ear, in sixteenths. Their lengths do not fit each other. Only G, D and C, which go with every chord.
MURMUR = ['G4 D4 . D5 G4 C5 . D5 G4 D5 C4'.split(), 'D5 . G4 C5 D4 . G4'.split()]


def lay_out():
    """One entry per breath: chord, how full it is (0: long gaps, 1: a wall), which voices play."""
    breaths = [dict(full=0.0) for _ in range(2)]
    breaths += [dict(chord=LOOP[i % 4], full=0.02 if i < 4 else 0.16, piano=i in (3, 7)) for i in range(8)]
    breaths += [dict(chord=c, full=0.42, guitar=i in (1, 3)) for i, c in enumerate(INTERLUDE)]
    breaths += [dict(chord=LOOP[i % 4], full=0.22 + 0.03 * i, voice=VOICE[i], guitar=i in (3, 7)) for i in range(8)]
    breaths += [dict(chord=c, full=min(1, 0.85 + 0.05 * i), wide=True, over=OVER[i], under=UNDER[i]) for i, c in enumerate(WALL)]
    breaths += [dict(chord=c, full=[0.3, 0.2, 0.12, 0.25][i], piano=i in (0, 2)) for i, c in enumerate([*LOOP[:3], WALL[3]])]
    breaths += [dict(chord=REST, full=0.9, rest=True) for _ in range(4)]
    breaths += [dict(full=0.0, call=True)]
    return breaths


BREATHS = lay_out()
SECONDS = len(BREATHS) * BREATH + 7
LENGTH = int(SECONDS * RATE)

# --- Sound -------------------------------------------------------------------------------------------------------------------------

STEPS = np.geomspace(0.35, 90, 64)  # cutoff as a multiple of the note
SIZE = 2048


def bank(shape, resonance):
    """Waves of one shape, darker and brighter, through a ladder filter."""
    h = np.arange(1, 400)
    plain = 1 / h if shape == 'saw' else np.where(h % 2, 1 / h ** 1.15, 0.12 / h)
    tables = []
    for c in STEPS:
        ladder = (1 + resonance) / np.abs((1 + 1j * h / c) ** 4 + resonance)
        spectrum = np.zeros(SIZE // 2 + 1, complex)
        spectrum[1:400] = -0.5j * SIZE * plain * ladder * 0.6
        t = np.fft.irfft(spectrum, SIZE)
        tables.append(np.r_[t, t[0]])
    return np.array(tables, np.float32)


BANKS = {'saw': bank('saw', 0.7), 'round': bank('round', 0.2), 'glass': bank('saw', 2.2)}


def tone(f, cutoff, shape='saw', start=0.0):
    """A wave whose pitch and cutoff may change at every moment."""
    cutoff = np.minimum(cutoff, 15000)
    phase = (start + np.cumsum(f) / RATE) % 1 * SIZE
    i = phase.astype(np.int32)
    part = (phase - i).astype(np.float32)
    at = np.clip(np.log(cutoff / f / STEPS[0]) / np.log(STEPS[1] / STEPS[0]), 0, len(STEPS) - 1.001)
    k = at.astype(np.int32)
    mix = (at - k).astype(np.float32)
    flat = BANKS[shape].ravel()
    low, high = k * (SIZE + 1) + i, (k + 1) * (SIZE + 1) + i
    a = flat[low] * (1 - part) + flat[low + 1] * part
    b = flat[high] * (1 - part) + flat[high + 1] * part
    return a * (1 - mix) + b * mix


def curve(n, points):
    """Joins (second, value) with soft bends."""
    t = np.arange(n) / RATE
    xs, ys = np.array(points, float).T
    k = np.clip(np.searchsorted(xs, t, 'right') - 1, 0, len(xs) - 2)
    u = np.clip((t - xs[k]) / (xs[k + 1] - xs[k]), 0, 1)
    return ys[k] + (ys[k + 1] - ys[k]) * (u * u * (3 - 2 * u))


def wander(rng, n, every):
    """Slow chance between about -1 and 1."""
    count = int(n / RATE / every) + 3
    return curve(n, np.c_[np.arange(count) * every, np.clip(rng.normal(0, 0.55, count), -1.3, 1.3)])


def cents(x):
    return 2 ** (x / 1200)


class Track:
    def __init__(self):
        self.out = np.zeros((2, LENGTH), np.float32)

    def add(self, sound, at, loud=1.0, pan=0.0):
        a = int(at * RATE)
        sound = sound[: max(0, LENGTH - a)]
        angle = (np.clip(pan, -1, 1) + 1) * np.pi / 4
        for ear, share in enumerate((np.cos(angle), np.sin(angle))):
            self.out[ear, a : a + len(sound)] += (sound * loud * share * 1.414).astype(np.float32)


def echoes(x, beats, back, cutoff):
    """Echoes that change sides and get darker."""
    d = int(beats * BEAT * RATE)
    out = np.zeros_like(x)
    now = x
    for k in range(1, 7):
        now = soften(now[::-1] * back, cutoff)
        if k * d >= LENGTH:
            break
        out[:, k * d :] += now[:, : LENGTH - k * d]
    return out


def shape_spectrum(x, curve_of):
    n = 2 ** int(np.ceil(np.log2(x.shape[-1] + RATE)))
    f = np.fft.rfftfreq(n, 1 / RATE)
    return np.fft.irfft(np.fft.rfft(x, n) * curve_of(f), n)[..., : x.shape[-1]].astype(np.float32)


def soften(x, cutoff):
    return shape_spectrum(x, lambda f: 1 / (1 + (f / cutoff) ** 2))


def breathing(full, attack=1.5, fade=0.15, release=2.6):
    """Swells, then fades over the whole breath. A full one hardly fades."""
    left = fade + (0.85 - fade) * full
    return [(0, 0), (attack, 1), (BREATH * 0.55, left + (1 - left) * 0.5), (BREATH, left), (BREATH + release, 0)]


# --- The parts ---------------------------------------------------------------------------------------------------------------------


def murmur():
    track, rng = Track(), np.random.default_rng(11)
    sixteenth = BEAT / 4
    total = int(len(BREATHS) * BREATH / sixteenth)
    for ear, line in enumerate(MURMUR):
        pace = (71, 113)[ear]
        for k in range(total):
            note = line[k % len(line)]
            t = k * sixteenth
            if note == '.':
                continue
            if rng.random() < 0.12:
                continue
            opened = 0.5 - 0.5 * np.cos(2 * np.pi * (k / pace + ear * 0.3))
            long = rng.uniform(0.16, 0.42)
            n = int(1.5 * RATE)
            u = np.arange(n) / RATE
            f = np.full(n, hz(note)) * cents(rng.normal(0, 5))
            top = (900 + opened * 1900) * rng.uniform(0.7, 1.3)
            s = tone(f, top * (0.5 + 0.8 * np.exp(-u / 0.15)), 'glass', rng.random()) * np.minimum(1, u / 0.012) * np.exp(-u / long) * np.minimum(1, (1.5 - u) / 0.2)
            out_loud = min(1, t / 4) * min(1, max(0, (len(BREATHS) * BREATH - t) / 9))
            track.add(s, t + rng.normal(0, 0.003) + 0.004 if t else 0, 0.085 * (0.75 + opened * 0.45) * rng.uniform(0.35, 1.15) * out_loud, (-0.92, 0.92)[ear])
    return track.out


def chords():
    track, rng = Track(), np.random.default_rng(12)
    for i, b in enumerate(BREATHS):
        if 'chord' not in b:
            continue
        full = b['full']
        n = int((BREATH + 3) * RATE)
        loud = curve(n, breathing(full)) * (0.55 if b.get('rest') else 1)
        top = curve(n, [(0, 240), (1.9, 760 + full * 420), (BREATH * 0.6, 480 + full * 380), (BREATH, 300 + full * 330), (BREATH + 3, 200)])
        for k, name in enumerate(b['chord'][1].split()):
            for v in range(3):
                f = hz(name) * cents((v - 1) * (6 + k) + 11 * wander(rng, n, 1.1))
                side = (v - 1) * (0.25 + 0.22 * k) * (-1) ** k
                track.add(tone(f, top * rng.uniform(0.85, 1.15), 'saw', rng.random()) * loud, i * BREATH + 0.02 * k, 0.062, side)
    return track.out


def bass():
    track, rng = Track(), np.random.default_rng(13)
    for i, b in enumerate(BREATHS):
        if 'chord' not in b:
            continue
        full, n = b['full'], int((BREATH + 1.2) * RATE)
        loud = curve(n, breathing(full, 1.1, 0.03, 1.0)) * (0.5 if b.get('rest') else 1)
        f = hz(b['chord'][0])
        top = curve(n, [(0, 90), (1.3, 260 + full * 260), (BREATH, 110 + full * 120), (BREATH + 1.2, 80)])
        drift = cents(4 * wander(rng, n, 1.5))
        low = tone(f * drift, top, 'saw') + 0.8 * tone(f * 2 * drift * cents(5), top * 1.5, 'saw', 0.4)
        track.add(np.tanh(low * 1.3) * loud, i * BREATH, 0.17)
    return track.out


def line(track, rng, notes, loud, bright, octave=0, pan=0.0, shape='saw', glide=0.09):
    """One voice that slides from note to note and breathes between phrases. `notes`: (second, length, note)."""
    phrases, now = [], []
    for note in notes:
        if now and note[0] - (now[-1][0] + now[-1][1]) > 0.1:
            phrases.append(now)
            now = []
        now.append(note)
    for phrase in [*phrases, now]:
        begin = phrase[0][0]
        last = phrase[-1][0] + phrase[-1][1] - begin
        n = int((last + 2.2) * RATE)
        t = np.arange(n) / RATE
        pitch = np.full(n, np.log2(hz(phrase[0][2])))
        swell, shake = np.zeros(n), np.zeros(n)
        for at, length, name in phrase:
            a = at - begin
            pitch += (np.log2(hz(name)) - pitch[-1]) / (1 + np.exp(np.clip(-(t - a) / (glide / 3), -50, 50)))
            on = (t >= a) & (t < a + length)
            u = (t[on] - a) / length
            swell[on] = 0.72 + 0.28 * np.sin(np.pi * np.minimum(1, u * 1.15)) ** 1.2
            shake[on] = np.clip((t[on] - a - 1.2) / 2, 0, 1) * 0.4
        swell[t >= last] = swell[t < last][-1]
        smooth = np.hanning(int(0.18 * RATE))
        swell, shake = (np.convolve(x, smooth / smooth.sum(), 'same') for x in (swell, shake))
        loudness = swell * np.minimum(1, t / 0.7) ** 1.5 * np.where(t > last, np.exp(-(t - last) / 0.8), 1) * np.minimum(1, (t[-1] - t) / 0.2)
        f = 2 ** (pitch + octave) * cents(9 * shake * np.sin(2 * np.pi * 4.7 * t + 0.8 * wander(rng, n, 0.9)) + 6 * wander(rng, n, 1.2))
        top = bright * (0.55 + 0.6 * loudness)
        s = sum(tone(f * cents(d), top, shape, rng.random()) for d in (-6, 5)) / 2
        air = soften(rng.normal(0, 1, n)[None], 2500)[0] * 0.012
        track.add(np.tanh((s + air) * 1.6) * loudness, begin, loud, pan)


def melody(key):
    return [(i * BREATH + at * BEAT, length * BEAT, name) for i, b in enumerate(BREATHS) for at, length, name in b.get(key, [])]


def lead():
    track, rng = Track(), np.random.default_rng(14)
    line(track, rng, melody('voice'), 0.1, 1100, 0, 0.12)
    line(track, rng, melody('over'), 0.1, 1350, 0, 0.25)
    line(track, rng, melody('under'), 0.11, 800, 0, -0.3)
    return track.out


def wide():
    """What turns the chords into a wall: the same notes an octave higher, many and slightly apart, without beginning or end."""
    track, rng = Track(), np.random.default_rng(15)
    for i, b in enumerate(BREATHS):
        if not b.get('wide'):
            continue
        n, full = int((BREATH + 2.5) * RATE), b['full']
        loud = curve(n, [(0, 0), (2.2, 1), (BREATH, 0.9), (BREATH + 2.5, 0)])
        for k, name in enumerate(b['chord'][1].split()[1:4]):
            for v in range(4):
                f = hz(name) * 2 * cents((v - 1.5) * 8 + 9 * wander(rng, n, 0.9))
                track.add(tone(f, 800 + 300 * loud, 'saw', rng.random()) * loud, i * BREATH, 0.02 * full, (k - 1) * 0.5 + (v - 1.5) * 0.3)
    return track.out


def piano_note(rng, name, loud):
    n = int(6 * RATE)
    t = np.arange(n) / RATE
    f, out = hz(name), np.zeros(n)
    for k in range(1, 13):
        at = f * k * np.sqrt(1 + 0.0004 * k * k)
        for apart in (0.9996, 1.0006):
            out += np.sin(2 * np.pi * at * apart * t) * np.exp(-t * (0.42 + k * 0.38 + f / 900)) / k ** (1.9 - loud * 0.4)
    felt = soften(rng.normal(0, 1, n)[None], 500)[0] * np.exp(-t / 0.035) * 0.6
    return (out * np.minimum(1, t / 0.008) + felt) * loud * np.minimum(1, (6 - t) / 1)


def piano():
    """Few notes, far apart, and the call at the very end."""
    track, rng = Track(), np.random.default_rng(16)
    for i, b in enumerate(BREATHS):
        score = [(4, 'D4', 0.5), (5.5, 'A4', 0.6)] if b.get('piano') else [(0, 'D4', 0.5), (1.5, 'A4', 0.6)] if b.get('call') else []
        for beat, name, loud in score:
            track.add(piano_note(rng, name, loud), i * BREATH + beat * BEAT + rng.uniform(0, 0.03), 0.1, rng.uniform(-0.3, 0.3))
    return track.out


def guitar_note(rng, name):
    """A string that is plucked near the neck: noise that runs round and round and gets duller."""
    f, n = hz(name), int(4.5 * RATE)
    size = int(RATE / f - 0.5)
    string = np.convolve(rng.normal(0, 1, size * 3), np.hanning(9) / 4, 'same')[size : 2 * size]
    string = string - np.roll(string, int(size * 0.28))
    rows = []
    for _ in range(n // size + 1):
        rows.append(string)
        string = 0.9975 * (0.5 * string + 0.5 * np.roll(string, 1))
    s = np.concatenate(rows)[:n]
    s = np.interp(np.arange(n) * f * (size + 0.5) / RATE, np.arange(n), s, right=0)
    return soften((np.tanh(s / np.abs(s).max() * 1.6) * np.minimum(1, (n - np.arange(n)) / RATE / 1.5))[None], 1700)[0]


def guitar():
    track, rng = Track(), np.random.default_rng(17)
    for i, b in enumerate(BREATHS):
        if not b.get('guitar'):
            continue
        notes = b['chord'][1].split()
        for beat, k, loud in [(4, 1, 0.9), (5, 2, 0.7), (6.5, 1, 0.5)]:
            track.add(guitar_note(rng, notes[k]), i * BREATH + beat * BEAT + rng.uniform(0, 0.02), 0.13 * loud, 0.5 - k * 0.3)
    return track.out


def air():
    """The hiss of an old tape in an empty room. It comes with the first chord."""
    rng = np.random.default_rng(18)
    hiss = shape_spectrum(rng.normal(0, 1, (2, LENGTH)), lambda f: (f / 900) / np.sqrt(1 + (f / 900) ** 2) / np.sqrt(1 + (f / 7000) ** 4))
    room = soften(rng.normal(0, 1, (2, LENGTH)), 150)
    end = len(BREATHS) * BREATH
    return (hiss * 0.0042 + room * 0.01) * curve(LENGTH, [(0, 0.15), (2 * BREATH - 1, 0.3), (2 * BREATH + 2, 1), (end - 2, 1), (SECONDS, 0)]) * (1 + 0.1 * wander(rng, LENGTH, 1.5))


PARTS = {  # level, share for the hall, share for the echoes
    'murmur': (murmur, 1.4, 0.3, 0.35), 'chords': (chords, 1.0, 0.3, 0), 'bass': (bass, 2.0, 0.02, 0), 'lead': (lead, 1.0, 0.5, 0.3),
    'wide': (wide, 1.0, 0.5, 0), 'piano': (piano, 1.0, 0.7, 0.25), 'guitar': (guitar, 2.4, 0.5, 0.6), 'air': (air, 1.0, 0, 0),
}


def hall(x):
    """A huge, dark room: noise whose high notes die first, different in each ear."""
    rng, n = np.random.default_rng(19), int(7.5 * RATE)
    t = np.arange(n) / RATE
    f = np.fft.rfftfreq(n, 1 / RATE)
    answer = np.zeros((2, n))
    for middle, last in [(90, 1.9), (220, 2.3), (520, 2.2), (1200, 1.7), (2800, 1.1), (6000, 0.5)]:
        band = np.exp(-(np.log2(np.maximum(f, 1) / middle) ** 2) / 0.72)
        for ear in range(2):
            answer[ear] += np.fft.irfft(np.fft.rfft(rng.normal(0, 1, n)) * band, n) * np.exp(-t / last * 1.9) * middle ** -0.5 * 20
    answer *= np.minimum(1, t / 0.09)
    answer /= np.sqrt((answer ** 2).sum(1, keepdims=True))
    late = int(0.045 * RATE)
    size = 2 ** int(np.ceil(np.log2(LENGTH + n)))
    wet = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(answer, size), size)[:, : LENGTH - late]
    return np.pad(wet, ((0, 0), (late, 0))).astype(np.float32)


def render(name):
    part, level, wet, echo = PARTS[name]
    dry = part() * level
    if echo:
        dry = dry + echoes(dry, 0.75, 0.55, 2200) * echo
    return name, dry, dry * wet


def master(x):
    # The low notes belong in the middle, and a phone with one speaker has to hear the rest too.
    middle, side = (x[0] + x[1]) / 2, (x[0] - x[1]) / 2
    side = shape_spectrum(side[None], lambda f: 0.85 * (f / 170) ** 2 / (1 + (f / 170) ** 2))[0]
    x = np.stack([middle + side, middle - side])
    # Less in the cellar, room around the voices, a little warmth, and the top of an old tape.
    x = shape_spectrum(x, lambda f: (f / 28) ** 2 / (1 + (f / 28) ** 2) * (1 + 0.15 * np.exp(-(np.log2(np.maximum(f, 1) / 200) ** 2) / 1.2)) * (1 + 0.22 / (1 + (f / 120) ** 4)) * (1 - 0.1 * np.exp(-(np.log2(np.maximum(f, 1) / 750) ** 2) / 0.6)) / np.sqrt(1 + (f / 9500) ** 4))
    # The tape never runs quite evenly.
    rng, t = np.random.default_rng(20), np.arange(LENGTH)
    slip = (wander(rng, LENGTH, 1.7) * 0.0028 + wander(rng, LENGTH, 0.45) * 0.0002) * RATE
    x = np.stack([np.interp(t + slip, t, ear) for ear in x])
    x = x / np.abs(x).max() * 1.5
    return np.tanh(x) / np.tanh(1.5) * 0.93


def save(path, x):
    sound = (np.clip(x.T, -1, 1) * 32767).astype('<i2').tobytes()
    if Path(path).suffix == '.mp3':
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        # A little quieter, because packing it moves the peaks.
        command = ['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(RATE), '-ac', '2', '-i', '-', '-map_metadata', '-1', '-af', 'volume=-1.5dB', '-b:a', '128k', str(path)]
        subprocess.run(command, input=sound, check=True)
        return
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(sound)


if __name__ == '__main__':
    with ProcessPoolExecutor(4) as pool:
        parts = list(pool.map(render, PARTS))
    if len(sys.argv) > 2:
        for name, dry, _ in parts:
            rms = [20 * np.log10(np.sqrt((dry[:, int(a * BREATH * RATE) : int(b * BREATH * RATE)] ** 2).mean()) + 1e-9) for a, b in [(0, 2), (2, 10), (10, 15), (15, 23), (23, 34), (34, 38), (38, 42)]]
            print(f'{name:8}', ' '.join(f'{v:6.1f}' for v in rms))
    save(sys.argv[1] if len(sys.argv) > 1 else OUT, master(sum(dry for _, dry, _ in parts) + hall(sum(wet for *_, wet in parts))))
