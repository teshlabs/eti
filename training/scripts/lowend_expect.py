"""Is the bass in the room too heavy for THIS music? The low end judged against what the rest of the sound says
a good mix of it would have, learned from thousands of published songs, then checked on real songs moved by hand.

    python training/scripts/lowend_expect.py OPENMIC_DIR MUSDB_DIR OUT_DIR [--rirs RIRS] [--fit 4000]

A fixed target for the bass against the middle of the spectrum (tone.ts) cannot tell a bass-heavy song mixed
right from a light song with the sub pushed 6 dB: published mixes differ by about 5 dB there on their own
(lowend_check.py). So the expectation is learned. OpenMIC-2018 songs (CC BY 4.0, released mixes) are played
through a PA, a measured church room and a phone of any kind, and a ridge regression learns to predict each
song's own low end (Boom, 50 to 160 Hz, against Body and Clarity, as in tone.ts, measured on the song as
released) from the phone's sound from 315 Hz up only, where moving the sub or the bass fader changes little.

The check uses MUSDB18 previews (real songs, measuring only), with the bass and drums faders and a sub shelf
moved over ten settings, through the same kind of path. Truth: how much heavier or lighter the low end is at
the seat than in the song as released (the PA's own bass and the moves both count, as a listener hears both),
too heavy past +4 dB and too light past -4 dB. Calls: the phone's own
Boom reading minus the learned expectation, and for comparison the fixed target tone.ts uses, each with one
allowance for a typical phone's bass loss set on half the songs; every figure is on the other half.
"""

import argparse
import json
import os
import subprocess
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
from eti_training import church_path  # noqa: E402

RATE = 32000
TOL = 4.0
TARGET = 3.0 - (0.0 + -2.0) / 2
# Third-octave centres the expectation reads, 315 Hz to 8 kHz.
CENTRES = [315 * 2 ** (k / 3) for k in range(15)]
MOVES = [(-12, -6), (-6, 0), (0, 0), (6, 0), (6, 6), (12, 6), (12, 12), (18, 12), (0, 12), (-6, 18)]
STEMS = {1: "drums", 2: "bass", 3: "other", 4: "voice"}


def power_spectrum(x, rate):
    spec = np.abs(np.fft.rfft(x * np.hanning(len(x)))) ** 2
    return np.fft.rfftfreq(len(x), 1 / rate), spec


def band_db(f, spec, lo, hi):
    return 10 * np.log10(np.sum(spec[(f >= lo) & (f < hi)]) + 1e-20)


def boom_dev(x, rate):
    f, s = power_spectrum(x, rate)
    return band_db(f, s, 50, 160) - (band_db(f, s, 400, 1000) + band_db(f, s, 1000, 5000)) / 2 - TARGET


def features(x, rate):
    """Third-octave levels from 315 Hz up, against their own mean, so level and the PA's overall gain are no clue."""
    f, s = power_spectrum(x, rate)
    v = np.array([band_db(f, s, c / 2 ** (1 / 6), c * 2 ** (1 / 6)) for c in CENTRES])
    return v - v.mean()


def seat_and_phone(mix, rng, rirs):
    seat = church_path.room(church_path.pa_speaker(mix, RATE, rng), RATE, rng, rirs)
    low = float(rng.uniform(60.0, 200.0))
    phone = church_path._filter(seat, RATE, lambda f, low=low: 1.0 / np.sqrt(1.0 + (low / np.maximum(f, 1e-3)) ** 4))
    return seat, church_path.phone_mic(phone, RATE, rng)


def openmic_fit(folder, n, rirs):
    import pyarrow.parquet as pq

    import hear_all as ha

    path = next(os.path.join(folder, f) for f in os.listdir(folder) if f.endswith(".parquet") and "train" in f)
    X, y, k = [], [], 0
    for batch in pq.ParquetFile(path).iter_batches(batch_size=128, columns=["mp3_bytes"]):
        for r in batch.to_pylist():
            x = ha.decode(r["mp3_bytes"]).astype(np.float64)
            if float(np.max(np.abs(x))) < 1e-3:
                continue
            rng = np.random.default_rng(10_000 + k)
            _, phone = seat_and_phone(x / np.max(np.abs(x)) * 0.5, rng, rirs)
            X.append(features(phone, RATE))
            y.append(boom_dev(x, RATE))
            k += 1
            if k >= n:
                return np.array(X), np.array(y)
        print(f"fit songs {k}", flush=True)
    return np.array(X), np.array(y)


def ridge(X, y, lam):
    mu, sd = X.mean(0), X.std(0) + 1e-6
    Z = (X - mu) / sd
    w = np.linalg.solve(Z.T @ Z + lam * np.eye(Z.shape[1]), Z.T @ (y - y.mean()))
    return lambda A: ((A - mu) / sd) @ w + y.mean()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("openmic")
    ap.add_argument("musdb")
    ap.add_argument("out")
    ap.add_argument("--rirs")
    ap.add_argument("--fit", type=int, default=4000)
    args = ap.parse_args()
    import soundfile as sf

    import hear_all as ha

    rirs = ha.load_rirs(args.rirs) if args.rirs else None
    os.makedirs(args.out, exist_ok=True)
    X, y = openmic_fit(args.openmic, args.fit, rirs)
    # The ridge strength is chosen on a fifth of the OpenMIC songs held out from the fit.
    cut = len(X) * 4 // 5
    best = min((float(np.mean((ridge(X[:cut], y[:cut], lam)(X[cut:]) - y[cut:]) ** 2)), lam) for lam in (0.1, 1, 10, 100, 1000))
    expect = ridge(X, y, best[1])
    fit_report = {"songs": len(X), "lambda": best[1], "held_out_rmse_db": round(best[0] ** 0.5, 2), "spread_of_songs_db": round(float(np.std(y)), 2)}
    print("expectation", fit_report, flush=True)

    tmp = os.path.join(args.out, "_wav")
    os.makedirs(tmp, exist_ok=True)
    rows = []
    names = sorted(f for f in os.listdir(args.musdb) if f.endswith(".stem.mp4"))
    for j, name in enumerate(names):
        stems = {}
        for s, what in STEMS.items():
            w = os.path.join(tmp, f"{j}_{what}.wav")
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", os.path.join(args.musdb, name), "-map", f"0:{s}", "-ac", "1", "-ar", str(RATE), w], check=False)
            if os.path.exists(w):
                stems[what] = sf.read(w, dtype="float32")[0].astype(np.float64)
        if len(stems) < 4:
            continue
        n = min(len(v) for v in stems.values())
        released_dev = boom_dev(sum(v[:n] for v in stems.values()), RATE)
        for v_i, (low_db, sub_db) in enumerate(MOVES):
            rng = np.random.default_rng(1000 * j + v_i)
            mix = sum(v[:n] * (10 ** (low_db / 20) if k in ("bass", "drums") else 1.0) for k, v in stems.items())
            mix = church_path._filter(mix, RATE, lambda f, g=sub_db: 1.0 + (10 ** (g / 20) - 1.0) / (1.0 + (np.maximum(f, 1e-3) / 100.0) ** 4))
            mix = mix / max(float(np.max(np.abs(mix))), 1e-9) * 0.5
            seat, phone = seat_and_phone(mix, rng, rirs)
            rows.append({"song": name, "low_db": low_db, "sub_db": sub_db, "truth": round(float(boom_dev(seat, RATE) - released_dev), 2),
                         "phone_boom": round(float(boom_dev(phone, RATE)), 2), "expected": round(float(expect(features(phone, RATE)[None])[0]), 2)})
        print(f"{j + 1} of {len(names)}", flush=True)

    songs = sorted({r["song"] for r in rows})
    fit = [r for r in rows if songs.index(r["song"]) % 2 == 0]
    test = [r for r in rows if songs.index(r["song"]) % 2 == 1]
    cls = lambda v: 1 if v > TOL else -1 if v < -TOL else 0  # noqa: E731

    def judge(read):
        # One allowance for a typical phone, set on the fitting half where the faders were not moved.
        allowance = float(np.median([r["truth"] - read(r) for r in fit]))
        out = {"allowance_db": round(allowance, 2)}
        made = right = 0
        for name, want in (("heavy", 1), ("fine", 0), ("light", -1)):
            sub = [r for r in test if cls(r["truth"]) == want]
            calls = [cls(read(r) + allowance) for r in sub]
            out[name] = {"versions": len(sub), "called_heavy": calls.count(1), "called_fine": calls.count(0), "called_light": calls.count(-1)}
        for r in test:
            c = cls(read(r) + allowance)
            if c:
                made += 1
                right += c == cls(r["truth"])
        heavy_calls = [r for r in test if cls(read(r) + allowance) == 1]
        out["right_when_called"] = round(right / max(1, made), 3)
        out["heavy_right_when_called"] = round(sum(cls(r["truth"]) == 1 for r in heavy_calls) / max(1, len(heavy_calls)), 3)
        out["error_db_median"] = round(float(np.median([abs(read(r) + allowance - r["truth"]) for r in test])), 2)
        return out

    report = {"expectation": fit_report, "versions": len(rows),
              "fixed_target": judge(lambda r: r["phone_boom"]),
              "learned_expectation": judge(lambda r: r["phone_boom"] - r["expected"])}
    json.dump({"summary": report, "rows": rows}, open(os.path.join(args.out, "lowend-expect.json"), "w"), indent=1)
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
