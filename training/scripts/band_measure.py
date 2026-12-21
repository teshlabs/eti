"""The shipped band head, at the bars chosen in the app's own code, measured on real songs.

    python training/scripts/band_measure.py DATA_DIR HEAD_DIR OUT_DIR --takes '{"mn10": {...}, "yamnet": {...}}'

band-tune-cli.ts chooses each bar on solo recordings so that nothing is named that is not playing more
often than round 5 does. This says what those bars give on band songs: OpenMIC-2018 test clips (CC BY
4.0) as recorded and through a measured church, and IRMAS testing part 1 (CC BY-NC-SA 3.0, measured
only). Head alone, per entry, as band_head.py reports it. Reads the cached embeddings band_shards.py
made (DATA_DIR/embeddings) and the exported head files in HEAD_DIR.
"""

import argparse
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(__file__)
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
import band_head as bh  # noqa: E402
import evaluate_bench as ev  # noqa: E402
import music_head as mh  # noqa: E402


def load(head_dir, name):
    meta = json.load(open(os.path.join(head_dir, f"{name}.json")))
    blob = np.fromfile(os.path.join(head_dir, meta["weights"]), dtype="<f2").astype(np.float32)
    d, h, k = meta["embedding"] * 2, meta["hidden"], len(meta["ids"])
    out, at = {}, 0
    for key, size in [("mean", d), ("std", d), ("w1", h * d), ("b1", h), ("w2", k * h), ("b2", k)]:
        out[key] = blob[at : at + size]
        at += size
    out["w1"], out["w2"] = out["w1"].reshape(h, d), out["w2"].reshape(k, h)
    out["platt"] = {i: (v["a"], v["b"]) for i, v in meta["platt"].items()}
    out["ear"] = meta["ear"]
    return out


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("data")
    ap.add_argument("heads")
    ap.add_argument("out")
    ap.add_argument("--takes", required=True)
    args = ap.parse_args(argv)
    takes = json.loads(args.takes)
    cache = os.path.join(args.data, "embeddings")
    sets = [("OpenMIC test, as recorded", "test.npz", mh.clip_rows), ("OpenMIC test, through a church", "test-church-rooms.npz", mh.clip_rows),
            ("IRMAS, as recorded", "irmas.npz", bh.irmas_rows), ("IRMAS, through a church", "irmas-church-rooms.npz", bh.irmas_rows)]
    md, report = ["# Band head at the shipped bars, on real songs", ""], {}
    for ear, name in (("mn10", "music-head"), ("yamnet", "music-head-yamnet")):
        h = load(args.heads, name)
        md += [f"## Ear: {ear}", "", "Bars: " + json.dumps(takes[ear]), ""]
        report[ear] = {}
        for title, f, fn in sets:
            z = dict(np.load(os.path.join(cache, f), allow_pickle=True))
            stats = bh.head_alone(z, h, takes[ear], fn)
            report[ear][title] = stats
            md += [f"### {title}", "", "| Entry | Clips with it | Precision | Recall |", "| --- | --- | --- | --- |"]
            for n in takes[ear]:
                p, rec, pos = bh.fmt(stats.get(n))
                md.append(f"| {ev.HIER[n].get('label', n)} | {pos} | {p} | {rec} |")
            md.append("")
    os.makedirs(args.out, exist_ok=True)
    json.dump(report, open(os.path.join(args.out, "band-measure.json"), "w"), indent=1, default=float)
    open(os.path.join(args.out, "band-measure.md"), "w").write("\n".join(md) + "\n")
    print("\n".join(md))


if __name__ == "__main__":
    main()
