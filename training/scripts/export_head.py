"""Turn a head trained by evaluate_bench.py into the two files the app loads.

    python training/scripts/export_head.py RESULTS_DIR apps/web/public/models/church-head [PHYSICS_JSON] [SELECTION_JSON]

Writes church-head.json (shapes, ids, Platt scaling and thresholds) and church-head.bin (mean, std
and the two layers' weights as little-endian float16, in the order packages/ml/src/head-mlp.ts reads).
"""
import json
import os
import sys

import numpy as np


def main(argv=None):
    argv = argv or sys.argv[1:]
    src, out = argv[0], argv[1]
    r = json.load(open(os.path.join(src, "results.json")))
    z = np.load(os.path.join(src, "head.npz"))
    ids = [str(i) for i in z["ids"]]
    w1, b1, w2, b2 = z["1.weight"], z["1.bias"], z["4.weight"], z["4.bias"]
    hidden, inputs = w1.shape
    assert inputs % 2 == 0 and w2.shape == (len(ids), hidden)
    std = np.maximum(z["std"], 1e-3)
    meta = {
        "format": "eti-mlp-head",
        "version": 1,
        "ear": r["ear"],
        "ids": ids,
        "embedding": inputs // 2,
        "hidden": int(hidden),
        "context": int(r["context"]),
        "platt": {k: {"a": round(float(v[0]), 5), "b": round(float(v[1]), 5)} for k, v in r["platt"].items()},
        "thresholds": {k: (None if v is None else round(float(v), 4)) for k, v in r["thresholds"].items()},
        "weights": os.path.basename(out) + ".bin",
        "bench": "Eti Church Bench, round 3",
        # The app applies the same family-consistency rule the bench scored with.
        "consistent": bool(r.get("consistent", False)),
    }
    # The talking-drum glide cutoff, measured by physics_bench.ts on the validation split. Only kept when
    # the measurement said the check helps; otherwise the physics check stays off in the app.
    for extra in argv[2:]:
        got = json.load(open(extra))
        if "cutoff" in got:
            meta["physicsCutoff"] = got.get("cutoff")
        if "rules_for" in got:
            # Chosen on OpenMIC selection clips by realmix_eval.py --select.
            meta["rulesFor"] = sorted(got["rules_for"])
    parts = [z["mean"], std, w1, b1, w2, b2]
    blob = np.concatenate([p.astype(np.float32).ravel() for p in parts]).astype("<f2")
    if not np.all(np.isfinite(blob)):
        raise SystemExit("weights overflow float16")
    blob.tofile(out + ".bin")
    json.dump(meta, open(out + ".json", "w"), indent=1)
    print(f"{out}.json and .bin: {len(ids)} ids, input {inputs}, hidden {hidden}, {blob.nbytes / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
