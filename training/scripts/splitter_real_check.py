"""The light splitter on real songs: how loud it reads each part against how loud the part really is.

    python training/scripts/splitter_real_check.py SPLITTER.onnx MUSDB_DIR OUT_DIR [--rirs DIR]

The splitter was trained on scenes built from solo recordings. This checks it on MUSDB18's 7-second
previews (real mixed songs, measuring only), whose stems give the truth: singer, drums, bass and the
rest. Each preview is heard through a church (PA speaker, measured room, phone microphone, all linear so
each stem's share of what the phone hears is exact) and also with one stem taken out.

Measured, per part the stems name:
- level error: the splitter's level for the part, against the part's true level, both relative to the
  loudest part in the reading (that is how a balance call reads them), in dB.
- the balance call that matters most to a volunteer: is the singer more than 6 dB under the band? Right
  when the splitter and the truth agree.
- a part taken out: how far under the loudest part the splitter puts it (it should read as not playing).
The splitter's keys, guitar and other parts are summed to compare with MUSDB's "other" stem.
"""

import argparse
import json
import os
import subprocess
import sys

import numpy as np
from scipy.signal import resample_poly

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
from eti_training import augment, church_path  # noqa: E402

RATE = 16000
MOVES = ({"voice": -9}, {"voice": -15}, {"voice": 6}, {"drums": 8}, {"bass": 8}, {"other": 6}, {"other": -10, "voice": 4})
PARTS = ["voice", "keys", "guitar", "drums", "bass", "other"]
STEMS = {1: "drums", 2: "bass", 3: "other", 4: "voice"}


def power_frames(x):
    """The model's input: periodic Hann, 1024-point frames every 256 samples, power of every bin, [1, 513, frames]."""
    w = np.hanning(1025)[:-1]
    n = 1 + (len(x) - 1024) // 256
    frames = np.stack([x[i * 256 : i * 256 + 1024] * w for i in range(n)])
    return (np.abs(np.fft.rfft(frames, axis=1)) ** 2).T[None].astype(np.float32)


def heard(stems, rng_seed, rirs):
    """Every stem through the same church, linearly, so the parts add up to what the phone hears."""
    out = {}
    for what, x in stems.items():
        rng = np.random.default_rng(rng_seed)
        y = church_path.pa_speaker(x.astype(np.float64), RATE, rng)
        y = church_path.room(y, RATE, rng, rirs)
        out[what] = church_path._filter(y, RATE, lambda f: 1.0 / np.sqrt(1.0 + (120.0 / np.maximum(f, 1e-3)) ** 4) / np.sqrt(1.0 + (f / 9000.0) ** 4))
    return out


def db(x):
    return 10 * np.log10(np.mean(np.square(x)) + 1e-12)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("model")
    ap.add_argument("musdb")
    ap.add_argument("out")
    ap.add_argument("--rirs")
    args = ap.parse_args(argv)
    import onnxruntime as ort
    import soundfile as sf

    rirs = None
    if args.rirs:
        import hear_all as ha

        rirs = [resample_poly(r, 1, 2) for r in ha.load_rirs(args.rirs)]
    sess = ort.InferenceSession(args.model, providers=["CPUExecutionProvider"])
    names = sorted(f for f in os.listdir(args.musdb) if f.endswith(".stem.mp4"))
    tmp = os.path.join(args.out, "_wav")
    os.makedirs(tmp, exist_ok=True)
    rows = []
    for j, name in enumerate(names):
        stems = {}
        for s, what in STEMS.items():
            w = os.path.join(tmp, f"{j}_{what}.wav")
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", os.path.join(args.musdb, name), "-map", f"0:{s}", "-ac", "1", "-ar", str(RATE), w], check=False)
            if os.path.exists(w):
                stems[what] = sf.read(w, dtype="float32")[0]
        if len(stems) < 4:
            continue
        n = min(len(v) for v in stems.values())
        h = heard({k: v[:n] for k, v in stems.items()}, 9_000_000 + j, rirs)
        # As released, with one stem taken out, and with stems moved by hand so the singer is sometimes truly
        # buried (the released songs almost never bury it, so they cannot test that call).
        for out in (None, "voice", "drums", "bass") + MOVES:
            if isinstance(out, dict):
                parts = {k: v * 10 ** (out.get(k, 0) / 20) for k, v in h.items()}
            else:
                parts = {k: v for k, v in h.items() if k != out}
            mix = sum(parts.values())
            peak = max(1e-9, float(np.max(np.abs(mix))))
            levels = sess.run(["levels_db"], {"power": power_frames((mix / peak * 0.5).astype(np.float32))})[0].reshape(-1)
            read = dict(zip(PARTS, levels[: len(PARTS)].tolist()))
            # MUSDB's "other" is everything that is not singer, drums or bass: the splitter's keys, guitar and other together.
            read["other"] = float(10 * np.log10(sum(10 ** (read[p] / 10) for p in ("keys", "guitar", "other"))))
            true = {k: db(v / peak * 0.5) for k, v in parts.items()} if isinstance(out, dict) else {k: db(v / peak * 0.5) for k, v in h.items()}
            # The seventh output is the rest of the room (crowd, noise): there is none here, so whatever it takes is
            # sound the splitter failed to give to a part. Kept to see where a missing part went.
            read_rest = float(levels[len(PARTS)])
            rows.append({"song": name, "without": out if not isinstance(out, dict) else None, "moved": out if isinstance(out, dict) else None, "read": {k: read[k] for k in ("voice", "drums", "bass", "other")}, "read_rest": read_rest, "read_parts": dict(zip(PARTS, levels[: len(PARTS)].tolist())), "true": true})
        print(f"{j + 1} of {len(names)}", flush=True)

    report = {"songs": len(names), "readings": len(rows)}
    full_rows = [r for r in rows if r["without"] is None]
    report["rest_reads_db_over_loudest_part"] = round(float(np.median([r["read_rest"] - max(r["read"].values()) for r in full_rows])), 1) if full_rows else None
    full = [r for r in rows if r["without"] is None and r["moved"] is None]
    for part in ("voice", "drums", "bass", "other"):
        errs = []
        for r in full:
            top_read = max(r["read"].values())
            top_true = max(v for k, v in r["true"].items())
            errs.append((r["read"][part] - top_read) - (r["true"][part] - top_true))
        e = np.abs(np.array(errs))
        report[f"{part}_level_error_db"] = {"median": round(float(np.median(e)), 2), "p90": round(float(np.percentile(e, 90)), 2)}
    # The singer-under-the-band call: true when the singer is more than 6 dB under the loudest other part.
    agree = []
    for r in full:
        t = r["true"]["voice"] - max(v for k, v in r["true"].items() if k != "voice") < -6
        p = r["read"]["voice"] - max(v for k, v in r["read"].items() if k != "voice") < -6
        agree.append(t == p)
    report["singer_under_band_call_right"] = round(float(np.mean(agree)), 3)
    # The same call over released and moved songs together, where buried singers are common enough to test it.
    allv = [r for r in rows if r["without"] is None]
    tv = [r["true"]["voice"] - max(v for k, v in r["true"].items() if k != "voice") < -6 for r in allv]
    pv = [r["read"]["voice"] - max(v for k, v in r["read"].items() if k != "voice") < -6 for r in allv]
    made, right = sum(pv), sum(a and b for a, b in zip(tv, pv))
    report["singer_buried_with_moves"] = {"versions": len(allv), "truly_buried": int(sum(tv)), "calls": int(made),
                                          "right_when_called": round(right / made, 3) if made else None, "buried_caught": round(right / max(1, sum(tv)), 3)}
    for part in ("voice", "drums", "bass", "other"):
        e = [abs((r["read"][part] - max(r["read"].values())) - (r["true"][part] - max(r["true"].values()))) for r in allv]
        report[f"{part}_level_error_db_with_moves"] = {"median": round(float(np.median(e)), 2), "p90": round(float(np.percentile(e, 90)), 2)}
    # How often the truth itself says the singer is buried, so the call rate above can be read against
    # what always answering "fine" would score.
    report["singer_truly_under_band_share"] = round(float(np.mean([r["true"]["voice"] - max(v for k, v in r["true"].items() if k != "voice") < -6 for r in full])), 3)
    for part in ("voice", "drums", "bass"):
        gaps = [r["read"][part] - max(v for k, v in r["read"].items() if k != part) for r in rows if r["without"] == part]
        kept = [r["read"][part] - max(v for k, v in r["read"].items() if k != part) for r in full]
        report[f"{part}_taken_out_reads_db_under_loudest"] = round(float(np.median(gaps)), 1)
        report[f"{part}_playing_reads_db_under_loudest"] = round(float(np.median(kept)), 1)
    json.dump({"summary": report, "rows": rows}, open(os.path.join(args.out, "splitter-real.json"), "w"), indent=1)
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
