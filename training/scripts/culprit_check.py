"""Can Etí tell which part is making the sound harsh or muddy? A check on songs it has never heard.

    python training/scripts/culprit_check.py BANKS_DIR OUT_DIR --ear whole-ear.onnx --ear-json whole-ear.json

A phone in the seats hears one mix, so the culprit finder (packages/engine/src/culprit.ts) works from
time: a band that is too strong only while one part plays points at that part. This script builds the
test the app cannot give itself. Each song is composed and played from the open sample libraries the
church bench uses, with the validation or test libraries only, so neither the ear nor the finder has met
these sounds. One part has a band boosted on its own channel (6 to 12 dB at 250 Hz, 500 Hz, 1 kHz or
3 kHz), the way a volunteer's channel EQ or a bad mic goes wrong; in some songs the whole mix is boosted
instead, where no part is to blame. The song goes through a PA, a room, the phone's microphone and
people noise. Then, every two seconds as the app does, the retrained ear (the same ONNX file and bars
the app ships) says what is playing, and the band's level over the whole mix is read. The finder's rule,
ported line for line, is judged at the end of each song and compared with the answer.

What counts as right:
- a boosted part the ear can name: the finder names that part, or names nothing (it may hold back);
- a boosted part the ear never names (bass, organ, horns): the finder names nothing;
- the whole mix boosted: the finder names nothing, because the fix is the main EQ.
Right when named is the share of names that were the boosted part. The bar is 85%.

Two simplifications, said plainly: the band reading here is the octave around the boosted frequency
over the whole mix in dB (the app reads its problem metric against a target, which differs from this by
a constant that the finder's on-minus-off cancels), and "playing" follows the app's steady hearing in
outline (shown after two hits in five seconds, kept while hit within eight), not its every rule.
The finder's lift and margin are chosen on validation songs and only then measured on test songs.
"""

import argparse
import json
import os
import sys
import zlib
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from scipy.signal import fftconvolve, lfilter, resample_poly

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.dirname(__file__))
import render_bench as rb  # noqa: E402
from eti_training import augment, church, render  # noqa: E402
from eti_training import splitter_data as sd  # noqa: E402

RATE = render.RATE
READ_EVERY = 2.0
EAR_SECONDS = 10.0
WINDOW_SECONDS = 90.0
MIN_EACH = 4
TOGETHER = 0.9
SHIPPED = {"lift": 3.0, "margin": 1.5}
BANDS = [250.0, 500.0, 1000.0, 3000.0]
STYLES = ["worship-ballad", "praise", "afro-gospel", "hymn", "choir-piece", "strings-and-winds"]

# Which of the ear's names a boosted entry is. An entry missing here is one the ear never names.
EAR_NAME = {
    "lead-vocal": {"voice"}, "backing-vocals": {"voice"}, "choir": {"voice"}, "congregation-singing": {"voice"}, "speech": {"voice"},
    "acoustic-piano": {"piano"}, "electric-piano": {"piano"},
    "synth-pad": {"synthesizer"}, "synth-lead": {"synthesizer"},
    "acoustic-guitar": {"guitar"}, "electric-guitar": {"guitar"},
    "saxophone": {"saxophone"}, "violin": {"violin"},
    "kit": {"drums", "cymbals"},
}
KIT_PARTS = {"kick", "snare", "hi-hat", "ride", "crash", "toms"}


def peaking(freq, gain_db, q, rate):
    """RBJ peaking bell: the same shape a channel EQ uses."""
    a = 10 ** (gain_db / 40)
    w = 2 * np.pi * freq / rate
    alpha = np.sin(w) / (2 * q)
    b = np.array([1 + alpha * a, -2 * np.cos(w), 1 - alpha * a])
    den = np.array([1 + alpha / a, -2 * np.cos(w), 1 - alpha / a])
    return b / den[0], den / den[0]


def octave_db(x, freq, rate):
    """Energy in the octave around freq over the whole signal, dB."""
    spec = np.abs(np.fft.rfft(x * np.hanning(len(x)))) ** 2
    f = np.fft.rfftfreq(len(x), 1 / rate)
    sel = (f >= freq / np.sqrt(2)) & (f < freq * np.sqrt(2))
    total = float(np.sum(spec[(f >= 40) & (f < 12000)]))
    return 10 * np.log10(max(float(np.sum(spec[sel])), 1e-20) / max(total, 1e-20))


_EAR = {}


def init(banks_dir, record, assignment, notes, ear_path, ear_json, splitter_path=None):
    import onnxruntime as ort

    rb._STATE.update({"banks": {}, "dir": banks_dir, "record": record, "assignment": assignment, "notes": notes})
    if splitter_path:
        import torch

        from eti_training import splitter as sp

        torch.set_num_threads(1)
        model = sp.LevelSplitter()
        model.load_state_dict(torch.load(splitter_path, map_location="cpu"))
        _EAR["splitter"] = model.eval()
    if not ear_path:
        return
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 1
    opts.inter_op_num_threads = 1
    _EAR["session"] = ort.InferenceSession(ear_path, opts, providers=["CPUExecutionProvider"])
    cfg = json.load(open(ear_json))
    _EAR["classes"] = cfg["classes"]
    _EAR["thresholds"] = cfg["thresholds"]


def hear(seg):
    """One reading of the shipped ear: scores per class for the last ten seconds, peak at 0.5 as the app does."""
    x = seg / max(float(np.max(np.abs(seg))), 1e-9) * 0.5
    return _EAR["session"].run(None, {"audio": x[None, :].astype(np.float32)})[0][0]


SPLIT_FRAMES = 313  # five seconds, the window the phone splitter reads


def part_spectra(heard32k):
    """Each part's power in each mel band over the whole song as the splitter sees it, [7, 96], dB.

    The same arithmetic as PhoneSplitter.levels_db, kept per band instead of summed: the splitter's
    shares are per band already, so a part's spectrum in the room costs nothing more to read.
    """
    import torch

    x = resample_poly(heard32k.astype(np.float64), sd.RATE, RATE)
    mel = sd.mel_power(x)
    total = np.zeros((7, mel.shape[0]))
    with torch.no_grad():
        for s0 in range(0, mel.shape[1] - SPLIT_FRAMES + 1, SPLIT_FRAMES):
            logmel = np.log10(mel[:, s0:s0 + SPLIT_FRAMES] + 1e-10)
            logmel = logmel - logmel.mean()
            shares, eq, _, _ = _EAR["splitter"](torch.tensor(logmel[None], dtype=torch.float32))
            room = 10 ** logmel * 10 ** (eq[0].numpy() / 10)[:, None]
            total += (shares[0].numpy() * room[None]).sum(-1)
    return 10 * np.log10(total + 1e-12)


def true_spectra(stems, response, n):
    """Each part's power per mel band at the seat, from its own stem through the same PA and room, [6, 96], dB."""
    out = np.full((len(sd.PARTS), sd.N_MELS), -120.0)
    grouped = {}
    for name, x in stems.items():
        part = sd.part_of(name)
        if part is not None:
            grouped[part] = grouped.get(part, 0) + x
    for part, x in grouped.items():
        wet = fftconvolve(x, response)[:n]
        p = sd.mel_power(resample_poly(wet.astype(np.float64), sd.RATE, RATE)).sum(-1)
        out[sd.PARTS.index(part)] = 10 * np.log10(p + 1e-12)
    return out


def steady(hits_by_time, t, shown):
    """Shown after two hits in five seconds; kept while it was hit within the last eight."""
    recent = [h for (u, h) in hits_by_time if t - 5.0 < u <= t]
    if sum(recent) >= 2:
        return True
    return shown and any(h for (u, h) in hits_by_time if t - 8.0 < u <= t)


def judge(history, lift_db, margin_db):
    """culprit.ts judgeCulprit, ported line for line."""
    parts = sorted({p for o in history for p in o["playing"]})
    lift, judged = {}, []
    for p in parts:
        on = [o["excess"] for o in history if p in o["playing"]]
        off = [o["excess"] for o in history if p not in o["playing"]]
        if len(on) < MIN_EACH or len(off) < MIN_EACH:
            continue
        lift[p] = float(np.mean(on) - np.mean(off))
        judged.append(p)
    if not judged:
        return None, lift, "too-little-history"
    ranked = sorted(judged, key=lambda p: -lift[p])
    best = ranked[0]
    if lift[best] < lift_db:
        return None, lift, "no-part-stands-out"
    for p in judged:
        if p != best and np.mean([(best in o["playing"]) == (p in o["playing"]) for o in history]) >= TOGETHER:
            return None, lift, "parts-move-together"
    if len(ranked) > 1 and lift[best] - lift[ranked[1]] < margin_db:
        return None, lift, "no-part-stands-out"
    return best, lift, "named"


def one_song(job):
    split, k = job
    rng = np.random.default_rng(zlib.crc32(f"culprit-{split}-{k}".encode()))
    style = STYLES[k % len(STYLES)]
    song = render.compose(style, rng, seconds=float(rng.uniform(100, 140)))
    try:
        stems, used = render.render_stems(song, lambda e: rb.banks_for(e, split, rng), rng)
    except Exception as e:  # noqa: BLE001  one song that cannot be played is skipped, not the run
        return {"skipped": repr(e)}
    groups = {}
    for name in stems:
        groups.setdefault("kit" if name in KIT_PARTS else name, []).append(name)
    kind = "mix" if rng.random() < 0.2 else "part"
    target = str(rng.choice(sorted(groups))) if kind == "part" else None
    freq = float(rng.choice(BANDS))
    gain = float(rng.uniform(6, 12))
    b, a = peaking(freq, gain, 1.2, RATE)
    dry_before = sum(stems.values())
    if kind == "part":
        for name in groups[target]:
            stems[name] = lfilter(b, a, stems[name]).astype(np.float32)
    dry = sum(stems.values())
    if kind == "mix":
        dry = lfilter(b, a, dry).astype(np.float32)
    # How much the boost raised the band in the whole dry mix: a boost on a part with nothing in that band is no problem at all.
    rise = octave_db(dry, freq, RATE) - octave_db(dry_before, freq, RATE)
    n = len(dry)
    rt60 = float(rng.uniform(0.6, 2.6))
    response = fftconvolve(augment.speaker_response(str(rng.choice(["small-pa", "church-tops", "tops-and-sub"])), RATE), augment.synthetic_room_response(rt60, RATE, rng))
    wet = fftconvolve(dry, response)[:n].astype(np.float32)
    heard = church.people(church.phone_microphone(render.bus_compressor(wet, RATE), RATE, rng), RATE, rng, float(rng.uniform(8, 30))).astype(np.float32)

    extra = {}
    if "splitter" in _EAR:
        extra["split_db"] = np.round(part_spectra(heard), 1).tolist()
        extra["true_db"] = np.round(true_spectra(stems, response, n), 1).tolist()
        extra["target_part"] = sd.part_of(target) if kind == "part" and target != "kit" else ("drums" if target == "kit" else None)
    if "session" not in _EAR:
        return {"split": split, "index": k, "style": style, "kind": kind, "target": target, "freq": freq, "gain_db": round(gain, 1),
                "rise_db": round(float(rise), 2), "rt60": round(rt60, 2), "banks": used, **extra}
    classes, thresholds = _EAR["classes"], _EAR["thresholds"]
    hits = {c: [] for c in classes if thresholds.get(c) is not None}
    shown = {c: False for c in hits}
    smooth = {c: 0.0 for c in hits}
    history = []
    t = EAR_SECONDS
    while t <= n / RATE + 1e-6:
        end = int(t * RATE)
        scores = hear(heard[end - int(EAR_SECONDS * RATE):end])
        playing = []
        for c in hits:
            s = float(scores[classes.index(c)])
            hits[c].append((t, s >= thresholds[c]))
            shown[c] = steady(hits[c], t, shown[c])
            smooth[c] = 0.7 * smooth[c] + 0.3 * s
            if shown[c]:
                playing.append(c)
        history.append({"t": t, "excess": octave_db(heard[end - int(READ_EVERY * RATE):end], freq, RATE), "playing": playing})
        t += READ_EVERY
    history = [o for o in history if o["t"] > history[-1]["t"] - WINDOW_SECONDS]
    # The app's present fallback: the playing part with the highest steady score is the one the advice names.
    last = history[-1]["playing"]
    fallback = max(last, key=lambda c: smooth[c]) if last else None
    truth = EAR_NAME.get(target, set()) if kind == "part" else set()
    return {"split": split, "index": k, "style": style, "kind": kind, "target": target, "freq": freq, "gain_db": round(gain, 1),
            "rise_db": round(float(rise), 2), "rt60": round(rt60, 2), "truth": sorted(truth), "fallback": fallback,
            "history": [{"excess": round(o["excess"], 2), "playing": o["playing"]} for o in history], "banks": used, **extra}


def score(rows, lift_db, margin_db):
    named = right = held = 0
    wrong_mix = mix = 0
    for r in rows:
        part, _, _ = judge(r["history"], lift_db, margin_db)
        if r["kind"] == "mix":
            mix += 1
            wrong_mix += part is not None
            continue
        if part is None:
            held += 1
            continue
        named += 1
        right += part in r["truth"]
    return {"songs": len(rows), "named": named, "right_when_named": round(right / named, 3) if named else None,
            "named_share_of_nameable": round(named / max(1, sum(1 for r in rows if r["kind"] == "part" and r["truth"])), 3),
            "held_back": held, "mix_songs": mix, "mix_songs_blamed_on_a_part": wrong_mix}


def fallback_score(rows):
    nameable = [r for r in rows if r["kind"] == "part" and r["truth"] and r["fallback"]]
    right = sum(r["fallback"] in r["truth"] for r in nameable)
    return {"named": len(nameable), "right_when_named": round(right / len(nameable), 3) if nameable else None}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("banks")
    ap.add_argument("out")
    ap.add_argument("--ear", help="the shipped ear; leave out to judge only the splitter's part spectra")
    ap.add_argument("--ear-json")
    ap.add_argument("--splitter", help="splitter.pt: also record each part's spectrum as the splitter sees it, and the true one")
    ap.add_argument("--songs", type=int, default=240, help="songs per split (validation and test)")
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--min-rise", type=float, default=2.0, help="a boost that raised its band less than this in the mix is no problem to find")
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    record = json.load(open(os.path.join(args.banks, "banks.json")))
    assignment, notes = rb.split_banks(record)
    rows = []
    jobs = [(s, k) for s in ("val", "test") for k in range(args.songs)]
    with ProcessPoolExecutor(args.workers, initializer=init, initargs=(args.banks, record, assignment, notes, args.ear, args.ear_json, args.splitter)) as pool:
        for i, r in enumerate(pool.map(one_song, jobs, chunksize=2)):
            rows.append(r)
            if i % 20 == 0:
                print(f"{i + 1}/{len(jobs)} songs", flush=True)
    skipped = [r for r in rows if "skipped" in r]
    rows = [r for r in rows if "skipped" not in r]
    with open(os.path.join(args.out, "culprit-songs.jsonl"), "w") as f:
        for r in rows:
            f.write(json.dumps(r) + "\n")
    if not args.ear:
        print(f"{len(rows)} songs written; the part spectra are judged from culprit-songs.jsonl", flush=True)
        return
    real = [r for r in rows if r["rise_db"] >= args.min_rise]
    val = [r for r in real if r["split"] == "val"]
    test = [r for r in real if r["split"] == "test"]

    # Lift and margin chosen on validation only: the smallest pair whose names are right at least 85% of the time, with at least 15 names.
    grid = [(lift, margin) for lift in (2.0, 3.0, 4.0, 5.0, 6.0) for margin in (1.0, 1.5, 2.0, 3.0, 4.0)]
    choice = None
    for lift, margin in grid:
        s = score(val, lift, margin)
        if s["named"] >= 15 and s["right_when_named"] is not None and s["right_when_named"] >= 0.85:
            choice = {"lift": lift, "margin": margin}
            break
    report = {
        "songs_played": len(rows), "songs_skipped": len(skipped), "boosts_too_small_to_matter": len(rows) - len(real),
        "shipped_rule": {**SHIPPED, "val": score(val, SHIPPED["lift"], SHIPPED["margin"]), "test": score(test, SHIPPED["lift"], SHIPPED["margin"])},
        "chosen_on_validation": choice,
        "test_at_choice": score(test, choice["lift"], choice["margin"]) if choice else None,
        "present_fallback_test": fallback_score(test),
        "by_target_test": {},
        "grid_val": {f"{lift}/{margin}": score(val, lift, margin) for lift, margin in grid},
    }
    rule = choice or SHIPPED
    for name in sorted({r["target"] or "whole mix" for r in test}):
        report["by_target_test"][name] = score([r for r in test if (r["target"] or "whole mix") == name], rule["lift"], rule["margin"])
    json.dump(report, open(os.path.join(args.out, "culprit-check.json"), "w"), indent=1)
    print(json.dumps({k: v for k, v in report.items() if k != "grid_val"}, indent=1))


if __name__ == "__main__":
    main()
