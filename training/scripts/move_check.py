"""Checks "measuring the move" (packages/engine/src/measure-move.ts) on the church simulator.

When the volunteer brings the main down 3 dB, Etí compares the room's level before and after and works out
how much of the room's sound came through the PA. The risk is the music itself: a quieter verse after a loud
chorus looks like a move that worked, a louder one like a move that did nothing. So each scene here is a
whole song section heard twice, through the same hall, seat, crowd and phone: once as played, once with the
main 3 dB down from the moment of the move. The band's own loudness changes from section to section (steps
of up to 4 dB every 8 to 16 s), on stage and in the PA alike, as a real band's does.

The level is read as the engine reads it (median of five 1 s A-weighted levels, the before window ending
10 s before the tap, the after window the last 5 s of the 8 s check), and judged with the same rule and
thresholds as measure-move.ts. The truth is each scene's own share of PA sound at the seat over the before
window, against the stage sound, the crowd and everything else the main fader does not reach.

Usage: python3 move_check.py BANKS_DIR OUT.json [--halls 60] [--workers 4]
"""

import argparse
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from scipy.signal import bilinear, fftconvolve, lfilter

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.dirname(__file__))
import render_bench as rb  # noqa: E402
from eti_training import augment, church_path, render, simulator, splitter_data  # noqa: E402
from eti_training.splitter_data import RATE, _conv  # noqa: E402

ASKED_DB = 3.0
SMALLEST_READABLE_MOVE_DB = 2.0
PA_SHARE = 0.75
STAGE_SHARE = 0.4
SONG_SECONDS = 72.0
MOVE_AT = 46.0
TAP_AFTER_MOVE = 3.0
TAP_LAG = 10.0
READING = 5.0
CHECK = 8.0


def a_weighting(rate):
    f1, f2, f3, f4 = 20.598997, 107.65265, 737.86223, 12194.217
    num = [(2 * np.pi * f4) ** 2 * 10 ** (1.9997 / 20), 0, 0, 0, 0]
    den = np.polymul([1, 4 * np.pi * f4, (2 * np.pi * f4) ** 2], [1, 4 * np.pi * f1, (2 * np.pi * f1) ** 2])
    den = np.polymul(np.polymul(den, [1, 2 * np.pi * f3]), [1, 2 * np.pi * f2])
    return bilinear(num, den, rate)


B_A, A_A = a_weighting(RATE)


def a_energy(x):
    y = lfilter(B_A, A_A, x)
    return y * y


def judge(asked, measured, swing):
    share = (1 - 10 ** (-measured / 10)) / (1 - 10 ** (-asked / 10))
    share = min(1.0, max(0.0, share))
    if asked < SMALLEST_READABLE_MOVE_DB:
        return share, "unclear"
    if measured < -max(1.0, swing):
        return share, "unclear"
    if share >= PA_SHARE:
        return share, "pa"
    if share <= STAGE_SHARE:
        return share, "unclear" if swing >= asked else "stage"
    return share, "mixed"


def sections(n, rng):
    """The band's own loudness over the song: steps between sections, the same on stage and through the PA."""
    env = np.ones(n)
    at = 0
    level = 0.0
    while at < n:
        length = int(rng.uniform(8, 16) * RATE)
        if rng.random() < 0.6:
            level = float(np.clip(level + rng.uniform(-4, 4), -6, 6))
        env[at : at + length] = 10 ** (level / 20)
        at += length
    # A short ramp at each step, as a band swells rather than jumps.
    k = int(0.5 * RATE)
    return np.convolve(env, np.ones(k) / k, mode="same")


def hear_move(parts, noise, resp, settings, main_gain):
    """splitter_data.hear with the main fader at main_gain (before the PA limiter, as on a desk), and the
    stage sound and the crowd fixed at what they were before the move. Returns the sound at the seat of the
    PA path and of everything the main fader does not reach (stage sound, people), before the room noise."""
    n = len(noise)
    pa_ir = augment.speaker_response(settings["speaker"], RATE)
    feeds0 = {p: fftconvolve(x, pa_ir)[:n] * 10 ** (settings["fader_db"][p] / 20) for p, x in parts.items()}
    feeds = {p: f * main_gain for p, f in feeds0.items()}
    total = sum(feeds.values())
    # The limiter's own randomness is drawn the same way for both, so only the move differs.
    limited = church_path.pa_limiter(total, np.random.default_rng(1), drive_db=settings["limiter_db"])
    gain = np.divide(limited, total, out=np.ones_like(total), where=np.abs(total) > 1e-9)
    pa_level0 = augment.rms(sum(feeds0.values())) + 1e-12
    via_pa = np.zeros(n)
    other = np.zeros(n)
    for p, f in feeds.items():
        via_pa += _conv(f * gain, resp["pa"], n)
        dry = parts[p] / (augment.rms(parts[p]) + 1e-12) * augment.rms(feeds0[p]) if settings["fader_db"][p] > -60 else parts[p] * 0
        other += _conv(dry * 10 ** (settings["stage_db"][p] / 20), resp[p], n)
    if np.any(noise):
        other += _conv(noise / (augment.rms(noise) + 1e-12) * pa_level0 * 10 ** (settings["people_db"] / 20), resp["pa"][:1], n)
    return via_pa, other


def room_noise(n, level, rng):
    """Fans, a generator, murmur: set once against the room before the move, and unchanged by it."""
    bed = augment.pink_noise(n, rng)
    return bed / max(augment.rms(bed), 1e-12) * level


def phone(x, rng):
    """church_path.phone_mic's colouring without the automatic gain: Etí turns the phone's processing off,
    and with it on no level change can be read at all."""
    low = float(rng.uniform(60.0, 200.0))
    high = float(rng.uniform(6500.0, 12000.0))

    def gain(freqs):
        f = np.maximum(freqs, 1e-3)
        return 1.0 / np.sqrt(1.0 + (low / f) ** 4) / np.sqrt(1.0 + (f / high) ** 4)

    return church_path._filter(x, RATE, gain)


def levels_fine(x):
    """A-weighted level every 0.1 s."""
    e = a_energy(x)
    k = RATE // 10
    s = len(e) // k
    return 10 * np.log10(e[: s * k].reshape(s, k).mean(1) + 1e-20)


def levels_per_second(x):
    e = a_energy(x)
    s = len(e) // RATE
    return 10 * np.log10(e[: s * RATE].reshape(s, RATE).mean(1) + 1e-20)


def one(args):
    try:
        return one_scene(args)
    except ValueError:
        # A song with no part this split has a library for: skipped, as the scene builder skips it.
        return None


def one_scene(args):
    index, banks_dir = args
    rng = np.random.default_rng(5_000_000 + index)
    kind = str(rng.choice(sorted(simulator.HALL_KINDS)))
    sc = simulator.sample_scenario(5_000_000 + index, kind)
    resp, _traits = simulator.build_responses(sc)
    style = str(rng.choice(["worship-ballad", "praise", "afro-gospel", "hymn", "choir-piece"]))
    song = render.compose(style, rng, seconds=SONG_SECONDS + 4)
    stems, _ = render.render_stems(song, lambda e: rb.banks_for(e, "test", rng), rng)
    parts, noise = splitter_data.group_parts(stems, render.RATE)
    need = int(SONG_SECONDS * RATE)
    parts = {p: np.resize(v, need) for p, v in parts.items()}
    parts = splitter_data.audible(parts)
    if not parts:
        return None
    noise = np.resize(noise, need)
    env = sections(need, rng)
    parts = {p: v * env for p, v in parts.items()}
    settings = splitter_data.make_settings(rng, list(parts), False)
    # A share of halls have a loud stage and a modest PA: a small church with acoustic drums and amps.
    if rng.random() < 0.4:
        settings["stage_db"] = {p: v + float(rng.uniform(8, 20)) for p, v in settings["stage_db"].items()}
    pa0, other0 = hear_move(parts, noise, resp, settings, 1.0)
    pa1, other1 = hear_move(parts, noise, resp, settings, 10 ** (-ASKED_DB / 20))
    bed = room_noise(need, augment.rms(pa0 + other0) * 10 ** (-settings["snr_db"] / 20), rng)
    if MUTE_TEST:
        return mute_scene(index, kind, style, parts, noise, resp, settings, need, rng)
    # The volunteer slides the fader over about a second.
    move = int(MOVE_AT * RATE)
    slide = int(1.0 * RATE)
    w = np.clip((np.arange(need) - move) / slide, 0, 1)
    at_seat = (1 - w) * (pa0 + other0) + w * (pa1 + other1) + bed
    y = phone(at_seat, rng)
    rest0 = a_energy(other0 + bed)
    pa0 = a_energy(pa0)
    lv = levels_per_second(y)
    tap = MOVE_AT + TAP_AFTER_MOVE
    before = lv[int(tap - TAP_LAG - READING) : int(tap - TAP_LAG)]
    after = lv[int(tap + CHECK - READING) : int(tap + CHECK)]
    # The engine reads only while music plays (the program gate): a window far under the song is an intro or a gap.
    if min(np.median(before), np.median(after)) < np.median(lv) - 12:
        return None
    measured = float(np.median(before) - np.median(after))
    swing = float(before.max() - before.min())
    share, verdict = judge(ASKED_DB, measured, swing)
    # The step: the fader move is a drop of the whole sound within a second or so, so it is read from the
    # 2.5 s either side of the largest drop in the 12 s before the tap, where the song has little time to move.
    fine = levels_fine(y)
    best = (-np.inf, None)
    for c in np.arange(tap - 12, tap - 0.5, 0.1):
        i = int(round(c * 10))
        d = float(np.median(fine[i - 25 : i - 5]) - np.median(fine[i + 5 : i + 25]))
        if d > best[0]:
            best = (d, c)
    step_db, step_at = best
    step_share, step_verdict = judge(ASKED_DB, step_db, 0.0)
    lo, hi = int((tap - TAP_LAG - READING) * RATE), int((tap - TAP_LAG) * RATE)
    truth = float(pa0[lo:hi].sum() / (pa0[lo:hi].sum() + rest0[lo:hi].sum()))
    truth_verdict = "pa" if truth >= PA_SHARE else "stage" if truth <= STAGE_SHARE else "mixed"
    # What the band did between the two windows on its own, for the report.
    band_step = 20 * np.log10(np.median(env[int((tap + CHECK - READING) * RATE) : int((tap + CHECK) * RATE)]) / np.median(env[lo:hi]))
    # The fine levels are kept, so other ways of reading the move can be tried without hearing the songs again.
    np.save(os.path.join(LEVELS_DIR, f"{index}.npy"), fine.astype(np.float32))
    return {"index": index, "kind": kind, "style": style, "truth_share": truth, "truth": truth_verdict, "measured_db": measured, "share": share, "verdict": verdict, "swing_db": swing, "band_step_db": float(band_step), "limiter_db": settings["limiter_db"], "step_db": step_db, "step_at": step_at, "step_share": step_share, "step_verdict": step_verdict}


LEVELS_DIR = "/tmp/move-levels"
MUTE_TEST = False
MUTES_AT = (20.0, 32.0, 44.0)
MUTE_SECONDS = 3.0


def mute_scene(index, kind, style, parts, noise, resp, settings, need, rng):
    """The stage check in rehearsal: the main pulled right down for 3 s, three times, 12 s apart, while the
    band plays. Each mute is read against the 3 s before it and the 3 s after it; the median of the three
    gives the PA's share. The fader takes about half a second each way, so the middle 2 s of each mute are read."""
    pa0, other0 = hear_move(parts, noise, resp, settings, 1.0)
    bed = room_noise(need, augment.rms(pa0 + other0) * 10 ** (-settings["snr_db"] / 20), rng)
    gain = np.ones(need)
    t = np.arange(need) / RATE
    # A volunteer pulls the fader down a little after the prompt and holds it for about 3 s.
    for at in MUTES_AT:
        start = at + float(rng.uniform(0.3, 1.5))
        held = float(rng.uniform(2.5, 4.0))
        down = np.clip((t - start) / 0.5, 0, 1) * np.clip((start + held - t) / 0.5, 0, 1)
        gain = np.minimum(gain, 1 - down * (1 - 10 ** (-40 / 20)))
    # The PA path scales with the fader; the limiter is left as it was before the mute, a fair simplification
    # for a level that only falls.
    y = phone(pa0 * gain + other0 + bed, rng)
    fine = levels_fine(y)
    drops = []
    for at in MUTES_AT:
        # As packages/engine/src/stage-check.ts muteFall reads it.
        i = int(at * 10)
        best, best_at = np.inf, i
        for j in range(i, i + 50 - 20 + 1):
            m = np.median(fine[j : j + 20])
            if m < best:
                best, best_at = m, j
        after = best_at + 20 + 5
        ref = (np.median(fine[i - 30 : i]) + np.median(fine[after : after + 30])) / 2
        drops.append(float(ref - best))
    drop = float(np.median(drops))
    est = min(1.0, max(0.0, 1 - 10 ** (-drop / 10)))
    lo, hi = int(14 * RATE), int(50 * RATE)
    pa_e, rest_e = a_energy(pa0)[lo:hi].sum(), a_energy(other0 + bed)[lo:hi].sum()
    truth = float(pa_e / (pa_e + rest_e))
    cat = lambda x: "pa" if x >= PA_SHARE else "stage" if x <= STAGE_SHARE else "mixed"
    return {"index": index, "kind": kind, "style": style, "truth_share": truth, "truth": cat(truth), "share": est, "verdict": cat(est), "drops_db": drops, "step_verdict": cat(est), "step_share": est, "step_at": 0.0}


def init(banks_dir, record, assignment, notes, mute=False):
    global MUTE_TEST
    MUTE_TEST = mute
    os.makedirs(LEVELS_DIR, exist_ok=True)
    rb._STATE.update({"banks": {}, "dir": banks_dir, "record": record, "assignment": assignment, "notes": notes})


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("banks")
    ap.add_argument("out")
    ap.add_argument("--halls", type=int, default=60)
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--mute", action="store_true", help="the stage check in rehearsal instead of a live 3 dB move")
    args = ap.parse_args()
    global MUTE_TEST
    MUTE_TEST = args.mute
    record = json.load(open(os.path.join(args.banks, "banks.json")))
    assignment, notes = rb.split_banks(record)
    rows = []
    with ProcessPoolExecutor(args.workers, initializer=init, initargs=(args.banks, record, assignment, notes, args.mute)) as pool:
        for r in pool.map(one, [(i, args.banks) for i in range(args.halls)]):
            if r:
                rows.append(r)
                print(json.dumps(r), flush=True)
    verdicts = ["pa", "mixed", "stage", "unclear"]
    confusion = {t: {v: sum(1 for r in rows if r["truth"] == t and r["verdict"] == v) for v in verdicts} for t in ["pa", "mixed", "stage"]}
    said_stage = [r for r in rows if r["verdict"] == "stage"]
    step_said_stage = [r for r in rows if r["step_verdict"] == "stage"]
    summary_step = {
        "confusion_truth_by_verdict": {t: {v: sum(1 for r in rows if r["truth"] == t and r["step_verdict"] == v) for v in verdicts} for t in ["pa", "mixed", "stage"]},
        "stage_said_right": sum(1 for r in step_said_stage if r["truth"] == "stage") / max(1, len(step_said_stage)),
        "stage_said_when_pa": sum(1 for r in step_said_stage if r["truth"] == "pa") / max(1, sum(1 for r in rows if r["truth"] == "pa")),
        "stage_found": sum(1 for r in step_said_stage if r["truth"] == "stage") / max(1, sum(1 for r in rows if r["truth"] == "stage")),
        "share_error_median": float(np.median([abs(r["step_share"] - r["truth_share"]) for r in rows])) if rows else None,
        "step_time_error_median": float(np.median([abs(r["step_at"] - MOVE_AT - 0.5) for r in rows])) if rows else None,
    }
    summary = {
        "scenes": len(rows),
        "confusion_truth_by_verdict": confusion,
        "stage_said_right": sum(1 for r in said_stage if r["truth"] == "stage") / max(1, len(said_stage)),
        "stage_said_when_pa": sum(1 for r in said_stage if r["truth"] == "pa") / max(1, sum(1 for r in rows if r["truth"] == "pa")),
        "stage_found": sum(1 for r in said_stage if r["truth"] == "stage") / max(1, sum(1 for r in rows if r["truth"] == "stage")),
        "share_error_median": float(np.median([abs(r["share"] - r["truth_share"]) for r in rows])) if rows else None,
    }
    json.dump({"windows": summary, "step": summary_step, "rows": rows}, open(args.out, "w"), indent=1)
    print(json.dumps({"windows": summary, "step": summary_step}, indent=1))


if __name__ == "__main__":
    main()
