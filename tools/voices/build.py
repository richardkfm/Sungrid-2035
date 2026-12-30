"""Speaks the lines in lines.py and puts them on the radio.

Needs Python with `pip install -r requirements.txt`, and ffmpeg. The speech model is Kokoro (Apache 2.0). Download
kokoro-v1.0.onnx and voices-v1.0.bin from github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0 into models/.

    python build.py            writes public/game/voices/
    python build.py --check    also lets a speech recogniser listen to every line and prints what it understood differently,
                               or only to some: --check swarm hauler

One file holds everything one side can say, with silence between the lines. voices.json says where each line is, in ms.
Spoken lines are kept in out/, so a second run only speaks what is new. Delete it after changing a voice's sound.
"""
import json
import re
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfilt

from lines import SETS

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / 'public' / 'game' / 'voices'
KEEP = HERE / 'out'
RATE = 24000
GAP = 0.12  # Seconds between lines, more than any browser is off by when it unpacks an MP3.
model = None


def speak(job):
    """The bare voice, without the silence around it."""
    global model
    path, text, voice, speed = job
    if model is None:
        import onnxruntime
        from kokoro_onnx import Kokoro
        options = onnxruntime.SessionOptions()
        options.intra_op_num_threads = 1
        model = Kokoro.from_session(onnxruntime.InferenceSession(str(HERE / 'models' / 'kokoro-v1.0.onnx'), options), str(HERE / 'models' / 'voices-v1.0.bin'))
    sound, rate = model.create(text, voice=voice, speed=speed, lang='en-gb' if voice[0] == 'b' else 'en-us')
    assert rate == RATE
    loud = np.flatnonzero(np.abs(sound) > 0.012)
    np.save(path, sound[max(0, loud[0] - 240):loud[-1] + 1400].astype(np.float32))


def band(x, low, high, order=2):
    return sosfilt(butter(order, [low, high], 'bandpass', fs=RATE, output='sos'), x)


def level(x, amount):
    """Evens out loud and quiet parts, as a radio does. `amount` from 0 to 1."""
    size = 480
    power = np.sqrt(np.convolve(x * x, np.ones(size) / size, 'same') + 1e-6)
    return x * (np.maximum(power, power.max() * 0.08) / power.max()) ** -amount


def shift(x, factor):
    """Higher or lower, and faster or slower with it."""
    return np.interp(np.arange(0, len(x) - 1, factor), np.arange(len(x)), x)


def radio(voice, look, rng):
    x = level(voice / np.abs(voice).max(), 0.55)
    lead, tail = int(RATE * 0.045), int(RATE * 0.07)
    if look == 'announcer':
        x = np.pad(band(x, 90, 9500), (0, int(RATE * 0.12)))
        for delay, share in ((0.017, 0.22), (0.041, 0.13), (0.073, 0.08)):  # A small hard room.
            late = int(delay * RATE)
            x[late:] += band(x, 300, 5000)[:-late] * share
        return x
    if look == 'swarm':
        # The first one leads, so that the words stay clear.
        parts = [(1, x)] + [(0.34, shift(x, f)) for f in (0.94, 1.05, 1.1)]
        both = np.zeros(max(len(part) for _, part in parts) + 600)
        for i, (share, part) in enumerate(parts):
            both[i * 140:i * 140 + len(part)] += part * share
        x = both / np.abs(both).max()
    if look in ('robot', 'swarm'):
        t = np.arange(len(x)) / RATE
        x = x * (0.7 + 0.3 * np.sin(2 * np.pi * 68 * t))
        late = int(0.008 * RATE)
        x[late:] += 0.35 * x[:-late]
    low, high, drive, hiss = {'clean': (240, 4600, 1.6, 0.004), 'rough': (380, 3300, 3.2, 0.011), 'robot': (260, 5200, 2.0, 0.003), 'swarm': (260, 5600, 1.8, 0.004)}[look]
    x = np.pad(x, (lead, tail))
    x = np.tanh(band(x / np.abs(x).max(), low, high) * drive)
    noise = band(rng.standard_normal(len(x)), low, high)
    x = x + noise * hiss
    # The key of the radio: a click before, a short rush after.
    click = band(rng.standard_normal(lead), 900, high) * np.exp(-np.arange(lead) / (RATE * 0.006))
    x[:lead] += click * 0.32
    rush = band(rng.standard_normal(tail), 700, high) * np.exp(-np.arange(tail) / (RATE * 0.022))
    x[-tail:] += rush * (0.30 if look == 'rough' else 0.16)
    return x


def finish(x):
    """The same loudness for every line, and soft edges."""
    parts = x[np.abs(x) > 0.05 * np.abs(x).max()]
    x = x / np.sqrt(np.mean(parts * parts)) * 0.17
    x = np.tanh(x * 1.1) / 1.1
    edge = 96
    x[:edge] *= np.linspace(0, 1, edge)
    x[-edge:] *= np.linspace(1, 0, edge)
    return x


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    KEEP.mkdir(exist_ok=True)
    wanted = [(who, kind, text, *voice, group) for group, people in SETS.items() for who, (voice, kinds) in people.items() for kind, texts in kinds.items() for text in texts]
    name = lambda text, voice, speed: KEEP / f"{voice}-{speed}-{re.sub(r'[^a-z0-9]+', '-', text.lower()).strip('-')}.npy"
    jobs = {str(name(t, v, s)): (str(name(t, v, s)), t, v, s) for _, _, t, v, s, _, _ in wanted}
    todo = [job for path, job in jobs.items() if not Path(path).exists()]
    if todo:
        with ProcessPoolExecutor(4) as pool:
            list(pool.map(speak, todo, chunksize=8))
    index, heard = {}, []
    rng = np.random.default_rng(35)
    for group in SETS:
        track, at, places = [], 0, {}
        for who, kind, text, voice, speed, look, home in wanted:
            if home != group:
                continue
            line = finish(radio(np.load(name(text, voice, speed)).astype(float), look, rng))
            places.setdefault(who, {}).setdefault(kind, []).append([round(at * 1000 / RATE), round(len(line) * 1000 / RATE)])
            heard.append((group, who, text, line))
            track += [line, np.zeros(int(GAP * RATE))]
            at += len(line) + int(GAP * RATE)
        whole = np.concatenate(track).astype('<f4')
        target = OUT / f'{group}.mp3'
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-b:a', '40k', str(target)], input=whole.tobytes(), check=True)
        index[group] = places
        print(f'{group}: {sum(len(l) for k in places.values() for l in k.values())} lines, {len(whole) / RATE:.0f} s, {target.stat().st_size // 1024} kB, peak {np.abs(whole).max():.2f}')
    rows = [f'  {json.dumps(g)}: {{\n' + ',\n'.join(f'    {json.dumps(w)}: {json.dumps(k, separators=(",", ":"))}' for w, k in people.items()) + '\n  }' for g, people in index.items()]
    (OUT / 'voices.json').write_text('{\n' + ',\n'.join(rows) + '\n}\n')
    if '--check' in sys.argv:
        some = sys.argv[sys.argv.index('--check') + 1:]
        check([h for h in heard if not some or h[1] in some])


def check(heard):
    from faster_whisper import WhisperModel
    from scipy.signal import resample_poly
    listener = WhisperModel('small.en', compute_type='int8', download_root=str(HERE / 'models'), cpu_threads=4)
    plain = lambda s: re.sub(r'[^a-z0-9]', '', s.lower())
    odd = 0
    # Eight at a time with a pause between them. One by one takes many minutes.
    for start in range(0, len(heard), 8):
        batch = heard[start:start + 8]
        pause = np.zeros(int(RATE * 0.7))
        sound = np.concatenate([p for *_, line in batch for p in (line, pause)])
        said = ' '.join(s.text for s in listener.transcribe(resample_poly(sound, 2, 3).astype(np.float32), language='en', beam_size=3)[0])
        for group, who, text, _ in batch:
            if plain(text) not in plain(said):
                odd += 1
                print(f'{group}/{who}: "{text}" not in: {said.strip()}')
    print(f'{odd} of {len(heard)} lines understood differently')


if __name__ == '__main__':
    main()
