"""How far down the top of the sound sits in real music, to set when Etí calls the microphone muffled.

Listening quality says the sound is muffled when the 2 to 8 kHz bands sit far under the 250 Hz to 1 kHz
bands, the way a pocket, a bag or a hand over the microphone makes them. A dull mix or a soft pad must
not be called muffled, so the threshold has to sit under what real music gives. This measures that
figure on OpenMIC-2018 (real songs, CC BY 4.0) as recorded and through the church path (PA or small
speaker, a measured church room, people, a phone microphone), and on the church copies again with two
covers modelled as low-pass filters (a light cover and a pocket). The covers are models, not
recordings; the real-music figures are measured.

The figure matches packages/engine/src/listening-quality.ts: one-third-octave power summed over the
bands centred 2 to 8 kHz (here 2 to 6.3 kHz, the clips run at 16 kHz) minus the bands centred 250 Hz
to 1 kHz, per 0.5 s window stepped 100 ms, then the median over the clip.

Usage: python tone_ratio.py DATA_DIR OUT_DIR [--rirs DIR] [--limit N]
"""

import argparse
import json
import os
import sys

import numpy as np
from scipy.signal import butter, sosfilt

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.dirname(__file__))

import music_head as mh  # noqa: E402

RATE = 16000
CENTRES = 1000 * 2.0 ** (np.arange(-12, 9) / 3)  # 62.5 Hz .. 6.3 kHz
THRESHOLDS = [-24, -26, -28, -30, -32, -35, -38, -42]
COVERS = {"light cover": (1, 3000), "pocket": (2, 1500)}


def ratios(x):
    win, hop = RATE // 2, RATE // 10
    w = np.hanning(win)
    f = np.fft.rfftfreq(win, 1 / RATE)
    lo = (f >= 250 / 2 ** (1 / 6)) & (f < 1000 / 2 ** (1 / 6))
    hi = (f >= 2000 / 2 ** (1 / 6)) & (f < 6300 * 2 ** (1 / 6))
    out = []
    for s in range(0, len(x) - win, hop):
        p = np.abs(np.fft.rfft(x[s : s + win] * w)) ** 2
        a, b = p[hi].sum(), p[lo].sum()
        if a > 0 and b > 0 and b > 1e-9 * win:
            out.append(10 * np.log10(a / b))
    return np.array(out)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("data")
    ap.add_argument("out")
    ap.add_argument("--rirs", default="")
    ap.add_argument("--limit", type=int, default=1500)
    args = ap.parse_args(argv)
    os.makedirs(args.out, exist_ok=True)
    files = mh.fetch_openmic(args.data)
    rirs = mh.load_rirs(args.rirs) if args.rirs and os.path.isdir(args.rirs) else None
    conds = {"recorded": [], "church": [], **{k: [] for k in COVERS}}
    low_hops = {k: [] for k in conds}
    for n, (i, _r, x16) in enumerate(mh.rows(files["test"], 0, args.limit)):
        church = mh.heard_in_church(x16, 9_000_000 + i, rirs)
        for k, x in (("recorded", x16), ("church", church)):
            r = ratios(x)
            if len(r):
                conds[k].append(float(np.median(r)))
                low_hops[k].append(float(np.percentile(r, 5)))
        for k, (order, fc) in COVERS.items():
            r = ratios(sosfilt(butter(order, fc, fs=RATE, output="sos"), church))
            if len(r):
                conds[k].append(float(np.median(r)))
                low_hops[k].append(float(np.percentile(r, 5)))
        if n % 250 == 0:
            print(f"  {n} clips", flush=True)
    lines = [
        "# How far down the top of the sound sits",
        "",
        "2 to 6.3 kHz against 250 Hz to 1 kHz, dB, median over each clip. OpenMIC-2018 test clips (CC BY 4.0). "
        "Church means through the church path. The two covers are low-pass models applied to the church copies.",
        "",
        "| Heard | Clips | 1st percentile | 5th | median | 95th | " + " | ".join(f"under {t}" for t in THRESHOLDS) + " |",
        "| --- | --- | --- | --- | --- | --- | " + " | ".join("---" for _ in THRESHOLDS) + " |",
    ]
    report = {}
    for k, v in conds.items():
        a = np.array(v)
        q = np.percentile(a, [1, 5, 50, 95])
        under = [float((a < t).mean()) for t in THRESHOLDS]
        report[k] = {"clips": len(a), "percentiles": dict(zip(["p1", "p5", "p50", "p95"], map(float, q))), "under": dict(zip(map(str, THRESHOLDS), under)), "hop_p5_median": float(np.median(low_hops[k]))}
        lines.append(f"| {k} | {len(a)} | " + " | ".join(f"{x:.1f}" for x in q) + " | " + " | ".join(f"{100 * u:.1f}%" for u in under) + " |")
    with open(os.path.join(args.out, "tone-ratio.json"), "w") as fh:
        json.dump(report, fh, indent=1)
    with open(os.path.join(args.out, "tone-ratio.md"), "w") as fh:
        fh.write("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
