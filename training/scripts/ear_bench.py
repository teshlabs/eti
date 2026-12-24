"""Does Etí's ear name what is really playing, in many kinds of church hall? A check with a complete answer key.

    python training/scripts/ear_bench.py BANKS_DIR OUT_DIR --ear whole-ear.onnx --ear-json whole-ear.json [--songs 300]

Real song sets (OpenMIC) label only some instruments in each clip, so they cannot say how often Etí names
an orchestra, an organ or a trombone that is not there. This bench composes church songs from the open
sample libraries (validation and test libraries only, never the ear's training material), so every part
playing is known, and plays them in halls drawn from the hall simulator: shop churches, classrooms,
warehouses, tents, auditoriums, stone churches and cathedrals, of many sizes, with bare or treated walls,
soft or hard ceilings, and the phone at a seat in the front, middle, back or side. The band goes through
the PA into the hall, the kit and amps are also heard from the stage, and people and noise are added.

Every two seconds, as the app does, the shipped ear reads the last ten seconds. A part counts as playing
in a reading when it is within 30 dB of the loudest part at the seat over those ten seconds; as absent
when it does not play at all in them. In between it is neither, since nobody could say what a listener
should be told. Families are named from the ear's own instrument scores (the highest among the family's
instruments): an orchestra is any of violin, viola, cello, double bass, trumpet, trombone, flugelhorn,
saxophone, flute or clarinet. A family's bar is chosen on the validation songs at 90% right; every
figure reported is on the test songs and halls.

The halls are simulated at 16 kHz (simulator.py); for the ear, which listens up to 16 kHz, each response
is brought to 32 kHz and the band's sound above 8 kHz reaches the seat by the direct path only, a little
brighter than a real hall's tail would be. Talking drum is played from hand-drum recordings in these
libraries, so it is not measured here.
"""

import argparse
import json
import os
import sys
import zlib
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.dirname(__file__))
import render_bench as rb  # noqa: E402
from eti_training import church, render, simulator  # noqa: E402
from eti_training import splitter_data as sd  # noqa: E402

RATE = render.RATE
READ_EVERY = 2.0
EAR_SECONDS = 10.0
PLAYING_DB = -30.0
STYLES = ["worship-ballad", "praise", "afro-gospel", "hymn", "choir-piece", "strings-and-winds", "praise", "worship-ballad", "strings-and-winds"]
KIT_PARTS = {"kick", "snare", "hi-hat", "ride", "crash", "toms"}

# Which of the ear's classes each entry is. An entry missing here is not one the ear names.
EAR_CLASS = {
    "lead-vocal": "voice", "backing-vocals": "voice", "choir": "voice", "congregation-singing": "voice", "speech": "voice",
    "acoustic-piano": "piano", "electric-piano": "piano", "synth-pad": "synthesizer", "synth-lead": "synthesizer", "organ": "organ",
    "acoustic-guitar": "guitar", "electric-guitar": "guitar", "electric-bass": "bass", "synth-bass": "bass", "double-bass": "bass",
    "kick": "drums", "snare": "drums", "toms": "drums", "hi-hat": "cymbals", "ride": "cymbals", "crash": "cymbals",
    "trumpet": "trumpet", "flugelhorn": "trumpet", "trombone": "trombone", "saxophone": "saxophone", "flute": "flute", "clarinet": "clarinet",
    "violin": "violin", "viola": "violin", "cello": "cello", "accordion": "accordion",
}
FAMILIES = {
    "orchestra": {"violin", "viola", "cello", "double-bass", "trumpet", "trombone", "flugelhorn", "saxophone", "flute", "clarinet"},
    "strings": {"violin", "viola", "cello", "double-bass"},
    "horns": {"trumpet", "trombone", "flugelhorn", "saxophone"},
    "winds": {"flute", "clarinet", "saxophone"},
    "keys": {"acoustic-piano", "electric-piano", "organ", "synth-pad", "synth-lead"},
}
FAMILY_CLASSES = {
    "orchestra": ["violin", "cello", "trumpet", "trombone", "saxophone", "flute", "clarinet"],
    "strings": ["violin", "cello"],
    "horns": ["trumpet", "trombone", "saxophone"],
    "winds": ["flute", "clarinet", "saxophone"],
    "keys": ["piano", "organ", "synthesizer"],
}
_S = {}


def init(banks_dir, record, assignment, notes, ear_path, ear_json):
    import onnxruntime as ort

    rb._STATE.update({"banks": {}, "dir": banks_dir, "record": record, "assignment": assignment, "notes": notes})
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 1
    opts.inter_op_num_threads = 1
    _S["ear"] = ort.InferenceSession(ear_path, opts, providers=["CPUExecutionProvider"])
    cfg = json.load(open(ear_json))
    _S["classes"], _S["thresholds"] = cfg["classes"], cfg["thresholds"]
    _S["high"] = butter(8, 8000, "highpass", fs=RATE, output="sos")


def to_seat(x, responses, direct_gain):
    """A dry part through 16 kHz hall responses brought to 32 kHz, with its highs by the direct path."""
    y = np.zeros(len(x))
    for h in responses:
        h32 = resample_poly(h, 2, 1)
        y += fftconvolve(x, h32)[: len(x)]
    return y + sosfilt(_S["high"], x) * direct_gain


def one_song(job):
    split, k = job
    rng = np.random.default_rng(zlib.crc32(f"ear-bench-{split}-{k}".encode()))
    style = STYLES[k % len(STYLES)]
    song = render.compose(style, rng, seconds=float(rng.uniform(40, 70)))
    try:
        stems, used = render.render_stems(song, lambda e: rb.banks_for(e, split, rng), rng)
    except Exception as e:  # noqa: BLE001  one song that cannot be played is skipped, not the run
        return {"skipped": repr(e)}
    seed = {"val": 2_500_000, "test": 3_500_000}[split] + 31 * k
    sc = simulator.sample_scenario(seed)
    resp, traits = simulator.build_responses(sc, max_seconds=3.0)
    pa = resp["pa"]
    direct = float(max(np.max(np.abs(h)) for h in pa))
    n = min(len(v) for v in stems.values())
    seat = {}
    for name, x in stems.items():
        x = np.asarray(x[:n], dtype=np.float64) * 10 ** (rng.uniform(-6, 6) / 20)  # each channel's fader a little off
        y = to_seat(x, pa, direct)
        # The kit, amps and wedges are also heard straight from the stage, before the PA.
        part = sd.part_of(name)
        stage = resp.get(part) if part in ("drums", "guitar", "bass") else None
        if stage:
            y += to_seat(x * 10 ** (rng.uniform(-12, -3) / 20), stage, direct * 0.5)
        seat[name] = y
    room = sum(seat.values())
    heard = church.people(church.phone_microphone(room, RATE, rng), RATE, rng, float(rng.uniform(8, 30))).astype(np.float32)

    classes, thresholds = _S["classes"], _S["thresholds"]
    readings = []
    t = EAR_SECONDS
    win = int(EAR_SECONDS * RATE)
    while t <= n / RATE + 1e-6:
        end = int(t * RATE)
        seg = heard[end - win:end]
        x = seg / max(float(np.max(np.abs(seg))), 1e-9) * 0.5
        scores = _S["ear"].run(None, {"audio": x[None, :].astype(np.float32)})[0][0]
        levels = {name: 10 * np.log10(np.mean(v[end - win:end] ** 2) + 1e-20) for name, v in seat.items()}
        top = max(levels.values())
        playing = sorted(name for name, l in levels.items() if l - top > PLAYING_DB)
        silent = sorted(name for name, l in levels.items() if l < -150 or np.max(np.abs(stems[name][end - win:end])) < 1e-6)
        readings.append({"t": round(t, 1), "scores": [round(float(s), 4) for s in scores], "playing": playing, "silent": silent})
        t += READ_EVERY
    return {"split": split, "index": k, "style": style, "hall": {"kind": sc.kind, "size": sc.size, "treatment": sc.treatment, "zone": sc.seat_zone,
            "rt60": round(float(traits.get("t30_mid", 0.0)), 2), "volume_m3": round(float(traits.get("volume_m3", 0.0)))},
            "entries": sorted(stems), "classes": classes, "readings": readings, "banks": used}


def truth_for(reading, entries, cls=None, family=None):
    """(present, absent) for one reading: present when a matching entry is within 30 dB of the loudest part; absent when none sounds at all."""
    def match(e):
        return EAR_CLASS.get(e) == cls if cls else e in FAMILIES[family]
    mine = [e for e in entries if match(e)]
    present = any(e in reading["playing"] for e in mine)
    absent = all(e in reading["silent"] for e in mine)
    return present, absent


def measure(rows, score_of, truth, bar):
    tp = fp = fn = tn = 0
    for r in rows:
        for rd in r["readings"]:
            present, absent = truth(r, rd)
            if not present and not absent:
                continue
            named = score_of(r, rd) >= bar
            if present:
                tp += named
                fn += not named
            else:
                fp += named
                tn += not named
    pos, neg = tp + fn, fp + tn
    return {"found": round(tp / pos, 3) if pos else None, "named_when_not": round(fp / neg, 3) if neg else None,
            "right_when_named": round(tp / (tp + fp), 3) if tp + fp else None, "readings_playing": pos, "readings_absent": neg}


def pick_bar(rows, score_of, truth, want=0.9, min_right=10):
    """The lowest bar at which at least `want` of the names are right with at least `min_right` right names."""
    scores = []
    for r in rows:
        for rd in r["readings"]:
            present, absent = truth(r, rd)
            if present or absent:
                scores.append((score_of(r, rd), present))
    scores.sort(key=lambda s: -s[0])
    tp = fp = 0
    best = None
    for s, p in scores:
        tp += p
        fp += not p
        if tp >= min_right and tp / (tp + fp) >= want:
            best = s
    return best


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("banks")
    ap.add_argument("out")
    ap.add_argument("--ear", required=True)
    ap.add_argument("--ear-json", required=True)
    ap.add_argument("--songs", type=int, default=300, help="songs per split")
    ap.add_argument("--workers", type=int, default=4)
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    record = json.load(open(os.path.join(args.banks, "banks.json")))
    assignment, notes = rb.split_banks(record)
    jobs = [(s, k) for s in ("val", "test") for k in range(args.songs)]
    rows = []
    with ProcessPoolExecutor(args.workers, initializer=init, initargs=(args.banks, record, assignment, notes, args.ear, args.ear_json)) as pool:
        for i, r in enumerate(pool.map(one_song, jobs, chunksize=2)):
            if "skipped" not in r:
                rows.append(r)
            if i % 25 == 0:
                print(f"{i + 1}/{len(jobs)} songs", flush=True)
    with open(os.path.join(args.out, "ear-bench-songs.jsonl"), "w") as f:
        for r in rows:
            f.write(json.dumps(r) + "\n")
    cfg = json.load(open(args.ear_json))
    classes, thresholds = cfg["classes"], cfg["thresholds"]
    val = [r for r in rows if r["split"] == "val"]
    test = [r for r in rows if r["split"] == "test"]
    report = {"songs": {"val": len(val), "test": len(test)}, "instruments_test": {}, "families": {}, "by_hall_test": {}}
    for c in classes:
        i = classes.index(c)
        tr = (lambda c_: lambda r, rd: truth_for(rd, r["entries"], cls=c_))(c)
        sc = (lambda i_: lambda r, rd: rd["scores"][i_])(i)
        entry = {"shipped_bar": thresholds.get(c)}
        if thresholds.get(c) is not None:
            entry["test"] = measure(test, sc, tr, thresholds[c])
        # What the ear's own score could do here with a bar set on these validation songs, shown or not.
        bar = pick_bar(val, sc, tr)
        entry["bar_from_bench_val"] = bar
        entry["test_at_bench_bar"] = measure(test, sc, tr, bar) if bar is not None else None
        report["instruments_test"][c] = entry
    for fam, members in FAMILY_CLASSES.items():
        idx = [classes.index(c) for c in members]
        tr = (lambda f_: lambda r, rd: truth_for(rd, r["entries"], family=f_))(fam)
        sc = (lambda ix: lambda r, rd: max(rd["scores"][j] for j in ix))(idx)
        bar = pick_bar(val, sc, tr)
        report["families"][fam] = {"bar_from_val": bar, "val": measure(val, sc, tr, bar) if bar is not None else None, "test": measure(test, sc, tr, bar) if bar is not None else None}
    kinds = sorted({r["hall"]["kind"] for r in test})
    for kind in kinds:
        sub = [r for r in test if r["hall"]["kind"] == kind]
        report["by_hall_test"][kind] = {"songs": len(sub)}
        for c in ("voice", "piano", "synthesizer", "guitar", "drums", "violin", "trumpet"):
            if thresholds.get(c) is None:
                continue
            i = classes.index(c)
            report["by_hall_test"][kind][c] = measure(sub, (lambda i_: lambda r, rd: rd["scores"][i_])(i), (lambda c_: lambda r, rd: truth_for(rd, r["entries"], cls=c_))(c), thresholds[c])
        fb = report["families"]["orchestra"]["bar_from_val"]
        if fb is not None:
            idx = [classes.index(c) for c in FAMILY_CLASSES["orchestra"]]
            report["by_hall_test"][kind]["orchestra"] = measure(sub, lambda r, rd: max(rd["scores"][j] for j in idx), lambda r, rd: truth_for(rd, r["entries"], family="orchestra"), fb)
    json.dump(report, open(os.path.join(args.out, "ear-bench.json"), "w"), indent=1)
    print(json.dumps({"songs": report["songs"], "families": report["families"]}, indent=1))


if __name__ == "__main__":
    main()
