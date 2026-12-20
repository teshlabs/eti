"""Pick driving and calm songs from FMA for the praise-or-worship measure (tools/replay moment-eval).

FMA (Free Music Archive, Defferrard et al. 2017) ships each track's own Creative Commons licence in
tracks.csv and, for some tracks, the Echo Nest audio features in echonest.csv. A song is "driving"
when its energy is at least 0.75 and its danceability at least 0.5, and "calm" when its energy is at
most 0.30. Songs that are mostly rap or speech (speechiness over 0.33) are left out, as are songs
with no singing (instrumentalness over 0.5), because praise and worship both carry a voice.

The songs are used for measuring only. Their licences, titles, artists and FMA pages are written to
sources.json beside the audio; the audio never enters the repository.

Usage: fma_select.py METADATA_DIR FMA_SMALL_ZIP OUT_DIR [--per-class N]
"""

import argparse
import csv
import json
import os
import subprocess
import sys
import tempfile
import zipfile


def read_multiheader(path, levels):
    """Rows of an FMA CSV keyed by track id, each a dict from the joined header names to strings."""
    with open(path, newline="", encoding="utf-8") as f:
        reader = csv.reader(f)
        heads = [next(reader) for _ in range(levels)]
        names = ["/".join(h[i] for h in heads if h[i]) for i in range(len(heads[0]))]
        rows = {}
        for row in reader:
            if not row or not row[0].strip().isdigit():
                continue
            rows[int(row[0])] = dict(zip(names, row))
        return rows


def find(row, suffix):
    for k, v in row.items():
        if k.endswith(suffix):
            return v
    return None


def as_float(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("metadata")
    ap.add_argument("small_zip")
    ap.add_argument("out")
    ap.add_argument("--per-class", type=int, default=120)
    args = ap.parse_args(argv)

    tracks = read_multiheader(os.path.join(args.metadata, "tracks.csv"), 2)
    echo = read_multiheader(os.path.join(args.metadata, "echonest.csv"), 3)
    with zipfile.ZipFile(args.small_zip) as z:
        in_zip = {int(os.path.basename(n)[:-4]): n for n in z.namelist() if n.endswith(".mp3")}

    picked = {"driving": [], "calm": []}
    for tid in sorted(set(echo) & set(in_zip)):
        e = echo[tid]
        energy = as_float(find(e, "audio_features/energy"))
        dance = as_float(find(e, "audio_features/danceability"))
        speech = as_float(find(e, "audio_features/speechiness"))
        instrumental = as_float(find(e, "audio_features/instrumentalness"))
        if None in (energy, dance, speech, instrumental) or speech > 0.33 or instrumental > 0.5:
            continue
        drive = "driving" if energy >= 0.75 and dance >= 0.5 else "calm" if energy <= 0.30 else None
        if drive and len(picked[drive]) < args.per_class:
            picked[drive].append((tid, energy, dance))
    print({k: len(v) for k, v in picked.items()}, "songs with Echo Nest features in fma_small:", len(set(echo) & set(in_zip)), flush=True)

    os.makedirs(args.out, exist_ok=True)
    labels, sources = {}, {}
    with zipfile.ZipFile(args.small_zip) as z, tempfile.TemporaryDirectory() as tmp:
        for drive, items in picked.items():
            for tid, energy, dance in items:
                name = f"{tid:06d}.wav"
                mp3 = os.path.join(tmp, "x.mp3")
                with open(mp3, "wb") as f:
                    f.write(z.read(in_zip[tid]))
                r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", mp3, "-ac", "1", "-ar", "48000", "-t", "30", os.path.join(args.out, name)])
                if r.returncode != 0:
                    print(f"  could not decode {tid}", flush=True)
                    continue
                t = tracks.get(tid, {})
                labels[name] = {"drive": drive, "energy": energy, "danceability": dance}
                sources[name] = {
                    "track_id": tid,
                    "title": find(t, "track/title"),
                    "artist": find(t, "artist/name"),
                    "license": find(t, "track/license"),
                    "genre": find(t, "track/genre_top"),
                    "source": "FMA (Free Music Archive), fma_small, https://github.com/mdeff/fma",
                }
    with open(os.path.join(args.out, "labels.json"), "w") as f:
        json.dump(labels, f, indent=1)
    with open(os.path.join(args.out, "sources.json"), "w") as f:
        json.dump(sources, f, indent=1)
    print(f"wrote {len(labels)} songs", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
