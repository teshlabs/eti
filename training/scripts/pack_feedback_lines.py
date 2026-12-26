"""Packs one shard of feedback line data (tools/replay/src/feedback-lines-cli.ts) into a compressed .npz.

Each row is one line at one look: run index, time, pitch, the loop's true boost there, and the 16
numbers that describe the line. The runs' settings and truths go beside it as JSON. Usage:
    python3 pack_feedback_lines.py IN.jsonl OUT.npz
"""
import json
import sys

import numpy as np

src, dst = sys.argv[1], sys.argv[2]
runs, run_ix, t, hz, boost, feats = [], [], [], [], [], []
for i, line in enumerate(open(src)):
    d = json.loads(line)
    lines = d.pop("lines") or []
    runs.append(d)
    for x in lines:
        run_ix.append(i)
        t.append(x["t"])
        hz.append(x["frequency"])
        boost.append(x["boostDb"])
        feats.append(x["features"])
np.savez_compressed(
    dst,
    run=np.array(run_ix, np.int32),
    t=np.array(t, np.float32),
    hz=np.array(hz, np.float32),
    boost=np.array(boost, np.float32),
    features=np.array(feats, np.float32).reshape(len(feats), -1),
    runs=np.array(json.dumps(runs)),
)
print(f"{len(runs)} runs, {len(t)} rows")
