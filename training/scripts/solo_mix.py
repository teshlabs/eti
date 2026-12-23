"""Solo recordings and synthesised pads, mixed into real songs for the ear (hear_all.py --solos).

A real song with a solo instrument added at a known level is a song in which that instrument is known to
play. That is how the ear learns parts no labelled song set covers well (a talking drum, a worship pad)
and how it learns that a flute alone is not a piano: a solo heard alone is a clip in which every other
instrument is known not to play.
"""

import io
import json
import os

import numpy as np
from scipy.signal import resample_poly

# What each solo label says about every instrument the ear names: (on, unknown); the rest are off.
# Labels as FSD50K spells them (band_fsd.py), plus Talking_drum (Commons) and Pad (synthesised here).
def solo_labels(label, tags, classes):
    t = " ".join(tags).lower()
    on, unknown = set(), set()
    if label == "Piano":
        on = {"piano"}
    elif label == "Organ":
        on = {"organ"}
    elif label == "Keyboard_(musical)":
        unknown = {"piano", "organ", "synthesizer"}
    elif label in ("Acoustic_guitar", "Electric_guitar"):
        on = {"guitar"}
    elif label == "Guitar":
        on, unknown = {"guitar"}, {"banjo", "mandolin", "ukulele", "bass"}
    elif label == "Bass_guitar":
        on = {"bass"}
    elif label == "Trumpet":
        on = {"trumpet"}
    elif label == "Brass_instrument":
        if "trumpet" in t or "cornet" in t or "flugel" in t:
            on = {"trumpet"}
        elif "trombone" in t:
            on = {"trombone"}
        else:
            unknown = {"trumpet", "trombone"}
    elif label == "Wind_instrument_and_woodwind_instrument":
        if "sax" in t:
            on = {"saxophone"}
        elif "flute" in t or "piccolo" in t:
            on = {"flute"}
        elif "clarinet" in t:
            on = {"clarinet"}
        else:
            unknown = {"saxophone", "flute", "clarinet"}
    elif label == "Bowed_string_instrument":
        if "violin" in t or "fiddle" in t:
            on = {"violin"}
        elif "cello" in t:
            on = {"cello"}
        else:
            unknown = {"violin", "cello"}
    elif label in ("Drum_kit", "Snare_drum", "Bass_drum"):
        on, unknown = {"drums"}, {"cymbals"}
    elif label == "Drum":
        # A generic drum may be a hand drum or a talking drum as well as a kit.
        unknown = {"drums", "cymbals", "talking_drum"}
    elif label in ("Cymbal", "Hi-hat"):
        on, unknown = {"cymbals"}, {"drums"}
    elif label == "Singing":
        on = {"voice"}
    elif label == "Accordion":
        on = {"accordion"}
    elif label in ("Marimba_and_xylophone", "Glockenspiel"):
        on = {"mallet_percussion"}
    elif label == "Harp":
        unknown = {"banjo", "mandolin", "ukulele"}
    elif label in ("Tabla", "Tambourine", "Rattle_(instrument)"):
        unknown = {"drums"}
    elif label == "Talking_drum":
        # Field recordings of talking drums often have singers and other drums with them.
        on, unknown = {"talking_drum"}, set(classes) - {"talking_drum"}
    elif label == "Pad":
        on = {"synthesizer"}
    # Speech, crowds, clapping, gongs, bells, harmonica: every instrument is off. A sermon or a
    # clapping congregation must not be heard as a piano or a drum kit.
    y = np.array([1.0 if c in on else 0.0 for c in classes], np.float32)
    known = np.array([0.0 if c in unknown else 1.0 for c in classes], np.float32)
    return y, known


def load_solos(folder, rate, split):
    """[(audio at rate, label, tags, id)] for one split of the solos fetch_solos.py saved."""
    import soundfile as sf

    out = []
    for r in json.load(open(os.path.join(folder, "solos.json"))):
        if r.get("split") != split:
            continue
        try:
            x, sr = sf.read(os.path.join(folder, r["file"]), dtype="float32", always_2d=True)
        except Exception:  # noqa: BLE001  a file soundfile cannot read (an odd Commons format) is skipped
            try:
                x, sr = _ffmpeg(os.path.join(folder, r["file"]))
            except Exception as e:  # noqa: BLE001
                print(f"  solo skipped {r['file']}: {e}", flush=True)
                continue
        x = x.mean(axis=1)
        g = np.gcd(int(sr), rate)
        # Thirty seconds from the middle: a long field recording or album track often starts with talk or silence.
        keep = int(sr) * 30
        mid = max(0, (len(x) - keep) // 2)
        x = resample_poly(x[mid : mid + keep], rate // g, int(sr) // g)
        # Under two seconds is too little to tell an instrument by, and lets silence carry a label.
        if len(x) >= 2 * rate and np.max(np.abs(x)) > 1e-4:
            # Half precision: thousands of clips must sit in memory beside the songs.
            out.append(((x / np.max(np.abs(x)) * 0.5).astype(np.float16), r["label"], r.get("tags") or [], r["id"]))
    return out


def _ffmpeg(path):
    import subprocess

    import soundfile as sf

    wav = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", path, "-ac", "1", "-f", "wav", "-"], capture_output=True, check=True).stdout
    x, sr = sf.read(io.BytesIO(wav), dtype="float32", always_2d=True)
    return x, sr


def segment(x, n, rng):
    """A random n-sample stretch, or the whole clip placed at a random spot when it is shorter."""
    if len(x) >= n:
        k = int(rng.integers(0, len(x) - n + 1))
        return x[k : k + n].astype(np.float32)
    out = np.zeros(n, np.float32)
    k = int(rng.integers(0, n - len(x) + 1))
    out[k : k + len(x)] = x.astype(np.float32)
    return out


def rms(x):
    return float(np.sqrt(np.mean(np.square(x, dtype=np.float64)) + 1e-12))


def pad(n, rate, rng):
    """A synthesised pad: a held chord of detuned oscillators with a slow attack, a moving filter and reverb.

    Worship pads are synthesiser patches, so a synthesised pad is the real thing rather than a stand-in.
    Chords change every few seconds the way a pad follows a song."""
    from scipy.signal import butter, sosfilt

    t = np.arange(n) / rate
    out = np.zeros(n)
    root = int(rng.integers(38, 62))
    shapes = [[0, 4, 7, 11], [0, 3, 7, 10], [0, 7, 12, 16], [0, 2, 7, 12], [0, 5, 7, 12], [0, 4, 7, 14]]
    wave = rng.choice(["saw", "square", "triangle", "sine"], p=[0.45, 0.15, 0.2, 0.2])
    unison = int(rng.integers(1, 5))
    detune = float(rng.uniform(3, 18))
    change = float(rng.uniform(2.0, 5.0))
    steps = [0, 5, 7, -2, -5, 3, 8, -4]
    edges = np.arange(0, n / rate + change, change)
    for k, start in enumerate(edges[:-1]):
        shift = int(rng.choice(steps)) if k else 0
        notes = [root + shift + iv + 12 * int(rng.integers(0, 2)) for iv in shapes[int(rng.integers(len(shapes)))]]
        lo, hi = int(start * rate), min(n, int((start + change + 1.5) * rate))
        seg_t = t[lo:hi] - start
        env = np.minimum(1.0, seg_t / float(rng.uniform(0.3, 1.8))) * np.clip((change + 1.5 - seg_t) / 1.5, 0, 1)
        for m in notes:
            for u in range(unison):
                f = 440.0 * 2 ** ((m - 69) / 12) * 2 ** ((rng.uniform(-1, 1) * detune) / 1200)
                ph = (f * seg_t + rng.random()) % 1.0
                if wave == "saw":
                    s = 2 * ph - 1
                elif wave == "square":
                    s = np.where(ph < 0.5, 1.0, -1.0)
                elif wave == "triangle":
                    s = 4 * np.abs(ph - 0.5) - 1
                else:
                    s = np.sin(2 * np.pi * ph)
                out[lo:hi] += s * env / unison
    # A low-pass that opens and closes slowly, done in blocks so the cutoff can move.
    cut0, depth, rate_lfo = float(rng.uniform(700, 5000)), float(rng.uniform(0.0, 0.6)), float(rng.uniform(0.05, 0.3))
    block = rate // 10
    y = np.zeros(n)
    for b in range(0, n, block):
        c = cut0 * (1 + depth * np.sin(2 * np.pi * rate_lfo * b / rate))
        sos = butter(2, min(c, rate / 2 * 0.9), btype="low", fs=rate, output="sos")
        y[b : b + block] = sosfilt(sos, out[max(0, b - 2048) : b + block])[-len(out[b : b + block]) :]
    from eti_training import augment

    ir = augment.synthetic_room_response(float(rng.uniform(1.5, 4.0)), rate, rng, direct_to_reverberant_db=float(rng.uniform(-6.0, 6.0)))
    y = augment.fft_convolve(y, ir / max(float(np.max(np.abs(ir))), 1e-9))[:n]
    return (y / max(float(np.max(np.abs(y))), 1e-9) * 0.5).astype(np.float32)


def draw(solos, n, rate, rng, pad_share=0.25):
    """One solo for a training or test clip: (audio, label, tags)."""
    if not solos or rng.random() < pad_share:
        return pad(n, rate, rng), "Pad", []
    x, label, tags, _ = solos[int(rng.integers(len(solos)))]
    return segment(x, n, rng), label, tags


def mix(song, solo, rng, low_db=-12.0, high_db=3.0):
    """The solo added to the song at a level drawn against the song's own level."""
    gain = rms(song) / rms(solo) * 10 ** (float(rng.uniform(low_db, high_db)) / 20)
    return (song + solo * gain).astype(np.float32)
