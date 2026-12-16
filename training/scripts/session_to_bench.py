"""Turn a recorded church session into bench material.

  python scripts/session_to_bench.py SESSION_DIR --map channels.json --room room.wav --out bench-session

SESSION_DIR holds one WAV per mixer channel (the XR18 USB multitrack). channels.json maps each
channel's file name to an entry id of the instrument hierarchy (packages/ml/src/instruments.ts), for
example {"ch01-lead.wav": "lead-vocal", "ch05-kick.wav": "kick"}. room.wav is what the phone heard.
Writes key.json next to a copy of the room file's name. Audio is never copied into the repository;
keep sessions in a private folder, as docs/recording-guide-instruments.md says.
"""

import argparse
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from eti_training import bench, session  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("session_dir")
    ap.add_argument("--map", required=True)
    ap.add_argument("--room", required=True)
    ap.add_argument("--hierarchy", default=os.path.join(os.path.dirname(__file__), "..", "hierarchy.json"))
    ap.add_argument("--out", required=True)
    ap.add_argument("--offset", type=float, default=None, help="seconds the room recording started after the multitrack; estimated if omitted")
    args = ap.parse_args()

    hier = bench.load_hierarchy(args.hierarchy)
    mapping = session.load_channel_map(args.map)
    unknown = sorted({e for e in mapping.values() if e not in hier})
    if unknown:
        sys.exit(f"Entries not in the hierarchy: {', '.join(unknown)}")
    stems, rate = {}, None
    for name in mapping:
        samples, r = session.read_wav(os.path.join(args.session_dir, name))
        if rate not in (None, r):
            sys.exit(f"{name}: sample rate {r} differs from {rate}")
        stems[name], rate = samples, r
    room, room_rate = session.read_wav(args.room)
    if room_rate != rate:
        sys.exit(f"Room recording is {room_rate} Hz but the multitrack is {rate} Hz. Record both at the same rate.")
    n = min(len(s) for s in stems.values())
    mix = sum(s[:n] for s in stems.values())
    offset = args.offset if args.offset is not None else session.estimate_offset(room, mix, rate)
    key = session.label_session(stems, rate, mapping, offset_seconds=offset)
    os.makedirs(args.out, exist_ok=True)
    with open(os.path.join(args.out, "key.json"), "w") as f:
        json.dump({"bench": "real-church", "offset_seconds": offset, "room_file": os.path.basename(args.room), "rows": key}, f)
    print(f"{len(key)} frames labelled, room recording lags the multitrack by {offset:.2f} s. Figures from this are 'measured in a real church'.")


if __name__ == "__main__":
    main()
