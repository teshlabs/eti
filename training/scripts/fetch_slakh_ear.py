"""Slakh2100 (CC BY 4.0) songs for the ear: real arrangements with every instrument labelled, so the ear can learn
and be measured on what is NOT playing, and on whole sections (strings, brass, winds, the orchestra).

    python training/scripts/fetch_slakh_ear.py OUT_DIR [--train 700] [--validation 120] [--test 150] [--seconds 20]

Slakh2100 (Manilow et al., 2019) renders 2,100 Lakh MIDI songs with professional sample libraries, each
instrument on its own track, with train, validation and test songs kept apart. Zenodo lists it as CC BY 4.0;
the script checks that before keeping anything. The 104 GB archive is read as a stream. For each kept song,
the middle seconds of every rendered track are read at 32 kHz (the ear's rate), and tracks with the same
labels are summed, so a song is a handful of FLAC files with what each one is. Slakh's own levels between
tracks are kept; the whole song is scaled once.

Labels come from each track's General MIDI program. A track can say an instrument is playing ("on"), or make
it impossible to say ("unknown"): a string ensemble patch is surely strings and an orchestra, but whether a
violin is in it cannot be told, so violin is unknown wherever one plays. Choir patches are sampled "aahs",
not singing words, so voice is unknown for them. Slakh has no talking drum.
"""

import argparse
import io
import json
import os
import tarfile
import urllib.request

import numpy as np

RECORD = "4599666"
URL = "https://zenodo.org/records/4599666/files/slakh2100_flac_redux.tar.gz?download=1"
RATE = 32000

STRINGS = {"strings", "orchestra"}
BRASS = {"brass", "orchestra"}
WINDS = {"winds", "orchestra"}


def tags(program, is_drum):
    """(on, unknown) label sets for one track, from its General MIDI program (0 to 127)."""
    if is_drum:
        # Slakh's kits hold cymbals in most songs but not all, and the stem does not say.
        return {"drums"}, {"cymbals"}
    p = int(program)
    if p <= 5:
        return {"piano"}, set()
    if p <= 7:  # harpsichord, clavinet: keyboards a listener may or may not call piano
        return set(), {"piano"}
    if p in (9, 11, 12, 13):
        return {"mallet_percussion"}, set()
    if p <= 15:  # celesta, music box, tubular bells, dulcimer
        return set(), {"mallet_percussion", "piano"}
    if p <= 20:
        return {"organ"}, set()
    if p in (21, 23):
        return {"accordion"}, set()
    if p == 22:  # harmonica
        return set(), {"accordion"}
    if p <= 31:
        return {"guitar"}, set()
    if p <= 39:
        return {"bass"}, set()
    if p in (40, 41):  # violin, viola
        return {"violin"} | STRINGS, set()
    if p == 42:
        return {"cello"} | STRINGS, set()
    if p == 43:  # contrabass
        return STRINGS, {"bass", "cello"}
    if p in (44, 45):  # tremolo and pizzicato strings: some bowed instrument, which one unknown
        return STRINGS, {"violin", "cello"}
    if p == 46:  # harp
        return set(), {"strings", "orchestra", "guitar"}
    if p == 47:  # timpani
        return set(), {"drums", "orchestra"}
    if p <= 49:  # string ensembles
        return STRINGS, {"violin", "cello"}
    if p <= 51:  # synth strings
        return {"synthesizer"}, {"strings", "orchestra", "violin", "cello"}
    if p <= 54:  # choir aahs, voice oohs, synth voice
        return set(), {"voice", "synthesizer"}
    if p == 55:  # orchestra hit
        return set(), {"orchestra", "strings", "brass", "synthesizer"}
    if p in (56, 59):
        return {"trumpet"} | BRASS, set()
    if p == 57:
        return {"trombone"} | BRASS, set()
    if p in (58, 60):  # tuba, French horn
        return BRASS, set()
    if p == 61:  # brass section
        return BRASS, {"trumpet", "trombone"}
    if p <= 63:  # synth brass
        return {"synthesizer"}, {"brass", "orchestra", "trumpet", "trombone"}
    if p <= 67:
        return {"saxophone"} | WINDS, set()
    if p <= 70:  # oboe, English horn, bassoon
        return WINDS, set()
    if p == 71:
        return {"clarinet"} | WINDS, set()
    if p <= 73:  # piccolo, flute
        return {"flute"} | WINDS, set()
    if p <= 79:  # recorder, pan flute, bottle, shakuhachi, whistle, ocarina
        return WINDS, {"flute"}
    if p <= 103:  # synth leads, pads and effects
        return {"synthesizer"}, set()
    if p == 105:
        return {"banjo"}, set()
    if p == 110:  # fiddle
        return {"violin"} | STRINGS, set()
    if p <= 111:  # sitar, shamisen, koto, kalimba, bagpipe, shanai
        return set(), {"guitar", "winds", "orchestra", "mallet_percussion"}
    if p == 114:  # steel drums
        return {"mallet_percussion"}, set()
    if p <= 119:
        return set(), {"drums", "cymbals"}
    return set(), set()


class RangedStream(io.RawIOBase):
    """Reads one large file as a stream, fetching it in chunks over several connections at once.

    Zenodo served the Slakh archive at about 3 MB/s on one connection to a GitHub runner (24 Dec 2026), so
    the 104 GB took longer than a job may run. It answers byte ranges, so chunks are fetched side by side and
    handed on in order; at most `workers` chunks wait in memory."""

    def __init__(self, url, size, chunk=64 << 20, workers=8):
        from concurrent.futures import ThreadPoolExecutor

        self.url, self.size, self.chunk = url, size, chunk
        self.pool = ThreadPoolExecutor(workers)
        self.next_start = 0
        self.pending = []
        self.buf = b""
        self.pos = 0
        self.read_bytes = 0
        for _ in range(workers):
            self._queue()

    def _fetch(self, start, end):
        for attempt in range(6):
            try:
                req = urllib.request.Request(self.url, headers={"User-Agent": "eti-training", "Range": f"bytes={start}-{end}"})
                with urllib.request.urlopen(req, timeout=300) as r:
                    data = r.read()
                if len(data) == end - start + 1:
                    return data
            except Exception as e:  # noqa: BLE001  a dropped connection is tried again
                print(f"  range {start} try {attempt + 1}: {e}", flush=True)
        raise IOError(f"range {start}-{end} could not be read")

    def _queue(self):
        if self.next_start >= self.size:
            return
        end = min(self.size, self.next_start + self.chunk) - 1
        self.pending.append(self.pool.submit(self._fetch, self.next_start, end))
        self.next_start = end + 1

    def readable(self):
        return True

    def readinto(self, b):
        while self.pos >= len(self.buf):
            if not self.pending:
                return 0
            self.buf, self.pos = self.pending.pop(0).result(), 0
            self.read_bytes += len(self.buf)
            self._queue()
        n = min(len(b), len(self.buf) - self.pos)
        b[:n] = self.buf[self.pos : self.pos + n]
        self.pos += n
        return n


def archive_size(url):
    req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "eti-training"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return int(r.headers["Content-Length"])


def licence_ok():
    req = urllib.request.Request(f"https://zenodo.org/api/records/{RECORD}", headers={"User-Agent": "eti-training"})
    meta = json.loads(urllib.request.urlopen(req, timeout=120).read())
    lic = (meta["metadata"].get("license") or {}).get("id", "").lower()
    return lic in ("cc-by-4.0", "cc-zero", "cc0-1.0"), lic


def finish(track, out, seconds):
    """Read a song's tracks, sum those with the same labels and save them with their labels."""
    import soundfile as sf
    import yaml
    from math import gcd

    from scipy.signal import resample_poly

    meta = yaml.safe_load(track["meta"]) if track.get("meta") else None
    if not meta or not track["stems"]:
        return None
    groups = {}
    files = {}
    for sid, info in (meta.get("stems") or {}).items():
        data = track["stems"].get(sid)
        if data is None or not info.get("audio_rendered", True):
            continue
        on, unknown = tags(info.get("program_num", 0), bool(info.get("is_drum")))
        if not on and not unknown:
            continue
        files[sid] = (sf.SoundFile(io.BytesIO(data)), on, unknown)
    if not files:
        return None
    # Only the middle of the song is kept, so only the middle is decoded and resampled: decoding and resampling
    # whole four-minute stems was most of the time spent on each song.
    total = min(f.frames for f, _, _ in files.values())
    sr0 = min(f.samplerate for f, _, _ in files.values())
    span = int((seconds + 1) * sr0)
    if total < span:
        return None
    first = total // 2 - span // 2
    for sid, (f, on, unknown) in files.items():
        f.seek(first)
        x = f.read(span, dtype="float32", always_2d=True)
        sr = f.samplerate
        g = gcd(int(sr), RATE)
        x = resample_poly(x.mean(1), RATE // g, int(sr) // g)
        key = (tuple(sorted(on)), tuple(sorted(unknown - on)))
        if key in groups:
            m = min(len(groups[key]), len(x))
            groups[key] = groups[key][:m] + x[:m]
        else:
            groups[key] = x
    if not groups:
        return None
    n = min(len(v) for v in groups.values())
    keep = int(seconds * RATE)
    if n < keep:
        return None
    # Half a second of margin each side keeps the resampler's edges out of the kept stretch.
    start = (n - keep) // 2
    groups = {k: v[start : start + keep] for k, v in groups.items()}
    # Silent tracks in this stretch say nothing; leave them out so they are not counted as playing.
    groups = {k: v for k, v in groups.items() if float(np.sqrt(np.mean(v**2))) > 1e-4}
    if not groups:
        return None
    peak = float(np.max(np.abs(sum(groups.values()))))
    scale = 0.9 / max(peak, 1e-9)
    folder = os.path.join(out, track["split"], track["name"])
    os.makedirs(folder, exist_ok=True)
    parts = []
    for i, ((on, unknown), v) in enumerate(groups.items()):
        name = f"{i}.flac"
        sf.write(os.path.join(folder, name), np.clip(v * scale, -1, 1).astype(np.float32), RATE, subtype="PCM_16")
        parts.append({"file": name, "on": list(on), "unknown": list(unknown)})
    json.dump({"rate": RATE, "seconds": seconds, "parts": parts}, open(os.path.join(folder, "song.json"), "w"))
    return folder


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--train", type=int, default=700)
    ap.add_argument("--validation", type=int, default=120)
    ap.add_argument("--test", type=int, default=150)
    ap.add_argument("--seconds", type=float, default=20.0)
    ap.add_argument("--minutes", type=float, default=0, help="stop and save what is kept after this long (0: no limit)")
    args = ap.parse_args()
    ok, lic = licence_ok()
    if not ok:
        raise SystemExit(f"Slakh2100 not used: Zenodo lists licence {lic!r}")
    want = {"train": args.train, "validation": args.validation, "test": args.test}
    kept = {k: 0 for k in want}
    import time

    size = archive_size(URL)
    raw = RangedStream(URL, size)
    stream = io.BufferedReader(raw, 1 << 20)
    start, seen = time.time(), 0
    track = None
    with tarfile.open(fileobj=stream, mode="r|gz") as tar:
        for m in tar:
            parts = m.name.split("/")
            if len(parts) < 4 or parts[1] not in want:
                continue
            split, name = parts[1], parts[2]
            if track is None or (track["split"], track["name"]) != (split, name):
                if track is not None and not track.get("skip"):
                    seen += 1
                    if finish(track, args.out, args.seconds):
                        kept[track["split"]] += 1
                    elif seen <= 5:
                        print(f"  {track['split']}/{track['name']} not kept: meta {track['meta'] is not None}, stems {len(track['stems'])}", flush=True)
                    if seen % 10 == 0:
                        mb = raw.read_bytes / 1e6
                        print(f"songs seen {seen}, kept {kept}, {mb:.0f} MB read at {mb / max(1, time.time() - start):.1f} MB/s", flush=True)
                if all(kept[k] >= want[k] for k in want):
                    break
                if args.minutes and time.time() - start > args.minutes * 60:
                    # A job that runs out of time uploads nothing, so stop in time and keep what is here.
                    print(f"time limit reached after {seen} songs", flush=True)
                    track = None
                    break
                track = {"split": split, "name": name, "meta": None, "stems": {}, "skip": kept[split] >= want[split]}
            if track["skip"] or not m.isfile():
                continue
            if parts[-1] == "metadata.yaml":
                track["meta"] = tar.extractfile(m).read()
            elif len(parts) >= 5 and parts[3] == "stems" and parts[-1].endswith(".flac"):
                track["stems"][parts[-1][:-5]] = tar.extractfile(m).read()
        if track is not None and not track.get("skip") and finish(track, args.out, args.seconds):
            kept[track["split"]] += 1
    json.dump({"source": "Slakh2100 (Manilow et al., 2019), https://zenodo.org/records/4599666", "licence": "CC-BY-4.0", "kept": kept},
              open(os.path.join(args.out, "slakh.json"), "w"), indent=1)
    print("kept", kept, flush=True)


if __name__ == "__main__":
    main()
