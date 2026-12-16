"""Score predictions against an answer key and print the table.

  python scripts/score_bench.py key.json predictions.json [--depth instrument] [--label "simulated church"]

key.json is a list of rows (or {"rows": [...]}) from church.make_piece or session_to_bench.py.
predictions.json is what scripts/predict_rules.mjs prints. The label is printed on the table, because
every figure must say what it was measured on.
"""

import argparse
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from eti_training import bench  # noqa: E402


def pct(x):
    return "n/a" if x is None else f"{100 * x:.0f}%"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("key")
    ap.add_argument("predictions")
    ap.add_argument("--depth", default="instrument", choices=["family", "instrument", "part"])
    ap.add_argument("--label", default="simulated church")
    ap.add_argument("--hierarchy", default=os.path.join(os.path.dirname(__file__), "..", "hierarchy.json"))
    a = ap.parse_args()
    hier = bench.load_hierarchy(a.hierarchy)
    key = json.load(open(a.key))
    key = key["rows"] if isinstance(key, dict) else key
    keys, preds = bench.align(key, json.load(open(a.predictions)))
    result = bench.score(hier, keys, preds, depth=a.depth)
    print(f"Measured on: {a.label}. Bench {bench.BENCH_VERSION}, key {bench.bench_fingerprint(keys)}, {len(keys)} frames, depth {a.depth}.\n")
    print("| Entry | Precision | Recall | F1 | Frames |\n| --- | --- | --- | --- | --- |")
    for entry, m in result["entries"].items():
        print(f"| {entry} | {pct(m['precision'])} | {pct(m['recall'])} | {pct(m['f1'])} | {m['tp'] + m['fn']} |")
    print("\n| Family | Precision | Recall | F1 |\n| --- | --- | --- | --- |")
    for fam, m in bench.by_family(hier, result["entries"]).items():
        print(f"| {fam} | {pct(m['precision'])} | {pct(m['recall'])} | {pct(m['f1'])} |")
    print("\n| How loud in the mix | Recall | Frames |\n| --- | --- | --- |")
    for name, (r, n) in result["by_level"].items():
        print(f"| {name} | {pct(r)} | {n} |")


if __name__ == "__main__":
    main()
