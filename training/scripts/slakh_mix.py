"""Clips from the Slakh2100 songs fetch_slakh_ear.py kept, with a full answer key.

Each draw takes ten seconds of one song, keeps a random subset of its labelled tracks at random levels (so the
same song teaches many line-ups, a soft string pad under a loud band among them), and says for every class
whether it is playing, absent, or cannot be told. A class is playing when a track carrying it is within
PLAYING_DB of the loudest track over the clip, absent when no kept track carries it, and unknown when it is
only in a track softer than that, or a track that makes it unknowable (see fetch_slakh_ear.tags).
"""

import json
import os

import numpy as np

PLAYING_DB = -25.0
SILENT_RMS = 1e-4


def load(folder, split):
    """Every kept song of one split ("train", "validation" or "test"): its folder and its parts."""
    root = os.path.join(folder, split)
    if not os.path.isdir(root):
        return []
    out = []
    for name in sorted(os.listdir(root)):
        path = os.path.join(root, name, "song.json")
        if os.path.exists(path):
            out.append((os.path.join(root, name), json.load(open(path))))
    return out


def _read(folder, part):
    import soundfile as sf

    return sf.read(os.path.join(folder, part["file"]), dtype="float32")[0]


def draw(song, classes, n, rng, keep_all=False):
    """(clip, y, known) for one random line-up of one song, n samples long."""
    folder, meta = song
    parts = meta["parts"]
    length = int(meta["seconds"] * meta["rate"])
    start = int(rng.integers(0, max(1, length - n + 1)))
    if keep_all:
        chosen = list(range(len(parts)))
    else:
        chosen = [i for i in range(len(parts)) if rng.random() < 0.7] or [int(rng.integers(len(parts)))]
    audio, levels = [], []
    for i in chosen:
        x = _read(folder, parts[i])[start : start + n]
        x = np.pad(x, (0, n - len(x)))
        if not keep_all:
            x = x * 10 ** (rng.uniform(-8.0, 6.0) / 20)
        rms = float(np.sqrt(np.mean(x.astype(np.float64) ** 2)))
        audio.append(x)
        levels.append(rms)
    loud = max(levels)
    y = np.zeros(len(classes), np.float32)
    unknown = np.zeros(len(classes), bool)
    index = {c: j for j, c in enumerate(classes)}
    for i, rms in zip(chosen, levels):
        playing = rms > SILENT_RMS and 20 * np.log10(max(rms, 1e-12) / loud) >= PLAYING_DB
        for c in parts[i]["on"]:
            if c in index:
                if playing:
                    y[index[c]] = 1
                elif rms > SILENT_RMS:
                    unknown[index[c]] = True
        for c in parts[i]["unknown"]:
            if c in index and rms > SILENT_RMS:
                unknown[index[c]] = True
    known = np.where((y > 0) | ~unknown, 1.0, 0.0).astype(np.float32)
    clip = np.sum(audio, axis=0)
    return clip.astype(np.float32), y, known
