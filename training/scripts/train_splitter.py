"""Trains the light splitter on rendered scenes and measures it on halls, layouts and bands it never heard.

    python training/scripts/train_splitter.py SCENES_DIR OUT_DIR [--steps 40000] [--width 16,32,64,128]

Reads the shards from splitter_scenes.py (train-*, val-*, test-*). Validation picks the checkpoint; the
test split is scored once, at the end, and never steers training. The report gives, for every part,
how well its level is read against the band and against the voice, and whether "turn it down" and
"bring it up" calls would be right, overall and per kind of hall, seat, style, held-out condition, and
with and without a singer. The model is exported to ONNX for the phone.
"""

import argparse
import glob
import json
import os
import sys
import time
from collections import defaultdict

import numpy as np
import torch

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from eti_training import splitter as S  # noqa: E402
from eti_training.splitter_data import PARTS  # noqa: E402

CALL_DB = 3.0  # a part this far from where it should sit needs a call
QUIET_DB = 1.5  # a part this close needs none


def load(folder, split):
    xs, ts, infos = [], [], []
    for path in sorted(glob.glob(os.path.join(folder, f"{split}-*.npz"))):
        z = np.load(path)
        xs.append(z["logmel"])
        ts.append(z["truth"])
        with open(path[:-4] + ".jsonl") as fh:
            infos += [json.loads(line) for line in fh]
    if not xs:
        return None, None, []
    frames = min(x.shape[2] for x in xs)
    nb = min(t.shape[3] for t in ts)
    return np.concatenate([x[:, :, :frames] for x in xs]), np.concatenate([t[..., :nb] for t in ts]), infos


def predict(model, x, t, batch=32):
    model.eval()
    out = []
    with torch.no_grad():
        for i in range(0, len(x), batch):
            xb = torch.tensor(x[i : i + batch].astype(np.float32))
            sh, eq = model(xb)
            out.append(S.levels(sh, eq, xb, t.shape[-1]).numpy())
    return np.concatenate(out)


def playing(t):
    """Which parts really play in each scene: above the floor against the room, over the clip."""
    lv = S.true_levels(t)
    room = 10 * np.log10(np.power(10.0, lv / 10).sum(1, keepdims=True))
    return lv[:, : len(PARTS)] - room > -30


def score(est, tru, play, infos, targets=None):
    """Level and call accuracy per part, against the band and against the voice."""
    report = {}
    for against in ("band", "voice"):
        e, t = S.relative(est, against), S.relative(tru, against)
        if targets is None:
            pass
        rows = {}
        for p in e:
            k = PARTS.index(p)
            ok = play[:, k] & (play[:, 0] if against == "voice" else True)
            if ok.sum() < 5:
                continue
            ee, tt = e[p][ok], t[p][ok]
            target = targets[against][p] if targets else float(np.median(tt))
            need = np.abs(tt - target) >= CALL_DB
            right = np.sign(ee[need] - target) == np.sign(tt[need] - target)
            calm = np.abs(tt - target) < QUIET_DB
            false = np.abs(ee[calm] - target) >= CALL_DB
            rows[p] = {
                "n": int(ok.sum()),
                "corr": float(np.corrcoef(ee, tt)[0, 1]),
                "median_error_db": float(np.median(np.abs(ee - tt - np.median(ee - tt)))),
                "calls_needed": int(need.sum()),
                "calls_right": float(right.mean()) if need.any() else None,
                "down_right": float(right[(tt[need] - target) > 0].mean()) if ((tt[need] - target) > 0).any() else None,
                "up_right": float(right[(tt[need] - target) < 0].mean()) if ((tt[need] - target) < 0).any() else None,
                "false_calls": float(false.mean()) if calm.any() else None,
            }
        report[against] = rows
    return report


def targets_from(tru, play):
    out = {}
    for against in ("band", "voice"):
        t = S.relative(tru, against)
        out[against] = {p: float(np.median(t[p][play[:, PARTS.index(p)]])) for p in t}
    return out


def by_group(est, tru, play, infos, targets, key):
    groups = defaultdict(list)
    for i, info in enumerate(infos):
        groups[key(info)].append(i)
    return {str(g): score(est[idx], tru[idx], play[idx], [infos[i] for i in idx], targets) for g, idx in sorted(groups.items()) if len(idx) >= 20}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("scenes")
    ap.add_argument("out")
    ap.add_argument("--steps", type=int, default=40000)
    ap.add_argument("--width", default="16,32,64,128")
    ap.add_argument("--batch", type=int, default=16)
    ap.add_argument("--crop", type=int, default=160)
    ap.add_argument("--threads", type=int, default=4)
    ap.add_argument("--minutes", type=float, default=300)
    args = ap.parse_args()
    torch.set_num_threads(args.threads)
    os.makedirs(args.out, exist_ok=True)
    xtr, ttr, itr = load(args.scenes, "train")
    xva, tva, iva = load(args.scenes, "val")
    print(f"train {len(itr)} scenes, val {len(iva)}", flush=True)
    width = tuple(int(w) for w in args.width.split(","))
    model = S.LevelSplitter(width)
    print("weights", sum(p.numel() for p in model.parameters()), flush=True)
    opt = torch.optim.AdamW(model.parameters(), lr=2e-3, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=2e-3, total_steps=args.steps, pct_start=0.05)
    rng = np.random.default_rng(0)
    crop_blocks = args.crop // S.BLOCK
    best, best_state, history = -1e9, None, []
    play_va = playing(tva)
    tgt_va = targets_from(S.true_levels(ttr[:2000]), playing(ttr[:2000]))
    started = time.time()
    for step in range(args.steps):
        idx = rng.integers(0, len(xtr), args.batch)
        nb = ttr.shape[-1]
        b0 = rng.integers(0, max(1, nb - crop_blocks), args.batch)
        xb = torch.tensor(np.stack([xtr[i][:, b * S.BLOCK : (b + crop_blocks) * S.BLOCK] for i, b in zip(idx, b0)]).astype(np.float32))
        tb = torch.tensor(np.stack([ttr[i][..., b : b + crop_blocks] for i, b in zip(idx, b0)]).astype(np.float32))
        model.train()
        sh, eq = model(xb)
        loss, parts = S.loss_fn(sh, eq, xb, tb)
        opt.zero_grad()
        loss.backward()
        opt.step()
        sched.step()
        if step % 200 == 0:
            print(step, round(float(loss), 3), parts, f"{time.time() - started:.0f} s", flush=True)
        last = step == args.steps - 1 or (time.time() - started) / 60 > args.minutes
        if (step % 2000 == 0 and step > 0) or last:
            est = predict(model, xva, tva)
            rep = score(est, S.true_levels(tva), play_va, iva, tgt_va)
            # Checkpoints are chosen by the weakest part's call accuracy, keys and guitar first among equals.
            rights = [rep["band"][p]["calls_right"] or 0 for p in rep["band"]]
            value = min(rights) + 0.1 * float(np.mean(rights))
            history.append({"step": step, "val": value, "val_report": rep})
            print("val", step, round(value, 3), {p: round(rep["band"][p]["calls_right"] or 0, 2) for p in rep["band"]}, flush=True)
            if value > best:
                best, best_state = value, {k: v.clone() for k, v in model.state_dict().items()}
        if last:
            break
    model.load_state_dict(best_state)
    torch.save(model.state_dict(), os.path.join(args.out, "splitter.pt"))
    del xtr
    xte, tte, ite = load(args.scenes, "test")
    report = {"width": width, "weights": int(sum(p.numel() for p in model.parameters())), "steps_run": history[-1]["step"], "history": history[-5:]}
    if len(ite):
        est = predict(model, xte, tte)
        tru = S.true_levels(tte)
        play = playing(tte)
        report["targets"] = tgt_va
        report["test"] = score(est, tru, play, ite, tgt_va)
        report["test_by"] = {
            "hall": by_group(est, tru, play, ite, tgt_va, lambda i: i["hall"]["kind"]),
            "held_out": by_group(est, tru, play, ite, tgt_va, lambda i: "held out" if i["held_out"] else "seen kinds and layouts"),
            "singer": by_group(est, tru, play, ite, tgt_va, lambda i: "no singer" if i["settings"]["no_voice"] or "voice" not in i["present"] else "singer"),
            "seat": by_group(est, tru, play, ite, tgt_va, lambda i: i["zone"]),
            "style": by_group(est, tru, play, ite, tgt_va, lambda i: i["style"]),
            "pa": by_group(est, tru, play, ite, tgt_va, lambda i: i["hall"]["pa_layout"]),
        }
        np.savez(os.path.join(args.out, "test-levels.npz"), est=est, truth=tru, play=play)
    json.dump(report, open(os.path.join(args.out, "report.json"), "w"), indent=1)
    model.eval()
    torch.onnx.export(model, torch.zeros(1, 96, 313), os.path.join(args.out, "splitter.onnx"), input_names=["logmel"], output_names=["shares", "eq"], opset_version=17, dynamo=False, dynamic_axes={"logmel": {2: "frames"}, "shares": {3: "frames"}})
    print("done", flush=True)


if __name__ == "__main__":
    main()
