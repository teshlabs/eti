"""A subset of Slakh2100 (CC BY 4.0): songs with every instrument on its own track, for training on real arrangements.

    python training/scripts/fetch_slakh.py OUT_DIR [--train 300] [--validation 40] [--test 40] [--rate 16000]

Slakh2100 (Manilow et al., 2019) is 2,100 songs rendered from the Lakh MIDI set with professional sample
libraries: real arrangements of piano, organ, guitar, bass, drums, strings, brass, reeds and synths, each
instrument on its own track, with train, validation and test songs kept apart. Zenodo lists it as CC BY
4.0; the script checks that before keeping anything. The archive is 104 GB, so it is read as a stream
(its files are not grouped by song, so each chosen song's stems wait on disk until all have come), and only
some songs of each split are kept, each instrument summed into the group Etí reports and
stored at a low rate as 16-bit audio. Songs in the "omitted" folder (duplicated MIDI) are skipped.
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

# Slakh's instrument classes as Etí's parts; anything else is "other".
GROUP = {"Piano": "keys", "Organ": "keys", "Synth Pad": "keys", "Synth Lead": "keys", "Chromatic Percussion": "other",
         "Guitar": "guitar", "Bass": "bass", "Drums": "drums", "Strings": "other", "Strings (continued)": "other",
         "Ensemble": "other", "Brass": "other", "Reed": "other", "Pipe": "other", "Ethnic": "other", "Percussive": "drums",
         "Sound Effects": "other", "Synth Effects": "other"}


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


def to_rate(x, sr, rate):
    from math import gcd

    from scipy.signal import resample_poly

    g = gcd(sr, rate)
    return resample_poly(x, rate // g, sr // g)


def middle(data, rate, seconds):
    """The middle `seconds` of one track's FLAC, plus half a second either side, at `rate`, and the track's
    length in its own frames. Only that stretch is decoded; a shorter track is taken whole."""
    import soundfile as sf

    f = sf.SoundFile(io.BytesIO(data))
    span = min(f.frames, int((seconds + 1) * f.samplerate))
    f.seek(f.frames // 2 - span // 2)
    x = f.read(span, dtype="float32", always_2d=True).mean(1)
    return to_rate(x, int(f.samplerate), rate).astype(np.float32), f.frames


def finish(name, split, meta_text, stems, out, rate, keep_seconds=60.0):
    """Sum a song's stems into Etí's groups and save them, with the instrument classes it held. `stems` maps a
    stem id to (the path of its middle at `rate`, its length in source frames)."""
    import yaml

    meta = yaml.safe_load(meta_text) if meta_text else None
    if not meta or not stems:
        return None
    groups, classes, lengths = {}, {}, set()
    for sid, info in (meta.get("stems") or {}).items():
        if sid not in stems or not info.get("audio_rendered", True):
            continue
        path, frames = stems[sid]
        x = np.load(path).astype(np.float32) / 32767
        lengths.add(frames)
        cls = "Drums" if info.get("is_drum") else str(info.get("inst_class", "Sound Effects"))
        g = GROUP.get(cls, "other")
        if g in groups:
            m = min(len(groups[g]), len(x))
            groups[g] = groups[g][:m] + x[:m]
        else:
            groups[g] = x
        classes.setdefault(g, []).append({"class": cls, "program": info.get("program_num"), "name": info.get("midi_program_name")})
    # Each stem's middle is cut from its own length, so the stems line up only when they are equally long.
    if not groups or len(lengths) != 1:
        return None
    n = min(len(v) for v in groups.values())
    # One minute from the middle of the song, where most of the band plays, keeps the set small enough to hand between jobs.
    keep = min(n, int(keep_seconds * rate))
    start = (n - keep) // 2
    groups = {g: v[start : start + keep] for g, v in groups.items()}
    n = keep
    folder = os.path.join(out, split, name)
    os.makedirs(folder, exist_ok=True)
    peak = max(float(np.max(np.abs(v[:n]))) for v in groups.values()) * len(groups)
    for g, v in groups.items():
        np.save(os.path.join(folder, f"{g}.npy"), np.clip(v[:n] / max(peak, 1e-9) * 32767, -32768, 32767).astype(np.int16))
    json.dump({"rate": rate, "seconds": n / rate, "groups": classes}, open(os.path.join(folder, "parts.json"), "w"))
    return folder


def main():
    import time

    import yaml

    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--train", type=int, default=300)
    ap.add_argument("--validation", type=int, default=40)
    ap.add_argument("--test", type=int, default=40)
    ap.add_argument("--rate", type=int, default=16000)
    ap.add_argument("--minutes", type=float, default=0, help="stop and save what is kept after this long (0: no limit)")
    ap.add_argument("--url", default=URL, help="for tests: another copy of the archive")
    ap.add_argument("--work", default=None, help="where each stem's middle waits for the rest of its song (default OUT/../slakh-work)")
    args = ap.parse_args()
    if args.url == URL:
        ok, lic = licence_ok()
        if not ok:
            raise SystemExit(f"Slakh2100 not used: Zenodo lists licence {lic!r}")
    want = {"train": args.train, "validation": args.validation, "test": args.test}
    kept = {k: 0 for k in want}
    # The archive's files are not grouped by song: one song's stems are spread through all 104 GB. So songs are
    # chosen as they first appear, each stem is cut to its middle as it arrives and parked on disk, and a song
    # is saved once its list and all its rendered stems are in. A song missing a stem is never saved.
    chosen = {k: {} for k in want}
    work = args.work or os.path.join(os.path.dirname(os.path.abspath(args.out)), "slakh-work")
    os.makedirs(work, exist_ok=True)
    raw = RangedStream(args.url, archive_size(args.url))
    stream = io.BufferedReader(raw, 1 << 20)
    began, members = time.time(), 0

    def complete(song):
        if song["meta"] is None:
            return False
        listed = [sid for sid, info in ((yaml.safe_load(song["meta"]) or {}).get("stems") or {}).items() if info.get("audio_rendered", True)]
        return all(sid in song["stems"] for sid in listed)

    with tarfile.open(fileobj=stream, mode="r|gz") as tar:
        for m in tar:
            members += 1
            if members % 2000 == 0:
                mb = raw.read_bytes / 1e6
                print(f"{members} files, kept {kept}, {sum(len(v) for v in chosen.values())} songs waiting, {mb:.0f} MB read at {mb / max(1, time.time() - began):.1f} MB/s", flush=True)
            if args.minutes and time.time() - began > args.minutes * 60:
                # A job that runs out of time uploads nothing, so stop in time and keep what is here.
                print("time limit reached", kept, flush=True)
                break
            parts = m.name.split("/")
            # slakh2100_flac_redux/<split>/TrackNNNNN/...
            if len(parts) < 4 or parts[1] not in want or not m.isfile():
                continue
            split, name = parts[1], parts[2]
            songs = chosen[split]
            if name not in songs:
                # A tenth more songs are chosen than wanted, since a song whose list names a stem that never comes is never saved.
                if kept[split] >= want[split] or kept[split] + len(songs) >= want[split] + want[split] // 10 + 1:
                    continue
                songs[name] = {"meta": None, "stems": {}}
            song = songs[name]
            if parts[-1] == "metadata.yaml":
                song["meta"] = tar.extractfile(m).read()
            elif len(parts) >= 5 and parts[3] == "stems" and parts[-1].endswith(".flac"):
                sid = parts[-1][:-5]
                x, frames = middle(tar.extractfile(m).read(), args.rate, 60.0)
                path = os.path.join(work, f"{split}-{name}-{sid}.npy")
                np.save(path, np.clip(x * 32767, -32768, 32767).astype(np.int16))
                song["stems"][sid] = (path, frames)
            else:
                continue
            if complete(song):
                if kept[split] < want[split] and finish(name, split, song["meta"], song["stems"], args.out, args.rate):
                    kept[split] += 1
                for path, _ in song["stems"].values():
                    os.remove(path)
                del songs[name]
            if all(kept[k] >= want[k] for k in want):
                break
    print("songs left waiting for a stem:", {k: len(v) for k, v in chosen.items()}, flush=True)
    json.dump({"source": "Slakh2100 (Manilow et al., 2019), https://zenodo.org/records/4599666", "licence": "CC-BY-4.0", "kept": kept},
              open(os.path.join(args.out, "slakh.json"), "w"), indent=1)
    print("kept", kept, flush=True)


if __name__ == "__main__":
    main()
