"""Church Bench numbers for what ships: the head, with the entries chosen for the rules read by the rules.

    python training/scripts/shipped_bench.py BENCH_DIR RESULTS_DIR SELECTION_JSON CALIBRATION_JSON OUT.md

RESULTS_DIR is an evaluate_bench.py run made with --save-pred. The rules' reading is computed again in
the app's own TypeScript on the same test hops, so before, head and shipped are scored on identical sound
with the same unknown hops left out.
"""
import json
import os
import sys
import tempfile

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import evaluate_bench as ev  # noqa: E402


def main(argv=None):
    bench, results, selection, cal, out = (argv or sys.argv[1:])[:5]
    r = json.load(open(os.path.join(results, "results.json")))
    z = np.load(os.path.join(results, "pred.npz"))
    p, true, levels, known = z["p"].astype(np.float32), z["true"], z["levels"].astype(np.float32), z["known"]
    th = z["thresholds"]
    head = np.zeros_like(true)
    for n in r["trained"]:
        c = ev.COL[n]
        if not np.isnan(th[c]):
            head[:, c] = p[:, c] >= th[c]
    if r.get("consistent"):
        for depth in ("instrument", "part"):
            for n in r["trained"]:
                par = ev.HIER[n]["parent"]
                if ev.HIER[n]["depth"] == depth and par in r["trained"] and r["thresholds"].get(par) is not None:
                    head[:, ev.COL[n]] &= head[:, ev.COL[par]]
    yam = ev.load_split(bench, "test", "yamnet", 0, r.get("max_index"))
    assert len(yam[0]) == len(true), "the test split changed since the run"
    rules = ev.before_reading(cal, yam[2], yam[0], tempfile.mkdtemp())
    rules_for = json.load(open(selection))["rules_for"]
    # As in the app: the rules also keep every entry the head cannot claim (not trained, or a null threshold).
    rules_for = sorted(set(rules_for) | {n for n in ev.IDS if r["thresholds"].get(n) is None})
    shipped = head.copy()
    cols = [ev.COL[n] for n in rules_for]
    shipped[:, cols] = rules[:, cols]
    scores = {k: ev.score(v, true, levels, known) for k, v in (("before", rules), ("head", head), ("shipped", shipped))}
    named = {k: [n for n in ev.IDS if ev.HIER[n]["depth"] != "family" and s[n]["precision"] is not None and s[n]["precision"] >= ev.PRECISION_TARGET
                 and s[n]["tp"] >= ev.MIN_TP and (s[n]["recall_near"] or 0) >= ev.RECALL_TARGET] for k, s in scores.items()}
    json.dump({"rules_for": rules_for, "scores": scores, "named": named}, open(out.replace(".md", ".json"), "w"), indent=1)
    lines = [f"Rules keep: {', '.join(rules_for) or 'nothing'}.", "",
             f"Named (instrument and part depth, 80 % precision, {ev.MIN_TP} correct hops, 50 % recall within 6 dB): before {len(named['before'])}, "
             f"head {len(named['head'])}, shipped {len(named['shipped'])}: {', '.join(named['shipped'])}.", ""]
    for depth in ("family", "instrument", "part"):
        lines += [f"### {depth}", "", "| Entry | Precision before | Recall before | Precision head | Recall head | Precision shipped | Recall shipped | Recall within 6 dB, shipped | Named |",
                  "| --- | --- | --- | --- | --- | --- | --- | --- | --- |"]
        for n in ev.IDS:
            if ev.HIER[n]["depth"] != depth or scores["shipped"][n]["frames"] == 0:
                continue
            b, h, s = scores["before"][n], scores["head"][n], scores["shipped"][n]
            lines.append(f"| {n}{' (rules)' if n in rules_for else ''} | {ev.pct(b['precision'])} | {ev.pct(b['recall'])} | {ev.pct(h['precision'])} | {ev.pct(h['recall'])} | "
                         f"{ev.pct(s['precision'])} | {ev.pct(s['recall'])} | {ev.pct(s['recall_near'])} | {'yes' if n in named['shipped'] else ''} |")
        lines.append("")
    open(out, "w").write("\n".join(lines))
    print("\n".join(lines[:3]))


if __name__ == "__main__":
    main()
