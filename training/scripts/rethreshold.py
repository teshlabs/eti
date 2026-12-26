"""Choose each instrument's bar on the validation clips heard through a church only, and report on the test.

    python training/scripts/rethreshold.py RESULTS_DIR [--from church] [--precision 0.85]

hear_all.py set each bar on validation clips from all three ways of hearing pooled. Clips played as
recorded are easier, so the pooled bar let too many names through in a church: on the test songs through
a church, guitar was named on 57% of clips without one and a pad on 58%. A church is where Etí listens,
so here the bar is set on the church validation clips alone. Nothing here is chosen on test clips.

The validation block in scores.npz is, for each way of hearing in hear_all.HOW order: the validation songs,
then held-back-for-thresholds solos mixed into songs, then the same solos alone. The solo rows are found
by their labels: a solo heard alone is asked about nearly every instrument, a song only about a few.
"""

import argparse
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
import hear_all as ha  # noqa: E402

SETS = [("test", "OpenMIC test songs"), ("solo_in_song", "held-back solos and pads in test songs"), ("solo_alone", "held-back solos alone")]


def blocks(z):
    """Row ranges of each way of hearing inside the validation arrays."""
    n = len(z["valid_known"]) // len(ha.HOW)
    return {how: (i * n, (i + 1) * n) for i, how in enumerate(ha.HOW)}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("results")
    ap.add_argument("--from", dest="source", default="church", choices=ha.HOW)
    ap.add_argument("--precision", type=float, default=ha.PRECISION)
    ap.add_argument("--which", default="new", choices=["new", "old"])
    args = ap.parse_args(argv)
    ha.PRECISION = args.precision
    z = np.load(os.path.join(args.results, "scores.npz"))
    lo, hi = blocks(z)[args.source]
    p, y, k = z[f"valid_{args.which}"][lo:hi], z["valid_y"][lo:hi], z["valid_known"][lo:hi]
    t = {c: ha.pick(p[:, i], y[:, i], k[:, i]) for i, c in enumerate(ha.CLASSES)}
    out = {"thresholds": t, "chosen_on": f"validation, {args.source}", "precision_bar": args.precision, "sets": {}}
    for key, title in SETS:
        out["sets"][key] = {}
        for how in ha.HOW:
            tag = f"{key}_{how.replace(' ', '_')}"
            if f"{tag}_{args.which}" not in z.files:
                continue
            pp, yy, kk = z[f"{tag}_{args.which}"], z[f"{tag}_y"], z[f"{tag}_known"]
            out["sets"][key][how] = {c: ha.measure(pp[:, i], yy[:, i], kk[:, i], t[c]) for i, c in enumerate(ha.CLASSES)}
    json.dump(out, open(os.path.join(args.results, f"rethreshold-{args.which}-{args.source}.json"), "w"), indent=1)
    for c in ha.CLASSES:
        row = [f"{ha.SAY[c]:14s} bar {t[c] if t[c] is None else round(t[c], 2)}"]
        for how in ha.HOW:
            m = out["sets"]["test"].get(how, {}).get(c)
            if m and m.get("passes"):
                row.append(f"{how}: {m['found']:.0%} found, {m['named_when_not']:.0%} named when not, {m['right_when_named']:.0%} right")
            elif m:
                row.append(f"{how}: does not pass")
        print(" | ".join(row))


if __name__ == "__main__":
    main()
