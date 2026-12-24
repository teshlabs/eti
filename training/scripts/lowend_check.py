"""Does Etí's one low-end call say rightly when the bass in the room is too heavy or too light? On real songs.

    python training/scripts/lowend_check.py MUSDB_DIR OUT_DIR [--rirs RIRS]

Each MUSDB18 preview (real songs, measuring only) is played with its bass and drums stems turned down or up
by 12, 6 or 0 dB together, as a volunteer's sub, bass and kick faders would move the room's low end. Every
version goes through a PA, a measured church room (ChurchIR) and a phone microphone drawn at random (its
low cut anywhere from 60 to 200 Hz, as phones differ). Truth is read at the seat before the phone: the
Boom zone (50 to 160 Hz) against the Body and Clarity zones (400 Hz to 5 kHz), the same zones and music
target as packages/engine/src/tone.ts, too heavy past +4 dB, too light past -4 dB. The call is the same
reading from the phone's sound. Right when called: the share of calls that match the truth's direction.
The phone's own low cut is not known to the app, so the call is tried as it is and with a fixed allowance
for a typical phone, set on half the songs and measured on the other half.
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
STEMS = {1: "drums", 2: "bass", 3: "other", 4: "voice"}
ZONES = {"boom": (50, 160), "body": (400, 1000), "clarity": (1000, 5000)}
TARGET = 3.0 - (0.0 + -2.0) / 2  # Boom +3 against the average of Body (0) and Clarity (-2): tone.ts targets
TOL = 4.0
# Bass and drums faders moved together, and the sub send, in dB: from a thin room to a very heavy one.
MOVES = [(-12, -6), (-6, 0), (0, 0), (6, 0), (6, 6), (12, 6), (12, 12), (18, 12), (0, 12), (-6, 18)]


def zone_db(x, rate, lo, hi):
    spec = np.abs(np.fft.rfft(x * np.hanning(len(x)))) ** 2
    f = np.fft.rfftfreq(len(x), 1 / rate)
    return 10 * np.log10(np.sum(spec[(f >= lo) & (f < hi)]) + 1e-20)


def boom_dev(x, rate):
    # tone.ts reads each zone as energy and judges Boom against the mean of Body and Clarity in dB.
    b, m1, m2 = (zone_db(x, rate, *ZONES[z]) for z in ("boom", "body", "clarity"))
    return b - (m1 + m2) / 2 - TARGET


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("musdb")
    ap.add_argument("out")
    ap.add_argument("--rirs")
    args = ap.parse_args()
    import soundfile as sf
    from scipy.signal import resample_poly

    rirs = None
    if args.rirs:
        import hear_all as ha

        rirs = ha.load_rirs(args.rirs)
    os.makedirs(args.out, exist_ok=True)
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
        for v_i, (low_db, sub_db) in enumerate(MOVES):
            rng = np.random.default_rng(1000 * j + v_i)
            mix = sum(v[:n] * (10 ** (low_db / 20) if k in ("bass", "drums") else 1.0) for k, v in stems.items())
            # The sub send: a shelf under 100 Hz on the whole mix, as a sub's level or a main EQ moves it.
            mix = church_path._filter(mix, RATE, lambda f, g=sub_db: 1.0 + (10 ** (g / 20) - 1.0) / (1.0 + (np.maximum(f, 1e-3) / 100.0) ** 4))
            mix = mix / max(float(np.max(np.abs(mix))), 1e-9) * 0.5
            seat = church_path.room(church_path.pa_speaker(mix, RATE, rng), RATE, rng, rirs)
            low = float(rng.uniform(60.0, 200.0))
            phone = church_path._filter(seat, RATE, lambda f, low=low: 1.0 / np.sqrt(1.0 + (low / np.maximum(f, 1e-3)) ** 4))
            phone = church_path.phone_mic(phone, RATE, rng)
            rows.append({"song": name, "low_db": low_db, "sub_db": sub_db, "phone_low_hz": round(low), "truth_dev": round(float(boom_dev(seat, RATE)), 2), "phone_dev": round(float(boom_dev(phone, RATE)), 2)})
        print(f"{j + 1} of {len(names)}", flush=True)

    def score(rs, offset=0.0):
        made = right = need = caught = 0
        for r in rs:
            t = r["truth_dev"]
            p = r["phone_dev"] + offset
            tcall = 1 if t > TOL else -1 if t < -TOL else 0
            pcall = 1 if p > TOL else -1 if p < -TOL else 0
            if pcall:
                made += 1
                right += pcall == tcall
            if tcall:
                need += 1
                caught += pcall == tcall
        return {"calls": made, "right_when_called": round(right / made, 3) if made else None, "needed": need, "needed_caught": round(caught / need, 3) if need else None}

    songs = sorted({r["song"] for r in rows})
    fit = [r for r in rows if songs.index(r["song"]) % 2 == 0]
    test = [r for r in rows if songs.index(r["song"]) % 2 == 1]
    # One fixed allowance for the phone's low cut, chosen on the fitting half: the median gap between seat and phone.
    allowance = float(np.median([r["truth_dev"] - r["phone_dev"] for r in fit])) if fit else 0.0
    def by_truth(rs, offset):
        out = {}
        for name, want in (("heavy", 1), ("fine", 0), ("light", -1)):
            sub = [r for r in rs if (1 if r["truth_dev"] > TOL else -1 if r["truth_dev"] < -TOL else 0) == want]
            calls = [1 if r["phone_dev"] + offset > TOL else -1 if r["phone_dev"] + offset < -TOL else 0 for r in sub]
            out[name] = {"versions": len(sub), "called_heavy": calls.count(1), "called_fine": calls.count(0), "called_light": calls.count(-1)}
        return out

    report = {"versions": len(rows), "as_read_test": score(test), "allowance_db": round(allowance, 2), "with_allowance_test": score(test, allowance), "by_phone_low_cut_test": {}}
    report["seat_against_phone_test"] = by_truth(test, allowance)
    for lo, hi in ((60, 100), (100, 150), (150, 201)):
        sub = [r for r in test if lo <= r["phone_low_hz"] < hi]
        report["by_phone_low_cut_test"][f"{lo}-{hi} Hz"] = score(sub, allowance)
    json.dump({"summary": report, "rows": rows}, open(os.path.join(args.out, "lowend-check.json"), "w"), indent=1)
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
