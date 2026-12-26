"""The fourth ear: far more real recordings, rendered ahead of training, with the level reader trained beside it.

    python training/scripts/ear2.py gather SOURCE OUT --part I --of N ...
    python training/scripts/ear2.py train SHARDS OUT ...
    python training/scripts/ear2.py evaluate PART OUT ...
    python training/scripts/ear2.py report SCORES_DIR OUT

Why: the earlier runs trained on the clips while rendering them through a church, and the rendering took
most of each step: 130 minutes gave 1,800 steps, about one and a half passes over OpenMIC, and an organ,
a clarinet or a trombone was heard a few hundred times at most. Here parallel jobs render the audio first,
so the training job spends its time on the network, and the parts that failed get real recordings from
AudioSet (labels CC BY 4.0, the set the network was first trained on).

Sources (nothing is kept in the repository):
- openmic: OpenMIC-2018 train songs (CC BY 4.0), validation ids held out as in hear_all.py.
- audioset: AudioSet unbalanced train clips whose labels name an instrument, a section or a room sound.
- slakh: Slakh2100 line-ups (CC BY 4.0) with every track labelled.
- scenes: Slakh songs with real singers, each part's level at the seat known (ear_levels.py).
- solos: the FSD50K solos (CC0, CC BY) alone and mixed into songs, synthesised pads and organs.
- drums: talking drum phrases made from the strokes of an open recording (Open Database licence).

Unknown labels (OpenMIC did not ask; AudioSet does not list every part) get a larger pretrained network's
opinion (EfficientAT mn40, AudioSet, MIT) as a soft target at a low weight, never as a known label.
"""

import argparse
import glob
import io
import json
import os
import sys
import time
import zipfile

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
from eti_training import church_path  # noqa: E402
import hear_all as ha  # noqa: E402
import slakh_mix as skm  # noqa: E402
import solo_mix as sm  # noqa: E402
import ear_levels as el  # noqa: E402

RATE, CLIP, CLASSES = ha.RATE, ha.CLIP, ha.CLASSES
C = len(CLASSES)
NOSOFT = -1.0
SECTION_NAMES = {"strings": ["String section", "Bowed string instrument", "Violin, fiddle", "Cello", "Double bass"],
                 "brass": ["Brass instrument", "French horn", "Trumpet", "Trombone"],
                 "winds": ["Wind instrument, woodwind instrument", "Flute", "Clarinet", "Saxophone"],
                 "orchestra": ["Orchestra"]}
# Parts too few recordings reach the training set for: every clip AudioSet has of them is kept.
RARE = {"organ", "clarinet", "flute", "trombone", "trumpet", "saxophone", "cello", "violin", "synthesizer",
        "accordion", "mallet_percussion", "strings", "brass", "winds", "orchestra"}
COMMON_CAP = 250
ROOM_SOUNDS = ["Speech", "Applause", "Clapping", "Crowd", "Cheering", "Babble of voices", "Silence", "Cough", "Laughter",
               "Hubbub, speech noise, speech babble", "Narration, monologue", "Child speech, kid speaking", "Air conditioning", "Mechanical fan"]
# Hand drums that are not a talking drum: the clips that teach the ear the difference.
OTHER_DRUMS = ["Tabla", "Wood block", "Timpani", "Gong"]


def ontology_names():
    """AudioSet label names as the parquet files spell them are display names; nothing to translate."""
    return {c: set(ha.AUDIOSET.get(c, [])) for c in CLASSES}


def audioset_labels(labels):
    """(y, known) for one AudioSet clip from its display names, or None when nothing here applies.

    A listed instrument is playing. One not listed is unknown (AudioSet often leaves parts out), except in a
    clip that is only room sounds, where every instrument is absent."""
    have = set(labels)
    names = ontology_names()
    y = np.zeros(C, np.float32)
    for i, c in enumerate(CLASSES):
        want = set(SECTION_NAMES.get(c, names[c]))
        if c == "voice":
            want -= {"Synthetic singing", "Rapping", "Humming", "Yodeling"}
        if have & want:
            y[i] = 1
    if "Orchestra" in have:
        y[CLASSES.index("strings")] = 1
    if y.any():
        known = (y > 0).astype(np.float32)
        return y, known
    if have & (set(ROOM_SOUNDS) | set(OTHER_DRUMS)) and "Music" not in have:
        known = np.ones(C, np.float32)
        if have & set(OTHER_DRUMS):
            known[CLASSES.index("drums")] = 0
        return y, known
    return None


# ---------------------------------------------------------------------------------------------------- shards

class Shard:
    """Clips as Ogg Vorbis in one file, with their labels beside them."""

    def __init__(self, out, name):
        os.makedirs(out, exist_ok=True)
        self.base = os.path.join(out, name)
        self.bin = open(self.base + ".bin", "wb")
        self.rows = {k: [] for k in ("offset", "size", "y", "known", "soft", "levels", "kind")}
        self.at = 0

    def add(self, data, y, known, kind, soft=None, levels=None):
        self.bin.write(data)
        r = self.rows
        r["offset"].append(self.at)
        r["size"].append(len(data))
        r["y"].append(y)
        r["known"].append(known)
        r["soft"].append(np.full(C, NOSOFT, np.float32) if soft is None else soft)
        r["levels"].append(np.full(el.OUTPUTS, np.nan, np.float32) if levels is None else levels)
        r["kind"].append(kind)
        self.at += len(data)

    def __len__(self):
        return len(self.rows["size"])

    def close(self):
        self.bin.close()
        r = self.rows
        np.savez_compressed(self.base + ".npz", offset=np.array(r["offset"], np.int64), size=np.array(r["size"], np.int64),
                            y=np.array(r["y"], np.float16).reshape(-1, C), known=np.array(r["known"], np.float16).reshape(-1, C),
                            soft=np.array(r["soft"], np.float16).reshape(-1, C),
                            levels=np.array(r["levels"], np.float16).reshape(-1, el.OUTPUTS), kind=np.array(r["kind"]))
        print(f"{self.base}: {len(self)} clips, {self.at / 1e9:.2f} GB", flush=True)


def encode(x):
    import soundfile as sf

    b = io.BytesIO()
    sf.write(b, np.clip(x, -1, 1).astype(np.float32), RATE, format="OGG", subtype="VORBIS")
    return b.getvalue()


class Teacher:
    """EfficientAT mn40's AudioSet reading of a clean clip, as this ear's classes."""

    def __init__(self, repo, weights):
        import torch
        import torchaudio

        sys.path.insert(0, repo)
        here = os.getcwd()
        os.chdir(repo)
        from models.mn.model import get_model  # noqa: E402

        os.chdir(here)
        import export_efficientat_onnx as ex

        net = get_model(width_mult=4.0, pretrained_name=None)
        net.load_state_dict(torch.load(weights, map_location="cpu"))
        mel, _ = torchaudio.compliance.kaldi.get_mel_banks(128, 1024, RATE, 0.0, RATE // 2 - 1000, vtln_low=100.0, vtln_high=-500.0, vtln_warp_factor=1.0)
        self.front = ex.ConvFrontEnd(torch.nn.functional.pad(mel, (0, 1))).eval()
        self.net = net.eval()
        self.index = ha.audioset_index(repo)

    def __call__(self, clips):
        import torch

        with torch.no_grad():
            logits, _ = self.net(self.front(torch.from_numpy(np.stack(clips))).unsqueeze(1))
            p = torch.sigmoid(logits.reshape(len(clips), -1)).numpy()
        out = np.stack([p[:, self.index[c]].max(axis=1) if self.index[c] else np.full(len(clips), NOSOFT) for c in CLASSES], axis=1)
        return out.astype(np.float32)


# --------------------------------------------------------------------------------------------------- gather

RIRS = None


def _render(job):
    """Every variant of one source clip, encoded."""
    x, hows, seed = job
    rng = np.random.default_rng(seed)
    out = []
    for how in hows:
        shifted = np.roll(x, int(rng.integers(0, RATE)))
        out.append(encode(ha.hear(shifted, how, rng, RIRS)))
    return out


class Writer:
    """Takes clean source clips, gets the teacher's reading, renders them in parallel and writes them."""

    def __init__(self, shard, teacher, seed):
        import multiprocessing as mp

        self.shard, self.teacher, self.seed = shard, teacher, seed
        # Forked before the teacher runs any torch code in this process, which forking would not survive.
        self.pool = mp.get_context("fork").Pool(3)
        self.items = []
        self.n = 0

    def add(self, x, y, known, hows, kind):
        self.items.append((x.astype(np.float32), y, known, hows, kind))
        if len(self.items) >= 48:
            self.flush()

    def flush(self):
        if not self.items:
            return
        soft = [None] * len(self.items)
        if self.teacher is not None:
            want = [i for i, it in enumerate(self.items) if not np.all(it[2] > 0)]
            for k in range(0, len(want), 8):
                ix = want[k : k + 8]
                clips = [self.items[i][0] / max(1e-6, float(np.max(np.abs(self.items[i][0])))) * 0.5 for i in ix]
                for i, s in zip(ix, self.teacher(clips)):
                    soft[i] = s
        jobs = [(it[0], it[3], self.seed + self.n + i) for i, it in enumerate(self.items)]
        self.n += len(self.items)
        for (x, y, known, hows, kind), s, datas in zip(self.items, soft, self.pool.map(_render, jobs)):
            for d in datas:
                self.shard.add(d, y, known, kind, soft=s)
        self.items = []

    def close(self):
        self.flush()
        self.pool.close()
        self.shard.close()


def hows_for(rng, n):
    return [str(h) for h in rng.choice(ha.HOW, size=n, p=[0.25, 0.25, 0.5])]


def openmic_train(folder):
    path = next(os.path.join(folder, f) for f in sorted(os.listdir(folder)) if f.endswith(".parquet") and "train" in f)
    rows = ha.openmic_rows(path)
    return [r for r in rows if not r[0].split("_")[0].endswith("0")], [r for r in rows if r[0].split("_")[0].endswith("0")]


def gather_openmic(args, w, rng, deadline):
    rows, _ = openmic_train(args.openmic)
    for r in rows[args.part :: args.of]:
        if time.time() > deadline:
            break
        w.add(ha.decode(r[1]), (r[2] >= 0.5).astype(np.float32), r[3], ["as recorded", "phone speaker", "church", "church"], "openmic")


def gather_audioset(args, w, rng, deadline):
    import pyarrow.parquet as pq
    import soundfile as sf
    from huggingface_hub import hf_hub_download

    taken = np.zeros(C, int)
    rooms = 0
    # Shards spread over the whole archive, a different set for every job.
    shards = [f"data/unbal_train/{(args.part + args.of * k) * 3 % 869:02d}.parquet" for k in range(args.shards)]
    if args.part == 0:
        shards = [f"data/bal_train/{k:02d}.parquet" for k in range(38)] + shards
    for n, name in enumerate(shards):
        if time.time() > deadline:
            break
        path = None
        for attempt in range(4):
            try:
                path = hf_hub_download("agkphysics/AudioSet", name, repo_type="dataset", local_dir=args.work)
                break
            except Exception as e:  # noqa: BLE001  a busy server is asked again, then the shard is left out
                print(f"  {name}: {e}", flush=True)
                time.sleep(30 * (attempt + 1))
        if path is None:
            continue
        for batch in pq.ParquetFile(path).iter_batches(batch_size=64, columns=["audio", "human_labels"]):
            for r in batch.to_pylist():
                got = audioset_labels(r["human_labels"])
                if got is None:
                    continue
                y, known = got
                named = [i for i in range(C) if y[i] > 0]
                if not named:
                    if rooms >= args.of * 60:
                        continue
                    rooms += 1
                elif not any(CLASSES[i] in RARE for i in named) and all(taken[i] >= COMMON_CAP for i in named):
                    continue
                try:
                    x, sr = sf.read(io.BytesIO(r["audio"]["bytes"]), dtype="float32")
                except Exception:  # noqa: BLE001  a damaged clip is left out
                    continue
                x = ha.fit(ha.to_rate(x, sr))
                if np.max(np.abs(x)) < 1e-3:
                    continue
                taken[named] += 1
                rare = any(CLASSES[i] in RARE for i in named)
                w.add(x, y, known, hows_for(rng, 2 if rare else 1), "audioset")
        os.remove(path)
        print(f"shard {n + 1}/{len(shards)}: {len(w.shard)} clips; " + " ".join(f"{c}={taken[i]}" for i, c in enumerate(CLASSES) if taken[i]), flush=True)


def gather_slakh(args, w, rng, deadline):
    songs = skm.load(args.slakh, "train")[args.part :: args.of]
    for k in range(args.draws):
        for song in songs:
            if time.time() > deadline:
                return
            x, y, known = skm.draw(song, CLASSES, CLIP, rng, keep_all=(k == 0))
            if np.max(np.abs(x)) > 1e-4:
                w.add(x, y, known, hows_for(rng, 1), "slakh")


def gather_solos(args, w, rng, deadline):
    rows, _ = openmic_train(args.openmic)
    solos = sm.load_solos(args.solos, RATE, "train")
    print(f"solos: {len(solos)}", flush=True)
    for i in range(args.draws):
        if time.time() > deadline:
            return
        r = rng.random()
        solo, label, tags = sm.draw(solos, CLIP, RATE, rng, pad_share=0.3)
        # The synthesised talking drum of the earlier runs sounded nothing like the real one; drums() does this part now.
        if label == "Talking_drum_synth" or label == "Talking_drum":
            continue
        sy, sk = ha.solo_families(*sm.solo_labels(label, tags, CLASSES))
        if r < 0.3:
            w.add(solo, sy, sk, hows_for(rng, 1), "solo")
        else:
            row = rows[int(rng.integers(len(rows)))]
            y, known = (row[2] >= 0.5).astype(np.float32), row[3]
            x = sm.mix(ha.decode(row[1]), solo, rng)
            w.add(x, np.maximum(y, sy), np.where(sy > 0, 1.0, known * sk).astype(np.float32), hows_for(rng, 1), "solo")


# --------------------------------------------------------------------------------------------- talking drum

def load_strokes(zip_path):
    """The recording's strokes, each cut to its attack and tail, grouped by the note they were made from."""
    import soundfile as sf

    out = {}
    with zipfile.ZipFile(zip_path) as z:
        for name in sorted(z.namelist()):
            if not name.endswith(".wav"):
                continue
            x, sr = sf.read(io.BytesIO(z.read(name)), dtype="float32")
            x = ha.to_rate(x, sr)
            if np.max(np.abs(x)) > 1e-3:
                out.setdefault(name.split("/")[-2], []).append(x / np.max(np.abs(x)))
    return out


def drum_phrase(strokes, rng, n=CLIP):
    """Strokes played in a talking drum's speech-like rhythm: runs of quick notes, bends and gaps."""
    notes = sorted(strokes)
    out = np.zeros(n + RATE, np.float32)
    step = 60.0 / float(rng.uniform(85, 150)) / float(rng.choice([2, 4]))
    at = float(rng.uniform(0, 0.4))
    pitch = 2 ** (float(rng.uniform(-4, 4)) / 12)
    while at < n / RATE - 0.1:
        for _ in range(int(rng.integers(2, 9))):
            pool = strokes[notes[int(rng.integers(len(notes)))]]
            x = pool[int(rng.integers(len(pool)))]
            # A squeeze of the cords changes the pitch through the stroke.
            glide = float(rng.uniform(-3, 4)) if rng.random() < 0.4 else 0.0
            ratio = pitch * 2 ** (np.linspace(0, glide, len(x)) / 12)
            pos = np.cumsum(ratio) - ratio[0]
            y = np.interp(pos[pos < len(x) - 1], np.arange(len(x)), x).astype(np.float32)
            lo = int(at * RATE)
            hi = min(len(out), lo + len(y))
            out[lo:hi] += y[: hi - lo] * float(rng.uniform(0.3, 1.0))
            at += step * float(rng.choice([1, 1, 1, 0.5, 2]))
            if at >= n / RATE - 0.1:
                break
        at += step * float(rng.integers(0, 5))
    out = out[:n]
    return out / max(1e-6, float(np.max(np.abs(out)))) * 0.5


def gather_drums(args, w, rng, deadline):
    rows, _ = openmic_train(args.openmic)
    strokes = load_strokes(args.strokes)
    print({k: len(v) for k, v in strokes.items()}, flush=True)
    td = CLASSES.index("talking_drum")
    for i in range(args.draws):
        if time.time() > deadline:
            return
        phrase = drum_phrase(strokes, rng)
        y, known = np.zeros(C, np.float32), np.ones(C, np.float32)
        if rng.random() < 0.15:
            x = phrase
        else:
            row = rows[int(rng.integers(len(rows)))]
            y, known = (row[2] >= 0.5).astype(np.float32), row[3].copy()
            x = sm.mix(ha.decode(row[1]), phrase, rng, low_db=-9.0, high_db=4.0)
        y[td], known[td] = 1, 1
        w.add(x, y, known, hows_for(rng, 1), "drum")


# ----------------------------------------------------------------------------------------------- level scenes

def _scene(job):
    i, seed = job
    rng = np.random.default_rng(seed)
    folder, meta = SONGS[i % len(SONGS)]
    n_all = int(meta["seconds"] * meta["rate"])
    start = int(rng.integers(0, max(1, n_all - CLIP + 1)))
    parts, on = {}, set()
    for g in meta["parts"]:
        if rng.random() > 0.75:
            continue
        x = skm._read(folder, g)[start : start + CLIP]
        x = np.pad(x, (0, CLIP - len(x))).astype(np.float64) * 10 ** (rng.uniform(-10.0, 6.0) / 20)
        if np.sqrt(np.mean(x**2)) < 1e-4:
            continue
        p = el.part_of(g)
        parts[p] = parts.get(p, 0) + x
        on |= set(g["on"])
    if SINGERS and (rng.random() < 0.75 or not parts):
        x = SINGERS[int(rng.integers(len(SINGERS)))][0]
        v = sm.segment(x, CLIP, rng).astype(np.float64)
        if parts:
            band = sum(parts.values())
            v = v / max(np.sqrt(np.mean(v**2)), 1e-9) * np.sqrt(np.mean(band**2)) * 10 ** (rng.uniform(-18.0, 10.0) / 20)
        parts["voice"] = v
        on.add("voice")
    heard, seat = el.church_parts(parts, rng, RIRS)
    levels = el.truth(seat)
    y, known = np.zeros(C, np.float32), np.zeros(C, np.float32)
    top = max(10 * np.log10(np.mean(np.square(s)) + 1e-12) for s in seat.values())
    for c in on:
        if c in CLASSES:
            y[CLASSES.index(c)] = 1
            known[CLASSES.index(c)] = 1
    # A part far under the rest cannot be told by ear, so it is not asked.
    for p, s in seat.items():
        if 10 * np.log10(np.mean(np.square(s)) + 1e-12) - top < skm.PLAYING_DB:
            for c in CLASSES:
                if (p == "voice" and c == "voice") or (p == "drums" and c == "drums") or (p == "bass" and c == "bass"):
                    known[CLASSES.index(c)] = 0
    return encode(heard / max(1e-6, float(np.max(np.abs(heard)))) * 0.5), y, known, levels


SONGS, SINGERS = [], []


def gather_scenes(args, shard, rng, deadline):
    import multiprocessing as mp

    global SONGS, SINGERS
    SONGS = skm.load(args.slakh, "train")
    SINGERS = [s for s in sm.load_solos(args.solos, RATE, "train") if s[1] == "Singing"]
    print(f"Slakh {len(SONGS)}, singers {len(SINGERS)}", flush=True)
    jobs = [(args.part + args.of * k, 90_000_000 + args.part + args.of * k) for k in range(args.draws)]
    with mp.get_context("fork").Pool(4) as pool:
        for i in range(0, len(jobs), 64):
            if time.time() > deadline:
                break
            for data, y, known, levels in pool.map(_scene, jobs[i : i + 64]):
                shard.add(data, y, known, "scene", levels=levels)
    shard.close()


def gather(args):
    global RIRS
    import torch

    torch.set_num_threads(3)
    rng = np.random.default_rng(1000 * sum(map(ord, args.source)) + args.part)
    deadline = time.time() + args.minutes * 60
    RIRS = ha.load_rirs(args.rirs) if args.rirs else None
    name = f"{args.source}-{args.part:02d}"
    if args.source == "scenes":
        gather_scenes(args, Shard(args.out, name), rng, deadline)
        return
    w = Writer(Shard(args.out, name), None, 10_000_000 * (1 + args.part))
    if args.teacher:
        w.teacher = Teacher(args.repo, args.teacher)
    {"openmic": gather_openmic, "audioset": gather_audioset, "slakh": gather_slakh, "solos": gather_solos,
     "drums": gather_drums}[args.source](args, w, rng, deadline)
    w.close()


# ---------------------------------------------------------------------------------------------------- train

class Clips:
    """Every gathered clip, read from its shard when asked for."""

    def __init__(self, folder):
        self.bins = []
        parts = {k: [] for k in ("offset", "size", "y", "known", "soft", "levels", "kind", "shard")}
        for i, path in enumerate(sorted(glob.glob(os.path.join(folder, "**", "*.npz"), recursive=True))):
            z = np.load(path)
            self.bins.append(path[:-4] + ".bin")
            for k in parts:
                parts[k].append(np.full(len(z["size"]), i) if k == "shard" else z[k])
        for k, v in parts.items():
            setattr(self, k, np.concatenate(v))
        self.files = {}

    def __len__(self):
        return len(self.size)

    def audio(self, i):
        import soundfile as sf

        s = int(self.shard[i])
        key = (os.getpid(), s)
        if key not in self.files:
            self.files[key] = open(self.bins[s], "rb")
        f = self.files[key]
        f.seek(int(self.offset[i]))
        x, _ = sf.read(io.BytesIO(f.read(int(self.size[i]))), dtype="float32")
        return ha.fit(x)


def weights_for(clips, floor=200):
    """Draw clips with scarce parts more often: each clip weighs by the rarest part it holds."""
    on = (clips.y > 0.5) & (clips.known > 0.5)
    count = np.maximum(on.sum(axis=0), floor).astype(np.float64)
    per = np.sqrt(np.median(count) / count)
    w = np.where(on, per[None, :], 0).max(axis=1)
    w = np.clip(np.where(on.any(axis=1), w, 1.0), 0.5, 4.0)
    return w / w.sum()


def train(args):
    import torch
    from torch.utils.data import DataLoader, Dataset

    torch.set_num_threads(4)
    os.makedirs(args.out, exist_ok=True)
    clips = Clips(args.shards)
    kinds = {str(k): int((clips.kind == k).sum()) for k in np.unique(clips.kind)}
    print(f"{len(clips)} clips: {kinds}", flush=True)
    print({c: int(((clips.y[:, i] > 0.5) & (clips.known[:, i] > 0.5)).sum()) for i, c in enumerate(CLASSES)}, flush=True)
    prob = weights_for(clips)
    crop = int(args.crop * RATE)

    ear = ha.Ear(args.repo, args.weights)
    m = ear.model
    ha.load_grown(m, torch.load(args.init, map_location="cpu"))
    level = torch.nn.Sequential(torch.nn.Linear(960, 256), torch.nn.ReLU(), torch.nn.Dropout(0.1), torch.nn.Linear(256, el.OUTPUTS))
    saved = torch.load(args.init_levels, map_location="cpu")
    level.load_state_dict(saved["level"])
    td = CLASSES.index("talking_drum")

    def one(rng):
        i = int(rng.choice(len(clips), p=prob))
        k = int(rng.integers(0, CLIP - crop + 1))
        y, known, soft = (np.asarray(a[i], np.float32) for a in (clips.y, clips.known, clips.soft))
        return clips.audio(i)[k : k + crop], y, known, soft, np.asarray(clips.levels[i], np.float32)

    class Draws(Dataset):
        def __len__(self):
            return 10_000_000

        def __getitem__(self, n):
            rng = np.random.default_rng(n * 7919 + args.seed)
            x, y, known, soft, levels = one(rng)
            if np.isnan(levels[0]) and rng.random() < args.mixup:
                x2, y2, known2, soft2, levels2 = one(rng)
                if np.isnan(levels2[0]):
                    gain = 10 ** (float(rng.uniform(-6, 6)) / 20)
                    x = x + x2 * gain
                    x = x / max(1e-6, float(np.max(np.abs(x)))) * 0.5
                    both = np.minimum(known, known2)
                    y = np.maximum(y * known, y2 * known2)
                    known = np.where(y > 0.5, 1.0, both).astype(np.float32)
                    soft = np.maximum(soft, soft2)
            # A target and how much it counts: a known label in full; else the larger network's reading, lightly.
            target = np.where(known > 0.5, y, np.clip(soft, 0, 1))
            weight = np.where(known > 0.5, 1.0, np.where(soft >= 0, args.soft_weight, 0.0))
            weight[td] = 1.0 if known[td] > 0.5 else 0.0
            return (torch.from_numpy(np.ascontiguousarray(x)), torch.from_numpy(target.astype(np.float32)),
                    torch.from_numpy(weight.astype(np.float32)), torch.from_numpy(levels))

    loader = DataLoader(Draws(), batch_size=args.batch, num_workers=3, persistent_workers=True, prefetch_factor=4)
    head = list(m.head.parameters()) + list(level.parameters())
    body = [p for n, p in m.named_parameters() if not n.startswith("head.")]
    opt = torch.optim.AdamW([{"params": body, "lr": args.lr}, {"params": head, "lr": args.lr * 8}], weight_decay=1e-4)
    base = [g["lr"] for g in opt.param_groups]
    m.train()
    level.train()
    ema = {k: v.clone() for k, v in m.state_dict().items()}
    ema_level = {k: v.clone() for k, v in level.state_dict().items()}
    start, step = time.time(), 0
    n_parts = len(el.PARTS)

    def save():
        torch.save(ema, os.path.join(args.out, "ear.pt"))
        torch.save({"level": ema_level, "ear": None}, os.path.join(args.out, "levels.pt"))

    for x, target, weight, levels in loader:
        frac = (time.time() - start) / (args.minutes * 60)
        if frac >= 1:
            break
        lr_scale = min(1.0, (step + 1) / 300) * (0.05 + 0.95 * 0.5 * (1 + np.cos(np.pi * frac)))
        for g, b in zip(opt.param_groups, base):
            g["lr"] = b * lr_scale
        spec = m.front(x).unsqueeze(1)
        _, emb = m.net(spec)
        emb = emb.reshape(x.shape[0], -1)
        logits = m.head(m.drop(emb))
        loss = (torch.nn.functional.binary_cross_entropy_with_logits(logits, target, reduction="none") * weight).sum() / weight.sum().clamp(min=1)
        scene = ~torch.isnan(levels[:, 0])
        if scene.any():
            pred = level(emb[scene])
            t = levels[scene]
            loss_level = torch.nn.functional.smooth_l1_loss(pred[:, :n_parts], t[:, :n_parts], beta=2.0) + 0.5 * torch.nn.functional.smooth_l1_loss(pred[:, n_parts:], t[:, n_parts:], beta=2.0)
            loss = loss + args.level_weight * loss_level * scene.float().mean() * 4
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(m.parameters(), 5.0)
        opt.step()
        step += 1
        # A running average of the weights: steadier than the last step.
        a = min(0.999, step / (step + 10))
        with torch.no_grad():
            for store, model in ((ema, m), (ema_level, level)):
                for k, v in model.state_dict().items():
                    if v.dtype.is_floating_point:
                        store[k].mul_(a).add_(v, alpha=1 - a)
                    else:
                        store[k].copy_(v)
        if step % 100 == 0:
            print(f"step {step} loss {loss.item():.4f} minutes {(time.time() - start) / 60:.1f}", flush=True)
        if step % 1000 == 0:
            save()
    save()
    json.dump({"steps": step, "minutes": round((time.time() - start) / 60, 1), "clips": len(clips), "kinds": kinds},
              open(os.path.join(args.out, "train.json"), "w"))


# ------------------------------------------------------------------------------------------------- evaluate

def load_ear(args):
    import torch

    ear = ha.Ear(args.repo, args.weights)
    ha.load_grown(ear.model, torch.load(os.path.join(args.model, "ear.pt"), map_location="cpu"))
    return ear


def aseval_clips(args, limit=12000):
    """AudioSet's own evaluation clips that name an instrument or a room sound, heard through a church."""
    import pyarrow.parquet as pq
    import soundfile as sf
    from huggingface_hub import hf_hub_download

    n = 0
    for s in range(35):
        path = hf_hub_download("agkphysics/AudioSet", f"data/eval/{s:02d}.parquet", repo_type="dataset", local_dir=args.work)
        for batch in pq.ParquetFile(path).iter_batches(batch_size=64, columns=["audio", "human_labels"]):
            for r in batch.to_pylist():
                got = audioset_labels(r["human_labels"])
                if got is None or n >= limit:
                    continue
                x, sr = sf.read(io.BytesIO(r["audio"]["bytes"]), dtype="float32")
                x = ha.fit(ha.to_rate(x, sr))
                y = got[0]
                n += 1
                yield ha.hear(x, "church", np.random.default_rng(6_000_000 + n), ha.RIRS), y
        os.remove(path)


def evaluate(args):
    """One part of the measuring, so parts can run beside each other. Scores are kept under hear_all.py's names."""
    import torch

    torch.set_num_threads(4)
    os.makedirs(args.out, exist_ok=True)
    ha.RIRS = ha.load_rirs(args.rirs) if args.rirs else None
    ear = load_ear(args)
    keep = {}

    def put(tag, n, o, y, k, labels=None):
        keep.update({f"{tag}_new": n, f"{tag}_old": o, f"{tag}_y": y, f"{tag}_known": k})
        if labels is not None:
            keep[f"{tag}_label"] = np.array(labels)
        print(f"{tag}: {len(y)} clips", flush=True)

    files = {k: next(os.path.join(args.openmic, f) for f in os.listdir(args.openmic) if f.endswith(".parquet") and k in f) for k in ("train", "test")}
    _, valid = openmic_train(args.openmic)
    test = ha.openmic_rows(files["test"])
    seeds = ha.SEEDS
    if args.part.startswith("test-"):
        how = args.part[5:].replace("_", " ")
        n, o, y, k = ha.heard_set(ear, test, how, seeds["test"] + ha.HOW.index(how) * 100_000)
        put(f"test_{args.part[5:]}", n, o, y, k)
    elif args.part == "valid":
        solo_valid = sm.load_solos(args.solos, RATE, "valid")
        slakh_valid = skm.load(args.slakh, "validation")
        blocks = {k: [] for k in ("new", "old", "y", "known")}
        for how in ha.HOW:
            got = [ha.heard_set(ear, valid, how, seeds["valid"] + ha.HOW.index(how) * 100_000)]
            for alone in (False, True):
                got.append(ha.solo_set(ear, how, seeds["valid"] + 50_000 + ha.HOW.index(how) * 100_000 + alone * 1_000_000, alone, solo_valid, valid)[:4])
            s = ha.slakh_set(ear, slakh_valid, how, seeds["valid"] + 70_000 + ha.HOW.index(how) * 100_000)
            got.append(s)
            put(f"slakh_valid_{how.replace(' ', '_')}", *s)
            for g in got:
                for name, v in zip(blocks, g):
                    blocks[name].append(v)
        put("valid", *(np.concatenate(v) for v in blocks.values()))
    elif args.part == "slakh":
        songs = skm.load(args.slakh, "test")
        for how in ha.HOW:
            put(f"slakh_test_{how.replace(' ', '_')}", *ha.slakh_set(ear, songs, how, seeds["test"] + 70_000 + ha.HOW.index(how) * 100_000))
    elif args.part == "solo":
        solo_test = sm.load_solos(args.solos, RATE, "test")
        for name, alone in (("solo_in_song", False), ("solo_alone", True)):
            for how in ha.HOW:
                n, o, y, k, labels = ha.solo_set(ear, how, seeds["musdb"] + 50_000 + ha.HOW.index(how) * 100_000 + alone * 1_000_000, alone, solo_test, test)
                put(f"{name}_{how.replace(' ', '_')}", n, o, y, k, labels)
    elif args.part == "other":
        for how in ("as recorded", "church"):
            c, y = ha.irmas_set(args.irmas, how, seeds["irmas"] + ha.HOW.index(how) * 100_000, ha.RIRS)
            n, o = ha.score(ear, c)
            asked = np.zeros_like(y)
            asked[:, [CLASSES.index(i) for i in set(ha.IRMAS.values())]] = 1
            put(f"irmas_{how.replace(' ', '_')}", n, o, y, asked)
        for how in ha.HOW:
            c, y, k = ha.musdb_set(args.musdb, how, seeds["musdb"] + ha.HOW.index(how) * 100_000, ha.RIRS)
            n, o = ha.score(ear, c)
            put(f"musdb_{how.replace(' ', '_')}", n, o, y, k)
    elif args.part == "aseval":
        ys = []

        def clips():
            for x, y in aseval_clips(args):
                ys.append(y)
                yield x

        n, o = ha.score(ear, clips())
        y = np.stack(ys)
        put("aseval_church", n, o, y, np.ones_like(y))
    elif args.part == "levels":
        levels_eval(args, ear)
    if keep:
        np.savez_compressed(os.path.join(args.out, f"scores-{args.part}.npz"), **keep)


def level_head(args):
    import torch

    level = torch.nn.Sequential(torch.nn.Linear(960, 256), torch.nn.ReLU(), torch.nn.Dropout(0.1), torch.nn.Linear(256, el.OUTPUTS))
    level.load_state_dict(torch.load(os.path.join(args.model, "levels.pt"), map_location="cpu")["level"])
    return level.eval()


def levels_eval(args, ear):
    """Level readings and truth on held-out Slakh scenes (to choose margins) and on real MUSDB songs (to report)."""
    import subprocess  # noqa: F401  used by ear_levels.musdb_versions

    le = el.LevelEar.__new__(el.LevelEar)
    le.ear, le.level, le.mode = ear, level_head(args), "frozen"
    ear.model.eval()
    valid = skm.load(args.slakh, "validation")
    singers = [s for s in sm.load_solos(args.solos, RATE, "valid") if s[1] == "Singing"]
    vx, vy = [], []
    for i in range(len(valid) * 6):
        x, y = el.scene(valid[i % len(valid)], singers, np.random.default_rng(5_000_000 + i), ha.RIRS)
        vx.append(x / max(1e-6, float(np.max(np.abs(x)))) * 0.5), vy.append(y)
    valid_pred = el.predict(le, vx)
    del vx
    tmp = os.path.join(args.out, "_wav")
    os.makedirs(tmp, exist_ok=True)
    rows, clips = [], []
    for name, k, x, db, zp in el.musdb_versions(args.musdb, ha.RIRS, tmp):
        rows.append({"song": name, "move": list(k) if isinstance(k, tuple) else k, "true": db, "true_zones": zp})
        clips.append(x / max(1e-6, float(np.max(np.abs(x)))) * 0.5)
    pred = el.predict(le, clips)
    np.savez_compressed(os.path.join(args.out, "levels-scores.npz"), valid_pred=valid_pred, valid_true=np.array(vy), musdb_pred=pred)
    json.dump(rows, open(os.path.join(args.out, "levels-rows.json"), "w"), default=float)


# --------------------------------------------------------------------------------------------------- report

def report(args):
    """All parts together: scores.npz as hear_all.py writes it, and the bars chosen on validation alone."""
    import export_mixed_ear as em

    keep = {}
    for path in sorted(glob.glob(os.path.join(args.scores, "**", "scores-*.npz"), recursive=True)):
        with np.load(path) as z:
            keep.update({k: z[k] for k in z.files})
    os.makedirs(args.out, exist_ok=True)
    np.savez_compressed(os.path.join(args.out, "scores.npz"), **keep)
    z = np.load(os.path.join(args.out, "scores.npz"))
    shown, figures = em.choose(z)
    json.dump({"shown": shown, "figures": figures}, open(os.path.join(args.out, "choice.json"), "w"), indent=1)
    print("shown:", {c: round(t, 3) for c, t in shown.items() if t is not None}, flush=True)
    for c in CLASSES:
        m = figures[c].get("test_church") or {}
        print(c, shown[c] is not None, {k: m.get(k) for k in ("found", "named_when_not", "right_when_named", "playing")}, flush=True)


def main(argv=None):
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    g = sub.add_parser("gather")
    g.add_argument("source", choices=["openmic", "audioset", "slakh", "scenes", "solos", "drums"])
    g.add_argument("out")
    g.add_argument("--part", type=int, default=0)
    g.add_argument("--of", type=int, default=1)
    g.add_argument("--draws", type=int, default=10)
    g.add_argument("--shards", type=int, default=20)
    g.add_argument("--minutes", type=float, default=200)
    g.add_argument("--work", default="/tmp/ear2-work")
    g.add_argument("--teacher", help="mn40 weights")
    g.add_argument("--strokes", help="the talking drum recording's zip")
    t = sub.add_parser("train")
    t.add_argument("shards")
    t.add_argument("out")
    t.add_argument("--init", required=True)
    t.add_argument("--init-levels", required=True)
    t.add_argument("--minutes", type=float, default=320)
    t.add_argument("--batch", type=int, default=24)
    t.add_argument("--crop", type=float, default=8.0)
    t.add_argument("--lr", type=float, default=1.5e-4)
    t.add_argument("--mixup", type=float, default=0.3)
    t.add_argument("--soft-weight", type=float, default=0.35)
    t.add_argument("--level-weight", type=float, default=0.08)
    t.add_argument("--seed", type=int, default=0)
    e = sub.add_parser("evaluate")
    e.add_argument("part")
    e.add_argument("out")
    e.add_argument("--model", required=True)
    e.add_argument("--work", default="/tmp/ear2-work")
    r = sub.add_parser("report")
    r.add_argument("scores")
    r.add_argument("out")
    for p in (g, t, e):
        p.add_argument("--repo")
        p.add_argument("--weights")
        p.add_argument("--openmic")
        p.add_argument("--rirs")
        p.add_argument("--slakh")
        p.add_argument("--solos")
        p.add_argument("--irmas")
        p.add_argument("--musdb")
    args = ap.parse_args(argv)
    {"gather": gather, "train": train, "evaluate": evaluate, "report": report}[args.cmd](args)


if __name__ == "__main__":
    main()
