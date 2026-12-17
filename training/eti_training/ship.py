"""Turns a bench run into the calibration file the app loads.

Etí only claims an entry the bench measured well. An entry whose fused precision on the held-out test
recordings is below the floor, or that was seen too few times to say, goes back to the provisional
rules reading and is not named with confidence. Nothing here invents a number: every figure in the
file is one the bench produced, and the weights are rounded only to keep the file small.
"""
from __future__ import annotations

PRECISION_FLOOR = 0.70
MIN_TRUE_POSITIVES = 20
DECIMALS = 3


def measured_precision(tables: dict, node_id: str) -> tuple[float | None, int]:
    """Fused test precision and true positives for a node, whichever depth it sits at."""
    for depth in ("part", "instrument", "family"):
        row = tables.get(depth, {}).get("fused", {}).get("entries", {}).get(node_id)
        if row is not None:
            return row.get("precision"), int(row.get("tp", 0))
    return None, 0


def ship(calibration: dict, results: dict) -> tuple[dict, dict]:
    """Returns (file to ship, report of what was claimed and what was held back, with the reason)."""
    tables = results["tables"]
    entries: dict[str, dict] = {}
    claimed: dict[str, dict] = {}
    held_back: dict[str, str] = {}
    for node_id, entry in calibration["entries"].items():
        kept = dict(entry)
        if "fusedAt" in kept:
            precision, tp = measured_precision(tables, node_id)
            if precision is None or precision < PRECISION_FLOOR:
                held_back[node_id] = "fused precision below the floor" if precision is not None else "no test precision"
                del kept["fusedAt"]
            elif tp < MIN_TRUE_POSITIVES:
                held_back[node_id] = "too few correct test frames to trust"
                del kept["fusedAt"]
            else:
                claimed[node_id] = {"precision": round(precision, 3), "truePositives": tp}
        if kept:
            entries[node_id] = kept
    head = calibration["head"]
    out = {
        "bench": calibration["bench"],
        "entries": entries,
        "head": {
            "ids": head["ids"],
            "weights": [[round(w, DECIMALS) for w in row] for row in head["weights"]],
            "bias": [round(b, DECIMALS) for b in head["bias"]],
        },
    }
    return out, {"claimed": claimed, "heldBack": held_back, "precisionFloor": PRECISION_FLOOR, "minTruePositives": MIN_TRUE_POSITIVES}
