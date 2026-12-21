"""Is a bass guitar playing? Measured from the low end itself, for when the learned ears cannot say.

    python training/scripts/bass_dsp.py DATA_DIR OUT_DIR [--rirs DIR] [--train N]

Why: three trainings of the band head (OpenMIC songs, a second church copy, and 3,800 solo recordings)
never named a bass guitar at 80 % precision; the embeddings both ears give the head barely carry what
sits under 200 Hz. A bass line is physical: a held, pitched tone in 40 to 250 Hz that is there most of the
time, not only on kick hits, and that moves in steps from note to note. This measures a handful of such
numbers per clip, from the audio as a phone in a church hears it, and fits a logistic rule on OpenMIC-2018
train clips (CC BY 4.0) whose bass label is known; it is reported on the OpenMIC test clips it never saw.
The rule is a dozen numbers, small enough to run on the phone in packages/dsp.

Writes bass-dsp.json (feature means, spreads, weights, the bar for 85 % precision on held-out train
clips) and bass-dsp-report.md.
"""

import argparse
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(__file__)
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
import music_head as mh  # noqa: E402

RATE = 16000
N_FFT = 4096  # 0.26 s: 3.9 Hz bins, enough to tell 41 Hz from 44 Hz
HOP = 1024
BASS_INDEX = mh.OPENMIC_CLASSES.index("bass")
FEATURES = ["low_share_p10", "low_share_p50", "low_share_p90", "sub_share_p50", "lowmid_share_p50",
            "low_peakiness_p50", "low_flux", "low_steady", "low_pitch_moves", "low_over_kick"]


def features(x):
    """Per clip, the numbers that tell a held bass line from a kick, a boomy room or nothing."""
    x = x / max(1e-6, float(np.max(np.abs(x)))) * 0.5
    if len(x) < N_FFT * 2:
        return None
    win = np.hanning(N_FFT).astype(np.float32)
    frames = np.lib.stride_tricks.sliding_window_view(x, N_FFT)[::HOP] * win
    p = np.abs(np.fft.rfft(frames, axis=1)) ** 2
    f = np.fft.rfftfreq(N_FFT, 1 / RATE)
    band = lambda a, b: p[:, (f >= a) & (f < b)]  # noqa: E731
    total = p[:, (f >= 30) & (f < 8000)].sum(1) + 1e-12
    low = band(40, 250)
    low_e = low.sum(1)
    sub = band(30, 80).sum(1)
    lowmid = band(250, 500).sum(1)
    share = 10 * np.log10(low_e / total + 1e-12)
    # A pitched bass note is a few strong bins; room boom and kick thump are broad.
    peaky = 10 * np.log10(low.max(1) / (low.mean(1) + 1e-12) + 1e-12)
    db = 10 * np.log10(low_e + 1e-12)
    flux = np.maximum(0, np.diff(db))
    # How often the strongest low bin changes to another note and then holds there: a bass line walks.
    peak_hz = f[(f >= 40) & (f < 250)][low.argmax(1)]
    semis = 12 * np.log2(peak_hz / 55.0)
    moves = np.abs(np.diff(np.round(semis)))
    held = (moves[1:] == 0) & (moves[:-1] > 0)
    loud = share > np.percentile(share, 25)
    # Low energy between kick hits over low energy on them: near 0 dB when the low end is held.
    hits = flux > np.percentile(flux, 90)
    between = db[1:][~hits].mean() if (~hits).any() else db.mean()
    on = db[1:][hits].mean() if hits.any() else db.mean()
    return np.array([
        np.percentile(share, 10), np.percentile(share, 50), np.percentile(share, 90),
        np.percentile(10 * np.log10(sub / total + 1e-12), 50), np.percentile(10 * np.log10(lowmid / total + 1e-12), 50),
        np.percentile(peaky[loud] if loud.any() else peaky, 50), float(flux.mean()), float(np.mean(moves == 0)),
        float(held.mean()) if len(held) else 0.0, float(between - on),
    ], np.float32)


def collect(path, start, stop, seed, rirs, limit=0):
    xs, ys = [], []
    for n, (i, r, x16) in enumerate(mh.rows(path, start, stop)):
        mask = np.asarray(r["mask"], np.int8)
        if not mask[BASS_INDEX]:
            continue
        if limit and len(xs) >= limit:
            break
        a = mh.heard_in_church(x16, seed + i, rirs)
        v = features(a)
        if v is None:
            continue
        xs.append(v)
        ys.append(float(np.asarray(r["true"], np.float32)[BASS_INDEX] >= 0.5))
        if len(xs) % 200 == 0:
            print(f"  {len(xs)} clips", flush=True)
    return np.array(xs), np.array(ys)


def fit(x, y, steps=4000, lr=0.1, l2=1e-3):
    mean, std = x.mean(0), x.std(0) + 1e-6
    z = (x - mean) / std
    w, b = np.zeros(z.shape[1]), 0.0
    pos = y.mean()
    weight = np.where(y > 0, 0.5 / pos, 0.5 / (1 - pos))
    for _ in range(steps):
        p = 1 / (1 + np.exp(-(z @ w + b)))
        g = (p - y) * weight
        w -= lr * (z.T @ g / len(y) + l2 * w)
        b -= lr * g.mean()
    return mean, std, w, b


def prob(model, x):
    mean, std, w, b = model
    return 1 / (1 + np.exp(-(((x - mean) / std) @ w + b)))


def auc(p, y):
    order = np.argsort(p)
    ranks = np.empty(len(p))
    ranks[order] = np.arange(1, len(p) + 1)
    n1, n0 = y.sum(), len(y) - y.sum()
    return float((ranks[y > 0].sum() - n1 * (n1 + 1) / 2) / max(1, n1 * n0))


def at(p, y, t):
    claim = p >= t
    tp = int((claim & (y > 0)).sum())
    return {"threshold": float(t), "claims": int(claim.sum()), "correct": tp, "precision": tp / claim.sum() if claim.sum() else None,
            "recall": tp / max(1, int(y.sum()))}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("data")
    ap.add_argument("out")
    ap.add_argument("--rirs", default="")
    ap.add_argument("--train", type=int, default=3000)
    args = ap.parse_args(argv)
    os.makedirs(args.out, exist_ok=True)
    files = mh.fetch_openmic(args.data)
    rirs = mh.load_rirs(args.rirs) if args.rirs and os.path.isdir(args.rirs) else None
    seed = mh.CHURCH_SEED
    xtr, ytr = collect(files["train"], mh.SELECT_TO, None, seed["train"], rirs, args.train)
    xsel, ysel = collect(files["train"], mh.SELECT_FROM, mh.SELECT_TO, seed["select"], rirs)
    xte, yte = collect(files["test"], 0, mh.TEST_ROWS, seed["test"], rirs)
    print(f"train {len(ytr)} ({int(ytr.sum())} with bass), selection {len(ysel)} ({int(ysel.sum())}), test {len(yte)} ({int(yte.sum())})", flush=True)
    model = fit(xtr, ytr)
    psel, pte = prob(model, xsel), prob(model, xte)
    # The lowest bar where the selection clips keep 85 % precision with at least 10 right.
    bar = None
    for t in np.unique(np.round(psel, 4))[::-1]:
        s = at(psel, ysel, t)
        if s["correct"] >= 10 and s["precision"] is not None and s["precision"] >= 0.85:
            bar = float(t)
    report = {"features": FEATURES, "mean": model[0].tolist(), "std": model[1].tolist(), "weights": model[2].tolist(), "bias": float(model[3]),
              "bar": bar, "auc": {"train": auc(prob(model, xtr), ytr), "selection": auc(psel, ysel), "test": auc(pte, yte)},
              "selection_at_bar": at(psel, ysel, bar) if bar is not None else None, "test_at_bar": at(pte, yte, bar) if bar is not None else None,
              "test_curve": [at(pte, yte, t) for t in (0.5, 0.6, 0.7, 0.8, 0.9, 0.95)],
              "source": "OpenMIC-2018 (CC BY 4.0) clips with a known bass label, heard through 180 measured church rooms"}
    json.dump(report, open(os.path.join(args.out, "bass-dsp.json"), "w"), indent=1, default=float)
    md = ["# Bass guitar from the low end", "", f"AUC: train {report['auc']['train']:.3f}, selection {report['auc']['selection']:.3f}, test {report['auc']['test']:.3f}", "",
          f"Bar for 85 % precision on selection: {bar}", "", f"Selection at bar: {report['selection_at_bar']}", "", f"Test at bar: {report['test_at_bar']}", "",
          "Test curve:", ""] + [f"- {c}" for c in report["test_curve"]]
    open(os.path.join(args.out, "bass-dsp-report.md"), "w").write("\n".join(md) + "\n")
    print("\n".join(md), flush=True)


if __name__ == "__main__":
    main()
