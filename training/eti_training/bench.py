"""Scoring against the answer key: precision, recall and F1 per entry and per family, frame by frame,
split by signal-to-noise ratio and by how loud the instrument is in the mix.

A prediction row is {"time", "playing": {entry: depth}} where depth is "family", "instrument" or "part"
and the entry id is the node reported at that depth. A prediction counts at a given depth only when it
names the node of the key's entry at that depth or deeper along the hierarchy path (a claim of "drums"
is right for a hi-hat at family depth, and wrong at part depth).
"""

import hashlib
import json

BENCH_VERSION = "church-bench-0"

# The hierarchy (id -> (family, depth, parent)), generated from packages/ml/src/instruments.ts by
# scripts/export_hierarchy.mjs so Python never keeps its own copy by hand.
def load_hierarchy(path):
    with open(path) as f:
        return {n["id"]: n for n in json.load(f)}


def path(hier, node_id):
    out = []
    while node_id is not None:
        out.append(node_id)
        node_id = hier[node_id]["parent"]
    return out[::-1]  # family, instrument, part


def node_at(hier, entry, depth):
    """The node of this entry at a depth, or None if the entry is shallower than that depth."""
    for n in path(hier, entry):
        if hier[n]["depth"] == depth:
            return n
    return None


def align(keys, predictions, tolerance=0.01):
    """Pairs rows by time. The model pads the end of a recording, so counts can differ by a frame; unpaired rows are dropped."""
    by_time = {round(p["time"] / tolerance): p for p in predictions}
    pairs = [(k, by_time[round(k["time"] / tolerance)]) for k in keys if round(k["time"] / tolerance) in by_time]
    return [k for k, _ in pairs], [p for _, p in pairs]


def score(hier, keys, predictions, depth="instrument", loud_bins=((-3, 99), (-12, -3), (-40, -12))):
    """keys and predictions are parallel lists of rows. Returns per-entry counts and metrics at `depth`.

    Level bins are (low, high] in dB relative to the mix, for recall only (precision has no level of its own).
    """
    counts = {}

    def bucket(k):
        return counts.setdefault(k, {"tp": 0, "fp": 0, "fn": 0})

    level_hits = {b: [0, 0] for b in loud_bins}
    for key, pred in zip(keys, predictions):
        truth = {}
        for item in key["playing"]:
            node = node_at(hier, item["entry"], depth)
            if node:
                truth[node] = max(truth.get(node, -99.0), item["level_db"])
        claimed = {node_at(hier, e, depth) or (e if hier[e]["depth"] == depth else None) for e in pred["playing"]}
        claimed.discard(None)
        for node, level in truth.items():
            if node in claimed:
                bucket(node)["tp"] += 1
            else:
                bucket(node)["fn"] += 1
            for lo, hi in loud_bins:
                if lo < level <= hi:
                    level_hits[(lo, hi)][1] += 1
                    level_hits[(lo, hi)][0] += node in claimed
        for node in claimed - set(truth):
            bucket(node)["fp"] += 1
    return {"entries": {k: metrics(v) for k, v in sorted(counts.items())}, "by_level": {f"{lo}..{hi} dB": (h / n if n else None, n) for (lo, hi), (h, n) in level_hits.items()}}


def metrics(c):
    tp, fp, fn = c["tp"], c["fp"], c["fn"]
    precision = tp / (tp + fp) if tp + fp else None
    recall = tp / (tp + fn) if tp + fn else None
    f1 = 2 * precision * recall / (precision + recall) if precision and recall else (0.0 if precision is not None and recall is not None else None)
    return {**c, "precision": precision, "recall": recall, "f1": f1}


def by_family(hier, per_entry):
    fam = {}
    for node, m in per_entry.items():
        f = hier[node]["family"]
        acc = fam.setdefault(f, {"tp": 0, "fp": 0, "fn": 0})
        for k in ("tp", "fp", "fn"):
            acc[k] += m[k]
    return {f: metrics(c) for f, c in sorted(fam.items())}


def bench_fingerprint(keys):
    """A short hash of the answer key, so a published figure names exactly which bench it was measured on."""
    return hashlib.sha256(json.dumps(keys, sort_keys=True).encode()).hexdigest()[:12]


def public_sentence(hours, entries_total, entries_meeting, precision_floor, labelled="simulated church audio"):
    """The one sentence Daniel may use, built only from measured numbers so it is exactly true.

    `entries_meeting` is how many entries reached at least `precision_floor` precision on the test split.
    """
    if entries_total <= 0 or hours <= 0:
        raise ValueError("no measured bench to speak about")
    return f"On a benchmark of {hours:.1f} hours of {labelled}, Eti identifies {entries_meeting} of {entries_total} church instruments with at least {round(precision_floor * 100)}% precision."
