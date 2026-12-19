"""The real-music check: the head trained on Etí Church Bench, on recordings of real players it never heard.

    python training/scripts/realmix_eval.py HEAD_DIR OUT.md [--before CAL.json] [--openmic NPZ] [--irmas ZIP]

OpenMIC-2018 test clips (CC BY 4.0, 10 s, crowd labels with a mask for what was asked) and the IRMAS
testing excerpts (CC BY-NC-SA 3.0, used here only to measure, nothing kept or shipped). A clip counts as
claiming an entry when the live reading claims it in at least a third of its hops, the way a volunteer
would see a name hold on screen. Only labels that dataset actually asks about are scored.
"""
import argparse
import io
import json
import os
import re
import sys
import tempfile
import wave
import zipfile

import numpy as np
from scipy.signal import resample_poly

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.dirname(__file__))
from eti_training import features  # noqa: E402
import evaluate_bench as ev  # noqa: E402

HERE = os.path.dirname(__file__)
IRMAS = {"cel": "cello", "cla": "clarinet", "flu": "flute", "gac": "acoustic-guitar", "gel": "electric-guitar", "org": "organ",
         "pia": "acoustic-piano", "sax": "saxophone", "tru": "trumpet", "vio": "violin", "voi": "voices"}
HOLD = 1 / 3
MIN_SELECT_CLIPS = 20


def yamnet_session():
    import onnxruntime as ort

    o = ort.SessionOptions()
    o.intra_op_num_threads = 4
    return ort.InferenceSession(os.path.join(HERE, "..", "..", "apps", "web", "public", "models", "yamnet.onnx"), o)


def ear_outputs(sess, wave16):
    peak = max(1e-9, float(np.max(np.abs(wave16))))
    p = features.patches(features.log_mel_frames(wave16 / peak * 0.5))
    if not len(p):
        return None, None
    sc, em = sess.run(["scores", "embeddings"], {"patches": p.astype(np.float32)})
    return sc, em


def efficientat_session(ear):
    import onnxruntime as ort

    o = ort.SessionOptions()
    o.intra_op_num_threads = 4
    return ort.InferenceSession(os.path.join(os.environ.get("ETI_MODELS", "/home/user/data/models"), f"{ear}.onnx"), o)


def efficientat_embeddings(sess, wave16, hops):
    """EfficientAT on the same hops YAMNet reads: 0.96 s windows every 0.48 s, at 32 kHz, as render_bench.py embeds."""
    a = resample_poly(wave16, 2, 1).astype(np.float32)
    a = a / max(1e-9, float(np.max(np.abs(a)))) * 0.5
    win, hop = 30720, 15360
    a = np.pad(a, (0, win))
    frames = np.stack([a[i * hop : i * hop + win] for i in range(hops)]).astype(np.float32)
    return np.vstack([sess.run(["embeddings"], {"audio": frames[i : i + 16]})[0] for i in range(0, hops, 16)])


def with_context(e, context):
    n = len(e)
    c = np.cumsum(np.vstack([np.zeros((1, e.shape[1]), np.float32), e]), axis=0)
    lo = np.maximum(0, np.arange(n) - context)
    prev = (c[np.arange(n)] - c[lo]) / np.maximum(1, np.arange(n) - lo)[:, None]
    prev[0] = e[0]
    return np.hstack([e, prev])


class Head:
    def __init__(self, folder):
        self.r = json.load(open(os.path.join(folder, "results.json")))
        z = np.load(os.path.join(folder, "head.npz"))
        self.ids = [str(i) for i in z["ids"]]
        self.mean, self.std = z["mean"], z["std"]
        self.w1, self.b1, self.w2, self.b2 = z["1.weight"], z["1.bias"], z["4.weight"], z["4.bias"]

    def claims(self, emb):
        x = (with_context(emb.astype(np.float32), self.r["context"]) - self.mean) / self.std
        h = np.maximum(0, x @ self.w1.T + self.b1)
        z = h @ self.w2.T + self.b2
        pred = np.zeros((len(emb), len(ev.IDS)), dtype=bool)
        for k, n in enumerate(self.ids):
            t = self.r["thresholds"].get(n)
            if t is None:
                continue
            a, b = self.r["platt"][n]
            pred[:, ev.COL[n]] = 1 / (1 + np.exp(-np.clip(a * z[:, k] + b, -50, 50))) >= t
        if self.r.get("consistent"):
            for depth in ("instrument", "part"):
                for n in self.ids:
                    par = ev.HIER[n]["parent"]
                    if ev.HIER[n]["depth"] == depth and par in self.ids and self.r["thresholds"].get(par) is not None:
                        pred[:, ev.COL[n]] &= pred[:, ev.COL[par]]
        return up(pred)


def up(pred):
    """A claim of a node is a claim of every node above it."""
    out = pred.copy()
    for n in ev.IDS:
        p = ev.HIER[n]["parent"]
        while p is not None:
            out[:, ev.COL[p]] |= pred[:, ev.COL[n]]
            p = ev.HIER[p]["parent"]
    return out


def clip_claims(hop_pred):
    return hop_pred.mean(axis=0) >= HOLD


def openmic(path):
    z = np.load(path)
    meta = json.load(open(path.replace(".npz", ".json")))
    for i in range(len(z["names"])):
        labels = {}
        for k, cls in enumerate(meta["classes"]):
            node = meta["to_node"].get(cls)
            if node and z["mask"][i, k]:
                labels[node] = bool(z["true"][i, k] >= 0.5)
        if labels:
            yield str(z["names"][i]), z["audio16k"][i].astype(np.float32) / 32768, labels


def irmas(path):
    with zipfile.ZipFile(path) as zf:
        names = sorted(n for n in zf.namelist() if n.endswith(".wav"))
        for n in names:
            txt = n[:-4] + ".txt"
            if txt not in zf.namelist():
                continue
            tags = {t.strip() for t in zf.read(txt).decode("latin-1").split()} & set(IRMAS)
            with wave.open(io.BytesIO(zf.read(n))) as w:
                rate, ch = w.getframerate(), w.getnchannels()
                a = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(np.float32) / 32768
            a = a.reshape(-1, ch).mean(axis=1)
            g = np.gcd(rate, 16000)
            a = resample_poly(a, 16000 // g, rate // g).astype(np.float32)
            yield os.path.basename(n), a, {IRMAS[t]: (t in tags) for t in IRMAS}


def value(stats):
    """How useful one reading of an entry is: under 80 % precision it is ranked by precision below any
    reading that reaches 80 %; at or over 80 % it is ranked by recall. Claiming nothing is worth 0."""
    if stats.get("precision") is None:
        return 0.0
    return stats["recall"] if stats["precision"] >= ev.PRECISION_TARGET else stats["precision"] - 1


def choose_rules(r):
    """Entries the rules should keep: where, on the selection clips, the rules' reading is worth more than
    the head's. A family given to the rules takes everything under it, so a head claim of a member cannot
    bring the family back."""
    chosen = set()
    for node, a in r["after"].items():
        b = (r["before"] or {}).get(node)
        # Too few real clips with the entry to show the head is better: the reading the app had stays.
        # (Added after the first real-mix test run, where organ went to the head on 16 clips and was worse.)
        if b and (value(b) > value(a) or a["pos"] < MIN_SELECT_CLIPS):
            chosen |= ev.DESC[node]
    return sorted(chosen)


def tally(rows, which):
    stats = {}
    for labels, claims in rows:
        for node, truth in labels.items():
            s = stats.setdefault(node, {"tp": 0, "fp": 0, "fn": 0, "pos": 0, "neg": 0})
            c = bool(claims[which][ev.COL[node]])
            s["pos"] += truth
            s["neg"] += not truth
            s["tp"] += c and truth
            s["fp"] += c and not truth
            s["fn"] += (not c) and truth
    for s in stats.values():
        s["precision"] = s["tp"] / (s["tp"] + s["fp"]) if s["tp"] + s["fp"] else None
        s["recall"] = s["tp"] / s["pos"] if s["pos"] else None
    return stats


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("head")
    ap.add_argument("out")
    ap.add_argument("--before", default="")
    ap.add_argument("--openmic", default="/home/user/data/realmix/openmic-test.npz")
    ap.add_argument("--irmas", default="/home/user/data/zenodo/irmas1.zip")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--select", default="", help="OpenMIC selection clips (openmic-select.npz): choose, per entry, head or rules, and write rules_for to OUT.json")
    ap.add_argument("--rules-for", default="", help="a selection OUT.json: also score the shipped mix, the rules for those entries and the head for the rest")
    args = ap.parse_args(argv)
    head = Head(args.head)
    sess = yamnet_session()
    # YAMNet always runs: the before reading needs it. The head's own ear runs too when it is another one.
    other = None if head.r["ear"] == "yamnet" else efficientat_session(head.r["ear"])
    work = tempfile.mkdtemp()
    report = {}
    rules_for = set(json.load(open(args.rules_for))["rules_for"]) if args.rules_for else set()
    if rules_for:
        # As in the app: the rules also keep every entry the head cannot claim (not trained, or a null threshold).
        rules_for |= {n for n in ev.IDS if head.r["thresholds"].get(n) is None}
    rule_cols = [ev.COL[n] for n in sorted(rules_for)]
    if args.select:
        sources = (("OpenMIC-2018 train, selection clips", openmic(args.select)),)
    else:
        sources = (("OpenMIC-2018 test", openmic(args.openmic) if os.path.exists(args.openmic) else iter(())),
                   ("IRMAS testing, part 1", irmas(args.irmas) if os.path.exists(args.irmas) else iter(())))
    for name, source in sources:
        rows, scores_all, emb_all, spans = [], [], [], []
        for k, (clip, audio, labels) in enumerate(source):
            if args.limit and k >= args.limit:
                break
            sc, em = ear_outputs(sess, audio)
            if sc is None:
                continue
            ear_emb = em if other is None else efficientat_embeddings(other, audio, len(em))
            hop_after = head.claims(ear_emb)
            rows.append([labels, {"after": clip_claims(hop_after)}, hop_after])
            spans.append((len(np.concatenate(scores_all)) if scores_all else 0, len(sc)))
            scores_all.append(sc)
            emb_all.append(em)
        if not rows:
            continue
        if args.before:
            pred = ev.before_reading(args.before, np.vstack(scores_all), np.vstack(emb_all), work)
            for (start, n), row in zip(spans, rows):
                row[1]["before"] = clip_claims(pred[start : start + n])
                if rule_cols:
                    # The shipped mix: the rules decide the entries chosen for them, the head the rest.
                    mixed = row[2].copy()
                    mixed[:, rule_cols] = pred[start : start + n][:, rule_cols]
                    row[1]["shipped"] = clip_claims(mixed)
        rows = [r[:2] for r in rows]
        report[name] = {"clips": len(rows), "after": tally(rows, "after"), "before": tally(rows, "before") if args.before else None,
                        "shipped": tally(rows, "shipped") if rule_cols and args.before else None}
        print(f"{name}: {len(rows)} clips", flush=True)
    if args.select:
        report["rules_for"] = choose_rules(next(iter(report.values())))
    json.dump(report, open(re.sub(r"\.md$", ".json", args.out), "w"), indent=1)
    lines = ["# Real-music check", "", f"A clip claims an entry when the live reading claims it in at least {HOLD:.0%} of its hops. "
             "Precision and recall are over the clips where the dataset asked about that entry.", ""]
    for name, r in report.items():
        if name == "rules_for":
            lines += ["Entries the rules keep, chosen on these clips: " + ", ".join(sorted(r)), ""]
            continue
        shipped = r.get("shipped")
        head_cells = "| Entry | Clips with it | Before: precision | Before: recall | Head: precision | Head: recall |" + (" Shipped: precision | Shipped: recall |" if shipped else "")
        lines += [f"## {name} ({r['clips']} clips)", "", head_cells, "|" + " --- |" * (8 if shipped else 6)]
        for node in sorted(r["after"]):
            a = r["after"][node]
            b = (r["before"] or {}).get(node, {})
            row = f"| {ev.HIER[node]['label'] if 'label' in ev.HIER[node] else node} | {a['pos']} | {ev.pct(b.get('precision'))} | {ev.pct(b.get('recall'))} | {ev.pct(a['precision'])} | {ev.pct(a['recall'])} |"
            if shipped:
                c = shipped.get(node, {})
                row += f" {ev.pct(c.get('precision'))} | {ev.pct(c.get('recall'))} |"
            lines.append(row)
        lines.append("")
    open(args.out, "w").write("\n".join(lines))
    print("\n".join(lines))


if __name__ == "__main__":
    main()
