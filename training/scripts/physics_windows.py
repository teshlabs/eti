"""Cut bench windows for the physics check, for physics_bench.ts to score.

    python training/scripts/physics_windows.py BENCH_DIR SPLIT OUT_DIR [--max-neg N]

Writes OUT_DIR/SPLIT.i16 (one 0.975 s window of 16 kHz audio per bench hop, int16, the window the
ear saw) and OUT_DIR/SPLIT.json (per window: piece, hop, whether a talking drum plays, whether
anything struck plays, whether a voice plays). Every talking-drum window is kept; other windows are
sampled, so the file stays small.
"""
import argparse
import glob
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
HIER = {x["id"]: x for x in json.load(open(os.path.join(os.path.dirname(__file__), "..", "hierarchy.json")))}
IDS = sorted(HIER)
HOP, WIN = 7680, 15600


def family(i):
    return HIER[i]["family"]


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("bench")
    ap.add_argument("split")
    ap.add_argument("out")
    ap.add_argument("--max-neg", type=int, default=6000)
    a = ap.parse_args(argv)
    rng = np.random.default_rng(7)
    td = IDS.index("talking-drum")
    struck = [k for k, i in enumerate(IDS) if family(i) in ("percussion", "drums")]
    voice = [k for k, i in enumerate(IDS) if family(i) == "voices"]
    pos, neg = [], []
    files = sorted(glob.glob(os.path.join(a.bench, "pieces", a.split, "*.npz")))
    for f in files:
        z = np.load(f)
        key = z["key"].astype(np.float32) > -90
        for h in range(len(key)):
            row = (os.path.basename(f), h, bool(key[h, td]), bool(key[h, struck].any()), bool(key[h, voice].any()))
            (pos if row[2] else neg).append(row)
    take = [neg[i] for i in rng.choice(len(neg), size=min(a.max_neg, len(neg)), replace=False)]
    rows = sorted(pos + take)
    os.makedirs(a.out, exist_ok=True)
    with open(os.path.join(a.out, a.split + ".i16"), "wb") as out:
        cur, audio = None, None
        for name, h, *_ in rows:
            if name != cur:
                cur, audio = name, np.load(os.path.join(a.bench, "pieces", a.split, name))["audio16k"]
            w = np.zeros(WIN, np.int16)
            seg = audio[h * HOP : h * HOP + WIN]
            w[: len(seg)] = seg
            out.write(w.astype("<i2").tobytes())
    # Others were sampled, so each one stands for this many windows when precision is counted.
    weight = len(neg) / max(1, len(take))
    out_rows = [{"piece": r[0], "hop": r[1], "talkingDrum": r[2], "struck": r[3], "voice": r[4]} for r in rows]
    json.dump({"negativeWeight": weight, "rows": out_rows}, open(os.path.join(a.out, a.split + ".json"), "w"))
    print(f"{a.split}: {len(pos)} talking-drum windows, {len(take)} others")


if __name__ == "__main__":
    main()
