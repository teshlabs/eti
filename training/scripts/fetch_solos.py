"""Solo recordings for the ear: each instrument alone, to mix into real songs and to teach what it is not.

    python training/scripts/fetch_solos.py OUT_DIR [--per-label 150] [--exclude IDS.json]

Sources, every clip's licence and uploader kept in OUT_DIR/solos.json:
- FSD50K (Freesound on the AudioSet ontology, mirrored on Hugging Face): CC0 and CC BY clips in which the
  uploader's labels name one instrument or voice only, chosen as band_fsd.py chooses them (no more than
  ten per uploader per label, clips the app's own checks use left out).
- Wikimedia Commons talking drum recordings (training/scripts/fetch_commons.py): no labelled song set has
  a talking drum, and Daniel named it on 23 Dec 2026. CC0 and CC BY may train; CC BY-SA is measured only.

Each clip is saved as OUT_DIR/<label>/<id>.wav at its own rate, first 10 seconds. The split is by
uploader: one uploader in five sets the thresholds and another one in five is kept back for measuring
(an uploader keeps its split across fetches), so a voice or an instrument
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


ARCHIVE = "https://archive.org"
ARCHIVE_WORDS = ("talking drum", "talking-drum", "dundun", "dùndún", "gangan", "kalangu", "tama drum")
AUDIO = (".mp3", ".ogg", ".flac", ".wav")


def archive_licence(url):
    """CC0, public domain and CC BY may train; CC BY-SA is measured only; anything else is skipped."""
    u = (url or "").lower()
    if "publicdomain" in u:
        return "CC0", True
    if "/licenses/by/" in u:
        return "CC-BY", True
    if "/licenses/by-sa/" in u:
        return "CC-BY-SA", False
    return None, False


def archive_talking_drums(out, limit, have):
    """Talking drum recordings from the Internet Archive whose item title or description names the drum.

    Commons has very few. An item may be a whole band with the drum in it, so these clips say only that a
    talking drum plays; every other instrument is unknown (solo_mix.solo_labels)."""
    import urllib.parse
    import urllib.request

    def get_json(url):
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "EtiEar/0.1 (open-licence audio research)"}), timeout=60) as r:
            return json.load(r)

    q = " OR ".join(f'"{w}"' for w in ARCHIVE_WORDS[:4])
    params = urllib.parse.urlencode({"q": f"({q}) AND mediatype:audio", "fl[]": ["identifier", "licenseurl", "title", "creator"], "rows": 200, "output": "json"}, doseq=True)
    try:
        docs = get_json(f"{ARCHIVE}/advancedsearch.php?{params}")["response"]["docs"]
    except Exception as e:  # noqa: BLE001  the archive being down is not fatal; Commons still counts
        print(f"archive search failed: {e}", flush=True)
        return []
    found = []
    for d in docs:
        if len(found) >= limit:
            break
        licence, train_ok = archive_licence(d.get("licenseurl"))
        if licence is None:
            continue
        try:
            meta = get_json(f"{ARCHIVE}/metadata/{d['identifier']}")
        except Exception:  # noqa: BLE001
            continue
        text = (str(meta.get("metadata", {}).get("title", "")) + " " + str(meta.get("metadata", {}).get("description", ""))).lower()
        if not any(w in text for w in ARCHIVE_WORDS):
            continue
        files = [f for f in meta.get("files", []) if f.get("name", "").lower().endswith(AUDIO) and int(f.get("size") or 0) < 40_000_000]
        # Prefer the uploaded originals; take at most three files from one item so one album cannot teach the drum.
        files = sorted(files, key=lambda f: f.get("source") != "original")[:3]
        for f in files:
            rid = f"{d['identifier']}/{f['name']}"
            if ("archive", rid) in have:
                continue
            path = os.path.join(out, "_archive", d["identifier"], os.path.basename(f["name"]))
            os.makedirs(os.path.dirname(path), exist_ok=True)
            try:
                url = f"{ARCHIVE}/download/{urllib.parse.quote(d['identifier'])}/{urllib.parse.quote(f['name'])}"
                with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "EtiEar/0.1"}), timeout=120) as r, open(path, "wb") as w:
                    w.write(r.read())
            except Exception as e:  # noqa: BLE001
                print(f"  archive skip {rid}: {e}", flush=True)
                continue
            found.append({"source": "archive", "id": rid, "label": "Talking_drum", "file": os.path.relpath(path, out), "tags": [],
                          "licence": licence, "licence_url": d.get("licenseurl"), "uploader": str(d.get("creator") or d["identifier"]),
                          "title": str(d.get("title")), "page": f"{ARCHIVE}/details/{d['identifier']}", "train_ok": train_ok})
    print(f"talking drum from the Internet Archive: {len(found)} files", flush=True)
    return found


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
    for r in archive_talking_drums(args.out, args.commons, have):
        record.append(r)
    # An uploader keeps the split it was first given, so a later, larger fetch never moves a recording an
    # earlier run trained on into the clips that measure it. New uploaders are placed by a stable hash.
    import hashlib

    given = {r["uploader"]: r["split"] for r in record if r.get("split") in ("train", "valid", "test") and r["train_ok"]}
    for r in record:
        if not r["train_ok"]:
            r["split"] = "test"
            continue
        if r["uploader"] not in given:
            h = int(hashlib.sha1(r["uploader"].encode("utf-8")).hexdigest(), 16) % 5
            given[r["uploader"]] = "test" if h == 4 else "valid" if h == 2 else "train"
        r["split"] = given[r["uploader"]]
    json.dump(record, open(record_path, "w"), indent=1)
    counts = {}
    for r in record:
        counts.setdefault(r["label"], [0, 0, 0])[["train", "valid", "test"].index(r["split"])] += 1
    print("solos per label (train, valid, test):", json.dumps(counts, sort_keys=True), flush=True)


if __name__ == "__main__":
    main()
