"""Etí Church Bench, round 3: renders composed church music through the sample banks, in parallel, and
stores what every candidate ear hears plus the exact answer key, one file per piece.

    python training/scripts/render_bench.py BANKS_DIR OUT_DIR --hours 50 [--workers 3] [--seconds 60]

Splits are made by library before anything is rendered (splits.json): for every entry, one library
is the test library, one the validation library, the rest train. An entry with two libraries has no
validation library of its own (validation then draws on the train libraries with a different seed);
an entry with one library is split by sample and marked so. Pieces are composed so that the
least-covered entry of the split is forced into the next song, which is how rare instruments
(flugelhorn, shekere, gong) still get hours of material.

Each piece file (pieces/<split>/<n>.npz) holds, per 0.48 s hop:
  key: level in dB relative to the mix of every hierarchy id that plays (-99 when silent),
  yamnet_scores, yamnet_emb: the shipped YAMNet (apps/web/public/models/yamnet.onnx) on the app's front end,
  mn10_emb, mn05_emb, mn04_emb, and their AudioSet scores: EfficientAT candidates (export_efficientat_onnx.py),
and, for validation and test, the 16 kHz audio (int16) so the app's own TypeScript rules and the
signal-physics cues can be run on exactly the same sound.
"""

import argparse
import json
import os
import sys
import time
import zlib
from concurrent.futures import ProcessPoolExecutor

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from eti_training import bench, features, render, samples  # noqa: E402

HERE = os.path.dirname(__file__)
HIER = bench.load_hierarchy(os.path.join(HERE, "..", "hierarchy.json"))
IDS = sorted(HIER)
INDEX = {n: i for i, n in enumerate(IDS)}

# Entries whose banks are borrowed from another entry's recordings, played differently. The record
# says so, and the report labels those entries as rendered from substitute recordings.
BORROW = {
    "choir": ["lead-vocal"],
    "backing-vocals": ["lead-vocal"],
    "congregation-singing": ["lead-vocal"],
    "talking-drum": ["hand-drum", "djembe"],
}
# Which style and role puts an entry into a song when it needs more material.
FORCE = {
    "lead-vocal": ("praise", "lead"), "backing-vocals": ("praise", "lead"), "choir": ("choir-piece", "choir"),
    "congregation-singing": ("hymn", "singers"), "speech": ("preaching", "speech"),
    "acoustic-piano": ("worship-ballad", "keys"), "electric-piano": ("worship-ballad", "keys"), "organ": ("hymn", "organ"),
    "synth-pad": ("worship-ballad", "pad"), "synth-lead": ("praise", "keys"),
    "acoustic-guitar": ("praise", "guitar"), "electric-guitar": ("praise", "guitar"),
    "electric-bass": ("praise", "bass"), "synth-bass": ("praise", "bass"),
    "kit": ("praise", None), "electronic-kit": ("praise", "kit"),
    "congas": ("afro-gospel", "congas"), "bongos": ("praise", "bongos"), "djembe": ("afro-gospel", "djembe"),
    "cajon": ("praise", "cajon"), "tambourine": ("praise", "tambourine"), "shaker": ("praise", "shaker"),
    "shekere": ("afro-gospel", "shekere"), "maracas": ("praise", "maracas"), "agogo-cowbell": ("afro-gospel", "agogo-cowbell"),
    "gong": ("hymn", "gong"), "talking-drum": ("afro-gospel", "talking-drum"), "hand-drum": ("strings-and-winds", "percussion"),
    "trumpet": ("praise", "horn"), "trombone": ("praise", "horn"), "saxophone": ("praise", "horn"), "flugelhorn": ("praise", "horn"),
    "flute": ("strings-and-winds", "winds"), "clarinet": ("strings-and-winds", "winds"),
    "violin": ("strings-and-winds", "violin"), "viola": ("strings-and-winds", "viola"), "cello": ("strings-and-winds", "cello"),
    "double-bass": ("strings-and-winds", "double-bass"),
    "harmonica": ("strings-and-winds", "winds"), "accordion": ("strings-and-winds", "winds"),
    "playback": ("offering", None), "clapping": ("praise", "clapping"), "crowd": ("preaching", None),
}
TEST_FIRST = ("medley-", "commons-", "openmic-heldout")  # real recordings are preferred as test material where they exist


def split_banks(record, seed=0):
    """bank id -> "train", "val", "test", "train+val" or "by-sample", per entry by library.

    Libraries of playable notes and libraries of recorded phrases are split separately, so the test
    split of a drum kit always holds a sample kit (with kick, snare and hi-hat in the key) as well as
    recorded drumming. In each group, 20% of libraries (at least one) are test and 15% (at least one)
    validation; two libraries give one test and one shared by train and validation; one library is
    split by sample. Evaluation-only libraries are always test. Returns (assignment, notes per entry).
    """
    by_entry = {}
    for bid, b in record["banks"].items():
        by_entry.setdefault(b["entry"], {}).setdefault(b["library"], []).append(bid)
    assignment, notes = {}, {}
    for entry, libs in sorted(by_entry.items()):
        said = []
        for group in ("notes", "phrases"):
            names = [n for n in libs if (record["banks"][libs[n][0]]["kind"] == "phrase") == (group == "phrases")]
            names.sort(key=lambda n: (not n.startswith(TEST_FIRST), zlib.crc32(f"{seed}{n}".encode())))
            eval_only = [n for n in names if record["banks"][libs[n][0]].get("use") == "eval-only"]
            usable = [n for n in names if n not in eval_only]
            plan = {}
            if len(usable) >= 3:
                n_test = max(1, round(0.2 * len(usable)))
                n_val = max(1, round(0.15 * len(usable)))
                for i, n in enumerate(usable):
                    plan[n] = "test" if i < n_test else "val" if i < n_test + n_val else "train"
                said.append(f"{group}: {len(usable)} libraries split by library")
            elif len(usable) == 2:
                plan = {usable[0]: "test", usable[1]: "train+val"}
                said.append(f"{group}: 2 libraries, validation shares the train library")
            elif len(usable) == 1:
                plan = {usable[0]: "by-sample"}
                said.append(f"{group}: one library, split by sample")
            for n in eval_only:
                plan[n] = "test"
            if eval_only:
                said.append(f"{group}: {len(eval_only)} evaluation-only libraries in test")
            for n, split in plan.items():
                for bid in libs[n]:
                    assignment[bid] = split
        notes[entry] = "; ".join(said)
    return assignment, notes


_STATE = {}


def _init(banks_dir, record, assignment, notes):
    import onnxruntime as ort

    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 1
    opts.inter_op_num_threads = 1
    models = {"yamnet": os.path.join(HERE, "..", "..", "apps", "web", "public", "models", "yamnet.onnx")}
    for m in ("mn10", "mn05", "mn04"):
        p = os.path.join(os.environ.get("ETI_MODELS", "/home/user/data/models"), f"{m}.onnx")
        if os.path.exists(p):
            models[m] = p
    _STATE["sessions"] = {k: ort.InferenceSession(v, opts, providers=["CPUExecutionProvider"]) for k, v in models.items()}
    _STATE["banks"] = {}
    _STATE["dir"] = banks_dir
    _STATE["record"] = record
    _STATE["assignment"] = assignment
    _STATE["notes"] = notes


def _bank(bid):
    cache = _STATE["banks"]
    if bid not in cache and len(cache) >= 60:
        cache.pop(next(iter(cache)))  # oldest first; memory is shared by every worker
    if bid not in cache:
        _STATE["banks"][bid] = samples.Bank.load(_STATE["dir"], samples.safe_name(bid))
    return _STATE["banks"][bid]


def allowed_ids(record, assignment, notes, ids, split):
    return [bid for bid in ids if assignment.get(bid) in (split, "by-sample") or (assignment.get(bid) == "train+val" and split in ("train", "val"))]


def candidate_ids(record, assignment, notes, entry, split):
    """Own banks for this split; when the split has none (choir: real choirs are test only), borrowed ones."""
    own = allowed_ids(record, assignment, notes, [bid for bid, b in record["banks"].items() if b["entry"] == entry], split)
    if own:
        return own, False
    # Only playable notes are borrowed: a recorded phrase of one singer cannot be sung by a choir.
    borrowed = [bid for bid, b in record["banks"].items() if b["entry"] in BORROW.get(entry, []) and b["kind"] != "phrase"]
    return allowed_ids(record, assignment, notes, borrowed, split), True


def banks_for(entry, split, rng):
    """The banks this split may play for an entry; borrowed recordings are relabelled as the entry."""
    record, assignment, notes = _STATE["record"], _STATE["assignment"], _STATE["notes"]
    allowed, borrowed = candidate_ids(record, assignment, notes, entry, split)
    if len(allowed) > 4:
        # A song uses one bank per part (a few for a choir), so only a handful are loaded.
        allowed = [allowed[i] for i in rng.choice(len(allowed), 4, replace=False)]
    out = []
    for bid in allowed:
        out.append(_subset(_bank(bid), split) if assignment.get(bid) == "by-sample" else _bank(bid))
    if borrowed:
        out = [samples.Bank(b.bank_id + f"->{entry}", b.library, entry, b.licence, b.kind, b.samples, b.origin) for b in out]
    return [b for b in out if b.samples]


def _subset(bank, split):
    """Single-library entries: every third sample (by name hash) goes to test, the next third to validation."""
    keep = {"test": 0, "val": 1, "train": 2}[split]
    picked = [s for s in bank.samples if (zlib.crc32(s.name.encode()) % 3 == keep) or (keep == 2 and zlib.crc32(s.name.encode()) % 3 == 2)]
    return samples.Bank(bank.bank_id, bank.library, bank.entry, bank.licence, bank.kind, picked, bank.origin)


def embed(audio32k):
    """Per-hop outputs of every ear on the same sound."""
    s = _STATE["sessions"]
    wave16 = features.resample_to_16k(audio32k, render.RATE)
    peak = max(1e-9, float(np.max(np.abs(wave16))))
    p = features.patches(features.log_mel_frames(wave16 / peak * 0.5))
    out = {}
    if len(p):
        sc, em = s["yamnet"].run(["scores", "embeddings"], {"patches": p.astype(np.float32)})
        out["yamnet_scores"], out["yamnet_emb"] = sc, em
    n = len(p)
    win, hop = int(render.WINDOW_SECONDS * render.RATE), int(render.HOP_SECONDS * render.RATE)
    a = audio32k / max(1e-9, float(np.max(np.abs(audio32k)))) * 0.5
    a = np.pad(a, (0, win))  # YAMNet pads the end of a recording too; keep both ears on the same hops
    frames = np.stack([a[i * hop : i * hop + win] for i in range(n)]).astype(np.float32) if n else np.zeros((0, win), np.float32)
    for m in ("mn10", "mn05", "mn04"):
        if m in s and n:
            parts = [s[m].run(["scores", "embeddings"], {"audio": frames[i : i + 16]}) for i in range(0, n, 16)]
            out[f"{m}_scores"] = np.vstack([p_[0] for p_ in parts])
            out[f"{m}_emb"] = np.vstack([p_[1] for p_ in parts])
    return out, wave16


def make_piece(job):
    split, k, style, roster, seconds, out_dir = job
    rng = np.random.default_rng(zlib.crc32(f"{split}-{k}".encode()))
    song = render.compose(style, rng, seconds=seconds, roster=roster)
    try:
        piece = render.play(song, lambda e: banks_for(e, split, rng), rng)
    except Exception as e:  # noqa: BLE001  one bad piece is logged and skipped, never the whole run
        print(f"piece {split}/{k} ({style}) skipped: {e!r}", flush=True)
        return None
    feats, wave16 = embed(piece.audio)
    n = len(feats.get("yamnet_scores", []))
    key = np.full((n, len(IDS)), -99.0, dtype=np.float16)
    for i, row in enumerate(piece.key[:n]):
        for item in row["playing"]:
            if item["entry"] in INDEX:
                key[i, INDEX[item["entry"]]] = item["level_db"]
    arrays = {k_: v.astype(np.float16) for k_, v in feats.items()}
    if split in ("val", "test"):
        arrays["audio16k"] = np.clip(wave16 / max(1e-9, float(np.max(np.abs(wave16)))) * 0.5 * 32767, -32768, 32767).astype(np.int16)
    folder = os.path.join(out_dir, "pieces", split)
    os.makedirs(folder, exist_ok=True)
    np.savez(os.path.join(folder, f"{k:05d}.npz"), key=key, **arrays)
    meta = {**piece.settings, "split": split, "index": k, "seconds": round(song.seconds, 2), "roster": roster}
    seconds_per_entry = {}
    for row in piece.key[:n]:
        for item in row["playing"]:
            seconds_per_entry[item["entry"]] = seconds_per_entry.get(item["entry"], 0) + render.HOP_SECONDS
    meta["entry_seconds"] = seconds_per_entry
    return meta


def plan_jobs(split, hours, seconds, out_dir, available, rng, start=0):
    """Compose orders: a third of songs forced to feature the least-covered entry, the rest drawn freely."""
    jobs = []
    styles = list(render.STYLES)
    weights = np.array([3, 3, 2.5, 1.5, 1.5, 1.5, 1, 1.5])
    weights = weights / weights.sum()
    count = int(hours * 3600 / seconds)
    order = [e for e in FORCE if e in available]
    for k in range(count):
        if k % 3 == 0 and order:
            entry = order[(k // 3) % len(order)]
            style, role = FORCE[entry]
            roster = {role: entry} if role else ({entry: entry} if entry not in ("kit", "playback", "crowd") else {})
            if entry == "crowd":
                roster = {"crowd": "crowd"}
        else:
            style, roster = str(rng.choice(styles, p=weights)), {}
        jobs.append((split, start + k, style, roster, seconds, out_dir))
    return jobs


def top_up_jobs(split, spec, share, seconds, out_dir, available, start=100000):
    """Songs that each feature one short entry, so every entry on the church list reaches its hours.

    The same split rules hold: a song in a split only uses that split's banks. An entry with no banks in a
    split gets no songs there, and the report says so.
    """
    jobs, k = [], start
    for part in spec.split(","):
        entry, hours = part.split("=")
        if entry not in available:
            continue
        style, role = FORCE[entry]
        roster = {role: entry} if role else {entry: entry}
        # A featured entry plays for about two thirds of a song, so plan for that.
        for _ in range(max(1, round(float(hours) * share * 3600 / (seconds * 0.66)))):
            jobs.append((split, k, style, roster, seconds, out_dir))
            k += 1
    return jobs


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("banks")
    ap.add_argument("out")
    ap.add_argument("--hours", type=float, default=50.0)
    ap.add_argument("--seconds", type=float, default=60.0)
    ap.add_argument("--workers", type=int, default=3)
    ap.add_argument("--splits", default="test,val,train")
    ap.add_argument("--top-up-start", type=int, default=100000, help="first piece number of a top-up, past any earlier top-up")
    ap.add_argument("--top-up", default="",
                    help="entry=hours,...: extra songs that feature only these entries until each has about that many more hours; numbered from 100000")
    args = ap.parse_args(argv)
    os.makedirs(args.out, exist_ok=True)
    record = json.load(open(os.path.join(args.banks, "banks.json")))
    assignment, notes = split_banks(record)
    json.dump({"assignment": assignment, "notes": notes}, open(os.path.join(args.out, "splits.json"), "w"), indent=1)
    share = {"train": 0.7, "val": 0.15, "test": 0.15}
    rng = np.random.default_rng(11)
    jobs = []
    for split in args.splits.split(","):
        available = {e for e in FORCE if banks_available(record, assignment, notes, e, split)}
        if args.top_up:
            jobs += top_up_jobs(split, args.top_up, share[split], args.seconds, args.out, available, args.top_up_start)
        else:
            jobs += plan_jobs(split, args.hours * share[split], args.seconds, args.out, available, rng)
    done_path = os.path.join(args.out, "pieces.jsonl")
    done = set()
    if os.path.exists(done_path):
        for line in open(done_path):
            m = json.loads(line)
            done.add((m["split"], m["index"]))
    jobs = [j for j in jobs if (j[0], j[1]) not in done]
    t0 = time.time()
    with ProcessPoolExecutor(args.workers, initializer=_init, initargs=(args.banks, record, assignment, notes)) as pool, open(done_path, "a") as log:
        for i, meta in enumerate(pool.map(make_piece, jobs, chunksize=2)):
            if meta:
                log.write(json.dumps(meta) + "\n")
                log.flush()
            if i % 50 == 0:
                print(f"{i}/{len(jobs)} pieces, {time.time() - t0:.0f} s", flush=True)


def banks_available(record, assignment, notes, entry, split):
    return bool(candidate_ids(record, assignment, notes, entry, split)[0])


if __name__ == "__main__":
    main()
