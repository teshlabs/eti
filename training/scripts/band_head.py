"""The band instruments a church uses most, measured one by one and given to the head that hears them best.

    python training/scripts/band_head.py DATA_DIR OUT_DIR [--irmas ZIP] [--rirs DIR]

Daniel's bar (20 Dec 2026): piano, keyboard, guitar, bass guitar, saxophone, trumpet, flute and clarinet
must be named in real songs, through a church and from a small speaker, as well as the other families
are. Round 5's music head was trained on these songs already (music_head.py, OpenMIC-2018, CC BY 4.0,
heard through 180 measured church rooms), but it only took over horns, strings, voices and woodwind;
piano, keys, guitars and bass stayed with round 3, which was trained on rendered audio and names almost
nothing in real songs heard through a church (music-head-report.md: recall 0 for guitars, piano, bass).

This trains the same head again on the same cached embeddings (no new audio pass), then measures the
head alone, per entry, which music_head.py never reported, and gives it every band entry that keeps
its precision on clips it was never trained or tuned on. Precision first: a name on screen that is
wrong costs the volunteer's trust more than a name that is late.

Sets, all from music_head.py's cache (DATA_DIR/embeddings):
- train: OpenMIC train rows from 2150, clean and one church copy; validation is every track id ending in 0.
- selection: OpenMIC train rows 650 to 2149 heard through a church. Chooses which entries this head takes.
- test: the first 1,500 OpenMIC test rows, as recorded and through a church. Reported only.
- IRMAS testing part 1 (CC BY-NC-SA 3.0, measured only, never trained on or shipped), as recorded and
  through a church. Reported only; its labels name the predominant instruments, so a family is counted
  as absent when none of its members is named.

An entry is taken when, on the selection clips through a church, the head alone reaches 85 % precision
with at least 10 correct clips and at least 20 clips without it, at the threshold chosen on validation. Families follow their members:
a family is taken when it qualifies itself.
"""

import argparse
import json
import os
import sys
import tempfile

import numpy as np

HERE = os.path.dirname(__file__)
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
import evaluate_bench as ev  # noqa: E402
import music_head as mh  # noqa: E402
import realmix_eval as rm  # noqa: E402

# The entries this pass is for, in the order the report lists them.
BAND = ["acoustic-piano", "organ", "keys", "guitars", "bass", "saxophone", "trumpet", "trombone", "horns",
        "flute", "clarinet", "woodwind", "violin", "cello", "strings", "drums", "cymbals", "voices"]
# Floors tried on validation, highest first: the first that still leaves the entry qualifying on the
# selection clips is kept, so an entry gets as much recall as its precision allows.
FLOORS = [0.95, 0.90, 0.85, 0.80]
TAKE_PRECISION = 0.85
TAKE_MIN_CORRECT = 10
TAKE_MIN_ABSENT = 20
IRMAS_FAMILIES = {"guitars": ["acoustic-guitar", "electric-guitar"], "keys": ["acoustic-piano", "organ"],
                  "horns": ["saxophone", "trumpet"], "woodwind": ["flute", "clarinet"], "strings": ["violin", "cello"]}


def with_families(labels):
    out = dict(labels)
    for fam, members in IRMAS_FAMILIES.items():
        have = [m for m in members if m in labels]
        if have:
            out[fam] = any(labels[m] for m in have)
    return out


def thresholds_at(h, va, floor):
    """Per entry, the lowest validation threshold reaching `floor` precision with 10 correct clips."""
    x = mh.with_context_by_clip(va[h["ear"]], va["clip"])
    z = np.maximum(0, ((x - h["mean"]) / h["std"]) @ h["w1"].T + h["b1"]) @ h["w2"].T + h["b2"]
    out = {}
    for k, node in enumerate(mh.OUTPUTS):
        if node not in mh.NODES or node not in h["platt"]:
            continue
        a, b = h["platt"][node]
        p = 1 / (1 + np.exp(-np.clip(a * z[:, k] + b, -50, 50)))
        cp = mh.clip_level(p, va["clip"])
        cy = mh.first_per_clip(va["y"][:, k], va["clip"])
        ck = mh.first_per_clip(va["known"][:, k], va["clip"]) > 0
        out[node] = ev.choose_threshold(cp[ck], cy[ck], floor=floor, min_pos=mh.MIN_CORRECT)
    return out


def head_alone(z, h, thresholds, rows_fn):
    w = {k: h[k] for k in ("mean", "std", "w1", "b1", "w2", "b2")}
    pred = rm.up(mh.head_hops(w, mh.OUTPUTS, z[h["ear"]], z["clip"], h["platt"], thresholds))
    rows = rows_fn(z, {"head": pred})
    stats = rm.tally(rows, "head")
    # Negatives too: a precision over a handful of clips without the entry says nothing (OpenMIC's keys
    # family is asked about almost only where keys play).
    for labels, _ in rows:
        for n, truth in labels.items():
            if not truth and n in stats:
                stats[n]["neg"] = stats[n].get("neg", 0) + 1
    return stats


def irmas_rows(z, preds):
    return [(with_families(labels), claims) for labels, claims in mh.irmas_rows(z, preds)]


def fmt(s):
    if not s or not s.get("pos"):
        return "n/a", "n/a", "n/a"
    p = "n/a" if s["precision"] is None else f"{round(100 * s['precision'])}%"
    return p, f"{round(100 * s['recall'])}%", str(s["pos"])


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("data")
    ap.add_argument("out")
    ap.add_argument("--irmas", default="")
    ap.add_argument("--rirs", default="")
    # One ear per machine keeps the songs, two church copies and the solo recordings within a runner's memory.
    ap.add_argument("--ear", choices=["mn10", "yamnet", "both"], default="both")
    args = ap.parse_args(argv)
    ears = ["mn10", "yamnet"] if args.ear == "both" else [args.ear]
    drop = {"mn10", "yamnet", "scores"} - set(ears)

    def slim(z):
        return None if z is None else {k: v for k, v in z.items() if k not in drop}
    os.makedirs(args.out, exist_ok=True)
    files = mh.fetch_openmic(args.data)
    yam = rm.yamnet_session()
    mn10 = rm.efficientat_session("mn10")
    rirs = mh.load_rirs(args.rirs) if args.rirs and os.path.isdir(args.rirs) else None
    cache = os.path.join(args.data, "embeddings")
    tag = "church-rooms" if rirs else "church-synth"
    seed = mh.CHURCH_SEED
    every = slim(mh.embed(files["train"], os.path.join(cache, "train.npz"), mh.SELECT_TO, None, yam, mn10))
    early = slim(mh.embed(files["train"], os.path.join(cache, "train-early.npz"), 0, mh.SELECT_FROM, yam, mn10))
    test = slim(mh.embed(files["test"], os.path.join(cache, "test.npz"), 0, mh.TEST_ROWS, yam, mn10))
    every_c = slim(mh.embed(files["train"], os.path.join(cache, f"train-{tag}-0.npz"), mh.SELECT_TO, None, yam, mn10, 0, seed["train"], rirs))
    early_c = slim(mh.embed(files["train"], os.path.join(cache, f"train-early-{tag}-0.npz"), 0, mh.SELECT_FROM, yam, mn10, 0, seed["train"] + 50_000, rirs))
    sel_c = slim(mh.embed(files["train"], os.path.join(cache, f"select-{tag}.npz"), mh.SELECT_FROM, mh.SELECT_TO, yam, mn10, 0, seed["select"], rirs))
    test_c = slim(mh.embed(files["test"], os.path.join(cache, f"test-{tag}.npz"), 0, mh.TEST_ROWS, yam, mn10, 0, seed["test"], rirs))
    # Further church copies of the training rows, when the cache has them (band_shards.py --copies).
    extra = []
    k = 1
    while os.path.exists(os.path.join(cache, f"train-{tag}-{k}.npz")) and os.path.exists(os.path.join(cache, f"train-early-{tag}-{k}.npz")):
        extra.append((slim(dict(np.load(os.path.join(cache, f"train-{tag}-{k}.npz"), allow_pickle=False))),
                      slim(dict(np.load(os.path.join(cache, f"train-early-{tag}-{k}.npz"), allow_pickle=False)))))
        k += 1
    print(f"church copies of the training rows: {1 + len(extra)}", flush=True)
    irmas = irmas_c = None
    if args.irmas and os.path.exists(args.irmas):
        irmas = slim(mh.irmas_set(args.irmas, yam, mn10, os.path.join(cache, "irmas.npz")))
        irmas_c = slim(mh.irmas_set(args.irmas, yam, mn10, os.path.join(cache, f"irmas-{tag}.npz"), 0, seed["irmas"], rirs))

    def shift(z, by):
        z = dict(z)
        z["clip"] = z["clip"] + by
        return z

    def split(z, keep):
        idx = np.isin(z["clip"], keep)
        return {k: (v[idx] if k not in ("name", "track") else v) for k, v in z.items()}

    parts, tracks, clip_ids, kinds = [], [], [], []
    for v, (e, a) in enumerate([(every, early), (every_c, early_c)] + extra):
        base = v * 1_000_000
        parts += [shift(e, base), shift(a, base + 100_000)]
        tracks += [e["track"], a["track"]]
        clip_ids += [np.unique(e["clip"]) + base, np.unique(a["clip"]) + base + 100_000]
        kinds += [np.full(len(np.unique(e["clip"])), v), np.full(len(np.unique(a["clip"])), v)]
    # Solo recordings (band_fsd.py), when the cache has them: what each instrument is, and what it is not.
    fsd = fsd_val = None
    if os.path.exists(os.path.join(cache, "fsd.npz")):
        fsd = slim(dict(np.load(os.path.join(cache, "fsd.npz"), allow_pickle=False)))
        ids = np.unique(fsd["clip"])
        fsd_kind = mh.first_per_clip(fsd["kind"], fsd["clip"])
        fsd_track = np.asarray(fsd["track"])
        parts.append(shift(fsd, 9_000_000))
        tracks.append(fsd_track)
        clip_ids.append(ids + 9_000_000)
        kinds.append(np.where(fsd_kind == 1, 1, 0))
        fsd_val = split(fsd, ids[(fsd_track % 10 == 0) & (fsd_kind == 1)])
        print(f"solo recordings: {len(ids)} heard versions", flush=True)
    pool = {k: np.concatenate([p[k] for p in parts]) for k in (*ears, "y", "known", "clip")}
    del parts, every, early, every_c, early_c, extra
    tracks, clip_ids, kinds = np.concatenate(tracks), np.concatenate(clip_ids), np.concatenate(kinds)
    is_val = tracks % 10 == 0
    tr = split(pool, clip_ids[~is_val])
    va = split(pool, clip_ids[is_val & (kinds == 1)])
    del pool
    print(f"train {len(np.unique(tr['clip']))} clip versions, validation {len(np.unique(va['clip']))}", flush=True)

    sets = [("OpenMIC test, as recorded", test, mh.clip_rows), ("OpenMIC test, through a church", test_c, mh.clip_rows)]
    if fsd_val is not None:
        sets += [("Solo recordings held out, through a church", fsd_val, mh.clip_rows)]
    if irmas is not None:
        sets += [("IRMAS, as recorded", irmas, irmas_rows), ("IRMAS, through a church", irmas_c, irmas_rows)]

    report = {"definitions": {"take_precision": TAKE_PRECISION, "take_min_correct": TAKE_MIN_CORRECT, "floors": FLOORS, "hold": rm.HOLD}}
    md = ["# Band instruments, head alone", "", "Written by training/scripts/band_head.py; definitions are in its docstring.", ""]
    for ear, outname in (("mn10", "music-head"), ("yamnet", "music-head-yamnet")):
        if ear not in ears:
            continue
        h = mh.train_ear(ear, tr, va)
        per_floor = {f: thresholds_at(h, va, f) for f in FLOORS}
        chosen, takes, sel_stats = {}, [], {}
        for node in mh.NODES:
            for f in FLOORS:
                t = per_floor[f].get(node)
                if t is None:
                    continue
                s = head_alone(sel_c, h, {node: t}, mh.clip_rows).get(node)
                if s and s["precision"] is not None and s["precision"] >= TAKE_PRECISION and s["tp"] >= TAKE_MIN_CORRECT and s.get("neg", 0) >= TAKE_MIN_ABSENT:
                    chosen[node], sel_stats[node] = t, dict(s, floor=f)
                    break
        takes = sorted(n for n in chosen if n in BAND)
        h["thresholds"] = {n: chosen.get(n) for n in mh.NODES}
        mh.export(h, takes, os.path.join(args.out, outname), "OpenMIC-2018 train (CC BY 4.0), heard as recorded and through the church path (measured rooms)")
        r = {"takes": takes, "selection": sel_stats, "val_loss": h["val_loss"]}
        md += [f"## Ear: {ear}", "", "Taken (85 % precision on unseen selection clips through a church): " + (", ".join(takes) or "none"), ""]
        for title, z, fn in sets:
            stats = head_alone(z, h, h["thresholds"], fn)
            r[title] = stats
            md += [f"### {title}", "", "| Entry | Clips with it | Precision | Recall | Taken |", "| --- | --- | --- | --- | --- |"]
            for n in BAND:
                p, rec, pos = fmt(stats.get(n))
                md.append(f"| {ev.HIER[n].get('label', n)} | {pos} | {p} | {rec} | {'yes' if n in takes else 'no'} |")
            md.append("")
        report[ear] = r
        print("\n".join(md), flush=True)
    suffix = "" if args.ear == "both" else f"-{args.ear}"
    json.dump(report, open(os.path.join(args.out, f"band-head-report{suffix}.json"), "w"), indent=1, default=float)
    open(os.path.join(args.out, f"band-head-report{suffix}.md"), "w").write("\n".join(md))


if __name__ == "__main__":
    main()
