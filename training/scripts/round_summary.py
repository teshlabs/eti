"""One table row per bench round, from each round's results.json, for docs/church-bench-results.md.

    python training/scripts/round_summary.py LABEL=DIR [LABEL=DIR ...]

Columns: settings, entries named (non-family, the target's definition), and precision and recall
within 6 dB for the families, so a round that trades one for the other shows it.
"""
import json
import os
import sys

FAMILIES = ["voices", "keys", "guitars", "bass", "drums", "percussion", "strings", "horns", "woodwind"]


def pct(x):
    return "n/a" if x is None else f"{100 * x:.0f}%"


def main(argv=None):
    argv = argv or sys.argv[1:]
    head = "| Round | Ear | Settings | Named | " + " | ".join(f.capitalize() for f in FAMILIES) + " |"
    lines = [head, "|" + " --- |" * (4 + len(FAMILIES))]
    for item in argv:
        label, folder = item.split("=", 1)
        r = json.load(open(os.path.join(folder, "results.json")))
        settings = [f"hidden {r['hidden']}", f"context {r['context']}"]
        if r.get("label_db") is not None:
            settings.append(f"quiet labels masked under {r['label_db']:g} dB")
        settings.append(f"floor {100 * r.get('floor', 0.8):.0f}%")
        if r.get("floor_for"):
            settings.append("stricter floor for " + ", ".join(f"{k} {100 * v:.0f}%" for k, v in r["floor_for"].items()))
        if r.get("consistent"):
            settings.append("family-consistent")
        if r.get("playback_unknown"):
            settings.append("playback unknown")
        if r.get("tail"):
            settings.append(f"tail {r['tail']}")
        if r.get("max_index"):
            settings.append("base bench")
        cells = []
        for f in FAMILIES:
            a = r["after"][f]
            cells.append(f"{pct(a['precision'])} / {pct(a['recall_near'])}")
        lines.append(f"| {label} | {r['ear']} | {', '.join(settings)} | {len(r['named'])} | " + " | ".join(cells) + " |")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
