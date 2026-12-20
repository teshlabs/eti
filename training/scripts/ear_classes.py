"""Which of the two ears Etí already runs hears band families best in real music, as recorded and in a church.

Etí runs YAMNet and, on phones with room for it, EfficientAT mn10. Both were trained on AudioSet, two
million real recordings, many of them filmed on phones in real rooms. Each also gives its own AudioSet
class scores ("Piano", "Synthesizer", "Drum kit", "Bass guitar", ...). The app reads YAMNet's and only
takes mn10's embedding, never its class scores, though mn10 tags AudioSet far better (mAP 0.47 against
YAMNet's 0.31, as their papers report).

This measures, on OpenMIC-2018 (real songs, CC BY 4.0, each clip asked about each instrument by
listeners), how well each ear's own classes say whether a family plays: as recorded, and through the
church path (a PA or a small speaker, a measured church room, people, a phone). A family's score in a
hop is the most confident of its classes; a clip claims it when a third of its hops do, as the app's
steady list does. The threshold for each family is chosen on training clips for 90% precision and
then applied unchanged to test clips, so the test figures are honest.

Usage: python ear_classes.py DATA_DIR OUT_DIR [--rirs DIR] [--limit N]
"""

import argparse
import csv
import json
import os
import sys
import urllib.request

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.dirname(__file__))

import music_head as mh  # noqa: E402
import realmix_eval as rm  # noqa: E402

CONDITIONS = ["recorded", "church"]
TARGET_PRECISION = 0.90
AUDIOSET_CSV = "https://raw.githubusercontent.com/fschmid56/EfficientAT/main/metadata/class_labels_indices.csv"

# Etí's families, the AudioSet classes that are evidence of each, and the OpenMIC classes that are its
# truth. Keys is the keyboard player, whatever sound it makes (piano, organ, synth).
FAMILIES = {
    "keys": (["Keyboard (musical)", "Piano", "Electric piano", "Organ", "Electronic organ", "Hammond organ", "Synthesizer", "Harpsichord"], ["piano", "organ", "synthesizer"]),
    "drums": (["Drum kit", "Drum machine", "Drum", "Snare drum", "Bass drum", "Hi-hat", "Cymbal", "Drum roll"], ["drums", "cymbals"]),
    "bass": (["Bass guitar", "Double bass"], ["bass"]),
    "guitars": (["Guitar", "Electric guitar", "Acoustic guitar", "Plucked string instrument"], ["guitar"]),
    "voices": (["Singing", "Choir", "Male singing", "Female singing", "Child singing", "A capella"], ["voice"]),
    "strings": (["Bowed string instrument", "String section", "Violin, fiddle", "Cello"], ["violin", "cello"]),
    "horns": (["Brass instrument", "Trumpet", "Trombone", "Saxophone", "French horn"], ["trumpet", "trombone", "saxophone"]),
    "woodwind": (["Flute", "Clarinet", "Wind instrument, woodwind instrument"], ["flute", "clarinet"]),
    "organ": (["Organ", "Electronic organ", "Hammond organ"], ["organ"]),
    "piano": (["Piano", "Electric piano"], ["piano"]),
}


def audioset_names(cache):
    path = os.path.join(cache, "audioset_classes.csv")
    if not os.path.exists(path):
        urllib.request.urlretrieve(AUDIOSET_CSV, path)
    with open(path) as f:
        return [r["display_name"] for r in csv.DictReader(f)]


def mn10_outputs(sess, wave16, hops):
    """mn10's AudioSet scores on the same hops YAMNet reads (rm.efficientat_embeddings, scores kept)."""
    from scipy.signal import resample_poly

    a = resample_poly(wave16, 2, 1).astype(np.float32)
    a = a / max(1e-9, float(np.max(np.abs(a)))) * 0.5
    win, hop = 30720, 15360
    a = np.pad(a, (0, win))
    frames = np.stack([a[i * hop : i * hop + win] for i in range(hops)]).astype(np.float32)
    return np.vstack([sess.run(["scores"], {"audio": frames[i : i + 16]})[0] for i in range(0, hops, 16)])


def truth(r):
    """Per family: 1 on, 0 off, -1 unknown, from OpenMIC's labels. OpenMIC asks listeners about a few
    instruments per clip, and the clips asked about every member of a family are nearly all ones that have
    it (172 of 173 for keys in the first run), so requiring all would leave no negatives. A family counts
    as off when every member that was asked about was heard as absent; a member nobody asked about may
    still play, so this undercounts precision rather than flatters it."""
    on = {c: bool(r["true"][k] >= 0.5) for k, c in enumerate(mh.OPENMIC_CLASSES) if r["mask"][k]}
    out = {}
    for fam, (_, members) in FAMILIES.items():
        asked = [m for m in members if m in on]
        if any(on[m] for m in asked):
            out[fam] = 1
        elif asked:
            out[fam] = 0
        else:
            out[fam] = -1
    return out


# IRMAS testing part 1 (Bosch et al. 2012, CC BY-NC-SA 3.0, measuring only, never trained on): every
# predominant instrument in each excerpt is labelled, so its negatives are real. It has no drums or bass.
IRMAS_FAMILY = {"keys": ["organ", "acoustic-piano"], "guitars": ["acoustic-guitar", "electric-guitar"], "voices": ["voices"], "strings": ["cello", "violin"], "horns": ["saxophone", "trumpet"], "woodwind": ["clarinet", "flute"], "organ": ["organ"], "piano": ["acoustic-piano"]}


def irmas_scores(path, yam, mn10, names_yam, names_as, rirs, seed, limit):
    idx_yam = {f: [names_yam.index(c) for c in cls if c in names_yam] for f, (cls, _) in FAMILIES.items()}
    idx_as = {f: [names_as.index(c) for c in cls if c in names_as] for f, (cls, _) in FAMILIES.items()}
    rows = []
    for n, (name, audio, lab) in enumerate(rm.irmas(path)):
        if limit and n >= limit:
            break
        row = {"truth": {f: int(any(lab.get(m) for m in ms)) for f, ms in IRMAS_FAMILY.items()}, "name": name}
        for cond in CONDITIONS:
            x = mh.heard_in_church(audio, seed + n, rirs) if cond == "church" else audio
            x = x / max(1e-6, float(np.max(np.abs(x)))) * 0.5
            sc, em = rm.ear_outputs(yam, x)
            if sc is None:
                break
            ears = [("yamnet", sc, idx_yam)] + ([("mn10", mn10_outputs(mn10, x, len(em)), idx_as)] if mn10 is not None else [])
            for ear, s, idx in ears:
                for fam, ix in idx.items():
                    hop = s[:, ix].max(axis=1)
                    row[f"{ear}|{cond}|{fam}"] = float(np.sort(hop)[::-1][max(0, int(np.ceil(len(hop) * rm.HOLD)) - 1)])
        else:
            rows.append(row)
    return rows


def clip_scores(path, start, stop, yam, mn10, names_yam, names_as, rirs, seed, limit):
    """Per clip and condition: each family's clip score from YAMNet's classes and from mn10's."""
    idx_yam = {f: [names_yam.index(c) for c in cls if c in names_yam] for f, (cls, _) in FAMILIES.items()}
    idx_as = {f: [names_as.index(c) for c in cls if c in names_as] for f, (cls, _) in FAMILIES.items()}
    rows = []
    for n, (i, r, x16) in enumerate(mh.rows(path, start, stop)):
        if limit and n >= limit:
            break
        row = {"truth": truth(r), "name": str(r["filename"])}
        for cond in CONDITIONS:
            x = mh.heard_in_church(x16, seed + i, rirs) if cond == "church" else x16
            x = x / max(1e-6, float(np.max(np.abs(x)))) * 0.5
            sc, em = rm.ear_outputs(yam, x)
            if sc is None:
                break
            ears = [("yamnet", sc, idx_yam)] + ([("mn10", mn10_outputs(mn10, x, len(em)), idx_as)] if mn10 is not None else [])
            for ear, s, idx in ears:
                for fam, ix in idx.items():
                    hop = s[:, ix].max(axis=1)
                    # A third of the hops: what the steady list needs before it shows a part.
                    row[f"{ear}|{cond}|{fam}"] = float(np.sort(hop)[::-1][max(0, int(np.ceil(len(hop) * rm.HOLD)) - 1)])
        else:
            rows.append(row)
        if n % 250 == 0:
            print(f"  {n} clips", flush=True)
    return rows


def pick_threshold(scores, labels, target=None):
    """The lowest threshold whose precision on these clips is at least the target, or None."""
    order = np.argsort(-scores)
    s, y = scores[order], labels[order]
    tp = np.cumsum(y)
    prec = tp / np.arange(1, len(y) + 1)
    ok = np.flatnonzero((prec >= (TARGET_PRECISION if target is None else target)) & (tp >= 10))
    return float(s[ok[-1]]) if len(ok) else None


def average_precision(scores, labels):
    order = np.argsort(-scores)
    y = labels[order]
    if y.sum() == 0:
        return float("nan")
    tp = np.cumsum(y)
    prec = tp / np.arange(1, len(y) + 1)
    return float((prec * y).sum() / y.sum())


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("data")
    ap.add_argument("out")
    ap.add_argument("--rirs", default="")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--irmas", default="")
    ap.add_argument("--yamnet-only", action="store_true")
    args = ap.parse_args(argv)
    os.makedirs(args.out, exist_ok=True)
    os.environ.setdefault("ETI_MODELS", mh.MODELS)
    files = mh.fetch_openmic(args.data)
    yam = rm.yamnet_session()
    mn10 = None if args.yamnet_only else rm.efficientat_session("mn10")
    names_yam = rm_class_names()
    names_as = audioset_names(args.data)
    rirs = mh.load_rirs(args.rirs) if args.rirs and os.path.isdir(args.rirs) else None
    train = clip_scores(files["train"], 0, 3000, yam, mn10, names_yam, names_as, rirs, 7_000_000, args.limit)
    test = clip_scores(files["test"], 0, mh.TEST_ROWS, yam, mn10, names_yam, names_as, rirs, 8_000_000, args.limit)
    report = {}
    lines = [
        "# The ears' own classes on real music",
        "",
        f"OpenMIC-2018 (CC BY 4.0): {len(train)} training clips to choose each threshold (for {TARGET_PRECISION:.0%} precision), {len(test)} test clips to measure. "
        "Church means through the church path (PA or small speaker, measured church room, people, phone). A clip claims a family when a third of its hops do.",
        "",
        "| Family | Heard | Test clips with it | YAMNet AP | YAMNet precision | YAMNet recall | mn10 AP | mn10 precision | mn10 recall |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for fam in FAMILIES:
        for cond in CONDITIONS:
            row = {}
            for ear in ("yamnet", "mn10"):
                k = f"{ear}|{cond}|{fam}"
                if k not in train[0]:
                    continue
                tr = [(c[k], c["truth"][fam]) for c in train if c["truth"][fam] >= 0]
                te = [(c[k], c["truth"][fam]) for c in test if c["truth"][fam] >= 0]
                if not tr or not te:
                    continue
                trs, trl = np.array([a for a, _ in tr]), np.array([b for _, b in tr], float)
                tes, tel = np.array([a for a, _ in te]), np.array([b for _, b in te], float)
                t = pick_threshold(trs, trl)
                claim = tes >= t if t is not None else np.zeros(len(tes), bool)
                tp = float((claim & (tel == 1)).sum())
                row[ear] = {
                    "threshold": t,
                    "ap": average_precision(tes, tel),
                    "precision": tp / claim.sum() if claim.sum() else float("nan"),
                    "recall": tp / tel.sum() if tel.sum() else float("nan"),
                    "positives": int(tel.sum()),
                    "known": len(tel),
                }
            report[f"{cond}|{fam}"] = row
            if "yamnet" in row:
                f = lambda x: "n/a" if x != x else f"{100 * x:.0f}%"  # noqa: E731
                y, m = row["yamnet"], row.get("mn10", {"ap": float("nan"), "precision": float("nan"), "recall": float("nan")})
                lines.append(f"| {fam} | {cond} | {y['positives']} of {y['known']} | {f(y['ap'])} | {f(y['precision'])} | {f(y['recall'])} | {f(m['ap'])} | {f(m['precision'])} | {f(m['recall'])} |")
    if args.irmas and os.path.exists(args.irmas):
        irm = irmas_scores(args.irmas, yam, mn10, names_yam, names_as, rirs, 9_000_000, args.limit)
        lines += [
            "",
            f"IRMAS testing part 1 ({len(irm)} excerpts, every predominant instrument labelled; measuring only). Thresholds are the ones chosen on OpenMIC training clips above, unchanged.",
            "",
            "| Family | Heard | Excerpts with it | YAMNet AP | YAMNet precision | YAMNet recall | mn10 AP | mn10 precision | mn10 recall |",
            "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
        ]
        for fam in IRMAS_FAMILY:
            for cond in CONDITIONS:
                row = {}
                for ear in ("yamnet", "mn10"):
                    k = f"{ear}|{cond}|{fam}"
                    if k not in irm[0]:
                        continue
                    t = report.get(f"{cond}|{fam}", {}).get(ear, {}).get("threshold")
                    sc = np.array([c[k] for c in irm])
                    lab = np.array([c["truth"][fam] for c in irm], float)
                    claim = sc >= t if t is not None else np.zeros(len(sc), bool)
                    tp = float((claim & (lab == 1)).sum())
                    row[ear] = {"ap": average_precision(sc, lab), "precision": tp / claim.sum() if claim.sum() else float("nan"), "recall": tp / lab.sum() if lab.sum() else float("nan"), "positives": int(lab.sum()), "known": len(lab)}
                report[f"irmas|{cond}|{fam}"] = row
                f = lambda x: "n/a" if x != x else f"{100 * x:.0f}%"  # noqa: E731
                y, m = row["yamnet"], row.get("mn10", {"ap": float("nan"), "precision": float("nan"), "recall": float("nan")})
                lines.append(f"| {fam} | {cond} | {y['positives']} of {y['known']} | {f(y['ap'])} | {f(y['precision'])} | {f(y['recall'])} | {f(m['ap'])} | {f(m['precision'])} | {f(m['recall'])} |")
    # The bar is a trade: lower bars name more of what plays and more of what does not. Each family's
    # bar is chosen on training clips through the church path for 80%, 85% and 90% precision, and
    # measured on the test clips and IRMAS unchanged.
    irm_rows = irm if args.irmas and os.path.exists(args.irmas) else []
    lines += ["", "Bars chosen on OpenMIC training clips through the church path (YAMNet), measured through the church path.", "", "| Family | Aimed precision | Bar | OpenMIC test precision | OpenMIC test recall | IRMAS precision | IRMAS recall |", "| --- | --- | --- | --- | --- | --- | --- |"]
    for fam in FAMILIES:
        k = f"yamnet|church|{fam}"
        tr = [(c[k], c["truth"][fam]) for c in train if c["truth"][fam] >= 0]
        te = [(c[k], c["truth"][fam]) for c in test if c["truth"][fam] >= 0]
        for aim in (0.80, 0.85, 0.90):
            t = pick_threshold(np.array([a for a, _ in tr]), np.array([b for _, b in tr], float), aim)
            def pr(rows):
                if t is None or not rows:
                    return float("nan"), float("nan")
                sc = np.array([a for a, _ in rows])
                lab = np.array([b for _, b in rows], float)
                claim = sc >= t
                tp = float((claim & (lab == 1)).sum())
                return (tp / claim.sum() if claim.sum() else float("nan")), (tp / lab.sum() if lab.sum() else float("nan"))
            p1, r1 = pr(te)
            p2, r2 = pr([(c[k], c["truth"][fam]) for c in irm_rows if fam in c["truth"]]) if irm_rows else (float("nan"), float("nan"))
            report[f"bar|{fam}|{aim}"] = {"threshold": t, "test_precision": p1, "test_recall": r1, "irmas_precision": p2, "irmas_recall": r2}
            f = lambda x: "n/a" if x != x else f"{100 * x:.0f}%"  # noqa: E731
            lines.append(f"| {fam} | {aim:.0%} | {'n/a' if t is None else f'{t:.3f}'} | {f(p1)} | {f(r1)} | {f(p2)} | {f(r2)} |")
    with open(os.path.join(args.out, "ear-scores.json"), "w") as fh:
        keep = lambda rows: [{"truth": r["truth"], **{k: round(v, 4) for k, v in r.items() if k.startswith("yamnet|")}} for r in rows]  # noqa: E731
        json.dump({"train": keep(train), "test": keep(test), "irmas": keep(irm_rows)}, fh)
    with open(os.path.join(args.out, "ear-classes.json"), "w") as fh:
        json.dump(report, fh, indent=1)
    with open(os.path.join(args.out, "ear-classes.md"), "w") as fh:
        fh.write("\n".join(lines) + "\n")
    print("\n".join(lines))


def rm_class_names():
    """YAMNet's 521 class names, in the model's output order, as the app reads them."""
    with open(os.path.join(os.path.dirname(__file__), "..", "..", "packages", "ml", "src", "yamnet-classes.json")) as f:
        return json.load(f)


if __name__ == "__main__":
    main()
