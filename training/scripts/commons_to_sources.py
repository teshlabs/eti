"""Adds clips fetched by fetch_commons.py to a sources.json that balance-eval reads.

Commons files come as Ogg, FLAC or MP3; balance-eval reads WAV only, so each is decoded with ffmpeg to
32 kHz mono WAV beside the original. The record keeps the licence as fetch_commons read it from the
file page, the artist as the uploader, and the page as the url. CC BY-SA files are marked eval-only by
fetch_commons and are used only for measuring, never for anything that ships.

    python training/scripts/commons_to_sources.py COMMONS_DIR SOURCES_DIR [--min-seconds 16]
"""

import argparse
import json
import os
import subprocess
import sys
import wave


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("commons")
    ap.add_argument("sources")
    ap.add_argument("--min-seconds", type=float, default=16)
    args = ap.parse_args(argv)
    records = json.load(open(os.path.join(args.commons, "commons.json")))
    path = os.path.join(args.sources, "sources.json")
    sources = json.load(open(path)) if os.path.exists(path) else []
    have = {s["file"] for s in sources}
    added = 0
    for r in records:
        rel = os.path.join("commons", os.path.splitext(r["file"])[0] + ".wav")
        if rel in have:
            continue
        out = os.path.join(args.sources, rel)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        src = os.path.join(args.commons, r["file"])
        if not os.path.exists(out):
            done = subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", src, "-ac", "1", "-ar", "32000", out])
            if done.returncode != 0:
                print(f"could not decode {r['title']}", file=sys.stderr)
                continue
        with wave.open(out) as w:
            seconds = w.getnframes() / w.getframerate()
        if seconds < args.min_seconds:
            os.remove(out)
            continue
        sources.append({
            "entry": r["entry"],
            "file": rel,
            "licence": r["licence"],
            "licence_url": r.get("licence_url", ""),
            "uploader": r.get("artist", "") or "unknown",
            "title": r["title"],
            "url": r.get("page", r["url"]),
            "source": "Wikimedia Commons",
            "use": r.get("use", "eval-only"),
        })
        added += 1
    json.dump(sources, open(path, "w"), indent=1, ensure_ascii=False)
    print(f"{added} Commons clips of at least {args.min_seconds:g} s added", file=sys.stderr)


if __name__ == "__main__":
    main()
