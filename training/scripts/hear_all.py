"""Hear everything that is playing: the whole ear retrained on real songs, judged on real songs only.

    python training/scripts/hear_all.py DATA_DIR OUT_DIR --repo EFFICIENTAT_DIR --weights MN10_AS.pt
        [--rirs DIR] [--irmas ZIP] [--musdb DIR] [--minutes 200] [--limit N]

Why this exists (Daniel, 23 Dec 2026): a worship medley with piano, a singer, a pad and light drums
played to the app named only drums. Round 6 trains a small head on a frozen ear and keeps only names
it is very sure of; on real songs heard through a church it finds a piano in 31% of the clips that
have one (docs/church-bench/band-head.md). A head on a frozen ear cannot learn what a church does to
the sound, so here the ear itself (EfficientAT mn10, the network the app already runs) is trained on
real songs as a phone hears them: as recorded, through a church, and played from a phone speaker.

Data, nothing kept in the repository:
- OpenMIC-2018 (CC BY 4.0 labels; 10 s clips of real songs with crowd labels for 20 instruments and a
  mask for which were asked). Train file: training, except track ids ending in 0, which set the
  thresholds. Test file: reported only, never trained or tuned on.
- ChurchIR (CC BY 4.0) measured church rooms for the church path.
- IRMAS testing part 1 (CC BY-NC-SA 3.0) and MUSDB18 7-second previews (research use): measured
  only, never trained on or shipped.

Rules for the figures, so each one can be checked:
- A clip is "named" for an instrument when the model's score reaches that instrument's threshold.
- Threshold per instrument: the lowest at which the validation clips (all three ways of hearing
  together) reach 85% of calls right with at least 10 right; none means the instrument does not pass.
- Found when playing = recall over clips where the label says it plays. Named when not playing = the
  share of clips without it that still name it. Right when named = precision. Only clips where the
  dataset asked about that instrument count.
- "AudioSet outputs" are the retrained network's original AudioSet classes, which were not trained here but
  read the retrained features; thresholds are set the same way. They are not the app's ear before this
  work: that is the round 6 reader, measured in docs/church-bench/band-head.md.
"""

import argparse
import io
import json
import os
import sys
import time
import zipfile

import numpy as np
from scipy.signal import resample_poly

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
from eti_training import augment, church_path  # noqa: E402
import slakh_mix as skm  # noqa: E402
import solo_mix as sm  # noqa: E402

RATE = 32000
CLIP = 10 * RATE
CLASSES = ["accordion", "banjo", "bass", "cello", "clarinet", "cymbals", "drums", "flute", "guitar", "mallet_percussion", "mandolin",
           "organ", "piano", "saxophone", "synthesizer", "trombone", "trumpet", "ukulele", "violin", "voice", "talking_drum",
           "strings", "brass", "winds", "orchestra"]
# OpenMIC asks about the first 20. A talking drum is taken as absent from its songs (Free Music Archive
# songs, where one is rare); the ear learns it from solo recordings mixed into those songs.
OPENMIC = 20
# What each OpenMIC class is called to a volunteer. Synthesizer is the nearest label OpenMIC has to a pad.
SAY = {"voice": "singing", "piano": "piano", "synthesizer": "synth or pad", "organ": "organ", "guitar": "guitar", "bass": "bass guitar",
       "drums": "drums", "cymbals": "cymbals", "saxophone": "saxophone", "trumpet": "trumpet", "trombone": "trombone", "flute": "flute",
       "clarinet": "clarinet", "violin": "violin", "cello": "cello", "accordion": "accordion", "banjo": "banjo", "mandolin": "mandolin",
       "ukulele": "ukulele", "mallet_percussion": "mallets", "talking_drum": "talking drum", "strings": "string section",
       "brass": "brass section", "winds": "wind section", "orchestra": "orchestra"}
# The unchanged ear's AudioSet classes read as each instrument, by their names in AudioSet's ontology.
AUDIOSET = {"voice": ["Singing", "Choir", "Male singing", "Female singing", "Child singing", "Synthetic singing", "Rapping", "Humming", "Yodeling", "Chant"],
            "piano": ["Piano", "Electric piano"], "synthesizer": ["Synthesizer", "Sampler"], "organ": ["Organ", "Electronic organ", "Hammond organ"],
            "guitar": ["Guitar", "Electric guitar", "Acoustic guitar", "Steel guitar, slide guitar", "Tapping (guitar technique)", "Strum"],
            "bass": ["Bass guitar"], "drums": ["Drum kit", "Drum", "Snare drum", "Bass drum", "Drum machine", "Rimshot", "Drum roll"],
            "cymbals": ["Cymbal", "Hi-hat", "Crash cymbal"], "saxophone": ["Saxophone", "Alto saxophone", "Soprano saxophone"], "trumpet": ["Trumpet"],
            "trombone": ["Trombone"], "flute": ["Flute"], "clarinet": ["Clarinet"], "violin": ["Violin, fiddle", "Pizzicato"], "cello": ["Cello"],
            "accordion": ["Accordion"], "banjo": ["Banjo"], "mandolin": ["Mandolin"], "ukulele": ["Ukulele"],
            "mallet_percussion": ["Mallet percussion", "Marimba, xylophone", "Glockenspiel", "Vibraphone", "Steelpan"], "talking_drum": [],
            "strings": ["Bowed string instrument", "String section", "Violin, fiddle", "Cello", "Double bass"],
            "brass": ["Brass instrument", "French horn", "Trumpet", "Trombone"],
            "winds": ["Wind instrument, woodwind instrument", "Flute", "Clarinet", "Saxophone"],
            "orchestra": ["Orchestra", "String section", "Bowed string instrument", "Brass instrument", "Wind instrument, woodwind instrument"]}
# Sections a listener names as one: any of the members playing means the section is playing. Songs labelled
# only for some instruments (OpenMIC, solos) can say a section is playing, never that it is not, because a
# viola, horn or oboe has no label of its own there; Slakh songs label every track and say both.
FAMILY = {"strings": ("violin", "cello"), "brass": ("trumpet", "trombone"), "winds": ("saxophone", "flute", "clarinet"),
          "orchestra": ("violin", "cello", "trumpet", "trombone", "saxophone", "flute", "clarinet")}
# Share of training clips drawn from Slakh songs instead of OpenMIC songs, when Slakh is given.
SLAKH_SHARE = 0.35
SLAKH_DRAWS = 3


def families(y, known):
    """A partly labelled clip's section labels: playing where a member plays, otherwise unknown."""
    y, known = y.copy(), known.copy()
    for f, members in FAMILY.items():
        i = CLASSES.index(f)
        on = any(y[CLASSES.index(m)] > 0 and known[CLASSES.index(m)] > 0 for m in members)
        y[i], known[i] = (1.0, 1.0) if on else (0.0, 0.0)
    return y, known
PRECISION = 0.85
MIN_RIGHT = 10
HOW = ["as recorded", "phone speaker", "church"]
SEEDS = {"train": 1_000_000, "valid": 2_000_000, "test": 3_000_000, "irmas": 4_000_000, "musdb": 5_000_000}
IRMAS = {"voi": "voice", "pia": "piano", "org": "organ", "gac": "guitar", "gel": "guitar", "sax": "saxophone", "tru": "trumpet",
         "vio": "violin", "flu": "flute", "cla": "clarinet", "cel": "cello"}


def to_rate(x, sr, rate=RATE):
    if x.ndim > 1:
        x = x.mean(axis=1)
    g = np.gcd(int(sr), rate)
    return resample_poly(x, rate // g, int(sr) // g).astype(np.float32)


def fit(x, n=CLIP):
    """Exactly n samples: short clips are padded with silence, long ones cut."""
    return np.pad(x, (0, max(0, n - len(x))))[:n]


def phone_speaker(x, rate, rng):
    """Music played from a phone's own small speaker in an ordinary room, heard by a phone microphone.

    A phone speaker gives almost nothing under 300 to 500 Hz, has a peaky upper middle and compresses
    hard when it is turned up; that is how Daniel tested the app on 23 Dec 2026."""
    low = float(rng.uniform(280.0, 550.0))
    high = float(rng.uniform(9000.0, 14000.0))
    bells = [(float(np.exp(rng.uniform(np.log(800.0), np.log(6000.0)))), float(rng.uniform(-6.0, 8.0)), float(rng.uniform(1.0, 3.0))) for _ in range(3)]

    def gain(f):
        f = np.maximum(f, 1e-3)
        g = 1.0 / np.sqrt(1.0 + (low / f) ** 8) / np.sqrt(1.0 + (f / high) ** 6)
        for c, db, q in bells:
            g = g * church_path._bell(f, c, db, q)
        return g

    y = church_path._filter(np.asarray(x, np.float64), rate, gain)
    y = church_path.pa_limiter(y, rng, float(rng.uniform(0.0, 12.0)))
    ir = augment.synthetic_room_response(float(rng.uniform(0.3, 0.9)), rate, rng, direct_to_reverberant_db=float(rng.uniform(0.0, 12.0)))
    y = augment.fft_convolve(y, ir / max(float(np.max(np.abs(ir))), 1e-9))[: len(y)]
    y = church_path.congregation(y, rate, rng, snr_db=float(rng.uniform(15.0, 40.0)), hum_chance=0.1, clap_chance=0.0)
    return church_path.phone_mic(y, rate, rng)


def hear(x, how, rng, rirs):
    """One clip heard one way, at a fixed peak so level is no clue."""
    if how == "phone speaker":
        x = phone_speaker(x, RATE, rng)
    elif how == "church":
        x = church_path.through_church(x, RATE, rng, rirs=rirs)
    x = np.asarray(x, np.float32)
    return x / max(1e-6, float(np.max(np.abs(x)))) * 0.5


def openmic_rows(path):
    """(track id, mp3 bytes, true, mask) for every row of one OpenMIC parquet file."""
    import pyarrow.parquet as pq

    out = []
    for batch in pq.ParquetFile(path).iter_batches(batch_size=256, columns=["filename", "mp3_bytes", "true", "mask"]):
        for r in batch.to_pylist():
            true = np.append(np.asarray(r["true"], np.float32), np.zeros(len(CLASSES) - OPENMIC, np.float32))
            mask = np.append(np.asarray(r["mask"], np.float32), np.ones(len(CLASSES) - OPENMIC, np.float32))
            # OpenMIC's true is a probability; sections follow the members it calls playing (>= 0.5).
            on, mask = families((true >= 0.5).astype(np.float32), mask)
            true = np.where(on > 0, 1.0, true).astype(np.float32)
            out.append((str(r["filename"]), r["mp3_bytes"], true, mask))
    return out


def decode(mp3):
    import soundfile as sf

    x, sr = sf.read(io.BytesIO(mp3), dtype="float32")
    return fit(to_rate(x, sr))


def load_rirs(folder):
    import glob

    import soundfile as sf

    out = []
    for f in sorted(glob.glob(os.path.join(folder, "**", "*.wav"), recursive=True)):
        try:
            x, sr = sf.read(f, dtype="float32", always_2d=True)
        except Exception as e:  # a damaged file is skipped, not fatal
            print(f"  skipped {f}: {e}", flush=True)
            continue
        x = to_rate(x[:, :1], sr)
        start = max(0, int(np.argmax(np.abs(x))) - int(0.002 * RATE))
        x = x[start : start + 4 * RATE]
        if len(x) > RATE // 10 and np.max(np.abs(x)) > 0:
            out.append(x.astype(np.float64))
    print(f"measured rooms: {len(out)}", flush=True)
    return out


def build(repo, weights):
    import torch

    sys.path.insert(0, repo)
    here = os.getcwd()
    os.chdir(repo)  # EfficientAT reads its class list by a relative path when imported
    from models.mn.model import get_model  # noqa: E402

    os.chdir(here)
    net = get_model(width_mult=1.0, pretrained_name=None)
    net.load_state_dict(torch.load(weights, map_location="cpu"))
    import export_efficientat_onnx as ex

    return net, ex


def audioset_index(repo):
    """Per instrument, the indices of its AudioSet classes, from the label file EfficientAT ships."""
    import csv
    import glob

    path = next(iter(glob.glob(os.path.join(repo, "**", "class_labels_indices.csv"), recursive=True)), None)
    if path is None:
        raise SystemExit("EfficientAT's class_labels_indices.csv was not found")
    with open(path) as f:
        names = {r["display_name"]: int(r["index"]) for r in csv.DictReader(f)}
    out = {}
    for c, want in AUDIOSET.items():
        missing = [w for w in want if w not in names]
        if missing:
            print(f"  AudioSet names not found for {c}: {missing}", flush=True)
        out[c] = [names[w] for w in want if w in names]
    return out


class Ear:
    """The app's ear (front end and mn10) with a new output per instrument on its pooled embedding."""

    def __init__(self, repo, weights):
        import torch
        import torch.nn as nn

        net, ex = build(repo, weights)
        import torchaudio

        fmax = RATE // 2 - 2000 // 2
        mel, _ = torchaudio.compliance.kaldi.get_mel_banks(128, 1024, RATE, 0.0, fmax, vtln_low=100.0, vtln_high=-500.0, vtln_warp_factor=1.0)
        mel = nn.functional.pad(mel, (0, 1), mode="constant", value=0)

        class Model(nn.Module):
            def __init__(self):
                super().__init__()
                self.front = ex.ConvFrontEnd(mel)
                self.net = net
                self.drop = nn.Dropout(0.2)
                self.head = nn.Linear(960, len(CLASSES))

            def forward(self, audio):
                spec = self.front(audio).unsqueeze(1)
                audioset, emb = self.net(spec)
                n = audio.shape[0]
                return self.head(self.drop(emb.reshape(n, -1))), audioset.reshape(n, -1)

        self.model = Model()
        with torch.no_grad():
            _, emb = net(self.model.front(torch.zeros(1, RATE)).unsqueeze(1))
        if emb.numel() != 960:
            self.model.head = nn.Linear(emb.numel(), len(CLASSES))
        self.audioset = audioset_index(repo)


def with_solo(x, y, mask, solos, rng):
    """A training clip changed by a solo: added to the song (30%), heard alone (10%), or left as it is."""
    r = rng.random()
    if solos is None or r >= 0.4:
        return x, y, mask
    # Synthesised parts are 40% of solos: half pads, the rest organs and talking drums (solo_mix.draw).
    solo, label, tags = sm.draw(solos, CLIP, RATE, rng, pad_share=0.4)
    sy, sk = solo_families(*sm.solo_labels(label, tags, CLASSES))
    if r < 0.1:
        return solo, sy, sk
    # The song's own labels stand, except where the solo makes them unknowable; the solo's instrument is now on.
    on = sy > 0
    return sm.mix(x, solo, rng), np.maximum(y, sy), np.where(on, 1.0, mask * sk).astype(np.float32)


def load_grown(model, state):
    """Load an earlier run's weights; outputs it did not have (new sections) start fresh, the rest carry over."""
    import torch

    w, b = state.get("head.weight"), state.get("head.bias")
    if w is not None and w.shape[0] < model.head.weight.shape[0]:
        hw, hb = model.head.weight.detach().clone(), model.head.bias.detach().clone()
        hw[: w.shape[0]], hb[: w.shape[0]] = w, b
        # A section starts from the mean of its members' outputs, a better start than random.
        for f, members in FAMILY.items():
            ix = [CLASSES.index(m) for m in members]
            hw[CLASSES.index(f)], hb[CLASSES.index(f)] = w[ix].mean(0), b[ix].max()
        state = dict(state, **{"head.weight": hw, "head.bias": hb})
    model.load_state_dict(state)
    return model


def solo_families(sy, sk):
    """A solo's section labels: on where its instrument is a member; heard alone, otherwise as the solo says."""
    sy, sk = sy.copy(), sk.copy()
    for f, members in FAMILY.items():
        i = CLASSES.index(f)
        if any(sy[CLASSES.index(m)] > 0 for m in members):
            sy[i], sk[i] = 1.0, 1.0
        elif any(sk[CLASSES.index(m)] == 0 for m in members):
            sk[i] = 0.0
    return sy, sk


def train(ear, rows, rirs, minutes, batch, out_dir, solos=None, slakh=None):
    """Masked binary cross-entropy over the asked labels; each clip heard a random way each time."""
    import torch
    from torch.utils.data import DataLoader, Dataset

    class Clips(Dataset):
        def __len__(self):
            return len(rows)

        def __getitem__(self, i):
            rng = np.random.default_rng((SEEDS["train"] + i) * 7919 + int(time.time() * 1e6) % 100000)
            if slakh and rng.random() < SLAKH_SHARE:
                # A fully labelled real arrangement: the ear also learns what is not playing, sections included.
                x, y, mask = skm.draw(slakh[int(rng.integers(len(slakh)))], CLASSES, CLIP, rng)
            else:
                x = decode(rows[i][1])
                # A small time shift, so where a clip starts is no clue.
                x = np.roll(x, int(rng.integers(0, RATE)))
                x, y, mask = with_solo(x, (rows[i][2] >= 0.5).astype(np.float32), rows[i][3], solos, rng)
            how = rng.choice(HOW, p=[0.3, 0.25, 0.45])
            x = hear(x, how, rng, rirs)
            return torch.from_numpy(x), torch.from_numpy(y), torch.from_numpy(np.asarray(mask, np.float32))

    loader = DataLoader(Clips(), batch_size=batch, shuffle=True, num_workers=3, drop_last=True, persistent_workers=True, prefetch_factor=4)
    m = ear.model
    m.train()
    head = list(m.head.parameters())
    body = [p for n, p in m.named_parameters() if not n.startswith("head.")]
    opt = torch.optim.AdamW([{"params": body, "lr": 1e-4}, {"params": head, "lr": 1e-3}], weight_decay=1e-4)
    base = [g["lr"] for g in opt.param_groups]
    start = time.time()
    step, epoch, done = 0, 0, False
    while not done:
        epoch += 1
        for x, y, mask in loader:
            frac = (time.time() - start) / (minutes * 60)
            if frac >= 1:
                done = True
                break
            warm = min(1.0, (step + 1) / 200)
            for g, b in zip(opt.param_groups, base):
                g["lr"] = b * warm * max(0.02, 1 - frac)
            logits, _ = m(x)
            loss = (torch.nn.functional.binary_cross_entropy_with_logits(logits, y, reduction="none") * mask).sum() / mask.sum().clamp(min=1)
            opt.zero_grad()
            loss.backward()
            opt.step()
            step += 1
            if step % 50 == 0:
                print(f"epoch {epoch} step {step} loss {loss.item():.4f} minutes {(time.time() - start) / 60:.1f}", flush=True)
            if step % 1000 == 0:
                torch.save(m.state_dict(), os.path.join(out_dir, "ear.pt"))
    torch.save(m.state_dict(), os.path.join(out_dir, "ear.pt"))
    # The loader's three workers would otherwise keep their memory and CPU through the measuring.
    del loader
    return {"steps": step, "epochs": epoch, "minutes": round((time.time() - start) / 60, 1)}


def score(ear, clips, batch=8):
    """New scores (sigmoid, per class) and the unchanged ear's AudioSet reading (max over each class's AudioSet outputs).

    `clips` is any iterable of 1-D arrays; it is read batch by batch so a whole test set never sits in memory."""
    import torch

    m = ear.model
    m.eval()
    new, old, buf = [], [], []

    def run():
        x = torch.from_numpy(np.stack(buf))
        logits, audioset = m(x)
        new.append(torch.sigmoid(logits).numpy())
        a = torch.sigmoid(audioset).numpy()
        old.append(np.stack([a[:, ear.audioset[c]].max(axis=1) if ear.audioset[c] else np.zeros(len(a)) for c in CLASSES], axis=1))
        buf.clear()

    with torch.no_grad():
        for x in clips:
            buf.append(x)
            if len(buf) == batch:
                run()
        if buf:
            run()
    return np.concatenate(new), np.concatenate(old)


def _heard_row(job):
    mp3, how, seed = job
    return hear(decode(mp3), how, np.random.default_rng(seed), RIRS)


RIRS = None


def bounded(pool, fn, jobs, chunk=48):
    """pool.imap with a cap on clips waiting: the workers make clips faster than the network scores them,
    and an unbounded queue of 1.3 MB clips filled a runner's memory until it stopped answering (23 Dec 2026)."""
    for i in range(0, len(jobs), chunk):
        yield from pool.map(fn, jobs[i : i + chunk])


def heard_set(ear, rows, how, seed):
    """Scores for every row heard one way; the hearing runs in three processes beside the network."""
    import multiprocessing as mp

    jobs = [(r[1], how, seed + j) for j, r in enumerate(rows)]
    with mp.get_context("fork").Pool(3) as pool:
        n, o = score(ear, bounded(pool, _heard_row, jobs))
    return n, o, np.stack([(r[2] >= 0.5).astype(np.float32) for r in rows]), np.stack([r[3] for r in rows])


SOLO_TEST, SONGS = [], None
TEST_PADS = 80


def _solo_row(job):
    i, how, seed, alone = job
    rng = np.random.default_rng(seed)
    if i < len(SOLO_TEST):
        x, label, tags, _ = SOLO_TEST[i]
        solo = sm.segment(x, CLIP, rng)
    else:
        solo, label, tags = sm.pad(CLIP, RATE, rng), "Pad", []
    sy, sk = solo_families(*sm.solo_labels(label, tags, CLASSES))
    if alone:
        clip, y, k = solo, sy, sk
    else:
        r = SONGS[(i * 7919) % len(SONGS)]
        clip = sm.mix(decode(r[1]), solo, rng)
        y = np.maximum((r[2] >= 0.5).astype(np.float32), sy)
        k = np.where(sy > 0, 1.0, r[3] * sk).astype(np.float32)
    return hear(clip, how, rng, RIRS), y, k, label


def solo_set(ear, how, seed, alone, solos, songs):
    """Solos (and synthesised pads) heard alone or mixed into a real song, one way."""
    import multiprocessing as mp

    global SOLO_TEST, SONGS
    SOLO_TEST, SONGS = solos, songs
    jobs = [(i, how, seed + i, alone) for i in range(len(SOLO_TEST) + TEST_PADS)]
    ys, ks, labels = [], [], []

    def clips(it):
        for a, y, k, label in it:
            ys.append(y), ks.append(k), labels.append(label)
            yield a

    with mp.get_context("fork").Pool(3) as pool:
        n, o = score(ear, clips(bounded(pool, _solo_row, jobs)))
    return n, o, np.stack(ys), np.stack(ks), labels


SLAKH_SONGS = []


def _slakh_row(job):
    i, how, seed = job
    rng = np.random.default_rng(seed)
    song = SLAKH_SONGS[i // SLAKH_DRAWS]
    # The first draw of each song is the whole arrangement as rendered; the others are line-ups from it.
    x, y, k = skm.draw(song, CLASSES, CLIP, rng, keep_all=(i % SLAKH_DRAWS == 0))
    return hear(x, how, rng, RIRS), y, k


def slakh_set(ear, songs, how, seed):
    """Fixed draws from held-out Slakh songs heard one way, with their full answer key."""
    import multiprocessing as mp

    global SLAKH_SONGS
    SLAKH_SONGS = songs
    jobs = [(i, how, seed + i) for i in range(len(songs) * SLAKH_DRAWS)]
    ys, ks = [], []

    def clips(it):
        for a, y, k in it:
            ys.append(y), ks.append(k)
            yield a

    with mp.get_context("fork").Pool(3) as pool:
        n, o = score(ear, clips(bounded(pool, _slakh_row, jobs)))
    return n, o, np.stack(ys), np.stack(ks)


def pick(p, y, known):
    """The lowest threshold reaching PRECISION with at least MIN_RIGHT right calls, or None."""
    k = known > 0
    p, y = p[k], y[k]
    order = np.argsort(-p)
    tp = np.cumsum(y[order])
    n = np.arange(1, len(order) + 1)
    ok = np.flatnonzero((tp / n >= PRECISION) & (tp >= MIN_RIGHT))
    if not len(ok):
        return None
    return float(p[order][ok[-1]])


def ranking(p, y, known):
    """Average precision: how well the scores put clips with the instrument above clips without it, at every bar."""
    k = known > 0
    p, y = p[k], y[k]
    if y.sum() == 0 or y.sum() == len(y):
        return None
    order = np.argsort(-p)
    hits = y[order]
    return round(float((np.cumsum(hits) / np.arange(1, len(hits) + 1))[hits > 0].mean()), 3)


def measure(p, y, known, t):
    k = known > 0
    if k.sum() == 0:
        return None
    if t is None:
        return {"playing": int((y[k] > 0).sum()), "not_playing": int((y[k] == 0).sum()), "passes": False, "ap": ranking(p, y, known)}
    named = p[k] >= t
    on = y[k] > 0
    tp = int((named & on).sum())
    return {"playing": int(on.sum()), "not_playing": int((~on).sum()), "found": round(tp / max(1, on.sum()), 3),
            "named_when_not": round(int((named & ~on).sum()) / max(1, (~on).sum()), 3), "right_when_named": round(tp / max(1, named.sum()), 3),
            "passes": True, "ap": ranking(p, y, known)}


def irmas_set(zip_path, how, seed, rirs, limit=0):
    """IRMAS testing part 1: each excerpt with the instruments its label file names as predominant."""
    clips, ys = [], []
    import soundfile as sf

    with zipfile.ZipFile(zip_path) as z:
        wavs = sorted(n for n in z.namelist() if n.endswith(".wav"))
        for j, name in enumerate(wavs[: limit or None]):
            lab = name[:-4] + ".txt"
            if lab not in z.namelist():
                continue
            tags = {t.strip() for t in z.read(lab).decode("utf-8", "ignore").split()}
            x, sr = sf.read(io.BytesIO(z.read(name)), dtype="float32")
            x = to_rate(x, sr)
            y = np.zeros(len(CLASSES), np.float32)
            for t in tags:
                if t in IRMAS:
                    y[CLASSES.index(IRMAS[t])] = 1
            for k in range(0, max(1, len(x) - CLIP // 2), CLIP):
                clips.append(hear(fit(x[k : k + CLIP]), how, np.random.default_rng(seed + j * 10 + k // CLIP), rirs))
                ys.append(y)
    return clips, np.stack(ys)


def musdb_set(folder, how, seed, rirs):
    """MUSDB18 7 s previews, each heard four times: the full mix, then the mix with the singer, the drums
    or the bass taken out. The stems are real recordings, so taking one out gives a real song in which
    that part is known not to play."""
    import subprocess

    import soundfile as sf

    clips, ys, ks = [], [], []
    names = sorted(f for f in os.listdir(folder) if f.endswith(".stem.mp4"))
    tmp = os.path.join(folder, "_wav")
    os.makedirs(tmp, exist_ok=True)
    stems = {1: "drums", 2: "bass", 3: "other", 4: "voice"}
    for j, name in enumerate(names):
        got = {}
        for s, what in stems.items():
            w = os.path.join(tmp, f"{j}_{what}.wav")
            if not os.path.exists(w):
                subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", os.path.join(folder, name), "-map", f"0:{s}", "-ac", "1", w], check=False)
            if os.path.exists(w):
                x, sr = sf.read(w, dtype="float32")
                got[what] = fit(to_rate(x, sr))
        if len(got) < 4:
            continue
        full = sum(got.values())
        for idx, out in enumerate((None, "voice", "drums", "bass")):
            mix = full - got[out] if out else full
            y = np.zeros(len(CLASSES), np.float32)
            k = np.zeros(len(CLASSES), np.float32)
            for what in ("voice", "drums", "bass"):
                # A part counts as playing when its stem is within 30 dB of the mix it is in.
                on = what != out and 10 * np.log10((np.mean(got[what] ** 2) + 1e-12) / (np.mean(mix**2) + 1e-12)) > -30
                y[CLASSES.index(what)] = float(on)
                k[CLASSES.index(what)] = 1
            clips.append(hear(mix, how, np.random.default_rng(seed + j * 4 + idx), rirs))
            ys.append(y)
            ks.append(k)
    return clips, np.stack(ys), np.stack(ks)


def table(results, title):
    lines = [f"### {title}", "",
             "| Instrument | Heard | AudioSet outputs: found / named when not | New outputs: found / named when not | New outputs: right when named | Ranking AudioSet / new |",
             "| --- | --- | --- | --- | --- | --- |"]

    def cell(m):
        if not m:
            return "not asked"
        if not m.get("passes"):
            return "does not pass"
        return f"{m['found']:.0%} / {m['named_when_not']:.0%}"

    for c in CLASSES:
        for how in results:
            b, a = results[how]["before"].get(c), results[how]["after"].get(c)
            if not a or not a.get("playing"):
                continue
            ra = f"{a['right_when_named']:.0%} ({a['playing']} playing)" if a.get("passes") else f"- ({a['playing']} playing)"
            fmt = lambda v: "-" if v is None else f"{v:.2f}"  # noqa: E731
            ap = f"{fmt((b or {}).get('ap'))} / {fmt(a.get('ap'))}"
            lines.append(f"| {SAY[c]} | {how} | {cell(b)} | {cell(a)} | {ra} | {ap} |")
    return "\n".join(lines) + "\n"


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("data")
    ap.add_argument("out")
    ap.add_argument("--repo", required=True)
    ap.add_argument("--weights", required=True)
    ap.add_argument("--openmic", required=True, help="folder holding the OpenMIC train and test parquet files")
    ap.add_argument("--rirs")
    ap.add_argument("--irmas")
    ap.add_argument("--musdb")
    ap.add_argument("--init", help="an ear.pt from an earlier run to go on training from, instead of the AudioSet weights alone")
    ap.add_argument("--solos", help="folder fetch_solos.py filled: solos are mixed into songs to train and measured on held-back ones")
    ap.add_argument("--slakh", help="folder fetch_slakh_ear.py filled: fully labelled arrangements to train on, set bars and measure")
    ap.add_argument("--minutes", type=float, default=200)
    ap.add_argument("--batch", type=int, default=12)
    ap.add_argument("--limit", type=int, default=0, help="rows per set; a small number checks the pipeline")
    args = ap.parse_args(argv)
    import torch

    torch.set_num_threads(4)
    os.makedirs(args.out, exist_ok=True)
    files = {k: next(os.path.join(args.openmic, f) for f in os.listdir(args.openmic) if f.endswith(".parquet") and k in f) for k in ("train", "test")}
    train_rows = openmic_rows(files["train"])
    test_rows = openmic_rows(files["test"])
    valid = [r for r in train_rows if r[0].split("_")[0].endswith("0")]
    fit_rows = [r for r in train_rows if not r[0].split("_")[0].endswith("0")]
    if args.limit:
        fit_rows, valid, test_rows = fit_rows[: args.limit * 4], valid[: args.limit], test_rows[: args.limit]
    print(f"train {len(fit_rows)} valid {len(valid)} test {len(test_rows)}", flush=True)
    global RIRS
    rirs = RIRS = load_rirs(args.rirs) if args.rirs else None
    ear = Ear(args.repo, args.weights)
    if args.init and os.path.exists(args.init):
        # Going on from an earlier run keeps what it learned; the new run adds passes and solos.
        load_grown(ear.model, torch.load(args.init, map_location="cpu"))
        print(f"going on from {args.init}", flush=True)
    solos = sm.load_solos(args.solos, RATE, "train") if args.solos else None
    solo_valid = sm.load_solos(args.solos, RATE, "valid") if args.solos else []
    solo_test = sm.load_solos(args.solos, RATE, "test") if args.solos else []
    if args.solos:
        print(f"solos: {len(solos)} to train, {len(solo_valid)} to set thresholds, {len(solo_test)} held back", flush=True)
    slakh_train = skm.load(args.slakh, "train") if args.slakh else []
    slakh_valid = skm.load(args.slakh, "validation") if args.slakh else []
    slakh_test = skm.load(args.slakh, "test") if args.slakh else []
    if args.limit:
        slakh_train, slakh_valid, slakh_test = slakh_train[: args.limit], slakh_valid[: args.limit // 4 + 1], slakh_test[: args.limit // 4 + 1]
    if args.slakh:
        print(f"Slakh songs: {len(slakh_train)} to train, {len(slakh_valid)} to set thresholds, {len(slakh_test)} held back", flush=True)
    run = train(ear, fit_rows, rirs, args.minutes, args.batch, args.out, solos, slakh_train)
    print("trained", run, flush=True)

    # Thresholds from the validation clips, all three ways of hearing together.
    vp_new, vp_old, vy, vk = [], [], [], []
    slakh_keep = {}
    for how in HOW:
        n, o, y, k = heard_set(ear, valid, how, SEEDS["valid"] + HOW.index(how) * 100_000)
        vp_new.append(n), vp_old.append(o), vy.append(y), vk.append(k)
        if solo_valid:
            for alone in (False, True):
                n, o, y, k, _ = solo_set(ear, how, SEEDS["valid"] + 50_000 + HOW.index(how) * 100_000 + alone * 1_000_000, alone, solo_valid, valid)
                vp_new.append(n), vp_old.append(o), vy.append(y), vk.append(k)
        if slakh_valid:
            n, o, y, k = slakh_set(ear, slakh_valid, how, SEEDS["valid"] + 70_000 + HOW.index(how) * 100_000)
            vp_new.append(n), vp_old.append(o), vy.append(y), vk.append(k)
            slakh_keep.update({f"slakh_valid_{how.replace(' ', '_')}_{w}": v for w, v in (("new", n), ("old", o), ("y", y), ("known", k))})
    vp_new, vp_old, vy, vk = (np.concatenate(a) for a in (vp_new, vp_old, vy, vk))
    t_new = {c: pick(vp_new[:, i], vy[:, i], vk[:, i]) for i, c in enumerate(CLASSES)}
    t_old = {c: pick(vp_old[:, i], vy[:, i], vk[:, i]) for i, c in enumerate(CLASSES)}

    keep = {"valid_new": vp_new, "valid_old": vp_old, "valid_y": vy, "valid_known": vk}
    keep.update(slakh_keep)
    report = {"run": run, "thresholds": t_new, "before_thresholds": t_old, "openmic_test": {}, "irmas": {}, "musdb": {}, "solo_in_song": {}, "solo_alone": {}, "slakh_test": {}}
    for how in HOW:
        n, o, y, k = heard_set(ear, test_rows, how, SEEDS["test"] + HOW.index(how) * 100_000)
        tag = how.replace(" ", "_")
        keep.update({f"test_{tag}_new": n, f"test_{tag}_old": o, f"test_{tag}_y": y, f"test_{tag}_known": k})
        report["openmic_test"][how] = {"after": {c: measure(n[:, i], y[:, i], k[:, i], t_new[c]) for i, c in enumerate(CLASSES)},
                                       "before": {c: measure(o[:, i], y[:, i], k[:, i], t_old[c]) for i, c in enumerate(CLASSES)}}
        print(f"OpenMIC test, {how}: done", flush=True)
    for how in HOW if slakh_test else ():
        n, o, y, k = slakh_set(ear, slakh_test, how, SEEDS["test"] + 70_000 + HOW.index(how) * 100_000)
        tag = f"slakh_test_{how.replace(' ', '_')}"
        keep.update({f"{tag}_new": n, f"{tag}_old": o, f"{tag}_y": y, f"{tag}_known": k})
        report["slakh_test"][how] = {"after": {c: measure(n[:, i], y[:, i], k[:, i], t_new[c]) for i, c in enumerate(CLASSES)},
                                     "before": {c: measure(o[:, i], y[:, i], k[:, i], t_old[c]) for i, c in enumerate(CLASSES)}}
        print(f"Slakh test, {how}: done", flush=True)
    if args.irmas and os.path.exists(args.irmas):
        for how in ("as recorded", "church"):
            clips, y = irmas_set(args.irmas, how, SEEDS["irmas"] + HOW.index(how) * 100_000, rirs, args.limit)
            n, o = score(ear, clips)
            del clips
            asked = np.zeros_like(y)
            asked[:, [CLASSES.index(c) for c in set(IRMAS.values())]] = 1
            # IRMAS names only the instruments that lead, so a name it leaves out may still be playing:
            # only found when playing is reported from it.
            report["irmas"][how] = {"after": {c: measure(n[:, i], y[:, i], asked[:, i], t_new[c]) for i, c in enumerate(CLASSES)},
                                    "before": {c: measure(o[:, i], y[:, i], asked[:, i], t_old[c]) for i, c in enumerate(CLASSES)}}
    if args.musdb and os.path.isdir(args.musdb):
        for how in HOW:
            clips, y, k = musdb_set(args.musdb, how, SEEDS["musdb"] + HOW.index(how) * 100_000, rirs)
            n, o = score(ear, clips)
            report["musdb"][how] = {"after": {c: measure(n[:, i], y[:, i], k[:, i], t_new[c]) for i, c in enumerate(CLASSES)},
                                    "before": {c: measure(o[:, i], y[:, i], k[:, i], t_old[c]) for i, c in enumerate(CLASSES)}}

    if solo_test:
        for name, alone in (("solo_in_song", False), ("solo_alone", True)):
            for how in HOW:
                n, o, y, k, labels = solo_set(ear, how, SEEDS["musdb"] + 50_000 + HOW.index(how) * 100_000 + alone * 1_000_000, alone, solo_test, test_rows)
                tag = f"{name}_{how.replace(' ', '_')}"
                keep.update({f"{tag}_new": n, f"{tag}_old": o, f"{tag}_y": y, f"{tag}_known": k, f"{tag}_label": np.array(labels)})
                report[name][how] = {"after": {c: measure(n[:, i], y[:, i], k[:, i], t_new[c]) for i, c in enumerate(CLASSES)},
                                     "before": {c: measure(o[:, i], y[:, i], k[:, i], t_old[c]) for i, c in enumerate(CLASSES)}}
    # Every score kept, so a bar can be re-chosen or a figure re-checked without training again.
    np.savez_compressed(os.path.join(args.out, "scores.npz"), **keep)
    with open(os.path.join(args.out, "hear-all.json"), "w") as f:
        json.dump(report, f, indent=1)
    md = ["# Hear everything: the ear retrained on real songs", "", f"Trained {run['minutes']} minutes, {run['steps']} steps.", "",
          "Found = found when playing. Named when not = share of clips without it that still name it.",
          "Ranking is average precision (1.00 is perfect): how well the scores separate clips with the instrument from clips without it, at any bar.", ""]
    md.append(table(report["openmic_test"], "OpenMIC-2018 test (real songs, never trained or tuned on)"))
    if report["musdb"]:
        md.append(table(report["musdb"], "MUSDB18 previews (real songs, as mixed and with the singer, drums or bass taken out of the stems)"))
    if report["slakh_test"]:
        md.append(table(report["slakh_test"], "Slakh2100 test songs (real arrangements rendered with sample libraries; every track labelled, sections included)"))
    if report["solo_in_song"]:
        md.append(table(report["solo_in_song"], "Held-back solo recordings and pads added to real test songs (talking drum and pads have no labelled song set)"))
        md.append(table(report["solo_alone"], "Held-back solo recordings heard alone (named when not = another instrument called this one)"))
    if report["irmas"]:
        md.append(table(report["irmas"], "IRMAS test (real recordings; only the leading instruments are labelled, so named when not is an upper bound)"))
    with open(os.path.join(args.out, "hear-all.md"), "w") as f:
        f.write("\n".join(md))

    # The trained ear as the app would run it: raw 32 kHz audio of any length in, one score per instrument out.
    m = ear.model.eval()

    class Export(torch.nn.Module):
        def __init__(self):
            super().__init__()
            self.m = m

        def forward(self, audio):
            return torch.sigmoid(self.m(audio)[0])

    torch.onnx.export(Export(), (torch.zeros(1, 5 * RATE),), os.path.join(args.out, "hear-all.onnx"), input_names=["audio"], output_names=["scores"],
                      dynamic_axes={"audio": {0: "n", 1: "t"}, "scores": {0: "n"}}, opset_version=17, dynamo=False)
    with open(os.path.join(args.out, "hear-all-classes.json"), "w") as f:
        json.dump({"classes": CLASSES, "thresholds": t_new, "rate": RATE}, f, indent=1)
    print("written", args.out, flush=True)


if __name__ == "__main__":
    main()
