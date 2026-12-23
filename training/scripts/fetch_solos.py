"""Solo recordings for the ear: each instrument alone, to mix into real songs and to teach what it is not.

    python training/scripts/fetch_solos.py OUT_DIR [--per-label 150] [--exclude IDS.json]

Sources, every clip's licence and uploader kept in OUT_DIR/solos.json:
- FSD50K (Freesound on the AudioSet ontology, mirrored on Hugging Face): CC0 and CC BY clips in which the
  uploader's labels name one instrument or voice only, chosen as band_fsd.py chooses them (no more than
  ten per uploader per label, clips the app's own checks use left out).
- Wikimedia Commons talking drum recordings (training/scripts/fetch_commons.py): no labelled song set has
  a talking drum, and Daniel named it on 23 Dec 2026. CC0 and CC BY may train; CC BY-SA is measured only.

Each clip is saved as OUT_DIR/<label>/<id>.wav at its own rate, first 10 seconds. The split is by
uploader: one uploader in five (in sorted order) sets the thresholds and another one in five is kept back
for measuring, so a voice or an instrument
the ear trained on never shows up in its test.
"""

import argparse
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--per-label", type=int, default=150)
    ap.add_argument("--exclude")
    ap.add_argument("--commons", type=int, default=60, help="talking drum recordings to look for on Commons")
    args = ap.parse_args(argv)
    import band_fsd as bf

    os.makedirs(args.out, exist_ok=True)
    record_path = os.path.join(args.out, "solos.json")
    record = json.load(open(record_path)) if os.path.exists(record_path) else []
    have = {(r["source"], r["id"]) for r in record}
    exclude = json.load(open(args.exclude)) if args.exclude else []
    for split, fname, label, m in bf.candidates(os.path.join(args.out, "_fsd_meta"), exclude, args.per_label):
        if ("fsd50k", fname) in have:
            continue
        path = os.path.join(args.out, label, f"{fname}.wav")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        try:
            data = bf.get(f"{bf.BASE}/clips/{split}/{fname}.wav")
        except Exception as e:  # noqa: BLE001  one lost clip is not fatal
            print(f"skip {fname}: {e}", flush=True)
            continue
        with open(path, "wb") as f:
            f.write(data)
        record.append({"source": "fsd50k", "id": fname, "label": label, "file": os.path.relpath(path, args.out), "tags": m.get("tags") or [],
                       "licence": bf.OK_LICENCE[bf.licence_of(m["license"])], "licence_url": m["license"], "uploader": m["uploader"],
                       "title": m.get("title"), "train_ok": True})
        if len(record) % 200 == 0:
            json.dump(record, open(record_path, "w"), indent=1)
            print(f"  {len(record)} clips", flush=True)
    json.dump(record, open(record_path, "w"), indent=1)

    commons = os.path.join(args.out, "_commons")
    subprocess.run([sys.executable, os.path.join(HERE, "fetch_commons.py"), commons, "--per-entry", str(args.commons), "--entries", "talking-drum"], check=False)
    cpath = os.path.join(commons, "commons.json")
    if os.path.exists(cpath):
        for r in json.load(open(cpath)):
            if ("commons", r["title"]) in have:
                continue
            record.append({"source": "commons", "id": r["title"], "label": "Talking_drum", "file": os.path.join("_commons", r["file"]), "tags": [],
                           "licence": r.get("licence"), "licence_url": r.get("licence_url"), "uploader": r.get("artist") or r["title"],
                           "title": r["title"], "page": r.get("page"), "train_ok": r.get("use") == "train-or-eval"})
    uploaders = sorted({r["uploader"] for r in record})
    test, valid = set(uploaders[4::5]), set(uploaders[2::5])
    for r in record:
        r["split"] = "test" if r["uploader"] in test or not r["train_ok"] else "valid" if r["uploader"] in valid else "train"
    json.dump(record, open(record_path, "w"), indent=1)
    counts = {}
    for r in record:
        counts.setdefault(r["label"], [0, 0, 0])[["train", "valid", "test"].index(r["split"])] += 1
    print("solos per label (train, valid, test):", json.dumps(counts, sort_keys=True), flush=True)


if __name__ == "__main__":
    main()
