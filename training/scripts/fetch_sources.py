"""Fetches openly licensed instrument recordings for Etí Church Bench and records where each came from.

Source: FSD50K (Freesound clips on the AudioSet ontology), mirrored on Hugging Face. The dataset as a
whole is CC BY 4.0 but every clip keeps its own licence, so this reads the licence per clip and keeps
only CC0 and CC BY clips. CC BY-NC and Sampling+ clips are skipped.

A clip is used for an entry only when its labels name that entry and none of the labels that would make
it ambiguous (a clip labelled both Piano and Singing is not an isolated piano). Nothing is committed:
audio goes to the folder given on the command line, and `sources.json` beside it records the file, the
URL, the licence exactly as the clip states it, the uploader and the date, which is the record
docs/data-sources.md asks for.

    python training/scripts/fetch_sources.py OUT_DIR [--per-entry 24]
"""

import argparse
import csv
import datetime
import json
import os
import sys
import time
import urllib.request
import wave

BASE = "https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main"

# entry id (packages/ml/src/instruments.ts) -> FSD50K label that names it.
ENTRY_LABEL = {
    "lead-vocal": "Singing",
    "speech": "Speech",
    "acoustic-piano": "Piano",
    "organ": "Organ",
    "acoustic-guitar": "Acoustic_guitar",
    "electric-guitar": "Electric_guitar",
    "electric-bass": "Bass_guitar",
    "kit": "Drum_kit",
    "hi-hat": "Hi-hat",
    "snare": "Snare_drum",
    "kick": "Bass_drum",
    "cymbals": "Cymbal",
    "tambourine": "Tambourine",
    "agogo-cowbell": "Cowbell",
    "gong": "Gong",
    "shaker": "Rattle_(instrument)",
    "trumpet": "Trumpet",
    "harmonica": "Harmonica",
    "accordion": "Accordion",
    "clapping": "Clapping",
    "crowd": "Crowd",
    "horns": "Brass_instrument",
    "strings": "Bowed_string_instrument",
    "woodwind": "Wind_instrument_and_woodwind_instrument",
    "keys": "Keyboard_(musical)",
    "hand-drum": "Tabla",
}

# Labels that make a clip ambiguous for an entry: another thing that is audibly in it.
SOUNDS_LIKE_OTHER = {
    "Singing", "Speech", "Piano", "Organ", "Acoustic_guitar", "Electric_guitar", "Bass_guitar", "Drum_kit", "Hi-hat",
    "Snare_drum", "Bass_drum", "Cymbal", "Tambourine", "Cowbell", "Gong", "Trumpet", "Harmonica", "Accordion",
    "Clapping", "Crowd", "Brass_instrument", "Bowed_string_instrument", "Wind_instrument_and_woodwind_instrument",
    "Keyboard_(musical)", "Tabla", "Male_singing", "Female_singing", "Male_speech_and_man_speaking",
    "Female_speech_and_woman_speaking", "Conversation", "Chatter", "Cheering", "Laughter", "Applause",
}
# Labels that are the same thing said another way, so they never count against a clip.
SAME_THING = {
    "Singing": {"Male_singing", "Female_singing", "Human_voice"},
    "Speech": {"Male_speech_and_man_speaking", "Female_speech_and_woman_speaking", "Human_voice", "Child_speech_and_kid_speaking"},
    "Cymbal": {"Crash_cymbal", "Hi-hat"},
    "Drum_kit": {"Hi-hat", "Snare_drum", "Bass_drum", "Cymbal", "Crash_cymbal", "Drum"},
    "Crowd": {"Cheering", "Chatter", "Human_voice", "Applause", "Clapping"},
    "Clapping": {"Applause", "Hands"},
    "Piano": {"Keyboard_(musical)"},
    "Organ": {"Keyboard_(musical)"},
    "Keyboard_(musical)": {"Piano", "Organ"},
    "Trumpet": {"Brass_instrument"},
    "Hi-hat": {"Drum_kit", "Cymbal", "Crash_cymbal", "Drum"},
    "Snare_drum": {"Drum_kit", "Drum"},
    "Bass_drum": {"Drum_kit", "Drum"},
    "Acoustic_guitar": set(),
}
OK_LICENCE = {"zero": "CC0", "by": "CC-BY"}
MAX_BYTES = 2_500_000


def licence_of(url):
    parts = url.rstrip("/").split("/")
    for i, p in enumerate(parts):
        if p in ("licenses", "publicdomain"):
            return parts[i + 1] if p == "licenses" else "zero"
    return "?"


def get(url, retries=4):
    for k in range(retries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "eti-bench-fetch"}), timeout=60) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001  the network is the unreliable part; retry then give up on this clip
            if k == retries - 1:
                raise
            time.sleep(1.5 * (k + 1))
    raise RuntimeError("unreachable")


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--per-entry", type=int, default=24)
    # The balance measurement needs a stretch to teach from and a longer one to play, so it asks for
    # long clips of a few entries only; the bench keeps the defaults.
    ap.add_argument("--entries", default="", help="comma-separated entry ids; all when empty")
    ap.add_argument("--min-seconds", type=float, default=1.5)
    ap.add_argument("--max-bytes", type=int, default=MAX_BYTES)
    args = ap.parse_args(argv)
    only = {e for e in args.entries.split(",") if e}
    os.makedirs(args.out, exist_ok=True)
    work = os.path.join(args.out, "_meta")
    os.makedirs(work, exist_ok=True)
    meta = {}
    rows = []
    for split in ("eval", "dev"):
        info_path = os.path.join(work, f"{split}_info.json")
        csv_path = os.path.join(work, f"{split}.csv")
        if not os.path.exists(info_path):
            open(info_path, "wb").write(get(f"{BASE}/metadata/{split}_clips_info_FSD50K.json"))
            open(csv_path, "wb").write(get(f"{BASE}/labels/{split}.csv"))
        meta.update({k: v for k, v in json.load(open(info_path)).items()})
        for r in csv.DictReader(open(csv_path)):
            rows.append((split, r["fname"], set(r["labels"].split(","))))

    chosen = {}
    for entry, label in ENTRY_LABEL.items():
        if only and entry not in only:
            continue
        same = SAME_THING.get(label, set()) | {label}
        cands = []
        for split, fname, labels in rows:
            if label not in labels:
                continue
            if (labels & SOUNDS_LIKE_OTHER) - same:
                continue
            m = meta.get(fname)
            lic = OK_LICENCE.get(licence_of(m["license"])) if m else None
            if lic:
                cands.append((split, fname, lic, m))
        # Evenly spread through the list so one uploader's batch does not fill the entry.
        step = max(1, len(cands) // (args.per_entry * (3 if args.min_seconds <= 1.5 else 10)))
        chosen[entry] = cands[::step]
        print(f"{entry}: {len(cands)} candidates", file=sys.stderr)

    record = []
    today = datetime.date.today().isoformat()
    for entry, cands in chosen.items():
        kept, uploaders = 0, {}
        for split, fname, lic, m in cands:
            if kept >= args.per_entry:
                break
            # No more than three clips from one uploader per entry: splits are made by recording, but one
            # person's batch of near-identical takes would still leak across them.
            if uploaders.get(m["uploader"], 0) >= 3:
                continue
            dest = os.path.join(args.out, entry, f"{fname}.wav")
            url = f"{BASE}/clips/{split}/{fname}.wav"
            try:
                if not os.path.exists(dest):
                    data = get(url)
                    if len(data) > args.max_bytes:
                        continue
                    os.makedirs(os.path.dirname(dest), exist_ok=True)
                    open(dest, "wb").write(data)
                with wave.open(dest, "rb") as w:
                    seconds = w.getnframes() / w.getframerate()
                if seconds < args.min_seconds:
                    os.remove(dest)
                    continue
            except Exception as e:  # noqa: BLE001
                print(f"skip {url}: {e}", file=sys.stderr)
                continue
            uploaders[m["uploader"]] = uploaders.get(m["uploader"], 0) + 1
            kept += 1
            record.append({"entry": entry, "source_id": f"fsd50k-{fname}", "file": os.path.relpath(dest, args.out), "url": url,
                           "licence": lic, "licence_url": m["license"], "uploader": m["uploader"], "title": m["title"],
                           "fetched": today, "origin": "FSD50K via Hugging Face Fhrozen/FSD50k"})
        print(f"{entry}: {kept} clips", file=sys.stderr)
    json.dump(record, open(os.path.join(args.out, "sources.json"), "w"), indent=1)
    print(f"{len(record)} clips recorded in {args.out}/sources.json")


if __name__ == "__main__":
    main()
