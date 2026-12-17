"""Turns real recordings into phrase banks for the renderer, and builds the real-mix evaluation sets.

    python training/scripts/build_clip_banks.py BANKS_DIR --fsd DIR --commons DIR --medley DIR --openmic DIR --choirset DIR

Phrase banks (played as they are, inside composed songs):
- FSD50K clips (CC0 and CC BY only, fetch_sources.py), one library per uploader.
- Wikimedia Commons recordings (fetch_commons.py): CC0 and CC BY train or test, CC BY-SA test only.
- Medley-solos-DB (CC BY 4.0, Lostanlen et al. 2019, https://zenodo.org/records/3464194): real solo
  recordings of eight instruments; its own test subset only, so they are always held-out material.
- OpenMIC-2018 (CC BY 4.0, Humphrey et al. 2018, https://zenodo.org/records/1432913): real music,
  used as "playback from the aux" (train split clips for training, a held-out slice for test).
- Dagstuhl ChoirSet (CC BY-NC-SA 4.0, Rosenzweig et al. 2020, https://zenodo.org/records/4618287):
  real choir, evaluation only (never trains weights).

Real-mix evaluation (realmix/): OpenMIC test clips with their crowd-sourced labels, which no model here
ever trains on.
"""

import argparse
import io
import json
import os
import sys
import tarfile
import zipfile

import numpy as np
from scipy.signal import resample_poly

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from eti_training import samples  # noqa: E402

RATE = samples.RATE
FSD_ENTRIES = {"lead-vocal", "speech", "acoustic-piano", "organ", "acoustic-guitar", "electric-guitar", "electric-bass", "kit",
               "tambourine", "agogo-cowbell", "gong", "shaker", "trumpet", "harmonica", "accordion", "clapping", "crowd", "hand-drum"}
MEDLEY = {"clarinet": "clarinet", "distorted electric guitar": "electric-guitar", "female singer": "lead-vocal", "flute": "flute",
          "piano": "acoustic-piano", "tenor saxophone": "saxophone", "trumpet": "trumpet", "violin": "violin"}
OPENMIC_CLASSES = ["accordion", "banjo", "bass", "cello", "clarinet", "cymbals", "drums", "flute", "guitar", "mallet_percussion", "mandolin",
                   "organ", "piano", "saxophone", "synthesizer", "trombone", "trumpet", "ukulele", "violin", "voice"]
# OpenMIC class -> hierarchy node it is scored as (families where OpenMIC is broader than an entry).
OPENMIC_TO_NODE = {"accordion": "accordion", "bass": "bass", "cello": "cello", "clarinet": "clarinet", "cymbals": "cymbals", "drums": "drums",
                   "flute": "flute", "guitar": "guitars", "organ": "organ", "piano": "acoustic-piano", "saxophone": "saxophone",
                   "trombone": "trombone", "trumpet": "trumpet", "violin": "violin", "voice": "voices"}


def to_rate(x, sr):
    if x.ndim > 1:
        x = x.mean(axis=1)
    x = x.astype(np.float32)
    if sr != RATE:
        g = np.gcd(int(sr), RATE)
        x = resample_poly(x, RATE // g, int(sr) // g).astype(np.float32)
    return x


def chunks(x, seconds=8.0):
    """Long recordings in pieces, so one bank sample is a phrase and not a whole concert."""
    n = int(seconds * RATE)
    return [x[i : i + n] for i in range(0, max(1, len(x) - n // 2), n)] if len(x) > n else [x]


def add(record, bank, out):
    if not bank.samples:
        return
    bank.save(out)
    record["banks"][bank.bank_id] = {"library": bank.library, "entry": bank.entry, "licence": bank.licence, "kind": bank.kind, "origin": bank.origin,
                                     "samples": len(bank.samples), "parts": [bank.entry], "use": getattr(bank, "use", "train-or-eval")}


def keep(x):
    peak = float(np.max(np.abs(x))) if len(x) else 0.0
    return peak > 1e-4 and len(x) > int(0.5 * RATE)


def fsd(record, folder, out):
    import soundfile as sf

    recs = json.load(open(os.path.join(folder, "sources.json")))
    banks = {}
    for r in recs:
        if r["entry"] not in FSD_ENTRIES:
            continue
        lib = "fsd-" + str(r.get("uploader", r["source_id"])).replace("/", "_")
        bid = f"{lib}/{r['entry']}"
        lic = "CC-BY" if "by" in r["licence"].lower() else "CC0"
        b = banks.setdefault(bid, samples.Bank(bid, lib, r["entry"], lic, "phrase", origin=r["url"]))
        x, sr = sf.read(os.path.join(folder, r["file"]), dtype="float32")
        x = samples.trim(to_rate(x, sr), RATE)
        if keep(x):
            b.samples.append(samples.Sample(x / np.max(np.abs(x)) * 0.8, None, 0.7, r["entry"], r["file"]))
    for b in banks.values():
        add(record, b, out)


def commons(record, folder, out):
    import subprocess

    import soundfile as sf

    path = os.path.join(folder, "commons.json")
    if not os.path.exists(path):
        return
    for r in json.load(open(path)):
        entry = "speech" if r["entry"] == "preaching" else r["entry"]
        lib = "commons-" + "".join(c for c in r["title"] if c.isalnum())[:40]
        bank = samples.Bank(f"{lib}/{entry}", lib, entry, r["licence"], "phrase", origin=r["page"])
        bank.use = r["use"]
        src = os.path.join(folder, r["file"])
        try:
            x, sr = sf.read(src, dtype="float32")
        except Exception:  # noqa: BLE001  formats libsndfile cannot read go through ffmpeg
            raw = subprocess.run(["ffmpeg", "-v", "quiet", "-i", src, "-f", "f32le", "-ac", "1", "-ar", str(RATE), "-"], capture_output=True).stdout
            x, sr = np.frombuffer(raw, dtype=np.float32), RATE
        x = samples.trim(to_rate(x, sr), RATE)
        for i, c in enumerate(chunks(x)):
            if keep(c):
                bank.samples.append(samples.Sample(c / np.max(np.abs(c)) * 0.8, None, 0.7, entry, f"{r['file']}#{i}"))
        add(record, bank, out)


def medley(record, folder, out, per_instrument=200):
    import csv

    import soundfile as sf

    meta = os.path.join(folder, "medley_meta.csv")
    tar = os.path.join(folder, "medley.tar.gz")
    if not (os.path.exists(meta) and os.path.exists(tar)):
        return
    rows = {r["uuid4"]: r for r in csv.DictReader(open(meta)) if r["subset"] == "test"}
    banks = {}
    counts = {}
    with tarfile.open(tar, "r:gz") as tf:
        for m in tf:
            if not m.name.endswith(".wav") or os.path.basename(m.name).startswith("._"):  # macOS metadata files ride along in the archive
                continue
            uuid = m.name.rsplit("_", 1)[-1][:-4]
            r = rows.get(uuid)
            if r is None or r["instrument"] not in MEDLEY:
                continue
            entry = MEDLEY[r["instrument"]]
            if counts.get(entry, 0) >= per_instrument:
                continue
            x, sr = sf.read(io.BytesIO(tf.extractfile(m).read()), dtype="float32")
            x = to_rate(x, sr)
            if not keep(x):
                continue
            lib = "medley-" + entry  # the test subset is its own library: never trained on
            b = banks.setdefault(entry, samples.Bank(f"{lib}/{entry}", lib, entry, "CC-BY", "phrase", origin="https://zenodo.org/records/3464194"))
            b.use = "eval-only"
            b.samples.append(samples.Sample(x / np.max(np.abs(x)) * 0.8, None, 0.7, entry, m.name))
            counts[entry] = counts.get(entry, 0) + 1
    for b in banks.values():
        add(record, b, out)


def openmic(record, folder, out, realmix_dir, playback_train=500, playback_test=150, realmix=1500):
    import pyarrow.parquet as pq
    import soundfile as sf

    def clips(name, limit, skip=0):
        got = 0
        seen = 0
        for batch in pq.ParquetFile(os.path.join(folder, name)).iter_batches(batch_size=64):
            for r in batch.to_pylist():
                seen += 1
                if seen <= skip:
                    continue
                if got >= limit:
                    return
                x, sr = sf.read(io.BytesIO(r["mp3_bytes"]), dtype="float32")
                got += 1
                yield r, to_rate(x, sr)

    train = samples.Bank("openmic-train/playback", "openmic-train", "playback", "CC-BY", "phrase", origin="https://zenodo.org/records/1432913")
    for r, x in clips("openmic_train.parquet", playback_train):
        train.samples.append(samples.Sample(x / max(1e-6, np.max(np.abs(x))) * 0.8, None, 0.7, "playback", r["filename"]))
    add(record, train, out)
    held = samples.Bank("openmic-heldout/playback", "openmic-heldout", "playback", "CC-BY", "phrase", origin="https://zenodo.org/records/1432913")
    for r, x in clips("openmic_train.parquet", playback_test, skip=playback_train):
        held.samples.append(samples.Sample(x / max(1e-6, np.max(np.abs(x))) * 0.8, None, 0.7, "playback", r["filename"]))
    add(record, held, out)
    # The real-mix set: OpenMIC test clips with their labels, never used for anything but scoring.
    write_realmix(clips("openmic_test.parquet", realmix), realmix_dir, "openmic-test")


def openmic_select(folder, realmix_dir, skip=650, count=1500):
    """Real clips for choosing, per entry, whether the head or the rules speaks: OpenMIC train clips after
    the 650 that became playback banks, so neither the bench nor the reported real-mix test sees them."""
    import pyarrow.parquet as pq
    import soundfile as sf

    def clips():
        got = seen = 0
        for batch in pq.ParquetFile(os.path.join(folder, "openmic_train.parquet")).iter_batches(batch_size=64):
            for r in batch.to_pylist():
                seen += 1
                if seen <= skip:
                    continue
                if got >= count:
                    return
                x, sr = sf.read(io.BytesIO(r["mp3_bytes"]), dtype="float32")
                got += 1
                yield r, to_rate(x, sr)

    write_realmix(clips(), realmix_dir, "openmic-select")


def write_realmix(source, realmix_dir, name):
    os.makedirs(realmix_dir, exist_ok=True)
    audio, labels, masks, names = [], [], [], []
    for r, x in source:
        x16 = resample_poly(x, 1, 2).astype(np.float32)
        audio.append(np.clip(x16 / max(1e-6, np.max(np.abs(x16))) * 0.5 * 32767, -32768, 32767).astype(np.int16)[: 10 * 16000])
        labels.append(r["true"])
        masks.append(r["mask"])
        names.append(r["filename"])
    n = max(len(a) for a in audio)
    arr = np.zeros((len(audio), n), dtype=np.int16)
    for i, a in enumerate(audio):
        arr[i, : len(a)] = a
    np.savez(os.path.join(realmix_dir, f"{name}.npz"), audio16k=arr, true=np.array(labels, np.float32), mask=np.array(masks, np.int8), names=np.array(names))
    json.dump({"classes": OPENMIC_CLASSES, "to_node": OPENMIC_TO_NODE, "licence": "CC-BY-4.0", "origin": "https://zenodo.org/records/1432913",
               "mirror": "https://huggingface.co/datasets/CPJKU/openmic"}, open(os.path.join(realmix_dir, f"{name}.json"), "w"), indent=1)


def choirset(record, folder, out, per_take=6):
    """Full-choir room microphone takes of Dagstuhl ChoirSet, as choir test material (non-commercial: eval only)."""
    import soundfile as sf

    path = os.path.join(folder, "choirset.zip")
    if not os.path.exists(path):
        return
    try:
        zf = zipfile.ZipFile(path)
    except zipfile.BadZipFile:
        return
    names = [n for n in zf.namelist() if n.lower().endswith(".wav") and "/audio_wav_22050_mono/" in n.lower() and "_stm" in n.lower()]
    if not names:
        names = [n for n in zf.namelist() if n.lower().endswith(".wav") and ("stm" in n.lower() or "stl" in n.lower())]
    bank = samples.Bank("choirset/choir", "choirset", "choir", "CC-BY-NC-SA", "phrase", origin="https://zenodo.org/records/4618287")
    bank.use = "eval-only"
    for n in names[:40]:
        x, sr = sf.read(io.BytesIO(zf.read(n)), dtype="float32")
        x = to_rate(x, sr)
        for i, c in enumerate(chunks(x)[:per_take]):
            if keep(c):
                bank.samples.append(samples.Sample(c / np.max(np.abs(c)) * 0.8, None, 0.7, "choir", f"{n}#{i}"))
    add(record, bank, out)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("banks")
    ap.add_argument("--fsd")
    ap.add_argument("--commons")
    ap.add_argument("--medley")
    ap.add_argument("--openmic")
    ap.add_argument("--openmic-select", action="store_true", help="only build the OpenMIC selection set (train clips 651 to 2150)")
    ap.add_argument("--choirset")
    ap.add_argument("--realmix", default="")
    args = ap.parse_args(argv)
    path = os.path.join(args.banks, "banks.json")
    record = json.load(open(path))
    for name, fn, arg in (("fsd", fsd, args.fsd), ("commons", commons, args.commons), ("medley", medley, args.medley), ("choirset", choirset, args.choirset)):
        if arg:
            fn(record, arg, args.banks)
            json.dump(record, open(path, "w"), indent=1)
            print(f"{name} done", flush=True)
    if args.openmic and args.openmic_select:
        openmic_select(args.openmic, args.realmix or os.path.join(args.banks, "..", "realmix"))
        return
    if args.openmic:
        openmic(record, args.openmic, args.banks, args.realmix or os.path.join(args.banks, "..", "realmix"))
        json.dump(record, open(path, "w"), indent=1)
        print("openmic done", flush=True)


if __name__ == "__main__":
    main()
