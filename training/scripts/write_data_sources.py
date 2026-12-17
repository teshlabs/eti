"""Write the round 3 data record in docs/data-sources from what the bank builders saved.

    python training/scripts/write_data_sources.py /home/user/data docs/data-sources

Copies the per-bank and per-clip records (licence, origin, uploader where the licence asks for
attribution) and writes a summary table by source, with what each source is allowed to be used for.
"""
import collections
import json
import os
import re
import shutil
import sys

GROUP = re.compile(r"^(fsd50k|fsd|librispeech|nsynth|openmic-train|openmic-heldout|openmic|medley|choirset|commons)[-_]")
# Anything with a share-alike or non-commercial licence is evaluation only; everything else may train.
EVAL_ONLY = re.compile(r"(NC|SA)", re.I)


def main(argv=None):
    data, out = (argv or sys.argv[1:])[:2]
    os.makedirs(out, exist_ok=True)
    banks = json.load(open(os.path.join(data, "banks", "banks.json")))["banks"]
    json.dump(banks, open(os.path.join(out, "round-3-banks.json"), "w"), indent=0)
    for src, dst in (("fsd/sources.json", "round-3-fsd50k-clips.json"), ("commons/commons.json", "round-3-commons-files.json"), ("commons/commons-skipped.json", "round-3-commons-skipped.json")):
        if os.path.exists(os.path.join(data, src)):
            shutil.copy(os.path.join(data, src), os.path.join(out, dst))
    groups = collections.OrderedDict()
    for b in banks.values():
        m = GROUP.match(b["library"])
        name = m.group(1) if m else b["library"]
        g = groups.setdefault(name, {"licences": set(), "origins": set(), "entries": set(), "banks": 0, "samples": 0})
        g["licences"].add(b["licence"])
        g["origins"].add(b["origin"])
        g["entries"].add(b["entry"])
        g["banks"] += 1
        g["samples"] += b["samples"]
    lines = [
        "# Round 3 data record",
        "",
        "Every recording Etí Church Bench was built from in round 3, by source. Per-bank detail (library,",
        "entry, licence, origin, sample count) is in `round-3-banks.json`; every FSD50K clip with its",
        "uploader, title and licence (for CC BY attribution) is in `round-3-fsd50k-clips.json`.",
        "Share-alike and non-commercial material is used only to evaluate, never to train, and nothing",
        "here ships in the app: only the trained head's weights do. No YouTube material is used.",
        "Freesound's API needs a key, none was provided, so Freesound was not used directly; FSD50K (which",
        "is drawn from Freesound and published with per-clip licences) was.",
        "",
        "| Source | Licence | Use | Banks | Samples | Entries | Where from |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for name, g in groups.items():
        lic = ", ".join(sorted(g["licences"]))
        use = "evaluation only" if all(EVAL_ONLY.search(l) for l in g["licences"]) else ("train and evaluate (SA/NC clips evaluation only)" if any(EVAL_ONLY.search(l) for l in g["licences"]) else "train and evaluate")
        origin = sorted(g["origins"])[0] + (f" and {len(g['origins']) - 1} more" if len(g["origins"]) > 1 else "")
        lines.append(f"| {name} | {lic} | {use} | {g['banks']} | {g['samples']} | {len(g['entries'])} | {origin} |")
    lines += [
        "",
        "Where a licence allows training but the source is better used as a check, it is held back: Medley-solos-DB,",
        "the OpenMIC held-out banks and any Wikimedia Commons recordings go only into the bench's test split",
        "(`TEST_FIRST` in training/scripts/render_bench.py), so the head is measured on real players it never heard.",
        "IRMAS (non-commercial) and the OpenMIC test clips are used only for the real-music check.",
        "",
        "Splits are by recording and by sample library, never by clip: a library's notes are in train, validation",
        "or test, not spread across them. The split chosen for every bank is in the bench's `splits.json`.",
    ]
    open(os.path.join(out, "round-3.md"), "w").write("\n".join(lines) + "\n")
    print(f"{len(groups)} sources, {len(banks)} banks")


if __name__ == "__main__":
    main()
