"""Round 4: a second instrument head trained on real recorded music, so voices, bass, guitars, piano and
organ are heard in real songs and not only in the rendered bench.

    python training/scripts/music_head.py DATA_DIR OUT_DIR [--irmas ZIP] [--limit N]

Data (all fetched by the music-head workflow, never committed):
- OpenMIC-2018 (Humphrey, Durand and McFee 2018, CC BY 4.0, https://zenodo.org/records/1432913; the
  parquet copy at https://huggingface.co/datasets/CPJKU/openmic). 10 s clips of real songs with
  crowd-sourced presence labels for 20 instruments and a mask saying which were asked about.
  Rows of the train file, in file order:
    0 to 649      became playback banks in Etí Church Bench (round 3). Used here for training too.
    650 to 2149   the selection clips round 3 chose rules against head on. Never trained on here;
                  used again to choose, per entry, whether this head speaks.
    2150 onward   training (track id not ending in 0) and validation (track id ending in 0).
  The first 1,500 rows of the test file are the real-music test round 3 reported. Never trained on.
- IRMAS testing part 1 (Bosch et al. 2012, CC BY-NC-SA 3.0, https://zenodo.org/records/1290750):
  measured only, nothing kept or shipped.

What it writes to OUT_DIR:
- music-head.json and .bin (EfficientAT mn10 ear) and music-head-yamnet.json and .bin, in the format
  packages/ml/src/head-mlp.ts reads, with `takes`: the entries this head decides in the app, chosen on
  the selection clips.
- music-head.md and music-head.json report: before (round 3 as shipped) and after (round 4) on the
  OpenMIC test clips and IRMAS, per entry, and the count of entries named on real music.

Definitions, so every figure can be checked:
- A clip claims an entry when the reading claims it in at least a third of the clip's hops (as in
  realmix_eval.py and round 3).
- Precision and recall are over the clips where the dataset asked about that entry.
- "Named on real music": OpenMIC test precision of at least 80 % with at least 10 correct clips.
- The head's threshold per entry: the lowest at which validation clips reach 85 % precision with at
  least 10 correct clips (a margin over the 80 % target, as round 3 used for most entries).
- An entry goes to this head when, on the selection clips, its reading is worth more than round 3's
  (realmix_eval.value: 80 % precision first, then recall) and at least 20 selection clips have it.
"""

import argparse
import io
import json
import os
import sys
import tempfile

import numpy as np
from scipy.signal import resample_poly

HERE = os.path.dirname(__file__)
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
import evaluate_bench as ev  # noqa: E402
import realmix_eval as rm  # noqa: E402

MODELS = os.path.join(HERE, "..", "..", "apps", "web", "public", "models")
CONTEXT = 4
HIDDEN = 256
THRESHOLD_FLOOR = 0.85
MIN_CORRECT = 10
NAMED_PRECISION = 0.80
NAMED_MIN_CORRECT = 10
SELECT_FROM, SELECT_TO = 650, 2150
TEST_ROWS = 1500

OPENMIC_CLASSES = ["accordion", "banjo", "bass", "cello", "clarinet", "cymbals", "drums", "flute", "guitar", "mallet_percussion", "mandolin",
                   "organ", "piano", "saxophone", "synthesizer", "trombone", "trumpet", "ukulele", "violin", "voice"]
# OpenMIC class -> the hierarchy node it is the truth for. Banjo, mandolin, ukulele and mallet
# percussion have no entry in Etí's hierarchy; they still train the network (as extra outputs) so it
# learns not to call them guitars or keys, but they are never claimed.
DIRECT = {"accordion": "accordion", "bass": "bass", "cello": "cello", "clarinet": "clarinet", "cymbals": "cymbals", "drums": "drums",
          "flute": "flute", "guitar": "guitars", "organ": "organ", "piano": "acoustic-piano", "saxophone": "saxophone",
          "trombone": "trombone", "trumpet": "trumpet", "violin": "violin", "voice": "voices"}
# Families OpenMIC does not label directly: on when any member is on; off only when every member was
# asked about and is off (otherwise unknown).
FAMILIES = {"keys": ["piano", "organ", "synthesizer"], "strings": ["violin", "cello"], "horns": ["trumpet", "trombone", "saxophone"],
            "woodwind": ["flute", "clarinet"]}
EXTRA = ["banjo", "mandolin", "ukulele", "mallet_percussion", "synthesizer"]
NODES = sorted(set(DIRECT.values()) | set(FAMILIES))
OUTPUTS = NODES + [f"openmic:{c}" for c in EXTRA]


def clip_labels(true, mask):
    """(y, known) over OUTPUTS for one clip, from OpenMIC's true (0..1 agreement) and mask."""
    on = {c: bool(true[k] >= 0.5) for k, c in enumerate(OPENMIC_CLASSES) if mask[k]}
    y = np.zeros(len(OUTPUTS), np.float32)
    known = np.zeros(len(OUTPUTS), np.float32)
    for c, node in DIRECT.items():
        if c in on:
            y[OUTPUTS.index(node)] = on[c]
            known[OUTPUTS.index(node)] = 1
    for fam, members in FAMILIES.items():
        i = OUTPUTS.index(fam)
        if any(on.get(m) for m in members):
            y[i], known[i] = 1, 1
        elif all(m in on for m in members):
            y[i], known[i] = 0, 1
    for c in EXTRA:
        if c in on:
            y[OUTPUTS.index(f"openmic:{c}")] = on[c]
            known[OUTPUTS.index(f"openmic:{c}")] = 1
    return y, known


def fetch_openmic(data):
    """The two parquet files, downloaded once into DATA_DIR/openmic."""
    folder = os.path.join(data, "openmic")
    want = {"train": None, "test": None}
    if os.path.isdir(folder):
        for f in os.listdir(folder):
            for k in want:
                if f.endswith(".parquet") and k in f:
                    want[k] = os.path.join(folder, f)
    if all(want.values()):
        return want
    from huggingface_hub import hf_hub_download, list_repo_files

    files = [f for f in list_repo_files("CPJKU/openmic", repo_type="dataset") if f.endswith(".parquet")]
    print("openmic files:", files, flush=True)
    for k in want:
        name = next(f for f in files if k in os.path.basename(f))
        want[k] = hf_hub_download("CPJKU/openmic", name, repo_type="dataset", local_dir=folder)
    return want


def rows(path, start=0, stop=None):
    import pyarrow.parquet as pq
    import soundfile as sf

    seen = 0
    for batch in pq.ParquetFile(path).iter_batches(batch_size=64):
        for r in batch.to_pylist():
            i = seen
            seen += 1
            if i < start:
                continue
            if stop is not None and i >= stop:
                return
            x, sr = sf.read(io.BytesIO(r["mp3_bytes"]), dtype="float32")
            if x.ndim > 1:
                x = x.mean(axis=1)
            g = np.gcd(int(sr), 16000)
            x16 = resample_poly(x, 16000 // g, int(sr) // g).astype(np.float32)[: 10 * 16000]
            yield i, r, x16


def embed(path, out, start, stop, yam, mn10, limit=0):
    """Per clip: YAMNet class scores and embedding, mn10 embedding, OpenMIC labels. Cached in one npz."""
    if os.path.exists(out):
        return dict(np.load(out, allow_pickle=False))
    keep = {k: [] for k in ("scores", "yamnet", "mn10", "y", "known", "clip", "name", "track")}
    for n, (i, r, x16) in enumerate(rows(path, start, stop)):
        if limit and n >= limit:
            break
        # The same level the realmix sets use: peak at half scale.
        x16 = x16 / max(1e-6, float(np.max(np.abs(x16)))) * 0.5
        sc, em = rm.ear_outputs(yam, x16)
        if sc is None:
            continue
        e2 = rm.efficientat_embeddings(mn10, x16, len(em))
        y, known = clip_labels(np.asarray(r["true"], np.float32), np.asarray(r["mask"], np.int8))
        keep["scores"].append(sc.astype(np.float16))
        keep["yamnet"].append(em.astype(np.float16))
        keep["mn10"].append(e2.astype(np.float16))
        keep["y"].append(np.repeat(y[None], len(em), 0))
        keep["known"].append(np.repeat(known[None], len(em), 0))
        keep["clip"].append(np.full(len(em), n, np.int32))
        keep["name"].append(str(r["filename"]))
        keep["track"].append(int(str(r["filename"]).split("_")[0]))
        if n % 500 == 0:
            print(f"  {os.path.basename(out)}: {n} clips", flush=True)
    z = {k: (np.concatenate(v) if k not in ("name", "track") else np.array(v)) for k, v in keep.items()}
    np.savez(out, **z)
    return z


def with_context_by_clip(emb, clip):
    """The app's context: the hop and the mean of up to four hops before it, restarting each clip."""
    out = np.zeros((len(emb), emb.shape[1] * 2), np.float32)
    for c in np.unique(clip):
        idx = np.flatnonzero(clip == c)
        out[idx] = rm.with_context(emb[idx].astype(np.float32), CONTEXT)
    return out


def clip_level(hop_values, clip):
    """Per clip, the value a third of its hops reach: the clip claims at threshold t exactly when it is >= t."""
    out = []
    for c in np.unique(clip):
        v = np.sort(hop_values[clip == c])[::-1]
        out.append(v[max(0, int(np.ceil(len(v) * rm.HOLD)) - 1)])
    return np.array(out)


def first_per_clip(a, clip):
    _, first = np.unique(clip, return_index=True)
    return a[first]


def train_ear(ear, tr, va):
    x = with_context_by_clip(tr[ear], tr["clip"])
    vx = with_context_by_clip(va[ear], va["clip"])
    net, mean, std, loss = ev.train_head(x, tr["y"], vx, va["y"], HIDDEN, epochs=80, mask=tr["known"], vmask=va["known"])
    z = ev.logits(net, mean, std, vx)
    platt, thresholds = {}, {}
    for k, node in enumerate(OUTPUTS):
        if node not in NODES:
            continue
        known = va["known"][:, k] > 0
        if known.sum() < 50 or va["y"][known, k].sum() < 10:
            thresholds[node] = None
            continue
        a, b = ev.platt(z[known, k], va["y"][known, k])
        platt[node] = (a, b)
        p = 1 / (1 + np.exp(-np.clip(a * z[:, k] + b, -50, 50)))
        cp = clip_level(p, va["clip"])
        cy = first_per_clip(va["y"][:, k], va["clip"])
        ck = first_per_clip(va["known"][:, k], va["clip"]) > 0
        thresholds[node] = ev.choose_threshold(cp[ck], cy[ck], floor=THRESHOLD_FLOOR, min_pos=MIN_CORRECT)
    sd = net.state_dict()
    return {"ear": ear, "mean": mean, "std": std, "w1": sd["1.weight"].numpy(), "b1": sd["1.bias"].numpy(),
            "w2": sd["4.weight"].numpy(), "b2": sd["4.bias"].numpy(), "platt": platt, "thresholds": thresholds, "val_loss": loss}


def head_hops(head, ids, emb, clip, platt, thresholds, consistent=False):
    """Hop claims [hops, len(ev.IDS)] of an MLP head, as readHeaded makes them, before taking parents up."""
    x = (with_context_by_clip(emb, clip) - head["mean"]) / head["std"]
    z = np.maximum(0, x @ head["w1"].T + head["b1"]) @ head["w2"].T + head["b2"]
    pred = np.zeros((len(emb), len(ev.IDS)), bool)
    for k, n in enumerate(ids):
        t = thresholds.get(n)
        if n not in ev.COL or t is None or n not in platt:
            continue
        a, b = platt[n]
        pred[:, ev.COL[n]] = 1 / (1 + np.exp(-np.clip(a * z[:, k] + b, -50, 50))) >= t
    if consistent:
        for depth in ("instrument", "part"):
            for n in ids:
                par = ev.HIER.get(n, {}).get("parent")
                if n in ev.COL and ev.HIER[n]["depth"] == depth and par in ids and thresholds.get(par) is not None:
                    pred[:, ev.COL[n]] &= pred[:, ev.COL[par]]
    return pred


def load_exported(name):
    """An exported head (json + float16 bin) back into arrays, in head-mlp.ts's layout."""
    meta = json.load(open(os.path.join(MODELS, f"{name}.json")))
    blob = np.fromfile(os.path.join(MODELS, meta["weights"]), dtype="<f2").astype(np.float32)
    d, h, k = meta["embedding"] * 2, meta["hidden"], len(meta["ids"])
    sizes = [("mean", d), ("std", d), ("w1", h * d), ("b1", h), ("w2", k * h), ("b2", k)]
    out, at = {}, 0
    for key, size in sizes:
        out[key] = blob[at : at + size]
        at += size
    out["w1"] = out["w1"].reshape(h, d)
    out["w2"] = out["w2"].reshape(k, h)
    platt = {i: (v["a"], v["b"]) for i, v in meta["platt"].items()}
    return meta, out, platt


def round3_hops(z, before, which):
    """Round 3 as shipped: the church head for the entries it decides, the rules for the rest (realmix_eval's mix)."""
    meta, w, platt = load_exported(which)
    ear = meta["ear"] if meta["ear"] == "yamnet" else "mn10"
    head = rm.up(head_hops(w, meta["ids"], z[ear], z["clip"], platt, meta["thresholds"], meta.get("consistent", False)))
    rules = set(meta.get("rulesFor", [])) | {n for n in meta["ids"] if meta["thresholds"].get(n) is None}
    rules |= {n for n in ev.IDS if n not in meta["ids"]}
    cols = [ev.COL[n] for n in ev.IDS if n in rules]
    mixed = head.copy()
    mixed[:, cols] = before[:, cols]
    return mixed


def music_hops(z, h):
    w = {k: h[k] for k in ("mean", "std", "w1", "b1", "w2", "b2")}
    return head_hops(w, OUTPUTS, z[h["ear"]], z["clip"], h["platt"], h["thresholds"])


def with_music(r3, music, takes):
    out = r3.copy()
    for n in takes:
        out[:, ev.COL[n]] = music[:, ev.COL[n]]
    return rm.up(out)


def clip_rows(z, preds):
    """[(labels, {name: clip claims})] in realmix_eval.tally's shape."""
    rows = []
    for c in np.unique(z["clip"]):
        idx = z["clip"] == c
        y = z["y"][idx][0]
        known = z["known"][idx][0]
        labels = {n: bool(y[OUTPUTS.index(n)]) for n in NODES if known[OUTPUTS.index(n)]}
        if labels:
            rows.append((labels, {k: rm.clip_claims(p[idx]) for k, p in preds.items()}))
    return rows


def choose_takes(sel_rows, h):
    r3 = rm.tally(sel_rows, "r3")
    mu = rm.tally(sel_rows, "music")
    takes = []
    for n in NODES:
        if h["thresholds"].get(n) is None or n not in mu:
            continue
        if mu[n]["pos"] >= rm.MIN_SELECT_CLIPS and rm.value(mu[n]) > rm.value(r3.get(n, {})):
            takes.append(n)
    return sorted(takes), r3, mu


def export(h, takes, path, note):
    meta = {
        "format": "eti-mlp-head",
        "version": 1,
        "ear": h["ear"],
        "ids": OUTPUTS,
        "embedding": int(h["w1"].shape[1] // 2),
        "hidden": int(h["w1"].shape[0]),
        "context": CONTEXT,
        "platt": {k: {"a": round(float(a), 5), "b": round(float(b), 5)} for k, (a, b) in h["platt"].items()},
        "thresholds": {k: (None if h["thresholds"].get(k) is None else round(float(h["thresholds"][k]), 4)) for k in OUTPUTS if k in NODES},
        "weights": os.path.basename(path) + ".bin",
        "bench": note,
        "takes": takes,
    }
    parts = [h["mean"], np.maximum(h["std"], 1e-3), h["w1"], h["b1"], h["w2"], h["b2"]]
    blob = np.concatenate([np.asarray(p, np.float32).ravel() for p in parts]).astype("<f2")
    if not np.all(np.isfinite(blob)):
        raise SystemExit("weights overflow float16")
    blob.tofile(path + ".bin")
    json.dump(meta, open(path + ".json", "w"), indent=1)


def irmas_set(path, yam, mn10, out, limit=0):
    """IRMAS clips embedded as the OpenMIC ones are, with IRMAS's labels on Etí's nodes."""
    if os.path.exists(out):
        z = dict(np.load(out, allow_pickle=True))
        z["labels"] = list(z["labels"])
        return z
    keep = {k: [] for k in ("scores", "yamnet", "mn10", "clip")}
    labels = []
    for n, (name, audio, lab) in enumerate(rm.irmas(path)):
        if limit and n >= limit:
            break
        a = audio / max(1e-6, float(np.max(np.abs(audio)))) * 0.5
        sc, em = rm.ear_outputs(yam, a)
        if sc is None:
            continue
        keep["scores"].append(sc.astype(np.float16))
        keep["yamnet"].append(em.astype(np.float16))
        keep["mn10"].append(rm.efficientat_embeddings(mn10, a, len(em)).astype(np.float16))
        keep["clip"].append(np.full(len(em), len(labels), np.int32))
        labels.append(lab)
    z = {k: np.concatenate(v) for k, v in keep.items()}
    np.savez(out, labels=np.array(labels, dtype=object), **z)
    z["labels"] = labels
    return z


def irmas_rows(z, preds):
    rows = []
    for c, labels in enumerate(z["labels"]):
        idx = z["clip"] == c
        rows.append((labels, {k: rm.clip_claims(p[idx]) for k, p in preds.items()}))
    return rows


def named(stats):
    return sorted(n for n, s in stats.items() if s["precision"] is not None and s["precision"] >= NAMED_PRECISION and s["tp"] >= NAMED_MIN_CORRECT)


def table(title, before, after):
    lines = [f"### {title}", "", "| Entry | Clips with it | Round 3: precision | Round 3: recall | Round 4: precision | Round 4: recall |", "| --- | --- | --- | --- | --- | --- |"]
    for n in sorted(after, key=lambda n: ev.HIER[n].get("label", n)):
        a, b = after[n], before.get(n, {})
        lines.append(f"| {ev.HIER[n].get('label', n)} | {a['pos']} | {ev.pct(b.get('precision'))} | {ev.pct(b.get('recall'))} | {ev.pct(a['precision'])} | {ev.pct(a['recall'])} |")
    return lines + [""]


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("data")
    ap.add_argument("out")
    ap.add_argument("--irmas", default="")
    ap.add_argument("--limit", type=int, default=0, help="clips per set, for a quick check of the pipeline")
    args = ap.parse_args(argv)
    os.makedirs(args.out, exist_ok=True)
    os.environ.setdefault("ETI_MODELS", MODELS)
    files = fetch_openmic(args.data)
    yam = rm.yamnet_session()
    mn10 = rm.efficientat_session("mn10")
    cache = os.path.join(args.data, "embeddings" + (f"-limit{args.limit}" if args.limit else ""))
    os.makedirs(cache, exist_ok=True)
    every = embed(files["train"], os.path.join(cache, "train.npz"), SELECT_TO, None, yam, mn10, args.limit)
    early = embed(files["train"], os.path.join(cache, "train-early.npz"), 0, SELECT_FROM, yam, mn10, args.limit)
    sel = embed(files["train"], os.path.join(cache, "select.npz"), SELECT_FROM, SELECT_TO, yam, mn10, args.limit)
    test = embed(files["test"], os.path.join(cache, "test.npz"), 0, TEST_ROWS, yam, mn10, args.limit)

    def split(z, keep_clips):
        idx = np.isin(z["clip"], keep_clips)
        # Clip ids restart at 0 per set; the context only needs them unique within the set.
        return {k: (v[idx] if k not in ("name", "track") else v) for k, v in z.items()}

    def shift(z, by):
        z = dict(z)
        z["clip"] = z["clip"] + by
        return z

    pool = {k: np.concatenate([every[k], shift(early, 100000)[k]]) for k in ("scores", "yamnet", "mn10", "y", "known")}
    pool["clip"] = np.concatenate([every["clip"], early["clip"] + 100000])
    tracks = np.concatenate([every["track"], early["track"]])
    clip_ids = np.concatenate([np.unique(every["clip"]), np.unique(early["clip"]) + 100000])
    val_clips = clip_ids[tracks % 10 == 0]
    tr = split(pool, clip_ids[tracks % 10 != 0])
    va = split(pool, val_clips)
    print(f"train {len(np.unique(tr['clip']))} clips, validation {len(np.unique(va['clip']))}, selection {len(sel['name'])}, test {len(test['name'])}", flush=True)

    work = tempfile.mkdtemp()
    befores = {}
    for name, z in (("select", sel), ("test", test)):
        befores[name] = ev.before_reading(os.path.join(MODELS, "church-calibration.json"), z["scores"].astype(np.float32), z["yamnet"].astype(np.float32), work)
    irmas = None
    if args.irmas and os.path.exists(args.irmas):
        irmas = irmas_set(args.irmas, yam, mn10, os.path.join(cache, "irmas.npz"), args.limit)
        befores["irmas"] = ev.before_reading(os.path.join(MODELS, "church-calibration.json"), irmas["scores"].astype(np.float32), irmas["yamnet"].astype(np.float32), work)

    report = {"definitions": {"hold": rm.HOLD, "threshold_floor": THRESHOLD_FLOOR, "named_precision": NAMED_PRECISION, "named_min_correct": NAMED_MIN_CORRECT},
              "clips": {"train": int(len(np.unique(tr["clip"]))), "validation": int(len(np.unique(va["clip"]))), "selection": int(len(sel["name"])), "test": int(len(test["name"]))}}
    md = ["# Music head: real-music check", "", "Written by training/scripts/music_head.py. Definitions are in its docstring.", ""]
    for ear, r3name, outname in (("mn10", "church-head", "music-head"), ("yamnet", "church-head-yamnet", "music-head-yamnet")):
        h = train_ear(ear, tr, va)
        sel_r3 = round3_hops(sel, befores["select"], r3name)
        sel_mu = rm.up(music_hops(sel, h))
        takes, sel_r3_stats, sel_mu_stats = choose_takes(clip_rows(sel, {"r3": sel_r3, "music": sel_mu}), h)
        export(h, takes, os.path.join(args.out, outname), "OpenMIC-2018 train (CC BY 4.0), round 4")
        r = {"takes": takes, "val_loss": h["val_loss"], "thresholds": h["thresholds"], "selection": {"round3": sel_r3_stats, "music": sel_mu_stats}}
        md += [f"## Ear: {ear}", "", "Entries this head decides (chosen on the selection clips): " + (", ".join(takes) or "none"), ""]
        sets = [("OpenMIC-2018 test", test, "test", clip_rows)]
        if irmas is not None:
            sets.append(("IRMAS testing, part 1", irmas, "irmas", irmas_rows))
        for title, z, key, to_rows in sets:
            r3 = round3_hops(z, befores[key], r3name)
            r4 = with_music(r3, rm.up(music_hops(z, h)), takes)
            got = to_rows(z, {"r3": r3, "r4": r4})
            before, after = rm.tally(got, "r3"), rm.tally(got, "r4")
            r[key] = {"round3": before, "round4": after, "named_round3": named(before), "named_round4": named(after)}
            md += table(f"{title} ({len(got)} clips)", before, after)
            md += [f"Named (precision at least 80 %, at least 10 correct clips): round 3 {len(named(before))} ({', '.join(named(before)) or 'none'}); "
                   f"round 4 {len(named(after))} ({', '.join(named(after)) or 'none'}).", ""]
        report[ear] = r
        print("\n".join(md), flush=True)
    json.dump(report, open(os.path.join(args.out, "music-head-report.json"), "w"), indent=1, default=float)
    open(os.path.join(args.out, "music-head-report.md"), "w").write("\n".join(md))


if __name__ == "__main__":
    main()
