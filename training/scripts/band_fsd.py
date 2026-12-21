"""Solo recordings for the band head: what each instrument sounds like alone, and what it is not.

    python training/scripts/band_fsd.py embed DATA_DIR SHARD SHARDS --exclude IDS.json [--rirs DIR] [--per-label N]

Why: the band head trained on OpenMIC songs alone named a piano at 0.99 on a solo flute, a solo cello and
a solo acoustic guitar (FSD50K clips whose uploaders say exactly that, 21 Dec 2026). In band songs a piano
nearly always plays, so the head learned "a band is playing" more than "a piano is playing". Thousands of
real solo recordings, each labelled with what it is and, as importantly, what it is not, teach the
difference; they also give bass, organ, flute and clarinet the positive examples OpenMIC is thin on.

Source: FSD50K (Freesound clips on the AudioSet ontology, mirrored on Hugging Face), CC0 and CC BY clips
only, with each clip's licence and uploader recorded in fsd-sources.json. Clips the in-app measures use
(--exclude, entry/fname.wav as in sources.json) and every clip from their uploaders are left out, so the
measures stay unseen. A clip is used for a label only when FSD50K names no other instrument or voice in it
(as fetch_sources.py chooses its solo clips). Each clip is heard twice: as recorded, and through one
measured church room. The first 10 seconds are used.

Labels over music_head.OUTPUTS: the instrument named is on, with its family; every other band entry is
off; an entry the label cannot settle is unknown (a "brass" clip may or may not be a trumpet). Tags settle
the woodwind, brass and string clips where the uploader names the instrument (flute, clarinet, sax,
trumpet, trombone, violin, cello).

Writes DATA_DIR/shards/SHARD/fsd.npz and fsd-sources-SHARD.json.
"""

import argparse
import csv
import io
import json
import os
import sys
import time
import urllib.request
import wave

import numpy as np
from scipy.signal import resample_poly

HERE = os.path.dirname(__file__)
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
import music_head as mh  # noqa: E402
import realmix_eval as rm  # noqa: E402

BASE = "https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main"
OK_LICENCE = {"zero": "CC0", "by": "CC-BY"}
SECONDS = 10
CHURCH_SEED = 7_000_000

# Labels that name an instrument or a voice: a clip with two of these is not one sound alone.
SOUNDING = {
    "Singing", "Male_singing", "Female_singing", "Choir", "Speech", "Male_speech_and_man_speaking", "Female_speech_and_woman_speaking",
    "Child_speech_and_kid_speaking", "Conversation", "Chatter", "Crowd", "Cheering", "Applause", "Laughter", "Clapping",
    "Piano", "Organ", "Keyboard_(musical)", "Acoustic_guitar", "Electric_guitar", "Guitar", "Bass_guitar", "Plucked_string_instrument",
    "Drum_kit", "Drum", "Snare_drum", "Bass_drum", "Hi-hat", "Cymbal", "Crash_cymbal", "Tambourine", "Cowbell", "Gong", "Tabla",
    "Rattle_(instrument)", "Marimba_and_xylophone", "Glockenspiel", "Mallet_percussion", "Harp", "Harmonica", "Accordion",
    "Trumpet", "Brass_instrument", "Bowed_string_instrument", "Wind_instrument_and_woodwind_instrument", "Bell", "Chime",
}
# Labels that are the same sound said another way (AudioSet parents and children).
SAME = {
    "Piano": {"Keyboard_(musical)"}, "Organ": {"Keyboard_(musical)"}, "Keyboard_(musical)": set(),
    "Acoustic_guitar": {"Guitar", "Plucked_string_instrument"}, "Electric_guitar": {"Guitar", "Plucked_string_instrument"},
    "Bass_guitar": {"Guitar", "Plucked_string_instrument"}, "Guitar": {"Plucked_string_instrument"},
    "Drum_kit": {"Drum", "Snare_drum", "Bass_drum", "Hi-hat", "Cymbal", "Crash_cymbal"},
    "Cymbal": {"Crash_cymbal", "Hi-hat"}, "Hi-hat": {"Cymbal", "Drum_kit"}, "Snare_drum": {"Drum", "Drum_kit"}, "Bass_drum": {"Drum", "Drum_kit"},
    "Trumpet": {"Brass_instrument"}, "Brass_instrument": set(), "Bowed_string_instrument": set(),
    "Wind_instrument_and_woodwind_instrument": set(), "Singing": {"Male_singing", "Female_singing", "Choir"},
    "Speech": {"Male_speech_and_man_speaking", "Female_speech_and_woman_speaking", "Child_speech_and_kid_speaking", "Conversation"},
    "Crowd": {"Chatter", "Cheering", "Applause", "Laughter", "Clapping"}, "Clapping": {"Applause"}, "Applause": {"Clapping", "Cheering", "Crowd"},
    "Marimba_and_xylophone": {"Mallet_percussion"}, "Glockenspiel": {"Mallet_percussion"}, "Accordion": set(), "Harmonica": set(),
    "Harp": {"Plucked_string_instrument"}, "Tabla": {"Drum"}, "Tambourine": set(), "Rattle_(instrument)": set(), "Gong": set(), "Bell": {"Chime"},
}
# The labels a clip is chosen for, in the order they are filled.
PRIMARY = list(SAME)

BAND = set(mh.NODES)


def labels_for(label, tags):
    """(on, unknown) node sets for a solo clip chosen for `label`; every other node is off."""
    t = {x.lower() for x in tags}
    has = lambda *words: any(any(w in x for w in words) for x in t)  # noqa: E731
    on, unknown = set(), set()
    if label == "Piano":
        on = {"acoustic-piano", "keys"}
    elif label == "Organ":
        on = {"organ", "keys"}
    elif label == "Keyboard_(musical)":
        on, unknown = {"keys"}, {"acoustic-piano", "organ", "openmic:synthesizer"}
    elif label in ("Acoustic_guitar", "Electric_guitar"):
        on = {"guitars"}
    elif label == "Guitar":
        on, unknown = {"guitars"}, {"openmic:banjo", "openmic:mandolin", "openmic:ukulele", "bass"}
    elif label == "Bass_guitar":
        on = {"bass"}
    elif label == "Trumpet":
        on = {"trumpet", "horns"}
    elif label == "Brass_instrument":
        on = {"horns"}
        if has("trumpet", "cornet", "flugel"):
            on.add("trumpet")
        elif has("trombone"):
            on.add("trombone")
        else:
            unknown = {"trumpet", "trombone"}
    elif label == "Wind_instrument_and_woodwind_instrument":
        if has("sax"):
            on = {"saxophone", "horns"}
        elif has("flute", "piccolo"):
            on = {"flute", "woodwind"}
        elif has("clarinet"):
            on = {"clarinet", "woodwind"}
        else:
            # AudioSet's woodwind holds the saxophone too, which Etí files under horns.
            unknown = {"woodwind", "flute", "clarinet", "saxophone", "horns"}
    elif label == "Bowed_string_instrument":
        on = {"strings"}
        if has("violin", "fiddle"):
            on.add("violin")
        elif has("cello"):
            on.add("cello")
        else:
            unknown = {"violin", "cello"}
    elif label in ("Drum_kit", "Drum", "Snare_drum", "Bass_drum"):
        on, unknown = {"drums"}, {"cymbals"}
    elif label in ("Cymbal", "Hi-hat"):
        on = {"cymbals", "drums"}
    elif label == "Singing":
        on = {"voices"}
    elif label == "Accordion":
        on = {"accordion"}
    elif label in ("Marimba_and_xylophone", "Glockenspiel"):
        on = {"openmic:mallet_percussion"}
    elif label == "Harp":
        unknown = {"openmic:banjo", "openmic:mandolin", "openmic:ukulele"}
    # Speech, crowds, clapping, hand percussion, gongs, bells, harmonica: every band entry is off. That is
    # the point: a sermon or a clapping congregation must not be heard as a piano or a drum kit.
    return on, unknown


def get(url, retries=4):
    for k in range(retries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "eti-bench-fetch"}), timeout=60) as r:
                return r.read()
        except Exception:  # noqa: BLE001  the network is the unreliable part; retry then give up on this clip
            if k == retries - 1:
                raise
            time.sleep(1.5 * (k + 1))
    raise RuntimeError("unreachable")


def licence_of(url):
    parts = url.rstrip("/").split("/")
    for i, p in enumerate(parts):
        if p in ("licenses", "publicdomain"):
            return parts[i + 1] if p == "licenses" else "zero"
    return "?"


def candidates(work, exclude, per_label):
    """Every chosen clip, in a fixed order, as (split, fname, label, meta)."""
    meta, rows = {}, []
    os.makedirs(work, exist_ok=True)
    for split in ("eval", "dev"):
        info_path, csv_path = os.path.join(work, f"{split}_info.json"), os.path.join(work, f"{split}.csv")
        if not os.path.exists(info_path):
            open(info_path, "wb").write(get(f"{BASE}/metadata/{split}_clips_info_FSD50K.json"))
            open(csv_path, "wb").write(get(f"{BASE}/labels/{split}.csv"))
        meta.update(json.load(open(info_path)))
        rows += [(split, r["fname"], set(r["labels"].split(","))) for r in csv.DictReader(open(csv_path))]
    held = {f.split("/")[-1].rsplit(".", 1)[0] for f in exclude}
    held_uploaders = {meta[f]["uploader"] for f in held if f in meta}
    out, used = [], set()
    for label in PRIMARY:
        same = SAME[label] | {label}
        picked, by_uploader = 0, {}
        for split, fname, labels in rows:
            if picked >= per_label:
                break
            if label not in labels or fname in held or fname in used:
                continue
            if (labels & SOUNDING) - same:
                continue
            m = meta.get(fname)
            if not m or m["uploader"] in held_uploaders or not OK_LICENCE.get(licence_of(m["license"])):
                continue
            # No more than ten clips from one uploader per label, so one person's batch cannot teach the label.
            if by_uploader.get(m["uploader"], 0) >= 10:
                continue
            by_uploader[m["uploader"]] = by_uploader.get(m["uploader"], 0) + 1
            used.add(fname)
            out.append((split, fname, label, m))
            picked += 1
        print(f"{label}: {picked} clips", flush=True)
    return out


def read16(data):
    with wave.open(io.BytesIO(data), "rb") as w:
        rate, ch, width, n = w.getframerate(), w.getnchannels(), w.getsampwidth(), w.getnframes()
        raw = w.readframes(min(n, rate * SECONDS))
    if width != 2:
        raise ValueError(f"sample width {width}")
    x = np.frombuffer(raw, np.int16).astype(np.float32) / 32768
    if ch > 1:
        x = x.reshape(-1, ch).mean(1)
    g = np.gcd(16000, rate)
    return resample_poly(x, 16000 // g, rate // g).astype(np.float32)


def embed(args):
    exclude = json.load(open(args.exclude)) if args.exclude else []
    chosen = candidates(os.path.join(args.data, "_fsd_meta"), exclude, args.per_label)
    mine = [c for i, c in enumerate(chosen) if i % args.shards == args.shard]
    yam = rm.yamnet_session()
    mn10 = rm.efficientat_session("mn10")
    rirs = mh.load_rirs(args.rirs) if args.rirs and os.path.isdir(args.rirs) else None
    keep = {k: [] for k in ("yamnet", "mn10", "y", "known", "clip", "kind")}
    names, tracks, record = [], [], []
    for n, (split, fname, label, m) in enumerate(mine):
        try:
            x16 = read16(get(f"{BASE}/clips/{split}/{fname}.wav"))
        except Exception as e:  # noqa: BLE001
            print(f"skip {fname}: {e}", flush=True)
            continue
        if len(x16) < 16000:
            continue
        on, unknown = labels_for(label, m.get("tags") or [])
        y = np.array([1.0 if o in on else 0.0 for o in mh.OUTPUTS], np.float32)
        known = np.array([0.0 if o in unknown else 1.0 for o in mh.OUTPUTS], np.float32)
        for kind in (0, 1):
            a = mh.heard_in_church(x16, CHURCH_SEED + int(fname), rirs) if kind else x16
            a = a / max(1e-6, float(np.max(np.abs(a)))) * 0.5
            _, em = rm.ear_outputs(yam, a)
            if em is None:
                continue
            clip = len(names)
            keep["yamnet"].append(em.astype(np.float16))
            keep["mn10"].append(rm.efficientat_embeddings(mn10, a, len(em)).astype(np.float16))
            keep["y"].append(np.repeat(y[None], len(em), 0))
            keep["known"].append(np.repeat(known[None], len(em), 0))
            keep["clip"].append(np.full(len(em), clip, np.int32))
            keep["kind"].append(np.full(len(em), kind, np.int8))
            names.append(fname)
            tracks.append(int(fname))
        record.append({"fname": fname, "label": label, "licence": OK_LICENCE[licence_of(m["license"])], "licence_url": m["license"],
                       "uploader": m["uploader"], "title": m.get("title"), "origin": "FSD50K via Hugging Face Fhrozen/FSD50k"})
        if n % 100 == 0:
            print(f"  {n} of {len(mine)}", flush=True)
    out = os.path.join(args.data, "shards", str(args.shard))
    os.makedirs(out, exist_ok=True)
    z = {k: np.concatenate(v) for k, v in keep.items()}
    np.savez(os.path.join(out, "fsd.npz"), name=np.array(names), track=np.array(tracks), **z)
    json.dump(record, open(os.path.join(out, f"fsd-sources-{args.shard}.json"), "w"), indent=1)
    print(f"{len(record)} clips, {len(names)} heard versions", flush=True)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("command", choices=["embed"])
    ap.add_argument("data")
    ap.add_argument("shard", type=int)
    ap.add_argument("shards", type=int)
    ap.add_argument("--exclude", default="")
    ap.add_argument("--rirs", default="")
    ap.add_argument("--per-label", type=int, default=400)
    embed(ap.parse_args(argv))


if __name__ == "__main__":
    main()
