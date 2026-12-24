"""A subset of Slakh2100 (CC BY 4.0): songs with every instrument on its own track, for training on real arrangements.

    python training/scripts/fetch_slakh.py OUT_DIR [--train 300] [--validation 40] [--test 40] [--rate 16000]

Slakh2100 (Manilow et al., 2019) is 2,100 songs rendered from the Lakh MIDI set with professional sample
libraries: real arrangements of piano, organ, guitar, bass, drums, strings, brass, reeds and synths, each
instrument on its own track, with train, validation and test songs kept apart. Zenodo lists it as CC BY
4.0; the script checks that before keeping anything. The archive is 104 GB, so it is read as a stream
and only the first songs of each split are kept, each instrument summed into the group Etí reports and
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


def to_rate(x, sr, rate):
    from math import gcd

    from scipy.signal import resample_poly

    g = gcd(sr, rate)
    return resample_poly(x, rate // g, sr // g)


def finish(track, out, rate, keep_seconds=60.0):
    """Sum a song's stems into Etí's groups and save them, with the instrument classes it held."""
    import soundfile as sf
    import yaml

    meta = yaml.safe_load(track["meta"]) if track.get("meta") else None
    if not meta or not track["stems"]:
        return None
    groups, classes = {}, {}
    files = {}
    for sid, info in (meta.get("stems") or {}).items():
        data = track["stems"].get(sid)
        if data is None or not info.get("audio_rendered", True):
            continue
        files[sid] = (sf.SoundFile(io.BytesIO(data)), info)
    if not files:
        return None
    # Only the middle of the song is kept, so only the middle is decoded and resampled: decoding and resampling
    # whole four-minute stems was most of the time spent on each song. Half a second each side keeps the
    # resampler's edges out of the kept stretch; a song shorter than that is kept whole, as before.
    total = min(f.frames for f, _ in files.values())
    sr0 = min(f.samplerate for f, _ in files.values())
    span = min(total, int((keep_seconds + 1) * sr0))
    first = total // 2 - span // 2
    for sid, (f, info) in files.items():
        f.seek(first)
        x = f.read(span, dtype="float32", always_2d=True)
        sr = f.samplerate
        x = to_rate(x.mean(1), sr, rate)
        cls = "Drums" if info.get("is_drum") else str(info.get("inst_class", "Sound Effects"))
        g = GROUP.get(cls, "other")
        n = len(x)
        if g in groups:
            m = min(len(groups[g]), n)
            groups[g] = groups[g][:m] + x[:m]
        else:
            groups[g] = x
        classes.setdefault(g, []).append({"class": cls, "program": info.get("program_num"), "name": info.get("midi_program_name")})
    if not groups:
        return None
    n = min(len(v) for v in groups.values())
    # One minute from the middle of the song, where most of the band plays, keeps the set small enough to hand between jobs.
    keep = int(keep_seconds * rate)
    start = max(0, n // 2 - keep // 2)
    groups = {g: v[start : start + keep] for g, v in groups.items()}
    n = min(len(v) for v in groups.values())
    folder = os.path.join(out, track["split"], track["name"])
    os.makedirs(folder, exist_ok=True)
    peak = max(float(np.max(np.abs(v[:n]))) for v in groups.values()) * len(groups)
    for g, v in groups.items():
        np.save(os.path.join(folder, f"{g}.npy"), np.clip(v[:n] / max(peak, 1e-9) * 32767, -32768, 32767).astype(np.int16))
    json.dump({"rate": rate, "seconds": n / rate, "groups": classes}, open(os.path.join(folder, "parts.json"), "w"))
    return folder


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--train", type=int, default=300)
    ap.add_argument("--validation", type=int, default=40)
    ap.add_argument("--test", type=int, default=40)
    ap.add_argument("--rate", type=int, default=16000)
    ap.add_argument("--minutes", type=float, default=0, help="stop and save what is kept after this long (0: no limit)")
    args = ap.parse_args()
    ok, lic = licence_ok()
    if not ok:
        raise SystemExit(f"Slakh2100 not used: Zenodo lists licence {lic!r}")
    want = {"train": args.train, "validation": args.validation, "test": args.test}
    kept = {k: 0 for k in want}
    raw = RangedStream(URL, archive_size(URL))
    stream = io.BufferedReader(raw, 1 << 20)
    track = None
    import time

    began = time.time()
    with tarfile.open(fileobj=stream, mode="r|gz") as tar:
        for m in tar:
            parts = m.name.split("/")
            # slakh2100_flac_redux/<split>/TrackNNNNN/...
            if len(parts) < 4 or parts[1] not in want:
                continue
            split, name = parts[1], parts[2]
            if track is None or (track["split"], track["name"]) != (split, name):
                if track is not None and finish(track, args.out, args.rate):
                    kept[track["split"]] += 1
                    if sum(kept.values()) % 20 == 0:
                        print("kept", kept, f"{raw.read_bytes / 1e6:.0f} MB read", flush=True)
                if all(kept[k] >= want[k] for k in want):
                    break
                if args.minutes and time.time() - began > args.minutes * 60:
                    # A job that runs out of time uploads nothing, so stop in time and keep what is here.
                    print("time limit reached", kept, flush=True)
                    track = None
                    break
                track = {"split": split, "name": name, "meta": None, "stems": {}} if kept[split] < want[split] else {"split": split, "name": name, "skip": True, "stems": {}}
            if track.get("skip") or not m.isfile():
                continue
            if parts[-1] == "metadata.yaml":
                track["meta"] = tar.extractfile(m).read()
            elif len(parts) >= 5 and parts[3] == "stems" and parts[-1].endswith(".flac"):
                track["stems"][parts[-1][:-5]] = tar.extractfile(m).read()
        if track is not None and not track.get("skip") and finish(track, args.out, args.rate):
            kept[track["split"]] += 1
    json.dump({"source": "Slakh2100 (Manilow et al., 2019), https://zenodo.org/records/4599666", "licence": "CC-BY-4.0", "kept": kept},
              open(os.path.join(args.out, "slakh.json"), "w"), indent=1)
    print("kept", kept, flush=True)


if __name__ == "__main__":
    main()
