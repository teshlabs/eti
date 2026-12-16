"""Etí Church Bench: build the library from fetched recordings, make simulated church pieces, run the
shipped model and the app's own rules over them, choose thresholds on the validation split, fit
calibration, and score before and after on the test split.

    python training/scripts/run_bench.py AUDIO_DIR OUT_DIR [--pieces 40] [--seconds 40]

AUDIO_DIR is what fetch_sources.py wrote (clips and sources.json). OUT_DIR gets results.json, the
calibration file the app reads, and the markdown tables. Recordings are split by recording per entry
before anything is made, so no recording is in two sets. Test material is never used to choose or fit.
"""

import argparse
import json
import os
import subprocess
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from eti_training import bench, church, features, head, measure  # noqa: E402
from eti_training.session import read_wav  # noqa: E402

RATE = 16000
HERE = os.path.dirname(__file__)
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
PRECISION_FLOOR = 0.8
GRID = [round(x, 2) for x in np.arange(0.10, 0.96, 0.025)]
MIN_MATERIAL = 3  # recordings per entry before it has a test set at all


def drop_silence(x, rate, within_db=30.0, window=0.05):
    """Real clips hold gaps. The answer key says an entry is playing, so the gaps are cut out rather than labelled as playing."""
    n = int(window * rate)
    blocks = [x[i : i + n] for i in range(0, len(x) - n + 1, n)]
    if not blocks:
        return x
    level = np.array([np.sqrt(np.mean(b**2)) for b in blocks])
    keep = level >= level.max() * 10 ** (-within_db / 20)
    return np.concatenate([b for b, k in zip(blocks, keep) if k]) if keep.any() else x


def load_library(audio_dir):
    lib = church.SourceLibrary()
    for rec in json.load(open(os.path.join(audio_dir, "sources.json"))):
        wave, rate = read_wav(os.path.join(audio_dir, rec["file"]))
        wave = drop_silence(features.resample_to_16k(wave, rate), RATE)[: 12 * RATE]
        lib.add(church.Source(rec["source_id"], rec["entry"], wave, RATE, rec["licence"], rec["url"]))
    return lib


def random_arrangement(rng, entries, voices=(2, 4)):
    n = int(rng.integers(voices[0], voices[1] + 1))
    chosen = list(rng.choice(entries, size=min(n, len(entries)), replace=False))
    out = []
    for e in chosen:
        start = float(rng.uniform(0, 0.5))
        end = float(rng.uniform(start + 0.3, 1.0))
        out.append((str(e), start, end, float(rng.uniform(-14, 0))))
    return out


def make_pieces(lib, assignment, split, count, seconds, seed):
    ids = {i for i, s in assignment.items() if s == split}
    entries = sorted({s.entry for s in lib.sources if s.source_id in ids})
    rng = np.random.default_rng(seed)
    pieces = []
    for k in range(count):
        arrangement = random_arrangement(rng, entries)
        audio, key, settings = church.make_piece(lib, arrangement, seconds, RATE, seed=seed * 1000 + k, allowed_ids=ids)
        pieces.append((audio, key, settings))
    return pieces, entries


def run_model(pieces, session):
    """Per-frame class scores for every piece, with times offset so one file holds them all."""
    rows, keys, embs = [], [], []
    for k, (audio, key, _) in enumerate(pieces):
        peak = max(1e-9, float(np.max(np.abs(audio))))
        times, scores, emb = measure.frame_scores(session, audio / peak * 0.5)
        offset = 1000.0 * k
        keyed = {round((row["time"] + offset) / 0.01): {**row, "time": row["time"] + offset} for row in key}
        # Keep only frames that have an answer, so rows, keys and embeddings stay in step.
        for t, s, e in zip(times, scores, emb):
            row = keyed.get(round((float(t) + offset) / 0.01))
            if row is not None:
                rows.append({"time": float(t) + offset, "scores": s.tolist()})
                keys.append(row)
                embs.append(e)
    return rows, keys, np.array(embs, dtype=np.float32)


def predict(rows, work, calibration=None):
    path = os.path.join(work, "scores.json")
    json.dump({"rows": rows}, open(path, "w"))
    cmd = ["npx", "tsx", os.path.join(HERE, "predict_rules.mjs"), path]
    if calibration:
        cp = os.path.join(work, "calibration.tmp.json")
        json.dump(calibration, open(cp, "w"))
        cmd.append(cp)
    out = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, check=True).stdout
    return json.loads(out)


def truth_for(hier, rule_id, key_row):
    """Is this node playing in this key row? A node counts when it lies on the path of any playing entry:
    a snare makes "snare", "drum kit" and "drums" all true."""
    return any(rule_id in head.path_ids(hier, item["entry"]) for item in key_row["playing"])


def choose(hier, keys, preds, material):
    """Per rule entry: the lowest threshold whose precision on validation reaches the floor, and a Platt fit."""
    chosen = {}
    for rid in preds[0]["entry_scores"]:
        if rid not in hier:
            continue
        x = np.array([p["entry_scores"][rid] for p in preds])
        y = np.array([truth_for(hier, rid, k) for k in keys])
        if y.sum() < 20 or (~y).sum() < 20:
            continue
        pick = None
        for t in GRID:
            sel = x >= t
            if sel.sum() >= 10 and y[sel].mean() >= PRECISION_FLOOR:
                pick = t
                break
        a, b = fit_platt(x, y)
        chosen[rid] = {"presentAt": pick, "platt": {"a": a, "b": b}, "valPositives": int(y.sum()), "reachesFloorOnVal": pick is not None, "material": material.get(rid, 0)}
    return chosen


def fit_platt(x, y, iterations=800, rate=0.2):
    lx = np.log(np.clip(x, 1e-4, 1 - 1e-4) / (1 - np.clip(x, 1e-4, 1 - 1e-4)))
    a, b = 1.0, 0.0
    for _ in range(iterations):
        p = 1 / (1 + np.exp(-(a * lx + b)))
        err = p - y
        a -= rate * float(np.mean(err * lx))
        b -= rate * float(np.mean(err))
    return round(a, 4), round(b, 4)


def ece(p, y, bins=10):
    p, y = np.asarray(p), np.asarray(y, dtype=float)
    total = 0.0
    for k in range(bins):
        m = (p >= k / bins) & (p < (k + 1) / bins if k < bins - 1 else p <= 1)
        if m.any():
            total += m.mean() * abs(p[m].mean() - y[m].mean())
    return total


def pct(x):
    return "n/a" if x is None else f"{100 * x:.0f}%"


def logit(p):
    p = np.clip(p, 1e-4, 1 - 1e-4)
    return np.log(p / (1 - p))


def fused_probability(rules, headp, weights=(1.0, 1.6), prior=-1.0):
    """The same arithmetic as fuse() in packages/ml/src/fusion.ts, so thresholds chosen here hold in the app."""
    total, z, w_sum = prior, 0.0, 0.0
    z = prior
    if rules is not None:
        z += weights[0] * logit(rules)
        w_sum += weights[0]
    if headp is not None:
        z += weights[1] * logit(headp)
        w_sum += weights[1]
    return 1 / (1 + np.exp(-z / max(1.0, w_sum / 1.2)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("audio")
    ap.add_argument("out")
    ap.add_argument("--pieces", type=int, default=60)
    ap.add_argument("--train-pieces", type=int, default=160)
    ap.add_argument("--seconds", type=int, default=40)
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    hier = bench.load_hierarchy(os.path.join(HERE, "..", "hierarchy.json"))
    lib = load_library(args.audio)
    assignment, unsplit = church.split_sources(lib)
    material = {e: len({s.source_id for s in lib.for_entry(e)}) for e in lib.entries()}
    session = measure.load_session()

    train_pieces, _ = make_pieces(lib, assignment, "train", args.train_pieces, args.seconds, seed=3)
    val_pieces, _ = make_pieces(lib, assignment, "val", args.pieces, args.seconds, seed=1)
    test_pieces, _ = make_pieces(lib, assignment, "test", args.pieces, args.seconds, seed=2)
    hours = sum(len(p[0]) for p in test_pieces) / RATE / 3600

    # The head: nodes that have at least three recordings of themselves or of something below them.
    head_ids = sorted({n for e, m in material.items() if m >= MIN_MATERIAL for n in head.path_ids(hier, e)})
    trows, tkeys_, temb = run_model(train_pieces, session)
    vrows, vkeys, vemb = run_model(val_pieces, session)
    ytr, yva = head.label_matrix(hier, tkeys_, head_ids), head.label_matrix(hier, vkeys, head_ids)
    hw, hb, hloss = head.train(temb, ytr, vemb, yva)
    print(f"head: {len(head_ids)} outputs, validation log loss {hloss:.4f}", file=sys.stderr)

    # Rules alone: thresholds and Platt scaling chosen on validation.
    vpred = predict(vrows, args.out)
    vk, vp = bench.align(vkeys, vpred)
    chosen = choose(hier, vk, vp, material)
    vhead = head.probabilities(vemb, hw, hb)
    hindex = {n: i for i, n in enumerate(head_ids)}

    entries = {}
    for r, c in chosen.items():
        entries[r] = {"platt": c["platt"]}
        if c["presentAt"] is not None and r not in unsplit:
            entries[r]["presentAt"] = c["presentAt"]
    # Fusion: per node, the lowest fused probability whose validation precision reaches the floor.
    vrule = {r: np.array([p["entry_scores"].get(r, np.nan) for p in vp]) for r in head_ids}
    fusion_report = {}
    for n in head_ids:
        y = np.array([truth_for(hier, n, k) for k in vk])
        if y.sum() < 20 or (~y).sum() < 20 or n in unsplit:
            continue
        rs = vrule[n]
        rs = None if np.isnan(rs).all() else (applyplatt(rs, entries[n]["platt"]) if n in entries else rs)
        p = fused_probability(rs, vhead[: len(vk), hindex[n]])
        pick = next((t for t in GRID if (p >= t).sum() >= 10 and y[p >= t].mean() >= PRECISION_FLOOR), None)
        fusion_report[n] = {"fusedAt": pick, "valPositives": int(y.sum())}
        if pick is not None:
            entries.setdefault(n, {})["fusedAt"] = pick

    rules_cal = {"bench": "", "entries": {r: {"presentAt": e["presentAt"], "platt": e["platt"]} for r, e in entries.items() if "presentAt" in e}}
    fused_cal = {"bench": "", "fused": True, "entries": entries}

    test_rows, tkeys, test_emb = run_model(test_pieces, session)
    thead = head.probabilities(test_emb, hw, hb)
    for k, row in enumerate(test_rows):
        row["head"] = {n: float(thead[k, hindex[n]]) for n in head_ids}
    tk0, tp0 = bench.align(tkeys, predict(test_rows, args.out))
    fp = bench.bench_fingerprint(tk0)
    rules_cal["bench"] = fused_cal["bench"] = fp
    _, tp1 = bench.align(tkeys, predict(test_rows, args.out, rules_cal))
    _, tp2 = bench.align(tkeys, predict(test_rows, args.out, fused_cal))

    results = {"bench": bench.BENCH_VERSION, "fingerprint": fp, "test_hours": hours, "frames": len(tk0), "material": material, "unsplit": unsplit, "chosen": chosen, "fusion": fusion_report, "head_outputs": head_ids}
    tables = {}
    for depth in ("part", "instrument", "family"):
        tables[depth] = {"before": bench.score(hier, tk0, tp0, depth=depth), "rules": bench.score(hier, tk0, tp1, depth=depth), "fused": bench.score(hier, tk0, tp2, depth=depth)}
    results["tables"] = tables
    json.dump(results, open(os.path.join(args.out, "results.json"), "w"), indent=1, default=float)
    shipped = {"bench": fp, "entries": entries, "head": {"ids": head_ids, "weights": [np.round(hw[:, hindex[n]], 4).tolist() for n in head_ids], "bias": [round(float(hb[hindex[n]]), 4) for n in head_ids]}}
    json.dump(shipped, open(os.path.join(args.out, "church-calibration.json"), "w"), separators=(",", ":"))

    lines = [f"Measured on: simulated church audio built from real recordings. Bench {bench.BENCH_VERSION}, key {fp}, {len(tk0)} frames ({hours:.2f} hours), test split only. Recordings for training, validation and test are different recordings.", ""]
    for depth in ("part", "instrument", "family"):
        t = tables[depth]
        names = sorted(set(t["before"]["entries"]) | set(t["fused"]["entries"]))
        lines += [f"### Depth: {depth}", "", "| Entry | Recordings | Precision before | Precision rules | Precision fused | Recall before | Recall rules | Recall fused | Frames |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- |"]
        for e in names:
            m = [t[c]["entries"].get(e) for c in ("before", "rules", "fused")]
            frames = next((x["tp"] + x["fn"] for x in m if x), 0)
            mat = material.get(e)
            if mat is None:
                mat = len({s.source_id for x in lib.sources for s in [x] if e in head.path_ids(hier, x.entry)}) or ""
            note = "no test material" if e in unsplit else str(mat)
            lines.append(f"| {e} | {note} | " + " | ".join(pct(x and x["precision"]) for x in m) + " | " + " | ".join(pct(x and x["recall"]) for x in m) + f" | {frames} |")
        lines.append("")
    lines += ["### How loud in the mix (instrument depth)", "", "| Level | Recall before | Recall rules | Recall fused | Frames |", "| --- | --- | --- | --- | --- |"]
    for name in tables["instrument"]["fused"]["by_level"]:
        rr = [tables["instrument"][c]["by_level"][name][0] for c in ("before", "rules", "fused")]
        lines.append(f"| {name} | " + " | ".join(pct(x) for x in rr) + f" | {tables['instrument']['fused']['by_level'][name][1]} |")
    open(os.path.join(args.out, "tables.md"), "w").write("\n".join(lines))
    print("\n".join(lines))


def applyplatt(x, platt):
    return 1 / (1 + np.exp(-(platt["a"] * logit(x) + platt["b"])))


if __name__ == "__main__":
    main()
