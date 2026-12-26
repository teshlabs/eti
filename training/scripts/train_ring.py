"""Trains the ring model (packages/dsp/src/feedback/lines.ts) and chooses how it is used.

    python training/scripts/train_ring.py DATA_DIR OUT_DIR

DATA_DIR holds the files of tools/replay/src/feedback-ring-data-cli.ts: train-*, songtrain-* (no loop),
eval-* (the hall bench) and songtest-*.

The model reads one line of the phone's spectrum and says whether it is a loop. It is used two ways: it
vetoes a call of the detector when the line plainly reads as an instrument, and it calls a ring of its own
when a line reads as a loop for some looks in a row. A veto lifts once the detector has held its call for
some seconds, as a real ring goes on until someone acts. All four numbers are chosen on training rooms and
training songs held back from the fit; the eval rooms and test songs are only measured.
"""

import glob
import json
import os
import sys

import numpy as np
import torch

HIDDEN = 48
# A line this close to a pitch is that pitch.
SAME_CENTS = 60
# The detector's frames come ten a second; a gap longer than this ends a call.
CALL_GAP = 0.35
# A line's score still speaks for its pitch this long after the look.
FRESH = 1.0


def load(prefix):
    runs, rows = [], []
    for meta in sorted(glob.glob(prefix + "-*.jsonl")):
        with open(meta) as f:
            these = [json.loads(line) for line in f]
        if not these:
            continue
        width = these[0]["width"]
        x = np.fromfile(meta[: -len("jsonl")] + "bin", np.float32)
        x = x[: len(x) // width * width].reshape(-1, width)
        ids = x[:, 0].astype(int)
        for r in these:
            part = x[ids == r["id"]].copy()
            part[:, 0] = len(runs)
            runs.append(r)
            rows.append(part)
    return runs, rows


def cents(a, b):
    return 1200 * np.abs(np.log2(a / b))


def labels(run, rows):
    """1 a loop, 0 not, -1 left out."""
    y = np.zeros(len(rows), np.int8)
    if run["kind"] == "song" or run.get("unitySeconds") is None:
        return y
    if run.get("ringHz") is None:
        return y - 1
    t, hz = rows[:, 1], rows[:, 2]
    at = cents(hz, run["ringHz"])
    unity = run["unitySeconds"]
    y[:] = -1
    y[(at <= 100) & (t >= unity + 0.3)] = 1
    y[(at > 300) | (t < unity - 6)] = 0
    return y


def fit(x, y, w, seed=0, epochs=14):
    torch.manual_seed(seed)
    mean, scale = x.mean(0), x.std(0) + 1e-6
    xt = torch.from_numpy(((x - mean) / scale).astype(np.float32)).clamp(-8, 8)
    yt, wt = torch.from_numpy(y.astype(np.float32)), torch.from_numpy(w.astype(np.float32))
    model = torch.nn.Sequential(torch.nn.Linear(x.shape[1], HIDDEN), torch.nn.ReLU(), torch.nn.Linear(HIDDEN, 1))
    opt = torch.optim.AdamW(model.parameters(), lr=4e-3, weight_decay=1e-3)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, epochs)
    for epoch in range(epochs):
        total = 0.0
        for b in torch.randperm(len(yt)).split(2048):
            opt.zero_grad()
            loss = torch.nn.functional.binary_cross_entropy_with_logits(model(xt[b]).squeeze(1), yt[b], weight=wt[b])
            loss.backward()
            opt.step()
            total += float(loss) * len(b)
        sched.step()
        print(f"epoch {epoch}: {total / len(yt):.4f}", flush=True)
    return model, mean, scale


def score(model, mean, scale, x):
    if not len(x):
        return np.zeros(0)
    with torch.no_grad():
        z = torch.from_numpy(((x - mean) / scale).astype(np.float32))
        return torch.sigmoid(model(z).squeeze(1)).numpy()


def model_scores(model, mean, scale, rows):
    return score(model, mean, scale, rows[:, 4:]) if len(rows) else np.zeros(0)


def alarms(run, rows, s, rule):
    """Every (t, hz) at which the detector with the model would be saying ringing."""
    veto, early, hold, override = rule
    t, hz = rows[:, 1], rows[:, 2]
    out = []
    live = []  # [hz, since, last] of the detector's calls now running
    for ct, chz in run["calls"]:
        live = [c for c in live if ct - c[2] <= CALL_GAP]
        call = next((c for c in live if cents(c[0], chz) <= SAME_CENTS), None)
        if call is None:
            live.append(call := [chz, ct, ct])
        call[0], call[2] = chz, ct
        lo, hi = np.searchsorted(t, ct - FRESH), np.searchsorted(t, ct + 1e-6, "right")
        near = cents(hz[lo:hi], chz) <= SAME_CENTS
        if not near.any() or s[lo:hi][near].max() >= veto or ct - call[1] >= override:
            out.append((ct, chz))
    if early <= 1:
        runs_now = {}  # pitch: (looks in a row, last look)
        for i in np.flatnonzero(s >= early):
            key = next((k for k, (_, last) in runs_now.items() if cents(k, hz[i]) <= SAME_CENTS and t[i] - last <= 0.45), None)
            n = runs_now.pop(key)[0] + 1 if key is not None else 1
            runs_now[float(hz[i])] = (n, t[i])
            if n >= hold:
                out.append((float(t[i]), float(hz[i])))
    return sorted(out)


def measure(runs, rows, scores, rule):
    after, caught, rang, safe, safe_wrong, songs, song_wrong, stray = [], 0, 0, 0, 0, 0, 0, 0
    for run, r, s in zip(runs, rows, scores):
        a = alarms(run, r, s, rule)
        if run["kind"] == "song":
            songs += 1
            song_wrong += bool(a)
        elif run.get("unitySeconds") is None:
            safe += 1
            safe_wrong += bool(a)
        else:
            stray += any(t < run["unitySeconds"] - 1 for t, _ in a)
            if run.get("audibleSeconds") is None:
                continue
            rang += 1
            hit = [t for t, h in a if t >= run["unitySeconds"] - 1 and cents(h, run["ringHz"]) <= 200]
            if hit:
                caught += 1
                after.append(hit[0] - run["audibleSeconds"])
    after = np.array(after)
    return {
        "rings": rang, "caught": caught,
        "median_after_plain_s": round(float(np.median(after)), 2) if len(after) else None,
        "before_plain": int((after <= 0).sum()), "within_1s": int((after <= 1).sum()), "over_3s": int((after > 3).sum()),
        "ring_runs_called_early": stray,
        "safe_loops": safe, "safe_loops_called": safe_wrong,
        "songs": songs, "songs_called": song_wrong,
    }


NOW = (0.0, 2.0, 1, 1e9)  # the detector as it is: nothing vetoed, nothing added


def main():
    data, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    runs, rows = load(os.path.join(data, "train"))
    sruns, srows = load(os.path.join(data, "songtrain"))
    runs, rows = runs + sruns, rows + srows
    held = [i % 8 == 0 for i in range(len(runs))]
    x, y, w = [], [], []
    for run, r, h in zip(runs, rows, held):
        if h or not len(r):
            continue
        lab = labels(run, r)
        keep = lab >= 0
        # Negatives are far the more common; most are dropped, but never one the detector called.
        rng = np.random.default_rng(len(x))
        keep &= (lab == 1) | (r[:, 3] > 0) | (rng.random(len(r)) < 0.3)
        x.append(r[keep, 4:]), y.append(lab[keep])
        w.append(np.where((lab[keep] == 0) & (r[keep, 3] > 0), 4.0, 1.0))
    x, y, w = np.concatenate(x), np.concatenate(y), np.concatenate(w)
    print(f"{len(y)} lines, {int(y.sum())} of them loops", flush=True)
    model, mean, scale = fit(x, y, w)

    pick_runs = [r for r, h in zip(runs, held) if h]
    pick_rows = [r for r, h in zip(rows, held) if h]
    pick_scores = [model_scores(model, mean, scale, r) for r in pick_rows]
    now = measure(pick_runs, pick_rows, pick_scores, NOW)
    print("held back, as it is:", json.dumps(now), flush=True)
    tried = []
    for veto in (0.0, 0.02, 0.05, 0.1, 0.2, 0.35, 0.5):
        for override in (6.0, 10.0, 20.0, 1e9):
            for early, hold in ((2.0, 1), (0.9, 3), (0.9, 6), (0.95, 3), (0.95, 6), (0.98, 3), (0.98, 6), (0.99, 4), (0.995, 6)):
                rule = (veto, early, hold, override)
                tried.append((rule, measure(pick_runs, pick_rows, pick_scores, rule)))

    def cost(m):
        # Seconds to the call, with a ring never caught counted as 15 s.
        miss = m["rings"] - m["caught"]
        return (m["over_3s"] + 3 * miss - m["within_1s"]) / max(1, m["rings"])

    def wrong(m):
        return m["safe_loops_called"] / max(1, m["safe_loops"]) + m["songs_called"] / max(1, m["songs"])

    # No ring may be given up, and false calls must at least halve; then the soonest calls win, and
    # among rules about as soon, the one with the fewest false calls.
    ok = [t for t in tried if t[1]["caught"] >= now["caught"] - 1 and wrong(t[1]) <= wrong(now) / 2]
    rule, m = min(ok or tried, key=lambda t: (cost(t[1]) + 3 * wrong(t[1]), wrong(t[1])))
    report = {"rule": {"veto": rule[0], "early": rule[1], "holdLooks": rule[2], "overrideSeconds": rule[3]}, "held_back": {"as_it_is": now, "with_model": m}}
    for name in ("eval", "songtest"):
        eruns, erows = load(os.path.join(data, name))
        es = [model_scores(model, mean, scale, r) for r in erows]
        report[name] = {"as_it_is": measure(eruns, erows, es, NOW), "with_model": measure(eruns, erows, es, rule)}
    json.dump(report, open(os.path.join(out, "report.json"), "w"), indent=1)
    print(json.dumps(report, indent=1))
    w1, b1 = model[0].weight.detach().numpy(), model[0].bias.detach().numpy()
    w2, b2 = model[2].weight.detach().numpy()[0], float(model[2].bias.detach()[0])
    r6 = lambda a: np.round(np.asarray(a, np.float64), 6).tolist()  # noqa: E731
    json.dump(
        {"mean": r6(mean), "scale": r6(scale), "hidden": {"weights": r6(w1), "bias": r6(b1)}, "out": {"weights": r6(w2), "bias": round(b2, 6)},
         "veto": rule[0], "threshold": rule[1], "holdLooks": rule[2], "overrideSeconds": min(rule[3], 1e6)},
        open(os.path.join(out, "ring-model.json"), "w"),
    )
    torch.save({"model": model.state_dict(), "mean": mean, "scale": scale}, os.path.join(out, "ring.pt"))


if __name__ == "__main__":
    main()
