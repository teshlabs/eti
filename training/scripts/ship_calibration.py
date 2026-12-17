"""Writes the app's calibration file from a bench run: ship_calibration.py <bench dir> <output json>."""
import json
import sys
from pathlib import Path

from eti_training.ship import ship


def main(argv: list[str]) -> int:
    bench, out = Path(argv[1]), Path(argv[2])
    calibration = json.loads((bench / "church-calibration.json").read_text())
    results = json.loads((bench / "results.json").read_text())
    shipped, report = ship(calibration, results)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(shipped, separators=(",", ":")))
    (bench / "shipped.json").write_text(json.dumps(report, indent=2))
    print(f"claimed {len(report['claimed'])}, held back {len(report['heldBack'])}, wrote {out.stat().st_size} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
