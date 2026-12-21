"""The audio pass of band_head.py split across machines, so it takes minutes instead of three hours.

    python training/scripts/band_shards.py embed DATA_DIR SHARD SHARDS [--irmas ZIP] [--rirs DIR]
    python training/scripts/band_shards.py merge DATA_DIR SHARDS

`embed` computes this shard's share of every set band_head.py reads (a contiguous slice of each set's
rows) into DATA_DIR/shards/SHARD/. Church draws are seeded by the row's place in the whole set, exactly
as music_head.embed seeds them, so a sharded pass gives the same audio as one pass. `merge` joins the
shards, in order, into the files band_head.py expects in DATA_DIR/embeddings, renumbering clips so they
stay unique.
"""

import argparse
import glob
import os
import sys

import numpy as np

HERE = os.path.dirname(__file__)
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
import music_head as mh  # noqa: E402
import realmix_eval as rm  # noqa: E402


def parquet_rows(path):
    import pyarrow.parquet as pq

    return pq.ParquetFile(path).metadata.num_rows


def sets(files, rirs, copies=None):
    """(file name, parquet, first row, last row, church seed or None) for every OpenMIC set band_head reads.

    With `copies`, only further church copies of the training rows (copy k draws other churches, seeded
    as music_head.py seeds its k-th copy), so the rarer instruments get more examples heard in a church."""
    tag = "church-rooms" if rirs else "church-synth"
    seed = mh.CHURCH_SEED
    n_train = parquet_rows(files["train"])
    if copies:
        out = []
        for k in copies:
            out += [(f"train-{tag}-{k}", files["train"], mh.SELECT_TO, n_train, seed["train"] + k * 100_000),
                    (f"train-early-{tag}-{k}", files["train"], 0, mh.SELECT_FROM, seed["train"] + k * 100_000 + 50_000)]
        return out
    return [
        ("train", files["train"], mh.SELECT_TO, n_train, None),
        ("train-early", files["train"], 0, mh.SELECT_FROM, None),
        ("test", files["test"], 0, mh.TEST_ROWS, None),
        (f"train-{tag}-0", files["train"], mh.SELECT_TO, n_train, seed["train"]),
        (f"train-early-{tag}-0", files["train"], 0, mh.SELECT_FROM, seed["train"] + 50_000),
        (f"select-{tag}", files["train"], mh.SELECT_FROM, mh.SELECT_TO, seed["select"]),
        (f"test-{tag}", files["test"], 0, mh.TEST_ROWS, seed["test"]),
    ]


def slice_of(start, stop, shard, shards):
    size = stop - start
    a = start + size * shard // shards
    b = start + size * (shard + 1) // shards
    return a, b


def embed_rows(path, out, start, stop, yam, mn10, church_seed, rirs):
    """music_head.embed for rows [start, stop), with the church seed counted from the whole set's first row."""
    keep = {k: [] for k in ("yamnet", "mn10", "y", "known", "clip", "name", "track")}
    for n, (i, r, x16) in enumerate(mh.rows(path, start, stop)):
        if church_seed is not None:
            x16 = mh.heard_in_church(x16, church_seed + i, rirs)
        x16 = x16 / max(1e-6, float(np.max(np.abs(x16)))) * 0.5
        _, em = rm.ear_outputs(yam, x16)
        if em is None:
            continue
        e2 = rm.efficientat_embeddings(mn10, x16, len(em))
        y, known = mh.clip_labels(np.asarray(r["true"], np.float32), np.asarray(r["mask"], np.int8))
        keep["yamnet"].append(em.astype(np.float16))
        keep["mn10"].append(e2.astype(np.float16))
        keep["y"].append(np.repeat(y[None], len(em), 0))
        keep["known"].append(np.repeat(known[None], len(em), 0))
        keep["clip"].append(np.full(len(em), n, np.int32))
        keep["name"].append(str(r["filename"]))
        keep["track"].append(int(str(r["filename"]).split("_")[0]))
    z = {k: (np.concatenate(v) if k not in ("name", "track") else np.array(v)) for k, v in keep.items()}
    np.savez(out, **z)
    print(f"  {os.path.basename(out)}: {len(keep['name'])} clips", flush=True)


def embed_irmas(path, out, shard, shards, yam, mn10, church_seed, rirs):
    keep = {k: [] for k in ("yamnet", "mn10", "clip")}
    labels = []
    for n, (name, audio, lab) in enumerate(rm.irmas(path)):
        if n % shards != shard:
            continue
        if church_seed is not None:
            audio = mh.heard_in_church(audio, church_seed + n, rirs)
        a = audio / max(1e-6, float(np.max(np.abs(audio)))) * 0.5
        _, em = rm.ear_outputs(yam, a)
        if em is None:
            continue
        keep["yamnet"].append(em.astype(np.float16))
        keep["mn10"].append(rm.efficientat_embeddings(mn10, a, len(em)).astype(np.float16))
        keep["clip"].append(np.full(len(em), len(labels), np.int32))
        labels.append(lab)
    z = {k: np.concatenate(v) for k, v in keep.items()}
    np.savez(out, labels=np.array(labels, dtype=object), **z)
    print(f"  {os.path.basename(out)}: {len(labels)} clips", flush=True)


def merge(data, shards):
    folder = os.path.join(data, "embeddings")
    os.makedirs(folder, exist_ok=True)
    names = sorted({os.path.basename(f) for f in glob.glob(os.path.join(data, "shards", "*", "*.npz"))})
    for name in names:
        parts = [np.load(os.path.join(data, "shards", str(s), name), allow_pickle=True) for s in range(shards)
                 if os.path.exists(os.path.join(data, "shards", str(s), name))]
        if len(parts) != shards:
            raise SystemExit(f"{name}: {len(parts)} of {shards} shards")
        out, offset = {}, 0
        for p in parts:
            d = dict(p)
            d["clip"] = d["clip"] + offset
            offset = int(d["clip"].max()) + 1 if len(d["clip"]) else offset
            for k, v in d.items():
                out.setdefault(k, []).append(v)
        z = {k: np.concatenate(v) for k, v in out.items()}
        # band_head reads class scores nowhere, but music_head.embed's cache format has them; zeros keep it loadable.
        if "scores" not in z and not name.startswith("irmas"):
            z["scores"] = np.zeros((len(z["clip"]), 1), np.float16)
        if name.startswith("irmas") and "scores" not in z:
            z["scores"] = np.zeros((len(z["clip"]), 1), np.float16)
        np.savez(os.path.join(folder, name), **z)
        print(f"{name}: {len(np.unique(z['clip']))} clips", flush=True)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("command", choices=["embed", "merge"])
    ap.add_argument("data")
    ap.add_argument("rest", nargs="+")
    ap.add_argument("--irmas", default="")
    ap.add_argument("--rirs", default="")
    ap.add_argument("--copies", default="", help="comma-separated church copy numbers (1 and up) to embed instead of the usual sets")
    args = ap.parse_args(argv)
    if args.command == "merge":
        merge(args.data, int(args.rest[0]))
        return
    shard, shards = int(args.rest[0]), int(args.rest[1])
    files = mh.fetch_openmic(args.data)
    yam = rm.yamnet_session()
    mn10 = rm.efficientat_session("mn10")
    rirs = mh.load_rirs(args.rirs) if args.rirs and os.path.isdir(args.rirs) else None
    out = os.path.join(args.data, "shards", str(shard))
    os.makedirs(out, exist_ok=True)
    copies = [int(c) for c in args.copies.split(",") if c]
    for name, path, start, stop, seed in sets(files, rirs, copies):
        a, b = slice_of(start, stop, shard, shards)
        embed_rows(path, os.path.join(out, name + ".npz"), a, b, yam, mn10, seed, rirs)
    if args.irmas and os.path.exists(args.irmas) and not copies:
        tag = "church-rooms" if rirs else "church-synth"
        embed_irmas(args.irmas, os.path.join(out, "irmas.npz"), shard, shards, yam, mn10, None, rirs)
        embed_irmas(args.irmas, os.path.join(out, f"irmas-{tag}.npz"), shard, shards, yam, mn10, mh.CHURCH_SEED["irmas"], rirs)


if __name__ == "__main__":
    main()
