"""Solo phrases of orchestral instruments from two openly licensed sets on Zenodo, added to the solos record.

    python training/scripts/fetch_zenodo_solos.py SOLOS_DIR [--per-instrument 150]

- Medley-solos-DB (Lostanlen and Cella, 2016): three-second excerpts of solo clarinet, flute, trumpet,
  tenor saxophone, violin, piano, female singer and distorted electric guitar, cut from MedleyDB and
  solosDb, with training, validation and test subsets that never share a performer.
- TinySOL (Cella et al., 2020): single notes of 14 orchestral instruments (trombone, trumpet, French horn,
  tuba, flute, clarinet, oboe, bassoon, alto saxophone, violin, viola, cello, double bass, accordion)
  recorded at IRCAM, with five folds.

Each set is used only when Zenodo lists its licence as CC BY 4.0 or CC0; the licence is written into
every record. Excerpts of one song (Medley) or notes of one instrument and fold (TinySOL) are joined into
ten-second phrases with short gaps, the way a line is played, so the ear hears a part and not one note.
A performer's or fold's phrases all go to one split: Medley's own subsets, TinySOL folds 0 to 2 for
training, 3 for validation and 4 for measuring.
"""

import argparse
import csv
import io
import json
import os
import tarfile
import urllib.request

import numpy as np

OK = {"cc-by-4.0": "CC-BY-4.0", "cc-zero": "CC0-1.0", "cc0-1.0": "CC0-1.0"}
RATE = 32000
PHRASE = 10.0

# The label each instrument gets in solo_mix.solo_labels: "Solo:on|unknown".
MEDLEY = {"clarinet": "Solo:clarinet|", "flute": "Solo:flute|", "trumpet": "Solo:trumpet|", "tenor saxophone": "Solo:saxophone|",
          "violin": "Solo:violin|", "piano": "Solo:piano|", "female singer": "Solo:voice|", "distorted electric guitar": "Solo:guitar|"}
TINYSOL = {"Trombone": "Solo:trombone|", "Trumpet in C": "Solo:trumpet|", "Flute": "Solo:flute|", "Clarinet in Bb": "Solo:clarinet|",
           "Alto Saxophone": "Solo:saxophone|", "Violin": "Solo:violin|", "Violoncello": "Solo:cello|", "Accordion": "Solo:accordion|",
           # Close relatives the classes do not separate: left unknown rather than called absent.
           "Viola": "Solo:|violin,cello", "Contrabass": "Solo:|bass,cello", "French Horn": "Solo:|trumpet,trombone",
           "Bass Tuba": "Solo:|trombone", "Oboe": "Solo:|clarinet,flute,saxophone", "Bassoon": "Solo:|clarinet,saxophone"}


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "eti-training"})
    with urllib.request.urlopen(req, timeout=600) as r:
        return r.read()


def download(url, path):
    """Streams a file to disk with a progress line every 100 MB, so a slow server shows in the log."""
    import time

    req = urllib.request.Request(url, headers={"User-Agent": "eti-training"})
    start, done, mark = time.time(), 0, 0
    with urllib.request.urlopen(req, timeout=600) as r, open(path + ".part", "wb") as f:
        while True:
            chunk = r.read(1 << 20)
            if not chunk:
                break
            f.write(chunk)
            done += len(chunk)
            if done - mark >= 100 << 20:
                mark = done
                print(f"  {os.path.basename(path)}: {done >> 20} MB at {done / 1e6 / max(1e-3, time.time() - start):.1f} MB/s", flush=True)
    os.replace(path + ".part", path)


def record_for(query, must):
    hits = json.loads(get("https://zenodo.org/api/records?size=20&q=" + urllib.parse.quote(query)))["hits"]["hits"]
    for h in hits:
        title = h["metadata"]["title"]
        lic = (h["metadata"].get("license") or {}).get("id", "").lower()
        if must.lower() in title.lower():
            return h, lic
    return None, None


def load(data_or_path, rate):
    import soundfile as sf
    from scipy.signal import resample_poly

    x, sr = sf.read(data_or_path, dtype="float32", always_2d=True)
    x = x.mean(1)
    if sr != rate:
        from math import gcd

        g = gcd(sr, rate)
        x = resample_poly(x, rate // g, sr // g).astype(np.float32)
    return x


def phrases(pieces, rng, seconds=PHRASE, rate=RATE):
    """Pieces joined with short gaps into phrases of about `seconds`."""
    out, cur = [], []
    total = 0
    for p in pieces:
        p = p / max(float(np.max(np.abs(p))), 1e-9) * float(rng.uniform(0.4, 0.9))
        gap = np.zeros(int(rng.uniform(0.0, 0.4) * rate), np.float32)
        cur += [p, gap]
        total += len(p) + len(gap)
        if total >= seconds * rate:
            out.append(np.concatenate(cur)[: int(seconds * rate)])
            cur, total = [], 0
    return out


def save(folder, name, x):
    import soundfile as sf

    path = os.path.join(folder, name)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    sf.write(path, x, RATE)
    return path


def main():
    import urllib.parse  # noqa: F401  used by record_for

    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--per-instrument", type=int, default=150)
    args = ap.parse_args()
    rng = np.random.default_rng(7)
    path = os.path.join(args.out, "solos.json")
    record = json.load(open(path)) if os.path.exists(path) else []
    have = {(r["source"], r["id"]) for r in record}
    added = {}

    h, lic = record_for("Medley-solos-DB", "medley-solos-db")
    if h is not None and lic in OK:
        files = {f["key"]: f["links"]["self"] for f in h["files"]}
        meta_key = next((k for k in files if k.endswith(".csv")), None)
        tar_key = next((k for k in files if k.endswith((".tar.gz", ".tgz", ".tar"))), None)
        if meta_key and tar_key:
            rows = list(csv.DictReader(io.StringIO(get(files[meta_key]).decode("utf-8"))))
            tar_path = os.path.join(args.out, "_medley.tar.gz")
            if not os.path.exists(tar_path):
                download(files[tar_key], tar_path)
            by_name = {}
            with tarfile.open(tar_path) as t:
                for m in t.getmembers():
                    if m.isfile() and m.name.endswith(".wav"):
                        by_name[os.path.basename(m.name).rsplit("_", 1)[-1].replace(".wav", "")] = m
                groups = {}
                for r in rows:
                    inst = r.get("instrument", "").strip()
                    if inst not in MEDLEY:
                        continue
                    groups.setdefault((r.get("subset", "").strip(), inst, r.get("song_id", "").strip()), []).append(r)
                counts = {}
                for (subset, inst, song), rs in sorted(groups.items()):
                    split = {"training": "train", "validation": "valid", "test": "test"}.get(subset)
                    if split is None or counts.get((inst, split), 0) >= args.per_instrument:
                        continue
                    pieces = []
                    for r in rs[:12]:
                        m = by_name.get(r.get("uuid4", "").strip())
                        if m is not None:
                            pieces.append(load(io.BytesIO(t.extractfile(m).read()), RATE))
                    for i, x in enumerate(phrases(pieces, rng)):
                        rid = f"{subset}-{song}-{i}"
                        if ("medley-solos", rid) in have:
                            continue
                        p = save(args.out, f"medley/{inst.replace(' ', '_')}/{rid}.wav", x)
                        record.append({"source": "medley-solos", "id": rid, "label": MEDLEY[inst], "file": os.path.relpath(p, args.out), "tags": [inst],
                                       "licence": OK[lic], "licence_url": "https://zenodo.org/records/" + str(h["id"]), "uploader": f"medley-{subset}-{song}",
                                       "split": split, "title": f"Medley-solos-DB {inst} {song}", "train_ok": True})
                        counts[(inst, split)] = counts.get((inst, split), 0) + 1
                        added[f"medley {inst}"] = added.get(f"medley {inst}", 0) + 1
            os.remove(tar_path)
        json.dump(record, open(path, "w"), indent=1)
    else:
        print(f"Medley-solos-DB not used: licence {lic!r}", flush=True)

    h, lic = record_for("TinySOL", "tinysol")
    if h is not None and lic in OK:
        files = {f["key"]: f["links"]["self"] for f in h["files"]}
        meta_key = next((k for k in files if k.endswith(".csv")), None)
        tar_key = next((k for k in files if k.endswith((".tar.gz", ".tgz", ".tar", ".zip"))), None)
        if meta_key and tar_key:
            rows = list(csv.DictReader(io.StringIO(get(files[meta_key]).decode("utf-8"))))
            tar_path = os.path.join(args.out, "_tinysol.tar.gz")
            if not os.path.exists(tar_path):
                download(files[tar_key], tar_path)
            with tarfile.open(tar_path) as t:
                members = {m.name.split("/", 1)[-1] if m.name.count("/") else m.name: m for m in t.getmembers() if m.isfile()}
                by_tail = {}
                for name, m in members.items():
                    by_tail[name] = m
                    by_tail[os.path.basename(name)] = m
                groups = {}
                for r in rows:
                    inst = (r.get("Instrument (in full)") or "").strip()
                    if inst not in TINYSOL:
                        continue
                    groups.setdefault((inst, int(r.get("Fold", 0))), []).append(r.get("Path", "").strip())
                for (inst, fold), paths in sorted(groups.items()):
                    split = "train" if fold <= 2 else "valid" if fold == 3 else "test"
                    rng.shuffle(paths)
                    pieces = []
                    for p in paths[: 8 * 40]:
                        m = by_tail.get(p) or by_tail.get(os.path.basename(p))
                        if m is not None:
                            pieces.append(load(io.BytesIO(t.extractfile(m).read()), RATE)[: int(2.5 * RATE)])
                    for i, x in enumerate(phrases(pieces, rng)[: max(1, args.per_instrument // 5)]):
                        rid = f"{inst}-{fold}-{i}"
                        if ("tinysol", rid) in have:
                            continue
                        p = save(args.out, f"tinysol/{inst.replace(' ', '_')}/{rid}.wav", x)
                        record.append({"source": "tinysol", "id": rid, "label": TINYSOL[inst], "file": os.path.relpath(p, args.out), "tags": [inst],
                                       "licence": OK[lic], "licence_url": "https://zenodo.org/records/" + str(h["id"]), "uploader": f"tinysol-{inst}-{fold}",
                                       "split": split, "title": f"TinySOL {inst} fold {fold}", "train_ok": True})
                        added[f"tinysol {inst}"] = added.get(f"tinysol {inst}", 0) + 1
            os.remove(tar_path)
    else:
        print(f"TinySOL not used: licence {lic!r}", flush=True)
    json.dump(record, open(path, "w"), indent=1)
    print("added phrases:", json.dumps(added, sort_keys=True), flush=True)


if __name__ == "__main__":
    main()
