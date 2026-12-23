"""Checks the simulated halls against measured ones.

Fetches measured room responses with open licences (CC BY 4.0) from Zenodo, measures each venue's decay per
octave, early decay and clarity the same way as the simulator's halls, and compares each venue with the
simulated halls of its kind. Only the numbers are kept; the measured audio never enters the repository.

Usage: python3 validate_halls.py <work dir> <out dir> [--sims-per-kind N]
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.request
import zipfile

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from eti_training import simulator as S  # noqa: E402

# Each measured set, the kind of simulated hall it is compared with, and a cap on what is fetched.
MEASURED = [
    {"record": "14901751", "name": "ChurchIR, a church in Cremona", "kind": "stone church", "max_bytes": 3_000_000_000},
    {"record": "4007388", "name": "Detmold rooms", "kind": "auditorium", "max_bytes": 4_000_000_000},
    {"record": "2641166", "name": "Huddersfield concert hall", "kind": "auditorium", "max_bytes": 3_000_000_000},
]
OPEN_LICENCES = ("cc-by-4.0", "cc-by", "cc0-1.0", "cc0")


def _get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "eti-hall-validation"})
    with urllib.request.urlopen(req, timeout=600) as r:
        return r.read()


def fetch(entry: dict, work: str) -> dict:
    rec = json.loads(_get(f"https://zenodo.org/api/records/{entry['record']}"))
    lic = (rec.get("metadata", {}).get("license", {}) or {}).get("id", "")
    out = {"record": entry["record"], "title": rec.get("metadata", {}).get("title", ""), "licence": lic, "files": []}
    if not any(lic.lower().startswith(l) for l in OPEN_LICENCES):
        out["skipped"] = "licence not open"
        return out
    folder = os.path.join(work, entry["record"])
    os.makedirs(folder, exist_ok=True)
    used = 0
    for f in sorted(rec.get("files", []), key=lambda f: f.get("size", 0)):
        name, size = f["key"], int(f.get("size", 0))
        if not name.lower().endswith((".zip", ".wav", ".sofa")) or used + size > entry["max_bytes"]:
            continue
        url = f.get("links", {}).get("self") or f"https://zenodo.org/records/{entry['record']}/files/{name}"
        path = os.path.join(folder, os.path.basename(name))
        if not os.path.exists(path):
            data = _get(url)
            with open(path, "wb") as fh:
                fh.write(data)
        used += size
        out["files"].append({"name": name, "bytes": size})
        if path.lower().endswith(".zip"):
            with zipfile.ZipFile(path) as z:
                for m in z.namelist():
                    if m.lower().endswith((".wav", ".sofa")) and not m.startswith("__MACOSX"):
                        z.extract(m, folder)
    return out


def responses(folder: str):
    """Every measured response in a folder, as mono arrays at the simulator's rate (first channel: the omni
    of a B-format or the first mic of an array)."""
    import scipy.signal as ss
    import soundfile as sf

    for root, _, files in os.walk(folder):
        for name in sorted(files):
            p = os.path.join(root, name)
            try:
                if name.lower().endswith(".wav"):
                    x, rate = sf.read(p, always_2d=True)
                    for h in [x[:, 0]]:
                        yield name, ss.resample_poly(h, S.RATE, rate)
                elif name.lower().endswith(".sofa"):
                    import h5py

                    with h5py.File(p, "r") as f:
                        ir = np.asarray(f["Data.IR"])
                        rate = float(np.asarray(f["Data.SamplingRate"]).ravel()[0])
                    flat = ir.reshape(-1, ir.shape[-1])
                    # A SOFA file can hold hundreds of positions; a spread of 24 is plenty for decay statistics.
                    for k in np.linspace(0, len(flat) - 1, min(24, len(flat))).astype(int):
                        yield f"{name}#{k}", ss.resample_poly(flat[k], S.RATE, int(rate))
            except Exception as e:  # a broken file should not stop the rest
                print("skip", p, e, file=sys.stderr)


KEYS = ["t20_125", "t20_250", "t20_500", "t20_1000", "t20_2000", "t20_4000", "edt", "c80", "c50"]


def summary(rows):
    a = np.array([[r.get(k, np.nan) for k in KEYS] for r in rows], dtype=float)
    return {
        k: {"p10": float(np.nanpercentile(a[:, i], 10)), "median": float(np.nanmedian(a[:, i])), "p90": float(np.nanpercentile(a[:, i], 90)), "n": int(np.sum(np.isfinite(a[:, i])))}
        for i, k in enumerate(KEYS)
        if np.any(np.isfinite(a[:, i]))
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("work")
    ap.add_argument("out")
    ap.add_argument("--sims-per-kind", type=int, default=120)
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    report = {"measured": [], "simulated": {}}
    kinds = sorted({m["kind"] for m in MEASURED} | set(S.HALL_KINDS))
    for kind in kinds:
        rows = []
        for i in range(args.sims_per_kind):
            sc = S.sample_scenario(500_000 + 1000 * kinds.index(kind) + i, kind)
            _, tr = S.build_responses(sc)
            rows.append(tr)
        report["simulated"][kind] = summary(rows)
        print("simulated", kind, flush=True)
    for m in MEASURED:
        try:
            info = fetch(m, args.work)
        except Exception as e:
            report["measured"].append({"record": m["record"], "name": m["name"], "error": str(e)})
            continue
        rows = []
        for name, h in responses(os.path.join(args.work, m["record"])):
            if len(h) < S.RATE * 0.3 or not np.any(h):
                continue
            rows.append(S.hall_traits(h, S.RATE))
        entry = {**info, "name": m["name"], "kind": m["kind"], "responses": len(rows)}
        if rows:
            meas = summary(rows)
            sim = report["simulated"][m["kind"]]
            # A venue is covered when its median sits inside the simulated kind's 10 to 90 percent range.
            entry["traits"] = meas
            entry["covered"] = {k: bool(sim[k]["p10"] <= meas[k]["median"] <= sim[k]["p90"]) for k in meas if k in sim}
            mid = np.nanmean([meas["t20_500"]["median"], meas["t20_1000"]["median"]])
            entry["octave_shape"] = {k: meas[k]["median"] / mid for k in KEYS[:6] if k in meas}
        report["measured"].append(entry)
        print("measured", m["name"], len(rows), flush=True)
    with open(os.path.join(args.out, "halls.json"), "w") as fh:
        json.dump(report, fh, indent=1)


if __name__ == "__main__":
    main()
