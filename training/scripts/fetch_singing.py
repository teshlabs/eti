"""Adds real singing to the sample banks: VocalSet (Wilkins et al. 2018), one library per singer.

    python training/scripts/fetch_singing.py WORK_DIR BANKS_DIR [--per-singer 40]

The record's licence is read from Zenodo at download time and the banks are built only if it is CC BY
or CC0, so nothing with a narrower licence can reach training. Each singer is a library, so the
splitter is tested on singers it never heard. Phrases (songs, scales, arpeggios, long tones) are kept
as recorded and played by the renderer as a lead vocal line.
"""

import argparse
import json
import os
import sys
import urllib.request
import zipfile

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from eti_training import samples  # noqa: E402

RECORDS = ["1442513", "1193957"]  # VocalSet 1.2, then the concept record
OPEN = ("cc-by", "cc0")


def get_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": "eti-banks"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read())


def download(url, path):
    """curl, which resumes and reports its speed, so a slow mirror shows in the log instead of hanging."""
    import subprocess

    for attempt in range(3):
        done = subprocess.run(["curl", "-sSfL", "-C", "-", "--retry", "3", "--speed-limit", "200000", "--speed-time", "120", "-o", path, url])
        if done.returncode == 0:
            return
        print("download attempt", attempt + 1, "stopped with code", done.returncode, flush=True)
    raise RuntimeError("VocalSet download did not finish")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("work")
    ap.add_argument("banks")
    ap.add_argument("--per-singer", type=int, default=40)
    args = ap.parse_args()
    os.makedirs(args.work, exist_ok=True)
    rec, rid = None, None
    for rid in RECORDS:
        try:
            rec = get_json(f"https://zenodo.org/api/records/{rid}")
            break
        except Exception as e:
            print("record", rid, "failed:", e, flush=True)
    if rec is None:
        sys.exit("VocalSet could not be reached")
    lic = (rec.get("metadata", {}).get("license", {}) or {}).get("id", "").lower()
    print("VocalSet record", rid, "licence", lic, flush=True)
    if not lic.startswith(OPEN):
        sys.exit(f"VocalSet licence {lic!r} is not CC BY or CC0; not used")
    files = [f for f in rec.get("files", []) if f["key"].lower().endswith(".zip")]
    files.sort(key=lambda f: -int(f.get("size", 0)))
    zpath = os.path.join(args.work, "vocalset.zip")
    print("downloading", files[0]["key"], int(files[0].get("size", 0)) // 1_000_000, "MB", flush=True)
    download(files[0]["links"]["self"], zpath)
    licence = "CC0" if lic.startswith("cc0") else "CC-BY"
    record_path = os.path.join(args.banks, "banks.json")
    record = json.load(open(record_path)) if os.path.exists(record_path) else {"banks": {}, "problems": []}
    by_singer = {}
    with zipfile.ZipFile(zpath) as z:
        for name in z.namelist():
            low = name.lower()
            if not low.endswith(".wav") or "__macosx" in low:
                continue
            parts = name.split("/")
            singer = next((p for p in parts if len(p) <= 3 and p[:1] in "fm" and p[1:].isdigit()), None)
            if singer:
                by_singer.setdefault(singer, []).append(name)
        rng = np.random.default_rng(0)
        for singer, names in sorted(by_singer.items()):
            # Songs first (they sound most like a lead line), then the rest at random.
            songs = [n for n in names if "song" in n.lower() or "excerpt" in n.lower()]
            rest = [n for n in names if n not in songs]
            rng.shuffle(rest)
            pick = (songs + rest)[: args.per_singer]
            lib = f"vocalset-{singer}"
            bank = samples.Bank(f"{lib}/lead-vocal", lib, "lead-vocal", licence, "phrase", origin=f"https://zenodo.org/records/{rid}")
            for n in pick:
                tmp = os.path.join(args.work, "tmp.wav")
                with open(tmp, "wb") as fh:
                    fh.write(z.read(n))
                x = samples.load_audio(tmp, max_seconds=12.0)
                x = samples.trim(x, samples.RATE)
                if len(x) > samples.RATE:
                    bank.samples.append(samples.Sample(x, None, 0.8, "lead-vocal", os.path.basename(n)))
            if bank.samples:
                bank.save(args.banks)
                record["banks"][bank.bank_id] = {"library": lib, "entry": "lead-vocal", "licence": licence, "kind": "phrase", "origin": bank.origin, "samples": len(bank.samples), "parts": ["lead-vocal"]}
                print(lib, len(bank.samples), flush=True)
    json.dump(record, open(record_path, "w"), indent=1)


if __name__ == "__main__":
    main()
