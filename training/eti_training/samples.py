"""Sample banks: openly licensed instrument recordings, cut into playable notes and hits.

A bank is one library's recordings of one hierarchy entry, each sample tagged with the note it
plays (or none, for drums and other unpitched hits), a velocity layer, the part it belongs to
(kick, snare, hi-hat, ...) and the library it came from. Train, validation and test are split by
library (bank), so no recording ever sits on both sides of the split.

Banks are built once from the downloaded libraries (training/scripts/build_banks.py) and stored as
32 kHz mono float16 arrays, never committed.
"""

import json
import os
import re
from dataclasses import dataclass, field

import numpy as np
from scipy.signal import resample_poly

RATE = 32000
AUDIO_EXT = (".wav", ".flac", ".ogg", ".oga", ".opus", ".mp3", ".aif", ".aiff")
NAMES = {"c": 0, "d": 2, "e": 4, "f": 5, "g": 7, "a": 9, "b": 11}


def note_from_name(name):
    """MIDI note named in a file name (A#2, Db3, c4, F#-1), middle C as C4 = 60, or None.

    The match must stand alone (not inside a word), so "Bass_A1" gives 33 but "Bach" gives nothing.
    """
    stem = os.path.splitext(os.path.basename(name))[0]
    for m in re.finditer(r"(?<![A-Za-z0-9])([A-Ga-g])(#|b|s|sharp)?(-?[0-8])(?![0-9])", stem):
        letter, acc, octave = m.group(1).lower(), m.group(2) or "", int(m.group(3))
        n = NAMES[letter] + (1 if acc in ("#", "s", "sharp") else -1 if acc == "b" else 0)
        return n + 12 * (octave + 1)
    m = re.search(r"_(\d{3})$", stem)  # some libraries name a sample by its MIDI note, zero padded
    if m and 21 <= int(m.group(1)) <= 108:
        return int(m.group(1))
    return None


def estimate_pitch(x, rate, fmin=27.5, fmax=2000.0):
    """Fundamental by normalised autocorrelation over the steadiest half second, as a MIDI number, or None."""
    n = min(len(x), int(0.5 * rate))
    if n < int(0.1 * rate):
        return None
    start = min(int(0.05 * rate), max(0, len(x) - n))
    seg = x[start : start + n] - np.mean(x[start : start + n])
    if np.sqrt(np.mean(seg**2)) < 1e-5:
        return None
    spec = np.fft.rfft(seg, 2 * n)
    ac = np.fft.irfft(np.abs(spec) ** 2)[:n]
    ac /= ac[0] + 1e-12
    lo, hi = int(rate / fmax), min(int(rate / fmin), n - 1)
    if hi <= lo + 2:
        return None
    lag = lo + int(np.argmax(ac[lo:hi]))
    if ac[lag] < 0.5:
        return None
    f0 = rate / lag
    return float(69 + 12 * np.log2(f0 / 440.0))


def load_audio(path, rate=RATE, max_seconds=8.0):
    """Mono float32 at `rate`, silence trimmed from both ends, at most max_seconds long."""
    import soundfile as sf

    data, sr = sf.read(path, dtype="float32", always_2d=True)
    x = data.mean(axis=1)
    if sr != rate:
        g = np.gcd(int(sr), int(rate))
        x = resample_poly(x, rate // g, int(sr) // g).astype(np.float32)
    x = trim(x, rate)
    return x[: int(max_seconds * rate)]


def trim(x, rate, floor_db=-50.0):
    if len(x) == 0:
        return x
    peak = float(np.max(np.abs(x)))
    if peak <= 0:
        return x[:0]
    env = np.abs(x) / peak
    above = np.flatnonzero(env > 10 ** (floor_db / 20))
    if len(above) == 0:
        return x[:0]
    start = max(0, above[0] - int(0.002 * rate))
    return x[start : above[-1] + 1]


def safe_name(bank_id):
    """The file name a bank is stored under; ASCII only, so every tool finds it the same way."""
    return re.sub(r"[^A-Za-z0-9._-]+", "_", bank_id)


@dataclass
class Sample:
    audio: np.ndarray
    note: object  # MIDI number (float) or None for unpitched hits
    velocity: float  # 0..1
    part: str  # the deepest hierarchy id this sample is (snare, hi-hat) or the entry itself
    name: str


@dataclass
class Bank:
    bank_id: str  # "<library>/<entry>[/<variant>]"; splits are made by library
    library: str
    entry: str
    licence: str
    kind: str  # "pitched", "hits" or "phrase"
    samples: list = field(default_factory=list)
    origin: str = ""

    def save(self, folder):
        os.makedirs(folder, exist_ok=True)
        safe = safe_name(self.bank_id)
        arrays = {f"s{i}": s.audio.astype(np.float16) for i, s in enumerate(self.samples)}
        np.savez(os.path.join(folder, safe + ".npz"), **arrays)
        meta = {
            "bank_id": self.bank_id, "library": self.library, "entry": self.entry, "licence": self.licence,
            "kind": self.kind, "origin": self.origin,
            "samples": [{"note": s.note, "velocity": s.velocity, "part": s.part, "name": s.name} for s in self.samples],
        }
        json.dump(meta, open(os.path.join(folder, safe + ".json"), "w"))

    @staticmethod
    def load(folder, safe):
        meta = json.load(open(os.path.join(folder, safe + ".json")))
        arrays = np.load(os.path.join(folder, safe + ".npz"))
        bank = Bank(meta["bank_id"], meta["library"], meta["entry"], meta["licence"], meta["kind"], origin=meta.get("origin", ""))
        for i, s in enumerate(meta["samples"]):
            # Kept as float16: a drum library is thousands of hits, and the renderer converts one at a time.
            bank.samples.append(Sample(arrays[f"s{i}"], s["note"], s["velocity"], s["part"], s["name"]))
        return bank


def load_banks(folder):
    names = sorted(f[:-5] for f in os.listdir(folder) if f.endswith(".json"))
    return [Bank.load(folder, n) for n in names]


def velocity_from_name(name):
    """A loudness layer number from a file name (vl3, _v12, pp/mf/ff), larger is louder; 0.7 if none is named.

    Libraries number their layers differently, so build_banks ranks them within each bank afterwards.
    """
    m = re.search(r"(?:_v|vl|vel)(\d+)(?!\d)", os.path.basename(name).lower())
    if m:
        return float(m.group(1))
    low = os.path.basename(name).lower()
    for word, v in (("_pp", 0.3), ("_p_", 0.45), ("_p.", 0.45), ("_mp", 0.55), ("_mf", 0.65), ("_ff", 1.0), ("_f_", 0.85), ("_f.", 0.85)):
        if word in low:
            return v
    return 0.7


def rank_velocities(bank):
    """Velocity layers ranked within each part of a bank onto 0.3..1.0, so every library speaks the same scale."""
    by_part = {}
    for s in bank.samples:
        by_part.setdefault(s.part, []).append(s)
    for group in by_part.values():
        levels = sorted({s.velocity for s in group})
        for s in group:
            s.velocity = 0.7 if len(levels) == 1 else 0.3 + 0.7 * levels.index(s.velocity) / (len(levels) - 1)
