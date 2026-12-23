"""How far past the call line the splitter's reading must be before Etí speaks, chosen on validation halls.

    python training/scripts/tune_calls.py RESULTS_DIR [--test]

train_splitter.py scores a call as right when, among the moments a part truly needs one, the reading
points the same way. That says nothing about the calls Etí would make when nothing was needed: on the
test halls the first run called a change in 35 to 57% of the moments where the part sat where it should.
A volunteer only sees the calls that are made, so the measure that matters is: when Etí speaks, is it
right? This finds, per part, the smallest extra margin over the call line at which at least 85% of the
calls made on the validation halls are right (the part truly is off by the call line, in that direction),
then reports on the test halls: calls right when made, needed calls made, and needless calls.

Nothing is tuned on the test halls; --test only reports them.
"""

import argparse
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
from eti_training import splitter as S  # noqa: E402
from eti_training.splitter_data import PARTS  # noqa: E402

CALL_DB = 3.0
QUIET_DB = 1.5
BAR = 0.85
MARGINS = [0.0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 4.0, 5.0, 6.0, 8.0]
MIN_CALLS = 20


def calls(est, tru, play, target, part, against, margin):
    """(right when made, needed calls made, needless calls) for one part at one margin."""
    e, t = S.relative(est, against)[part], S.relative(tru, against)[part]
    k = PARTS.index(part)
    ok = play[:, k] & (play[:, 0] if against == "voice" else True)
    e, t = e[ok] - target, t[ok] - target
    made = np.abs(e) >= CALL_DB + margin
    need = np.abs(t) >= CALL_DB
    right = made & need & (np.sign(e) == np.sign(t))
    calm = np.abs(t) < QUIET_DB
    return {
        "made": int(made.sum()),
        "right_when_made": float(right.sum() / made.sum()) if made.any() else None,
        "needed_made": float(right.sum() / need.sum()) if need.any() else None,
        "needless": float((made & calm).sum() / calm.sum()) if calm.any() else None,
    }


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("results")
    ap.add_argument("--test", action="store_true")
    args = ap.parse_args(argv)
    targets = json.load(open(os.path.join(args.results, "report.json")))["targets"]
    va = np.load(os.path.join(args.results, "val-levels.npz"))
    te = np.load(os.path.join(args.results, "test-levels.npz")) if args.test else None
    out = {}
    for against in ("band", "voice"):
        for part, target in targets[against].items():
            if part == "other" and against == "voice":
                continue
            chosen = None
            for m in MARGINS:
                v = calls(va["est"], va["truth"], va["play"].astype(bool), target, part, against, m)
                if v["made"] >= MIN_CALLS and (v["right_when_made"] or 0) >= BAR:
                    chosen = (m, v)
                    break
            row = {"margin_db": chosen[0] if chosen else None, "validation": chosen[1] if chosen else None}
            if te is not None and chosen:
                row["test"] = calls(te["est"], te["truth"], te["play"].astype(bool), target, part, against, chosen[0])
            out[f"{part} against {against}"] = row
    json.dump(out, open(os.path.join(args.results, "call-margins.json"), "w"), indent=1)
    for k, r in out.items():
        t = r.get("test")
        if r["margin_db"] is None:
            print(f"{k}: does not reach {BAR:.0%} at any margin")
        elif t:
            print(f"{k}: margin {r['margin_db']} dB; test right when made {t['right_when_made']:.0%}, needed calls made {t['needed_made']:.0%}, needless {t['needless']:.0%} ({t['made']} calls)")
        else:
            print(f"{k}: margin {r['margin_db']} dB")


if __name__ == "__main__":
    main()
