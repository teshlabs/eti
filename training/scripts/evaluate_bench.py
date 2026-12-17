"""Trains the instrument head on a rendered bench, calibrates it, chooses thresholds on validation and
scores the held-out test split, with the confusion that explains every miss.

    python training/scripts/evaluate_bench.py BENCH_DIR OUT_DIR --ear yamnet [--hidden 256] [--context 4]
        [--before apps/web/public/models/church-calibration.json]

BENCH_DIR is what render_bench.py wrote. OUT_DIR gets results.json (every number below), tables.md,
confusion.md, the head weights (head.npz) and, with --before, the same test frames read the way the
app read them before this round, so before and after are measured on identical sound.

Definitions, so every published figure can be checked:
- A node (family, instrument or part) is true in a hop when any id playing in that hop lies at or
  below it in the hierarchy, at a level of -40 dB or more relative to the mix.
- "Within 6 dB of the loudest" means the node's own level is no more than 6 dB under the loudest
  id playing in that hop.
- Precision and recall are counted over hops of the test split only.
- An entry is "named" when its test precision is at least 80% with at least 50 correct hops, and its
  recall within 6 dB of the loudest is at least 50%.
"""

import argparse
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from eti_training import bench  # noqa: E402

HERE = os.path.dirname(__file__)
HIER = bench.load_hierarchy(os.path.join(HERE, "..", "hierarchy.json"))
IDS = sorted(HIER)
PRECISION_TARGET = 0.80
RECALL_TARGET = 0.50
MIN_TP = 50


def descendants():
    out = {n: {n} for n in IDS}
    for n in IDS:
        p = HIER[n]["parent"]
        while p is not None:
            out[p].add(n)
            p = HIER[p]["parent"]
    return out


DESC = descendants()
COL = {n: i for i, n in enumerate(IDS)}


def load_split(bench_dir, split, ear, context, max_index=None):
    folder = os.path.join(bench_dir, "pieces", split)
    xs, keys, scores, piece_of = [], [], [], []
    files = sorted(f for f in os.listdir(folder) if f.endswith(".npz") and (max_index is None or int(f[:-4]) < max_index))
    for i, f in enumerate(files):
        try:
            z = np.load(os.path.join(folder, f))
            z["key"]
        except Exception as e:  # noqa: BLE001  a piece still being written is left out, and said so
            print(f"left out {split}/{f}: {e!r}", flush=True)
            continue
        ears = ear.split("+")
        if any(f"{m}_emb" not in z for m in ears):
            continue
        # "yamnet+mn10": both ears' embeddings side by side, the order the app concatenates them in.
        n0 = min(len(z[f"{m}_emb"]) for m in ears)
        e = np.hstack([z[f"{m}_emb"][:n0].astype(np.float32) for m in ears])
        n = min(len(e), len(z["key"]))
        e = e[:n]
        if context:
            # The mean of the previous hops: a second or two of what came before, as a player's ear has.
            c = np.cumsum(np.vstack([np.zeros((1, e.shape[1]), np.float32), e]), axis=0)
            lo = np.maximum(0, np.arange(n) - context)
            prev = (c[np.arange(n)] - c[lo]) / np.maximum(1, np.arange(n) - lo)[:, None]
            prev[0] = e[0]
            e = np.hstack([e, prev])
        # Kept as float16, as stored: the full train split in float32 with its context does not fit beside the renderer.
        xs.append(e.astype(np.float16))
        keys.append(z["key"][:n].astype(np.float32))
        scores.append(z["yamnet_scores"][:n].astype(np.float16) if "yamnet_scores" in z else np.zeros((n, 521), np.float16))
        piece_of.append(np.full(n, i))
    if not xs:
        return None
    x = np.concatenate(xs)
    del xs
    return x, np.vstack(keys), np.concatenate(scores).astype(np.float32), np.concatenate(piece_of), files


def truth(key):
    """[hops, nodes] booleans, and each node's own level in dB ([hops, nodes], -99 when absent)."""
    levels = np.full(key.shape, -99.0, dtype=np.float32)
    for n in IDS:
        cols = [COL[d] for d in DESC[n]]
        levels[:, COL[n]] = key[:, cols].max(axis=1)
    return levels > -40.5, levels


def train_head(x, y, vx, vy, hidden, epochs=60, seed=0, mask=None, vmask=None):
    import torch

    torch.manual_seed(seed)
    # Statistics in float64 over chunks; inputs normalised a batch at a time, so the float16 features are never copied whole.
    total = np.zeros(x.shape[1]); square = np.zeros(x.shape[1])
    for i in range(0, len(x), 16384):
        c = x[i : i + 16384].astype(np.float64)
        total += c.sum(0)
        square += (c * c).sum(0)
    mean = (total / len(x)).astype(np.float32)
    std = (np.sqrt(np.maximum(square / len(x) - mean.astype(np.float64) ** 2, 0)) + 1e-3).astype(np.float32)

    def norm(rows):
        return torch.from_numpy(((rows.astype(np.float32) - mean) / std).astype(np.float32))

    yt = torch.from_numpy(y.astype(np.float32))
    # A mask of 0 leaves a hop out of one entry's loss: present, but too far under the mix to be a fair
    # example either way. Without a mask every hop counts.
    mt = torch.from_numpy((np.ones(y.shape, np.float32) if mask is None else mask).astype(np.float32))
    vmt = torch.from_numpy((np.ones(vy.shape, np.float32) if vmask is None else vmask).astype(np.float32))
    vxt = norm(vx)
    vyt = torch.from_numpy(vy.astype(np.float32))
    d = x.shape[1]
    k = y.shape[1]
    if hidden:
        net = torch.nn.Sequential(torch.nn.Dropout(0.2), torch.nn.Linear(d, hidden), torch.nn.ReLU(), torch.nn.Dropout(0.3), torch.nn.Linear(hidden, k))
    else:
        net = torch.nn.Sequential(torch.nn.Dropout(0.1), torch.nn.Linear(d, k))
    pos = yt.mean(0).clamp(1e-3, 0.999)
    weight = ((1 - pos) / pos).clamp(1, 20).sqrt()  # rare entries count for more, but not so much that precision collapses
    bce = torch.nn.BCEWithLogitsLoss(pos_weight=weight, reduction="none")

    def loss_fn(z, t, m):
        return (bce(z, t) * m).sum() / m.sum().clamp(min=1)
    opt = torch.optim.AdamW(net.parameters(), lr=1e-3, weight_decay=1e-3)
    best, best_state, bad = 1e9, None, 0
    batch = 1024
    for epoch in range(epochs):
        net.train()
        perm = torch.randperm(len(x))
        for i in range(0, len(x), batch):
            idx = perm[i : i + batch]
            opt.zero_grad()
            loss = loss_fn(net(norm(x[idx.numpy()])), yt[idx], mt[idx])
            loss.backward()
            opt.step()
        net.eval()
        with torch.no_grad():
            vl = float(loss_fn(net(vxt), vyt, vmt))
        if vl < best - 1e-4:
            best, best_state, bad = vl, {k_: v.clone() for k_, v in net.state_dict().items()}, 0
        else:
            bad += 1
            if bad >= 6:
                break
    net.load_state_dict(best_state)
    net.eval()
    return net, mean, std, best


def logits(net, mean, std, x):
    import torch

    with torch.no_grad():
        out = []
        for i in range(0, len(x), 8192):
            out.append(net(torch.from_numpy(((x[i : i + 8192] - mean) / std).astype(np.float32))).numpy())
    return np.vstack(out)


def platt(z, y, iterations=300):
    """Per-node a*z+b fitted on validation by Newton steps, so a reported 80% means about 80%."""
    a, b = 1.0, 0.0
    for _ in range(iterations):
        p = 1 / (1 + np.exp(-(a * z + b)))
        g = np.array([np.mean((p - y) * z), np.mean(p - y)])
        w = p * (1 - p)
        h = np.array([[np.mean(w * z * z), np.mean(w * z)], [np.mean(w * z), np.mean(w)]]) + 1e-6 * np.eye(2)
        step = np.linalg.solve(h, g)
        a, b = a - step[0], b - step[1]
        if np.abs(step).max() < 1e-6:
            break
    return float(a), float(b)


def choose_threshold(p, y, floor=PRECISION_TARGET, min_pos=10):
    """Lowest probability at which validation precision reaches the floor (favours precision), or None."""
    order = np.argsort(-p)
    ps, ys = p[order], y[order]
    tp = np.cumsum(ys)
    prec = tp / np.arange(1, len(ys) + 1)
    ok = np.flatnonzero((prec >= floor) & (tp >= min_pos))
    if len(ok) == 0:
        return None
    return float(max(0.5 * (ps[ok[-1]] + ps[min(ok[-1] + 1, len(ps) - 1)]), 0.05))


def ece(p, y, bins=10):
    total = 0.0
    for k in range(bins):
        m = (p >= k / bins) & ((p < (k + 1) / bins) if k < bins - 1 else (p <= 1))
        if m.any():
            total += m.mean() * abs(p[m].mean() - y[m].mean())
    return float(total)


def known_mask(true, piece_of, playback_unknown=False, tail=0):
    """[hops, nodes] booleans: where the truth is actually known.

    - A playback track is a whole recorded song (OpenMIC clips): it has voices, drums and more inside,
      but only "playback" is labelled. While one plays, every other node's truth is unknown.
    - The `tail` hops right after a node stops still carry its reverb in the room, so they are neither
      a hit nor a false claim for that node.
    Unknown hops are left out of training, calibration and scoring alike, for before and after.
    """
    known = np.ones_like(true)
    if playback_unknown:
        pb = true[:, COL["playback"]]
        keep = {COL[n] for n in IDS if n in DESC and "playback" in DESC[n]}
        for c in range(true.shape[1]):
            if c not in keep:
                known[pb, c] = False
    for d in range(1, tail + 1):
        same = np.zeros(len(true), dtype=bool)
        same[d:] = piece_of[d:] == piece_of[:-d]
        was = np.zeros_like(true)
        was[d:] = true[:-d]
        known &= ~(was & ~true & same[:, None])
    return known


def score(pred, true, levels, known=None):
    """Per node: precision, recall, recall within 6 dB of the loudest, counts. Hops not known are not counted."""
    loudest = levels.max(axis=1, keepdims=True)
    known = np.ones_like(true) if known is None else known
    near = true & (levels >= loudest - 6.0) & known
    out = {}
    for n in IDS:
        c = COL[n]
        t, p = true[:, c], pred[:, c] & known[:, c]
        tp, fp, fn = int((t & p).sum()), int((~t & p).sum()), int((t & ~p).sum())
        nt = int(near[:, c].sum())
        out[n] = {"tp": tp, "fp": fp, "fn": fn, "frames": int(t.sum()), "near_frames": nt,
                  "precision": tp / (tp + fp) if tp + fp else None, "recall": tp / (tp + fn) if tp + fn else None,
                  "recall_near": float((p & near[:, c]).sum() / nt) if nt else None}
    return out


def confusion(pred, true, ids):
    """For each predicted node, the true entries present in the hops where it was claimed wrongly."""
    out = {}
    inst = [n for n in ids if HIER[n]["depth"] != "family"]
    for n in ids:
        c = COL[n]
        wrong = pred[:, c] & ~true[:, c]
        if wrong.sum() == 0:
            continue
        counts = {m: int((wrong & true[:, COL[m]]).sum()) for m in inst if m != n and not (m in DESC[n] or n in DESC[m])}
        top = sorted(((v, k) for k, v in counts.items() if v), reverse=True)[:5]
        out[n] = {"false": int(wrong.sum()), "with": [{"entry": k, "hops": v} for v, k in top]}
    return out


def pct(x):
    return "n/a" if x is None else f"{100 * x:.0f}%"


def before_reading(cal_path, scores, emb_yamnet, work):
    """The app's reading before this round: its rules, calibration and trained head, run in the app's own TypeScript."""
    import subprocess

    cal = json.load(open(cal_path))
    head = cal.get("head")
    pred = np.zeros((len(scores), len(IDS)), dtype=bool)
    step = 4000
    for i in range(0, len(scores), step):
        rows = []
        for j in range(i, min(i + step, len(scores))):
            row = {"time": float(j), "scores": np.round(scores[j], 4).tolist()}
            if head is not None and emb_yamnet is not None:
                z = np.array(head["bias"]) + np.array(head["weights"]) @ emb_yamnet[j]
                row["head"] = dict(zip(head["ids"], (1 / (1 + np.exp(-z))).tolist()))
            rows.append(row)
        path = os.path.join(work, "before-rows.json")
        json.dump({"rows": rows}, open(path, "w"))
        cmd = ["npx", "tsx", os.path.join(HERE, "predict_rules.mjs"), path, os.path.abspath(cal_path)]
        res = json.loads(subprocess.run(cmd, cwd=os.path.join(HERE, "..", ".."), capture_output=True, text=True, check=True).stdout)
        for j, r in enumerate(res):
            for node in r["playing"]:
                if node in COL:
                    # A claim counts for its own node and, path-based, for every node above it.
                    p = node
                    while p is not None:
                        pred[i + j, COL[p]] = True
                        p = HIER[p]["parent"]
    os.remove(path)
    return pred


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("bench")
    ap.add_argument("out")
    ap.add_argument("--ear", default="yamnet")
    ap.add_argument("--hidden", type=int, default=256)
    ap.add_argument("--context", type=int, default=4)
    ap.add_argument("--before", default="")
    ap.add_argument("--label-db", type=float, default=None,
                    help="leave out of training (not of scoring) hops where an entry plays more than this many dB under the loudest")
    ap.add_argument("--floor", type=float, default=PRECISION_TARGET, help="validation precision a threshold must reach")
    ap.add_argument("--floor-for", default="", help="entry=floor,...: a stricter validation precision for entries that claim wrongly most often")
    ap.add_argument("--consistent", action="store_true", help="an entry is claimed only when its family is claimed too")
    ap.add_argument("--playback-unknown", action="store_true", help="while a playback track plays, other nodes' truth is unknown")
    ap.add_argument("--save-pred", action="store_true", help="also write the test probabilities and truth to pred.npz, for analysis")
    ap.add_argument("--tail", type=int, default=0, help="hops after a node stops that count neither way (reverb)")
    ap.add_argument("--max-index", type=int, default=None, help="only pieces numbered below this (the base bench, without top-up songs)")
    args = ap.parse_args(argv)
    os.makedirs(args.out, exist_ok=True)
    tr = load_split(args.bench, "train", args.ear, args.context, args.max_index)
    va = load_split(args.bench, "val", args.ear, args.context, args.max_index)
    te = load_split(args.bench, "test", args.ear, args.context, args.max_index)
    ytr, ltr = truth(tr[1])
    yva, lva = truth(va[1])
    yte, lte = truth(te[1])
    ktr = known_mask(ytr, tr[3], args.playback_unknown, args.tail)
    kva = known_mask(yva, va[3], args.playback_unknown, args.tail)
    kte = known_mask(yte, te[3], args.playback_unknown, args.tail)
    trained = [n for n in IDS if ytr[:, COL[n]].sum() >= 200 and yva[:, COL[n]].sum() >= 20]
    cols = [COL[n] for n in trained]
    mtr, mva = ktr[:, cols], kva[:, cols]
    if args.label_db is not None:
        def quiet(y, lv):
            return ~(y & (lv < lv.max(axis=1, keepdims=True) - args.label_db))
        mtr, mva = mtr & quiet(ytr, ltr)[:, cols], mva & quiet(yva, lva)[:, cols]
    net, mean, std, vloss = train_head(tr[0], ytr[:, cols], va[0], yva[:, cols], args.hidden, mask=mtr, vmask=mva)
    zv, zt = logits(net, mean, std, va[0]), logits(net, mean, std, te[0])
    cal, thresholds = {}, {}
    floors = {k: float(v) for k, v in (x.split("=") for x in args.floor_for.split(",") if x)}
    pt = np.zeros((len(te[0]), len(IDS)), dtype=np.float32)
    for k, n in enumerate(trained):
        kn = kva[:, COL[n]]
        a, b = platt(zv[kn, k], yva[kn, COL[n]].astype(float))
        cal[n] = (a, b)
        pv = 1 / (1 + np.exp(-np.clip(a * zv[kn, k] + b, -50, 50)))
        thresholds[n] = choose_threshold(pv, yva[kn, COL[n]], floor=floors.get(n, args.floor))
        pt[:, COL[n]] = 1 / (1 + np.exp(-np.clip(a * zt[:, k] + b, -50, 50)))
    pred = np.zeros_like(yte)
    for n in trained:
        if thresholds[n] is not None:
            pred[:, COL[n]] = pt[:, COL[n]] >= thresholds[n]
    if args.consistent:
        # Walk families first, so a part needs its instrument and its instrument needs its family.
        for depth in ("instrument", "part"):
            for n in trained:
                par = HIER[n]["parent"]
                if HIER[n]["depth"] == depth and par in trained and thresholds.get(par) is not None:
                    pred[:, COL[n]] &= pred[:, COL[par]]
    after = score(pred, yte, lte, kte)
    calib = {n: ece(pt[kte[:, COL[n]], COL[n]], yte[kte[:, COL[n]], COL[n]].astype(float)) for n in trained}
    hours = len(te[0]) * 0.48 / 3600
    material = {n: round(float(yte[:, COL[n]].sum()) * 0.48 / 3600, 2) for n in IDS}
    material_all = {n: round(float(ytr[:, COL[n]].sum() + yva[:, COL[n]].sum() + yte[:, COL[n]].sum()) * 0.48 / 3600, 2) for n in IDS}
    before = None
    if args.before:
        yam = load_split(args.bench, "test", "yamnet", 0, args.max_index)
        before = score(before_reading(args.before, yam[2], yam[0], args.out), yte, lte, kte)
    named = [n for n in IDS if HIER[n]["depth"] != "family" and after[n]["precision"] is not None and after[n]["precision"] >= PRECISION_TARGET
             and after[n]["tp"] >= MIN_TP and (after[n]["recall_near"] or 0) >= RECALL_TARGET]
    with_material = [n for n in IDS if HIER[n]["depth"] != "family" and material[n] > 0]
    conf = confusion(pred & kte, yte, trained)
    results = {"ear": args.ear, "hidden": args.hidden, "context": args.context, "label_db": args.label_db, "floor": args.floor, "consistent": args.consistent, "max_index": args.max_index, "playback_unknown": args.playback_unknown, "floor_for": floors, "tail": args.tail, "val_loss": vloss, "test_hours": hours, "hops": len(te[0]),
               "train_hours": len(tr[0]) * 0.48 / 3600, "val_hours": len(va[0]) * 0.48 / 3600,
               "trained": trained, "thresholds": thresholds, "platt": cal, "ece": calib, "after": after, "before": before,
               "named": named, "with_test_material": with_material, "test_material_hours": material, "all_material_hours": material_all,
               "confusion": conf}
    json.dump(results, open(os.path.join(args.out, "results.json"), "w"), indent=1)
    if args.save_pred:
        np.savez_compressed(os.path.join(args.out, "pred.npz"), p=pt.astype(np.float16), true=yte, levels=lte.astype(np.float16), known=kte, piece=te[3],
                            thresholds=np.array([np.nan if thresholds.get(n) is None else thresholds[n] for n in IDS]), ids=np.array(IDS))
    np.savez(os.path.join(args.out, "head.npz"), mean=mean, std=std, **{k: v.numpy() for k, v in net.state_dict().items()}, ids=np.array(trained))
    write_tables(results, args.out)
    print(f"{args.ear}: test {hours:.2f} h, named {len(named)} of {len(with_material)} entries and parts with test material: {named}")


def write_tables(r, out):
    lines = [f"Ear: {r['ear']}, head hidden {r['hidden']}, context {r['context']} hops. Test {r['test_hours']:.2f} hours ({r['hops']} hops); train {r['train_hours']:.1f} h, validation {r['val_hours']:.1f} h.", ""]
    for depth in ("family", "instrument", "part"):
        lines += [f"### {depth}", "", "| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |",
                  "| --- | --- | --- | --- | --- | --- | --- | --- | --- |"]
        for n in IDS:
            if HIER[n]["depth"] != depth:
                continue
            a = r["after"][n]
            b = (r["before"] or {}).get(n) or {}
            mat = r["test_material_hours"][n]
            lines.append(f"| {n} | {mat if mat else 'none'} | {pct(b.get('precision'))} | {pct(a['precision'])} | {pct(b.get('recall'))} | {pct(a['recall'])} | {pct(a['recall_near'])} | "
                         f"{'' if n not in r['ece'] else round(r['ece'][n], 3)} | {'yes' if n in r['named'] else ''} |")
        lines.append("")
    open(os.path.join(out, "tables.md"), "w").write("\n".join(lines))
    worst = sorted(((v["false"], k) for k, v in r["confusion"].items()), reverse=True)[:15]
    cl = ["| Claimed | Wrong hops | Most often really playing |", "| --- | --- | --- |"]
    for f, k in worst:
        cl.append(f"| {k} | {f} | " + ", ".join(f"{w['entry']} ({w['hops']})" for w in r["confusion"][k]["with"]) + " |")
    open(os.path.join(out, "confusion.md"), "w").write("\n".join(cl))


if __name__ == "__main__":
    main()
