"""How loud each part is against the others, read by the ear itself: a level output on the ear's own network.

    python training/scripts/ear_levels.py OUT_DIR --repo EFFICIENTAT --weights MN10.pt --init EAR.pt --slakh SLAKH_EAR
        --solos SOLOS --musdb MUSDB --rirs RIRS --mode frozen|tuned [--minutes 120]

The light splitter learned from scratch on composed scenes and reads real songs badly (drums 19 dB off). The
ear's network was trained on AudioSet and then on real songs, so it already hears parts in real music. Here it
learns one more output: each part's level at the seat against the loudest part, in dB (-40 when it is not
playing). Two ways are tried: "frozen" keeps the ear exactly as it is and adds a small layer on its pooled
features, so the phone gets levels from the same run of the network that names the instruments, at almost
no cost; "tuned" lets the network change too, as a separate file.

Training scenes: Slakh2100 arrangements (CC BY 4.0, every track labelled) with a singer from the CC0 and CC BY
solo recordings in three of four scenes, each part at a random level, every part through the same PA and
measured church room (linear, so each part's share at the seat is exact), then a phone and the congregation.

Measured on real songs: MUSDB18 previews (measuring only), as released and with the singer, drums, bass or the
rest moved by hand, so the singer is sometimes truly buried and sometimes on top. Reported per part: level
error against the truth (both against the loudest part), and the call a volunteer acts on most, "the singer
is more than 6 dB under the band", with its margin chosen on held-out Slakh scenes for 85% right when made.
"""

import argparse
import json
import os
import subprocess
import sys
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
from eti_training import church_path  # noqa: E402
import hear_all as ha  # noqa: E402
import slakh_mix as skm  # noqa: E402
import solo_mix as sm  # noqa: E402

RATE = ha.RATE
CLIP = ha.CLIP
PARTS = ["voice", "keys", "guitar", "bass", "drums", "other"]
FLOOR = -40.0
# The tone zones of packages/engine/src/tone.ts. Each part's share of a zone's power says which part to cut
# when that zone is too much (harsh, muddy, boxy): the part that carries it.
ZONES = [("Boom", 50, 160), ("Warmth", 160, 400), ("Body", 400, 1000), ("Clarity", 1000, 5000), ("Air", 5000, 16000)]
OUTPUTS = len(PARTS) * (1 + len(ZONES))
UNDER_DB = -6.0
KEYS = {"piano", "organ", "synthesizer", "mallet_percussion", "accordion"}


def part_of(group):
    on, unknown = set(group["on"]), set(group["unknown"])
    if "drums" in on or (not on and "drums" in unknown):
        return "drums"
    if "bass" in on:
        return "bass"
    if on & {"guitar", "banjo"}:
        return "guitar"
    if on & KEYS:
        return "keys"
    return "other"


def church_parts(parts, rng, rirs):
    """Every part through one PA and room (linear), then the phone and the crowd on the sum. Truth is at the seat."""
    seed = int(rng.integers(1 << 30))
    seat = {}
    for p, x in parts.items():
        r = np.random.default_rng(seed)
        seat[p] = church_path.room(church_path.pa_speaker(x.astype(np.float64), RATE, r), RATE, r, rirs)
    mix = sum(seat.values())
    peak = max(float(np.max(np.abs(mix))), 1e-9)
    heard = church_path.congregation(mix / peak * 0.5, RATE, rng, snr_db=float(rng.uniform(18.0, 40.0)), hum_chance=0.2, clap_chance=0.05)
    heard = church_path.phone_mic(heard, RATE, rng)
    return heard, seat


def zone_powers(x):
    spec = np.abs(np.fft.rfft(x)) ** 2
    f = np.fft.rfftfreq(len(x), 1 / RATE)
    return np.array([spec[(f >= lo) & (f < hi)].sum() for _, lo, hi in ZONES])


def truth(seat):
    """Each part's level against the loudest part, then each part's share of every zone's power, all in dB."""
    db = {p: 10 * np.log10(np.mean(np.square(x)) + 1e-12) for p, x in seat.items()}
    top = max(db.values())
    levels = [max(FLOOR, db[p] - top) if p in db else FLOOR for p in PARTS]
    zp = {p: zone_powers(x) for p, x in seat.items()}
    total = sum(zp.values()) + 1e-20
    shares = [max(FLOOR, float(10 * np.log10(zp[p][z] / total[z] + 1e-12))) if p in zp else FLOOR for p in PARTS for z in range(len(ZONES))]
    return np.array(levels + shares, np.float32)


def scene(song, singers, rng, rirs):
    folder, meta = song
    n_all = int(meta["seconds"] * meta["rate"])
    start = int(rng.integers(0, max(1, n_all - CLIP + 1)))
    parts = {}
    for g in meta["parts"]:
        if rng.random() > 0.75:
            continue
        x = skm._read(folder, g)[start : start + CLIP]
        x = np.pad(x, (0, CLIP - len(x))).astype(np.float64) * 10 ** (rng.uniform(-10.0, 6.0) / 20)
        p = part_of(g)
        parts[p] = parts.get(p, 0) + x
    if singers and (rng.random() < 0.75 or not parts):
        x, _, _, _ = singers[int(rng.integers(len(singers)))]
        v = sm.segment(x, CLIP, rng).astype(np.float64)
        band = sum(parts.values()) if parts else None
        if band is not None:
            # The singer from 15 dB under the band to 8 dB over it.
            v = v / max(np.sqrt(np.mean(v**2)), 1e-9) * np.sqrt(np.mean(band**2)) * 10 ** (rng.uniform(-15.0, 8.0) / 20)
        parts["voice"] = v
    heard, seat = church_parts(parts, rng, rirs)
    return heard.astype(np.float32), truth(seat)


class LevelEar:
    def __init__(self, args):
        import torch

        self.ear = ha.Ear(args.repo, args.weights)
        ha.load_grown(self.ear.model, torch.load(args.init, map_location="cpu"))
        self.mode = args.mode
        self.level = torch.nn.Sequential(torch.nn.Linear(960, 256), torch.nn.ReLU(), torch.nn.Dropout(0.1), torch.nn.Linear(256, OUTPUTS))
        with torch.no_grad():
            self.level[-1].bias.fill_(-12.0)

    def forward(self, audio):
        import torch

        m = self.ear.model
        ctx = torch.no_grad() if self.mode == "frozen" else torch.enable_grad()
        with ctx:
            spec = m.front(audio).unsqueeze(1)
            _, emb = m.net(spec)
        return self.level(emb.reshape(audio.shape[0], -1))


def train(le, songs, singers, rirs, minutes, batch, out):
    import torch
    from torch.utils.data import DataLoader, Dataset

    class Scenes(Dataset):
        def __len__(self):
            return 1_000_000

        def __getitem__(self, i):
            rng = np.random.default_rng(i * 7919 + int(time.time() * 1e6) % 100000)
            x, y = scene(songs[int(rng.integers(len(songs)))], singers, rng, rirs)
            return torch.from_numpy(x), torch.from_numpy(y)

    loader = DataLoader(Scenes(), batch_size=batch, shuffle=False, num_workers=3, persistent_workers=True, prefetch_factor=4)
    params = list(le.level.parameters())
    groups = [{"params": params, "lr": 1e-3}]
    if le.mode == "tuned":
        groups.append({"params": [p for n, p in le.ear.model.named_parameters() if not n.startswith("head.")], "lr": 5e-5})
        le.ear.model.train()
    else:
        le.ear.model.eval()
    opt = torch.optim.AdamW(groups, weight_decay=1e-4)
    base = [g["lr"] for g in opt.param_groups]
    le.level.train()
    start, step = time.time(), 0
    for x, y in loader:
        frac = (time.time() - start) / (minutes * 60)
        if frac >= 1:
            break
        for g, b in zip(opt.param_groups, base):
            g["lr"] = b * min(1.0, (step + 1) / 200) * max(0.02, 1 - frac)
        pred = le.forward(x)
        n = len(PARTS)
        loss = torch.nn.functional.smooth_l1_loss(pred[:, :n], y[:, :n], beta=2.0) + 0.5 * torch.nn.functional.smooth_l1_loss(pred[:, n:], y[:, n:], beta=2.0)
        opt.zero_grad()
        loss.backward()
        opt.step()
        step += 1
        if step % 50 == 0:
            print(f"step {step} loss {loss.item():.3f} minutes {(time.time() - start) / 60:.1f}", flush=True)
    del loader
    torch.save({"level": le.level.state_dict(), "ear": le.ear.model.state_dict() if le.mode == "tuned" else None}, os.path.join(out, "levels.pt"))
    return {"steps": step, "minutes": round((time.time() - start) / 60, 1)}


def predict(le, clips, batch=8):
    import torch

    le.ear.model.eval()
    le.level.eval()
    out, buf = [], []
    with torch.no_grad():
        for x in clips:
            buf.append(x)
            if len(buf) == batch:
                out.append(le.forward(torch.from_numpy(np.stack(buf))).numpy())
                buf = []
        if buf:
            out.append(le.forward(torch.from_numpy(np.stack(buf))).numpy())
    return np.concatenate(out)


def gap(v, part):
    """How far a part sits under the loudest other part, dB."""
    i = PARTS.index(part)
    return v[i] - max(v[j] for j in range(len(PARTS)) if j != i)


def margin_for(pred, true):
    """The smallest extra margin on the predicted gap at which "singer buried" calls are 85% right, on held-out scenes."""
    for m in np.arange(0.0, 12.01, 0.5):
        calls = [gap(p, "voice") < UNDER_DB - m for p in pred]
        made = sum(calls)
        right = sum(c and gap(t, "voice") < UNDER_DB for c, t in zip(calls, true))
        if made >= 10 and right / made >= 0.85:
            return float(m)
    return None


def musdb_versions(folder, rirs, tmp):
    """Each preview as released and with one stem moved; the parts through one church, linearly."""
    import soundfile as sf

    moves = [{}, {"voice": -9}, {"voice": -15}, {"voice": 6}, {"drums": 8}, {"bass": 8}, {"other": 6}, {"other": -10, "voice": 4}]
    # One stem boosted 9 dB in one zone: the room turns muddy, boxy or harsh, and that stem is the one to cut.
    boosts = [(p, z) for p in ("voice", "drums", "bass", "other") for z in (1, 2, 3)]
    names = sorted(f for f in os.listdir(folder) if f.endswith(".stem.mp4"))
    for j, name in enumerate(names):
        stems = {}
        for s, what in {1: "drums", 2: "bass", 3: "other", 4: "voice"}.items():
            w = os.path.join(tmp, f"{j}_{what}.wav")
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", os.path.join(folder, name), "-map", f"0:{s}", "-ac", "1", "-ar", str(RATE), w], check=False)
            if os.path.exists(w):
                stems[what] = sf.read(w, dtype="float32")[0].astype(np.float64)
        if len(stems) < 4:
            continue
        n = min(len(v) for v in stems.values())
        rng = np.random.default_rng(8_000_000 + j)
        chosen = [boosts[i] for i in rng.choice(len(boosts), 3, replace=False)]
        for k, mv in enumerate(moves + chosen):
            if isinstance(mv, tuple):
                p0, z = mv
                lo, hi = ZONES[z][1], ZONES[z][2]
                centre, q = float(np.sqrt(lo * hi)), float(np.sqrt(lo * hi) / (hi - lo))
                parts = {p: (church_path._filter(v[:n], RATE, lambda f, c=centre, q=q: church_path._bell(f, c, 9.0, q)) if p == p0 else v[:n]) for p, v in stems.items()}
            else:
                parts = {p: v[:n] * 10 ** (mv.get(p, 0) / 20) for p, v in stems.items()}
            heard, seat = church_parts(parts, np.random.default_rng(7_000_000 + 100 * j + k), rirs)
            db = {p: float(10 * np.log10(np.mean(np.square(x)) + 1e-12)) for p, x in seat.items()}
            zp = {p: zone_powers(x).tolist() for p, x in seat.items()}
            yield name, (mv if isinstance(mv, tuple) else k), np.pad(heard.astype(np.float32), (0, max(0, CLIP - n)))[:CLIP], db, zp


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--repo", required=True)
    ap.add_argument("--weights", required=True)
    ap.add_argument("--init", required=True)
    ap.add_argument("--slakh", required=True)
    ap.add_argument("--solos", required=True)
    ap.add_argument("--musdb", required=True)
    ap.add_argument("--rirs")
    ap.add_argument("--mode", choices=["frozen", "tuned"], default="frozen")
    ap.add_argument("--minutes", type=float, default=120)
    ap.add_argument("--batch", type=int, default=12)
    ap.add_argument("--limit", type=int, default=0)
    args = ap.parse_args()
    import torch

    torch.set_num_threads(4)
    os.makedirs(args.out, exist_ok=True)
    rirs = ha.load_rirs(args.rirs) if args.rirs else None
    songs, valid = skm.load(args.slakh, "train"), skm.load(args.slakh, "validation")
    singers = [s for s in sm.load_solos(args.solos, RATE, "train") if s[1] == "Singing"]
    singers_valid = [s for s in sm.load_solos(args.solos, RATE, "valid") if s[1] == "Singing"]
    if args.limit:
        songs, valid = songs[: args.limit], valid[: max(2, args.limit // 4)]
    print(f"Slakh {len(songs)} train, {len(valid)} valid; singers {len(singers)} train, {len(singers_valid)} valid", flush=True)
    le = LevelEar(args)
    run = train(le, songs, singers, rirs, args.minutes, args.batch, args.out)
    print("trained", run, flush=True)

    vx, vy = [], []
    for i in range(len(valid) * 4):
        rng = np.random.default_rng(5_000_000 + i)
        x, y = scene(valid[i % len(valid)], singers_valid, rng, rirs)
        vx.append(x), vy.append(y)
    vp = predict(le, vx)
    del vx
    margin = margin_for(vp, vy)
    vya = np.array(vy)
    valid_err = {p: round(float(np.median(np.abs(vp[:, i] - vya[:, i])[vya[:, i] > FLOOR])), 2) for i, p in enumerate(PARTS)}

    tmp = os.path.join(args.out, "_wav")
    os.makedirs(tmp, exist_ok=True)
    rows, clips = [], []
    for name, k, x, db, zp in musdb_versions(args.musdb, rirs, tmp):
        rows.append({"song": name, "move": list(k) if isinstance(k, tuple) else k, "true": db, "true_zones": zp})
        clips.append(x)
        if args.limit and len(rows) >= args.limit * 8:
            break
    mp = predict(le, clips)
    del clips
    errs = {p: [] for p in ("voice", "drums", "bass", "other")}
    calls = []
    culprit = {"boosted": 0, "named": 0, "right": 0}
    for r, p in zip(rows, mp):
        if isinstance(r["move"], list):
            # The harsh-or-muddy part: the one whose predicted share of the boosted zone is at least half.
            p0, z = r["move"]
            n = len(PARTS)
            share = {q: float(10 ** (p[n + PARTS.index(q) * len(ZONES) + z] / 10)) for q in PARTS}
            share = {"voice": share["voice"], "drums": share["drums"], "bass": share["bass"], "other": share["keys"] + share["guitar"] + share["other"]}
            top = max(share, key=share.get)
            culprit["boosted"] += 1
            if share[top] >= 0.5:
                culprit["named"] += 1
                culprit["right"] += top == p0
            r["read_shares"] = share
            # The same rule on the true shares at the seat: what a perfect reader would reach.
            tz = {q: r["true_zones"][q][z] for q in r["true_zones"]}
            tt = sum(tz.values()) + 1e-20
            ttop = max(tz, key=tz.get)
            culprit["true_named"] = culprit.get("true_named", 0) + (tz[ttop] / tt >= 0.5)
            culprit["true_right"] = culprit.get("true_right", 0) + (tz[ttop] / tt >= 0.5 and ttop == p0)
            continue
        read = dict(zip(PARTS, p.tolist()))
        read["other"] = float(10 * np.log10(sum(10 ** (read[q] / 10) for q in ("keys", "guitar", "other"))))
        read = {q: read[q] for q in ("voice", "drums", "bass", "other")}
        r["read"] = read
        top_r, top_t = max(read.values()), max(r["true"].values())
        for q in errs:
            errs[q].append(abs((read[q] - top_r) - (r["true"][q] - top_t)))
        t_gap = r["true"]["voice"] - max(v for q, v in r["true"].items() if q != "voice")
        p_gap = read["voice"] - max(v for q, v in read.items() if q != "voice")
        calls.append((t_gap < UNDER_DB, p_gap < UNDER_DB - (margin if margin is not None else 0.0)))
    made = int(sum(bool(c) for _, c in calls))
    right = int(sum(bool(t and c) for t, c in calls))
    buried = int(sum(bool(t) for t, _ in calls))
    report = {"mode": args.mode, "run": run, "valid_level_error_db_median": valid_err, "margin_db": margin,
              "musdb_versions": len(rows),
              "level_error_db": {q: {"median": round(float(np.median(v)), 2), "p90": round(float(np.percentile(v, 90)), 2)} for q, v in errs.items()},
              "harsh_or_muddy_part": {**culprit, "right_when_named": round(culprit["right"] / max(1, culprit["named"]), 3), "found": round(culprit["right"] / max(1, culprit["boosted"]), 3)},
              "singer_buried": {"truly_buried": buried, "calls": made, "right_when_called": round(right / made, 3) if made else None,
                                "buried_caught": round(right / buried, 3) if buried else None, "versions": len(calls)}}
    json.dump({"summary": report, "rows": rows}, open(os.path.join(args.out, f"ear-levels-{args.mode}.json"), "w"), indent=1, default=float)
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
