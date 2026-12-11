"""From a table of labelled clips to embeddings ready for the heads.

The clip table (clips.csv) has one row per clip:
    path        file inside the clips folder, WAV
    church      a name or code for the church; used only to keep churches apart in the splits
    moment      one of labels.MOMENTS
    instruments instruments clearly audible, separated by "|", from labels.INSTRUMENTS, may be empty
    consent     yes or the consent form reference; rows without it are refused
"""

import csv

import numpy as np

from . import augment, features, labels


def read_table(path):
    rows = []
    with open(path, newline="", encoding="utf-8") as f:
        for i, row in enumerate(csv.DictReader(f), start=2):
            if not (row.get("consent") or "").strip():
                raise ValueError(f"Line {i}: no consent recorded for {row.get('path')}. Clips without consent are never used.")
            row["moment"] = labels.OLD_MOMENTS.get(row["moment"], row["moment"])
            if row["moment"] not in labels.MOMENTS:
                raise ValueError(f"Line {i}: unknown moment {row['moment']!r}")
            present = [p for p in (row.get("instruments") or "").split("|") if p]
            unknown = [p for p in present if p not in labels.INSTRUMENTS]
            if unknown:
                raise ValueError(f"Line {i}: unknown instrument {unknown}")
            rows.append({**row, "instruments": present})
    return rows


def embed_waveform(wave, rate, infer):
    """Embeddings and class scores for every patch of a clip. `infer(patches) -> (scores, embeddings)`."""
    patches = features.patches(features.log_mel_frames(features.resample_to_16k(wave, rate)))
    if len(patches) == 0:
        return np.zeros((0, 521)), np.zeros((0, 1024))
    return infer(patches.astype(np.float32))


def build(rows, load_wav, infer, copies=0, seed=0):
    """Return embeddings X, moment indices, instrument matrix and church names, one row per patch.

    `copies` extra augmented versions of each clip are embedded as well. Pass 0 for validation and
    test clips: those are judged on clips as recorded.
    """
    rng = np.random.default_rng(seed)
    xs, moments, presence, churches = [], [], [], []
    for row in rows:
        wave, rate = load_wav(row["path"])
        versions = [wave]
        for _ in range(copies):
            out, _ = augment.augment_clip(features.resample_to_16k(wave, rate), features.SAMPLE_RATE, rng)
            versions.append(out)
        for version, version_rate in zip(versions, [rate] + [features.SAMPLE_RATE] * copies):
            _, emb = embed_waveform(version, version_rate, infer)
            for e in emb:
                xs.append(e)
                moments.append(labels.MOMENTS.index(row["moment"]))
                presence.append([1.0 if name in row["instruments"] else 0.0 for name in labels.INSTRUMENTS])
                churches.append(row["church"])
    return np.array(xs), np.array(moments), np.array(presence), np.array(churches)
