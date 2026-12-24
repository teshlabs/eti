"""Renders scenes for the light splitter (eti_training/splitter_data.py) into shard files.

    python training/scripts/splitter_scenes.py BANKS_DIR OUT_DIR --split train --shard 0 --halls 200 [--workers 4]

Bands, halls and stage layouts are held apart: the sample libraries are split by library exactly as on
the church bench (render_bench.split_banks), and the test split also gets hall kinds and PA layouts that
training never sees, so a pass on the test means Etí works in a room and with a band it has never met.
Each shard holds, per scene, the phone's log-mel (float16), the answer key in dB (float16) and a JSON
line saying what the scene was built from, so results can be reported per kind of hall, seat and style.
"""

import argparse
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.dirname(__file__))
import render_bench as rb  # noqa: E402
from eti_training import simulator, splitter_data  # noqa: E402

# Held out of training altogether, for the final test: one kind of hall and one PA layout.
HELD_OUT_KINDS = {"event hall"}
HELD_OUT_LAYOUTS = {"column speakers"}
# How often each kind of hall is drawn for training: the halls churches in Lagos and similar cities use
# most (shops, classrooms, warehouses, tents, auditoriums, open air) weigh more than stone churches.
TRAIN_KINDS = {"shop church": 0.18, "classroom or small hall": 0.15, "warehouse": 0.15, "tent": 0.12, "auditorium": 0.12, "open air": 0.08, "stone church": 0.12, "cathedral": 0.08}
SEATS_PER_HALL = 4
SONGS_PER_SEAT = 2
SPLIT_SEED = {"train": 1_000_000, "val": 2_000_000, "test": 3_000_000}


def pick_hall(split, index):
    """A hall for this split: training never draws a held-out kind or layout; the test draws them half the time."""
    base = SPLIT_SEED[split] + 97 * index
    rng = np.random.default_rng(base)
    for attempt in range(50):
        if split == "test" and rng.random() < 0.5:
            kind = sorted(HELD_OUT_KINDS)[0] if rng.random() < 0.5 else str(rng.choice(sorted(TRAIN_KINDS)))
            sc = simulator.sample_scenario(base + attempt, kind)
            if kind not in HELD_OUT_KINDS and sc.pa_layout not in HELD_OUT_LAYOUTS:
                continue
            return sc
        kinds = sorted(TRAIN_KINDS)
        kind = str(rng.choice(kinds, p=np.array([TRAIN_KINDS[k] for k in kinds]) / sum(TRAIN_KINDS.values())))
        sc = simulator.sample_scenario(base + attempt, kind)
        if sc.pa_layout not in HELD_OUT_LAYOUTS:
            return sc
    raise RuntimeError("no hall found")


def one_hall(args):
    split, index = args
    sc = pick_hall(split, index)
    seats = simulator.build_responses(sc, extra_seats=SEATS_PER_HALL - 1)
    out = []
    for s, (seat, zone, resp, traits) in enumerate(seats):
        for k in range(SONGS_PER_SEAT):
            seed = SPLIT_SEED[split] + 10_000 * index + 10 * s + k
            rng = np.random.default_rng(seed)

            def banks_for(entry, _split=split, _rng=rng):
                return rb.banks_for(entry, _split, _rng)

            tracks = SLAKH.get(split, [])
            try:
                if tracks and rng.random() < SLAKH_SHARE[0]:
                    track = tracks[int(rng.integers(len(tracks)))]
                    logmel, truth, info = splitter_data.slakh_scene(seed, track, banks_for, resp)
                else:
                    logmel, truth, info = splitter_data.scene(seed, banks_for, resp)
            except ValueError:
                continue
            info.update({"hall": sc.to_json(), "seat": list(seat), "zone": zone, "traits": traits, "held_out": sc.kind in HELD_OUT_KINDS or sc.pa_layout in HELD_OUT_LAYOUTS})
            out.append((logmel, truth, info))
    return out


# Real arrangements from Slakh2100 (fetch_slakh.py), by split; its own train, validation and test songs.
SLAKH = {}
SLAKH_SHARE = [0.0]


def init(banks_dir, record, assignment, notes, slakh_dir=None, slakh_share=0.0):
    rb._STATE.update({"banks": {}, "dir": banks_dir, "record": record, "assignment": assignment, "notes": notes})
    SLAKH_SHARE[0] = slakh_share
    if slakh_dir and os.path.isdir(slakh_dir):
        for split, folder in (("train", "train"), ("val", "validation"), ("test", "test")):
            base = os.path.join(slakh_dir, folder)
            if os.path.isdir(base):
                SLAKH[split] = sorted(os.path.join(base, t) for t in os.listdir(base) if os.path.exists(os.path.join(base, t, "parts.json")))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("banks")
    ap.add_argument("out")
    ap.add_argument("--split", default="train")
    ap.add_argument("--shard", type=int, default=0)
    ap.add_argument("--halls", type=int, default=100)
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--slakh", help="songs fetched by fetch_slakh.py, to draw a share of the scenes from")
    ap.add_argument("--slakh-share", type=float, default=0.5)
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    record = json.load(open(os.path.join(args.banks, "banks.json")))
    assignment, notes = rb.split_banks(record)
    json.dump({"assignment": assignment, "notes": notes}, open(os.path.join(args.out, "splits.json"), "w"), indent=1)
    first = args.shard * args.halls
    logmels, truths, infos = [], [], []
    with ProcessPoolExecutor(args.workers, initializer=init, initargs=(args.banks, record, assignment, notes, args.slakh, args.slakh_share if args.slakh else 0.0)) as pool:
        for i, scenes in enumerate(pool.map(one_hall, [(args.split, first + h) for h in range(args.halls)])):
            for logmel, truth, info in scenes:
                logmels.append(logmel)
                truths.append(truth)
                infos.append(info)
            if i % 10 == 0:
                print(f"{args.split} shard {args.shard}: {i + 1} halls, {len(infos)} scenes", flush=True)
    frames = min(x.shape[1] for x in logmels)
    nb = min(t.shape[2] for t in truths)
    path = os.path.join(args.out, f"{args.split}-{args.shard:03d}")
    np.savez(path + ".npz", logmel=np.stack([x[:, :frames] for x in logmels]), truth=np.stack([t[:, :, :nb] for t in truths]))
    with open(path + ".jsonl", "w") as fh:
        for info in infos:
            fh.write(json.dumps(info) + "\n")
    print(f"wrote {len(infos)} scenes to {path}", flush=True)


if __name__ == "__main__":
    main()
