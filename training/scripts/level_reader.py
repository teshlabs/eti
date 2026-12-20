"""A level reader: each band part's level against the voice, read from YAMNet's embedding, with no teaching.

The app's balance today needs each part taught alone at soundcheck. This trains a small network that
reads the keys, the bass and the drums against the voice straight from what YAMNet hears, and measures
it on held-out recordings, through the same church path the instrument tests use.

Data: FSD50K clips (CC0 and CC BY, licences in sources.json, fetched by fetch_sources.py) of singing,
piano and keyboards, bass guitar, drum kit and kick, plus Wikimedia Commons bass (CC0, CC BY; CC BY-SA
only for measuring, so those clips are kept to the test side). Clips are split by uploader so no player
is on both sides. Each mix takes one clip per part, 20 s, at gains drawn as tools/replay balance-eval
draws them (each part 15 dB under to 5 dB over the voice), heard through the church path (a PA or a
small speaker, a measured church room, people, a phone). The truth is each part's power against the
voice's over the same 5 s window the app averages, from the parts before the path.

The network takes one hop's embedding and the mean of the four before it (the app's head format), has
one hidden layer, and gives three levels. Measured: the error per 5 s window, and how often a call
("turn it down" past -1 dB, "bring it up" under -10 dB, by more than a margin) is right, defined as in
tools/replay/src/balance-eval.ts so the figures compare with the taught method's.

Usage: python level_reader.py DATA_DIR OUT_DIR [--rirs DIR] [--train-mixes N] [--test-mixes N]
"""

import argparse
import hashlib
import json
import os
import sys

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.dirname(__file__))

import music_head as mh  # noqa: E402
import realmix_eval as rm  # noqa: E402

RATE = 16000
PARTS = ["voice", "keys", "bass", "drums"]
ENTRIES = {"voice": ["lead-vocal"], "keys": ["acoustic-piano", "keys"], "bass": ["electric-bass"], "drums": ["kit", "kick"]}
TRAIN_LICENCES = {"CC0", "CC-BY"}
TEST_LICENCES = {"CC0", "CC-BY", "CC-BY-SA"}
MIX_SECONDS = 20
WINDOW_SECONDS = 5
CONTEXT = 4
HOP_SECONDS = 0.48
MUSIC_RANGE = (-10.0, -1.0)
MARGINS = [2, 4, 6]


def load(data, clip):
    x, sr = sf.read(os.path.join(data, clip["file"]), dtype="float32", always_2d=True)
    x = x.mean(axis=1)
    g = np.gcd(int(sr), RATE)
    return resample_poly(x, RATE // g, int(sr) // g).astype(np.float32)


def side(clip):
    """Train or test by uploader, stably: about a quarter of uploaders are kept for the test."""
    h = int(hashlib.sha1(str(clip.get("uploader", clip["file"])).encode()).hexdigest(), 16)
    return "test" if h % 4 == 0 else "train"


def power_db(x):
    return 10 * np.log10(float(np.mean(x.astype(np.float64) ** 2)) + 1e-12)


def active_rms(x):
    """RMS over the loudest half of 0.1 s blocks, so a clip with pauses is set by its playing, not its gaps."""
    n = RATE // 10
    b = np.array([np.mean(x[i : i + n] ** 2) for i in range(0, len(x) - n, n)])
    if not len(b):
        return 1e-6
    return float(np.sqrt(np.mean(np.sort(b)[len(b) // 2 :]))) or 1e-6


def make_mix(pools, audio, rng, rirs):
    n = MIX_SECONDS * RATE
    stems = []
    gains = {"voice": 0.0, **{p: float(-15 + 20 * rng.random()) for p in PARTS[1:]}}
    for p in PARTS:
        clip = pools[p][rng.integers(len(pools[p]))]
        x = audio[clip["file"]]
        if len(x) < n:
            x = np.tile(x, int(np.ceil(n / len(x))))
        start = int(rng.integers(0, len(x) - n + 1))
        seg = x[start : start + n]
        stems.append(seg / active_rms(seg) * 10 ** (gains[p] / 20))
    mix = np.sum(stems, axis=0)
    heard = mh.church_path.through_church(mix, RATE, rng, rirs=rirs, small_chance=mh.SMALL_SPEAKER_CHANCE).astype(np.float32)
    return stems, heard


def hop_truth(stems, hops):
    """Each part against the voice over the 5 s window ending at each hop; nan where the voice is silent."""
    out = np.full((hops, 3), np.nan, np.float32)
    w = WINDOW_SECONDS * RATE
    for h in range(hops):
        end = int(min(len(stems[0]), (h + 1) * HOP_SECONDS * RATE + 0.48 * RATE))
        start = max(0, end - w)
        v = power_db(stems[0][start:end])
        if v < -60:
            continue
        for k in range(3):
            out[h, k] = power_db(stems[k + 1][start:end]) - v
    return out


def with_context(e):
    prev = np.zeros_like(e)
    for i in range(len(e)):
        lo = max(0, i - CONTEXT)
        prev[i] = e[lo:i].mean(axis=0) if i > lo else e[i]
    return np.hstack([e, prev])


def build(pools, audio, count, seed, yam, rirs):
    rng = np.random.default_rng(seed)
    xs, ys, mix_id = [], [], []
    for m in range(count):
        stems, heard = make_mix(pools, audio, rng, rirs)
        _, em = rm.ear_outputs(yam, heard)
        if em is None:
            continue
        y = hop_truth(stems, len(em))
        xs.append(with_context(em).astype(np.float32))
        ys.append(y)
        mix_id.append(np.full(len(em), m, np.int32))
        if m % 200 == 0:
            print(f"  {m} of {count} mixes", flush=True)
    return np.vstack(xs), np.vstack(ys), np.concatenate(mix_id)


class Mlp:
    def __init__(self, d_in, hidden, d_out, rng):
        self.w1 = rng.normal(0, np.sqrt(2 / d_in), (d_in, hidden)).astype(np.float32)
        self.b1 = np.zeros(hidden, np.float32)
        self.w2 = rng.normal(0, np.sqrt(1 / hidden), (hidden, d_out)).astype(np.float32)
        self.b2 = np.zeros(d_out, np.float32)

    def forward(self, x):
        h = np.maximum(0, x @ self.w1 + self.b1)
        return h, h @ self.w2 + self.b2

    def params(self):
        return [self.w1, self.b1, self.w2, self.b2]


def train(x, y, epochs, seed, l2=1e-4, lr=1e-3, hidden=128, batch=256):
    rng = np.random.default_rng(seed)
    # A floor on the spread: some embedding units barely move in training, and dividing by almost
    # nothing would blow up a test hop where they do.
    mean, std = x.mean(axis=0), np.maximum(x.std(axis=0), 0.05)
    xs = (x - mean) / std
    mask = ~np.isnan(y)
    yz = np.nan_to_num(y)
    net = Mlp(x.shape[1], hidden, y.shape[1], rng)
    m = [np.zeros_like(p) for p in net.params()]
    v = [np.zeros_like(p) for p in net.params()]
    t = 0
    for ep in range(epochs):
        order = rng.permutation(len(xs))
        total = 0.0
        for i in range(0, len(order), batch):
            idx = order[i : i + batch]
            xb, yb, mb = xs[idx], yz[idx], mask[idx]
            h, out = net.forward(xb)
            err = np.where(mb, out - yb, 0)
            # Huber, so a few clips whose part sits in silence for the whole window do not dominate.
            g_out = np.clip(err, -3, 3) / max(1, mb.sum())
            total += float(np.sum(np.minimum(err**2, 9)))
            gw2 = h.T @ g_out + l2 * net.w2
            gb2 = g_out.sum(axis=0)
            gh = (g_out @ net.w2.T) * (h > 0)
            gw1 = xb.T @ gh + l2 * net.w1
            gb1 = gh.sum(axis=0)
            t += 1
            for k, (p, g) in enumerate(zip(net.params(), [gw1, gb1, gw2, gb2])):
                m[k] = 0.9 * m[k] + 0.1 * g
                v[k] = 0.999 * v[k] + 0.001 * g * g
                p -= lr * (m[k] / (1 - 0.9**t)) / (np.sqrt(v[k] / (1 - 0.999**t)) + 1e-8)
        print(f"  epoch {ep + 1}: {total / max(1, mask.sum()):.2f}", flush=True)
    return net, mean, std


def window_estimates(pred, mix_id):
    """The app's reading: the mean of the hops in the last 5 s, from 6 s into each mix on."""
    per = int(round(WINDOW_SECONDS / HOP_SECONDS))
    est = np.full_like(pred, np.nan)
    for mid in np.unique(mix_id):
        idx = np.flatnonzero(mix_id == mid)
        for j, i in enumerate(idx):
            if j * HOP_SECONDS < 6:
                continue
            est[i] = pred[idx[max(0, j - per + 1) : j + 1]].mean(axis=0)
    return est


def score(est, truth):
    rows = {}
    for k, part in enumerate(PARTS[1:]):
        ok = ~np.isnan(est[:, k]) & ~np.isnan(truth[:, k])
        e, t = est[ok, k], truth[ok, k]
        err = e - t
        r = {"readings": int(ok.sum()), "median_abs_db": float(np.median(np.abs(err))), "p90_abs_db": float(np.percentile(np.abs(err), 90)), "lean_db": float(np.median(err)), "within3": float(np.mean(np.abs(err) <= 3)), "corr": float(np.corrcoef(e, t)[0, 1]), "calls": {}}
        out = (t > MUSIC_RANGE[1]) | (t < MUSIC_RANGE[0])
        for margin in MARGINS:
            loud = e > MUSIC_RANGE[1] + margin
            quiet = e < MUSIC_RANGE[0] - margin
            r["calls"][margin] = {
                "loud_calls": int(loud.sum()),
                "loud_right": float(np.mean(t[loud] > MUSIC_RANGE[1])) if loud.any() else None,
                "quiet_calls": int(quiet.sum()),
                "quiet_right": float(np.mean(t[quiet] < MUSIC_RANGE[0])) if quiet.any() else None,
                "caught": float(np.mean((loud | quiet)[out])) if out.any() else None,
            }
        rows[part] = r
    return rows


def export(net, mean, std, path, note):
    """The app's head format (packages/ml/src/head-mlp.ts): standardisation folded into the first layer."""
    w1 = net.w1 / std[:, None]
    b1 = net.b1 - (mean / std) @ net.w1
    meta = {"format": "eti-mlp-head", "version": 1, "ear": "yamnet", "ids": ["keys", "bass", "drums"], "embedding": 1024, "hidden": int(net.w1.shape[1]), "context": CONTEXT, "kind": "levels", "note": note, "weights": os.path.basename(path) + ".bin"}
    blob = np.concatenate([p.astype(np.float32).ravel() for p in (w1, b1, net.w2, net.b2)]).astype("<f2")
    if not np.all(np.isfinite(blob)):
        raise SystemExit("weights overflow float16")
    blob.tofile(path + ".bin")
    json.dump(meta, open(path + ".json", "w"), indent=1)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("data")
    ap.add_argument("out")
    ap.add_argument("--rirs", default="")
    ap.add_argument("--train-mixes", type=int, default=2400)
    ap.add_argument("--test-mixes", type=int, default=400)
    ap.add_argument("--epochs", type=int, default=25)
    args = ap.parse_args(argv)
    os.makedirs(args.out, exist_ok=True)
    sources = json.load(open(os.path.join(args.data, "sources.json")))
    pools = {s: {p: [] for p in PARTS} for s in ("train", "test")}
    audio = {}
    for c in sources:
        part = next((p for p, es in ENTRIES.items() if c["entry"] in es), None)
        if part is None:
            continue
        s = side(c)
        if c["licence"] not in (TRAIN_LICENCES if s == "train" else TEST_LICENCES):
            continue
        try:
            x = load(args.data, c)
        except Exception as e:  # a damaged file is skipped, not fatal
            print(f"  skipped {c['file']}: {e}")
            continue
        if len(x) < 4 * RATE:
            continue
        audio[c["file"]] = x
        pools[s][part].append(c)
    for s in pools:
        print(s, {p: len(v) for p, v in pools[s].items()})
        empty = [p for p, v in pools[s].items() if not v]
        if empty:
            raise SystemExit(f"no {s} clips for {', '.join(empty)}")
    rirs = mh.load_rirs(args.rirs) if args.rirs and os.path.isdir(args.rirs) else None
    yam = rm.yamnet_session()
    xtr, ytr, _ = build(pools["train"], audio, args.train_mixes, 11, yam, rirs)
    xte, yte, mte = build(pools["test"], audio, args.test_mixes, 22, yam, rirs)
    net, mean, std = train(xtr, ytr, args.epochs, 33)
    _, pred = net.forward((xte - mean) / std)
    est = window_estimates(pred, mte)
    truth = yte.copy()
    report = {"train_hops": int(len(xtr)), "test_hops": int(len(xte)), "pools": {s: {p: len(v) for p, v in pools[s].items()} for s in pools}, "parts": score(est, truth)}
    json.dump(report, open(os.path.join(args.out, "level-reader.json"), "w"), indent=1)
    f = lambda x: "n/a" if x is None else f"{100 * x:.0f}%"  # noqa: E731
    lines = [
        "# Level reader, untaught, through the church path",
        "",
        f"Test mixes: {args.test_mixes} from uploaders never trained on. Each part's level against the voice, per 5 s window from 6 s on.",
        "",
        "| Part | Readings | Median error | 90% within | Lean | Within 3 dB | Correlation |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for part, r in report["parts"].items():
        lines.append(f"| {part} | {r['readings']} | {r['median_abs_db']:.1f} dB | {r['p90_abs_db']:.1f} dB | {r['lean_db']:+.1f} dB | {f(r['within3'])} | {r['corr']:.2f} |")
    lines += ["", "| Part | Margin | Turn it down, right | Bring it up, right | Truly out of place, caught |", "| --- | --- | --- | --- | --- |"]
    for part, r in report["parts"].items():
        for margin, c in r["calls"].items():
            lines.append(f"| {part} | {margin} dB | {f(c['loud_right'])} of {c['loud_calls']} | {f(c['quiet_right'])} of {c['quiet_calls']} | {f(c['caught'])} |")
    open(os.path.join(args.out, "level-reader.md"), "w").write("\n".join(lines) + "\n")
    print("\n".join(lines))
    export(net, mean, std, os.path.join(args.out, "level-head"), "Untaught level reader, trained on FSD50K mixes through the church path")


if __name__ == "__main__":
    main()
