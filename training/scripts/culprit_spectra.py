"""Which part makes the sound harsh or muddy, judged from each part's spectrum as the splitter reads it.

    python training/scripts/culprit_spectra.py culprit-songs.jsonl [--out culprit-spectra.json]

Reads the songs culprit_check.py wrote (with --splitter). For the problem band (the octave around the
boosted frequency) Etí names the part that carries the largest share of that band's power in the room,
when its share is at least a set amount. Cutting that part's channel there takes most of the excess away.

Right means: when one part was boosted, the named part is that part; when the whole mix was boosted,
the named part truly carries at least half of the band, so cutting it fixes most of the problem.
Holding back is never wrong, only less useful; found is the share of songs given a right name.
The share needed is chosen on validation songs; test songs are measured once with that choice. The same
rule on the true part spectra (each stem on its own through the same room) shows what a perfect
splitter would reach.
"""

import argparse
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from eti_training import splitter_data as sd  # noqa: E402

PARTS = sd.PARTS
MIN_RISE = 2.0


def centres():
    import librosa

    return librosa.mel_frequencies(sd.N_MELS + 2, fmin=40, fmax=8000)[1:-1]


def leaning(spec_db, freq, f):
    """Per part: (tone in the band in dB over its whole power, share of the band's power)."""
    p = 10 ** (np.asarray(spec_db, dtype=float)[: len(PARTS)] / 10)
    sel = (f >= freq / np.sqrt(2)) & (f < freq * np.sqrt(2))
    band = p[:, sel].sum(1)
    tone = 10 * np.log10(band / np.maximum(p.sum(1), 1e-30) + 1e-30)
    share = band / max(band.sum(), 1e-30)
    return tone, share


def owner(r, key, f, min_share):
    tone, share = leaning(r[key], r["freq"], f)
    i = int(np.argmax(share))
    return PARTS[i] if share[i] >= min_share else None


def right(r, guess, f):
    if r["kind"] == "part":
        return guess == r.get("target_part")
    _, share = leaning(r["true_db"], r["freq"], f)
    return bool(share[PARTS.index(guess)] >= 0.5)


def score(rows, key, f, min_share):
    named = good = 0
    by = {}
    for r in rows:
        guess = owner(r, key, f, min_share)
        truth = r.get("target_part") if r["kind"] == "part" else "whole mix"
        b = by.setdefault(truth or "no part", {"songs": 0, "named": 0, "right": 0})
        b["songs"] += 1
        if guess is None:
            continue
        named += 1
        b["named"] += 1
        if right(r, guess, f):
            good += 1
            b["right"] += 1
    return {"songs": len(rows), "named": named, "right_when_named": round(good / named, 3) if named else None, "found": round(good / len(rows), 3) if rows else None, "by_part": by}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("songs")
    ap.add_argument("--out", default="culprit-spectra.json")
    args = ap.parse_args()
    rows = [json.loads(line) for line in open(args.songs)]
    rows = [r for r in rows if "split_db" in r and r["rise_db"] >= MIN_RISE]
    f = centres()
    val = [r for r in rows if r["split"] == "val"]
    test = [r for r in rows if r["split"] == "test"]
    report = {"songs_with_a_real_problem": {"val": len(val), "test": len(test)}}
    for key, label in (("split_db", "splitter"), ("true_db", "true parts")):
        best = None
        for m in (0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9):
            s = score(val, key, f, m)
            if s["named"] >= 15 and s["right_when_named"] >= 0.85 and (best is None or s["found"] > best[1]):
                best = (m, s["found"])
        entry = {"share_chosen_on_validation": best[0] if best else None}
        if best:
            entry["val"] = score(val, key, f, best[0])
            entry["test"] = score(test, key, f, best[0])
        entry["test_at_half"] = score(test, key, f, 0.5)
        report[label] = entry
    json.dump(report, open(args.out, "w"), indent=1)
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
