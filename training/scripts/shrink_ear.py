"""Shrink the retrained ear to 8-bit weights and show what it costs, instrument by instrument.

    python training/scripts/shrink_ear.py RESULTS_DIR OPENMIC_DIR OUT_DIR [--rirs DIR] [--limit N]

Daniel's condition for anything on the phone (23 Dec 2026): files under 15 MB, and shrinking may cost at
most a little accuracy, or he sees the numbers first. The float ear is about 16.5 MB; with 8-bit weights
(ONNX Runtime dynamic quantisation) it is about 4.6 MB. This scores the OpenMIC test songs, heard the same
three ways with the same draws as hear_all.py, with both files and the same thresholds, and reports for
each instrument found when playing and named when not, before and after shrinking.
"""

import argparse
import json
import multiprocessing as mp
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
import hear_all as ha  # noqa: E402


def scores(sessions, clips, batch=8):
    """Every session's scores over the same clips, read once as a stream so a test set never sits in memory."""
    out, buf = [[] for _ in sessions], []

    def run():
        x = np.stack(buf)
        for o, s in zip(out, sessions):
            o.append(s.run(["scores"], {"audio": x})[0])
        buf.clear()

    for x in clips:
        buf.append(x)
        if len(buf) == batch:
            run()
    if buf:
        run()
    return [np.concatenate(o) for o in out]


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("results")
    ap.add_argument("openmic")
    ap.add_argument("out")
    ap.add_argument("--rirs")
    ap.add_argument("--limit", type=int, default=0)
    args = ap.parse_args(argv)
    import onnxruntime as ort
    from onnxruntime.quantization import QuantType, quantize_dynamic

    os.makedirs(args.out, exist_ok=True)
    src = os.path.join(args.results, "hear-all.onnx")
    small = os.path.join(args.out, "whole-ear.onnx")
    quantize_dynamic(src, small, weight_type=QuantType.QUInt8)
    cfg = json.load(open(os.path.join(args.results, "hear-all-classes.json")))
    classes, thresholds = cfg["classes"], cfg["thresholds"]
    big_s = ort.InferenceSession(src, providers=["CPUExecutionProvider"])
    small_s = ort.InferenceSession(small, providers=["CPUExecutionProvider"])
    test = next(os.path.join(args.openmic, f) for f in os.listdir(args.openmic) if f.endswith(".parquet") and "test" in f)
    rows = ha.openmic_rows(test)[: args.limit or None]
    ha.RIRS = ha.load_rirs(args.rirs) if args.rirs else None
    report = {"float_mb": round(os.path.getsize(src) / 1e6, 1), "small_mb": round(os.path.getsize(small) / 1e6, 1), "how": {}}
    for how in ha.HOW:
        seed = ha.SEEDS["test"] + ha.HOW.index(how) * 100_000
        jobs = [(r[1], how, seed + j) for j, r in enumerate(rows)]
        with mp.get_context("fork").Pool(3) as pool:
            big, sm = scores([big_s, small_s], pool.imap(ha._heard_row, jobs, chunksize=4))
        y = np.stack([(r[2] >= 0.5).astype(np.float32) for r in rows])
        k = np.stack([r[3] for r in rows])
        report["how"][how] = {}
        for i, c in enumerate(classes):
            t = thresholds.get(c)
            a, b = ha.measure(big[:, i], y[:, i], k[:, i], t), ha.measure(sm[:, i], y[:, i], k[:, i], t)
            if a and a.get("passes"):
                report["how"][how][c] = {"float": a, "small": b}
        print(f"{how}: done", flush=True)
    json.dump(report, open(os.path.join(args.out, "shrink.json"), "w"), indent=1)
    lines = [f"# The ear with 8-bit weights: {report['float_mb']} MB to {report['small_mb']} MB", "",
             "| Instrument | Heard | Float: found / named when not | 8-bit: found / named when not |", "| --- | --- | --- | --- |"]
    for how, per in report["how"].items():
        for c, m in per.items():
            f, s = m["float"], m["small"]
            lines.append(f"| {ha.SAY.get(c, c)} | {how} | {f['found']:.0%} / {f['named_when_not']:.0%} | {s['found']:.0%} / {s['named_when_not']:.0%} |")
    open(os.path.join(args.out, "shrink.md"), "w").write("\n".join(lines) + "\n")
    json.dump({"classes": classes, "thresholds": thresholds}, open(os.path.join(args.out, "whole-ear.json"), "w"), indent=1)
    print("\n".join(lines))


if __name__ == "__main__":
    main()
