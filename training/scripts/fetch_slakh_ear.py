"""Slakh2100 (CC BY 4.0) songs for the ear: real arrangements with every instrument labelled, so the ear can learn
and be measured on what is NOT playing, and on whole sections (strings, brass, winds, the orchestra).

    python training/scripts/fetch_slakh_ear.py OUT_DIR [--train 700] [--validation 120] [--test 150] [--seconds 20]

Slakh2100 (Manilow et al., 2019) renders 2,100 Lakh MIDI songs with professional sample libraries, each
instrument on its own track, with train, validation and test songs kept apart. Zenodo lists it as CC BY 4.0;
the script checks that before keeping anything. The 104 GB archive is read as a stream; its files are not
grouped by song, so each chosen song's tracks are cut to their middle as they arrive and wait on disk. For each kept song,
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

    def __init__(self, url, size, chunk=64 << 20, workers=16):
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


def middle(data, seconds):
    """The middle `seconds` of one track's FLAC, plus half a second either side, at the ear's rate, and the
    track's length in its own frames. Only that stretch is decoded."""
    import soundfile as sf
    from math import gcd

    from scipy.signal import resample_poly

    f = sf.SoundFile(io.BytesIO(data))
    span = int((seconds + 1) * f.samplerate)
    if f.frames < span:
        return None, f.frames
    f.seek(f.frames // 2 - span // 2)
    x = f.read(span, dtype="float32", always_2d=True).mean(1)
    g = gcd(int(f.samplerate), RATE)
    return resample_poly(x, RATE // g, int(f.samplerate) // g).astype(np.float32), f.frames


def finish(name, split, meta_text, stems, out, seconds):
    """Sum a song's tracks with the same labels and save them with their labels. `stems` maps a track id to
    (its middle at RATE, its length in source frames)."""
    import soundfile as sf
    import yaml

    meta = yaml.safe_load(meta_text) if meta_text else None
    if not meta or not stems:
        return None
    groups = {}
    lengths = set()
    for sid, info in (meta.get("stems") or {}).items():
        if sid not in stems or not info.get("audio_rendered", True):
            continue
        on, unknown = tags(info.get("program_num", 0), bool(info.get("is_drum")))
        if not on and not unknown:
            continue
        path, frames = stems[sid]
        if path is None:
            continue
        x = np.load(path).astype(np.float32) / 32767
        lengths.add(frames)
        key = (tuple(sorted(on)), tuple(sorted(unknown - on)))
        groups[key] = x if key not in groups else groups[key][: min(len(groups[key]), len(x))] + x[: min(len(groups[key]), len(x))]
    # Each track's middle is cut from its own length, so the tracks line up only when they are equally long.
    if not groups or len(lengths) != 1:
        return None
    n = min(len(v) for v in groups.values())
    keep = int(seconds * RATE)
    if n < keep:
        return None
    start = (n - keep) // 2
    groups = {k: v[start : start + keep] for k, v in groups.items()}
    # Silent tracks in this stretch say nothing; leave them out so they are not counted as playing.
    groups = {k: v for k, v in groups.items() if float(np.sqrt(np.mean(v**2))) > 1e-4}
    if not groups:
        return None
    peak = float(np.max(np.abs(sum(groups.values()))))
    scale = 0.9 / max(peak, 1e-9)
    folder = os.path.join(out, split, name)
    os.makedirs(folder, exist_ok=True)
    parts = []
    for i, ((on, unknown), v) in enumerate(groups.items()):
        fname = f"{i}.flac"
        sf.write(os.path.join(folder, fname), np.clip(v * scale, -1, 1).astype(np.float32), RATE, subtype="PCM_16")
        parts.append({"file": fname, "on": list(on), "unknown": list(unknown)})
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
    ap.add_argument("--url", default=URL, help="for tests: another copy of the archive")
    ap.add_argument("--work", default=None, help="where each track's middle waits for the rest of its song (default OUT/../slakh-work)")
    args = ap.parse_args()
    if args.url == URL:
        ok, lic = licence_ok()
        if not ok:
            raise SystemExit(f"Slakh2100 not used: Zenodo lists licence {lic!r}")
    want = {"train": args.train, "validation": args.validation, "test": args.test}
    kept = {k: 0 for k in want}
    import time

    # The archive's files are not grouped by song: one song's tracks are spread through all 104 GB. So the
    # songs are chosen as they first appear (the spread makes that a random draw), each of their tracks is cut
    # to its middle as it arrives, and a song is saved once its list and all its rendered tracks are in.
    chosen = {k: {} for k in want}
    work = args.work or os.path.join(os.path.dirname(os.path.abspath(args.out)), "slakh-work")
    os.makedirs(work, exist_ok=True)

    def park(split, name, sid, data):
        # Every chosen song waits for tracks spread over the whole archive, too many to hold in memory.
        x, frames = middle(data, args.seconds)
        if x is None:
            return None, frames
        path = os.path.join(work, f"{split}-{name}-{sid}.npy")
        np.save(path, np.clip(x * 32767, -32768, 32767).astype(np.int16))
        return path, frames
    start, members = time.time(), 0
    size = archive_size(args.url)
    raw = RangedStream(args.url, size)
    stream = io.BufferedReader(raw, 1 << 20)

    def complete(song):
        if song["meta"] is None:
            return False
        import yaml

        listed = [sid for sid, info in ((yaml.safe_load(song["meta"]) or {}).get("stems") or {}).items() if info.get("audio_rendered", True)]
        return all(sid in song["stems"] for sid in listed)

    with tarfile.open(fileobj=stream, mode="r|gz") as tar:
        for m in tar:
            members += 1
            if members % 2000 == 0:
                mb = raw.read_bytes / 1e6
                waiting = sum(len(v) for v in chosen.values())
                print(f"{members} files, kept {kept}, {waiting} songs waiting for tracks, {mb:.0f} MB read at {mb / max(1, time.time() - start):.1f} MB/s", flush=True)
            if args.minutes and time.time() - start > args.minutes * 60:
                # A job that runs out of time uploads nothing, so stop in time and keep what is here.
                print(f"time limit reached after {members} files", flush=True)
                break
            parts = m.name.split("/")
            if len(parts) < 4 or parts[1] not in want or not m.isfile():
                continue
            split, name = parts[1], parts[2]
            songs = chosen[split]
            if name not in songs:
                # A tenth more songs are chosen than wanted, since a song whose list names a track that never
                # comes is never saved.
                if kept[split] >= want[split] or kept[split] + len(songs) >= want[split] + want[split] // 10 + 1:
                    continue
                songs[name] = {"meta": None, "stems": {}}
            song = songs[name]
            if parts[-1] == "metadata.yaml":
                song["meta"] = tar.extractfile(m).read()
            elif len(parts) >= 5 and parts[3] == "stems" and parts[-1].endswith(".flac"):
                song["stems"][parts[-1][:-5]] = park(split, name, parts[-1][:-5], tar.extractfile(m).read())
            else:
                continue
            if complete(song):
                if kept[split] < want[split] and finish(name, split, song["meta"], song["stems"], args.out, args.seconds):
                    kept[split] += 1
                elif kept[split] < 3:
                    print(f"  {split}/{name} not kept", flush=True)
                for path, _ in song["stems"].values():
                    if path:
                        os.remove(path)
                del songs[name]
            if all(kept[k] >= want[k] for k in want):
                break
    # A song still missing a track is not saved: the missing track's instrument would be taken as silent.
    print("songs left waiting for a track:", {k: len(v) for k, v in chosen.items()}, flush=True)
    json.dump({"source": "Slakh2100 (Manilow et al., 2019), https://zenodo.org/records/4599666", "licence": "CC-BY-4.0", "kept": kept},
              open(os.path.join(args.out, "slakh.json"), "w"), indent=1)
    print("kept", kept, flush=True)


if __name__ == "__main__":
    main()
