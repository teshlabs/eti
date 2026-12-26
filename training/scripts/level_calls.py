"""The lines at which the level reader may speak: which part is over the singer, and which part carries a range.

    python training/scripts/level_calls.py SCORES_DIR OUT.json

SCORES_DIR holds levels-scores.npz and levels-rows.json from ear2.py's "levels" part. Each line is chosen on
held-out Slakh scenes as the loosest at which a call is right 85 times in 100, then checked on real songs
(MUSDB). A line that does not hold on the real songs is left out, and a call without a line is never made.

A call of "over the singer" is right when the part truly is more than 6 dB over the singer at the seat. A
call that a part carries a range is right when that part truly has the largest share of it.
"""

import json
import os
import sys

import numpy as np

PARTS = ["voice", "keys", "guitar", "bass", "drums", "other"]
ZONES = ["Boom", "Warmth", "Body", "Clarity", "Air"]
OVER_DB = 6.0
UNDER_DB = -6.0
# Under this against the loudest part nobody is singing, as in packages/ml/src/whole-ear.ts.
VOICE_PRESENT_DB = -20.0
# The parts a mixer has a fader for, and the ranges a tone call is made about.
NAMED = ["voice", "keys", "guitar", "bass", "drums"]
CALLED_ZONES = ["Warmth", "Body", "Clarity"]
RIGHT = 0.85
MIN_CALLS = 30


def shares(v, zone):
    """Each part's share of one zone, from a reading or a truth vector."""
    z = ZONES.index(zone)
    return np.array([10 ** (v[len(PARTS) + i * len(ZONES) + z] / 10) for i in range(len(PARTS))])


def over_calls(pred, true, part, line):
    """(made, right, truly): calls that a part is over the singer at this line."""
    i, v = PARTS.index(part), PARTS.index("voice")
    called = (pred[:, v] > VOICE_PRESENT_DB) & (pred[:, i] - pred[:, v] > line)
    truth = (true[:, v] > VOICE_PRESENT_DB) & (true[:, i] - true[:, v] > OVER_DB)
    return int(called.sum()), int((called & truth).sum()), int(truth.sum())


def culprit_calls(pred, true, zone, line):
    """(made, right): calls that one named part carries a zone, at this share."""
    made = right = 0
    for p, t in zip(pred, true):
        s = shares(p, zone)
        top = int(np.argmax(s))
        if PARTS[top] not in NAMED or s[top] < line:
            continue
        made += 1
        right += int(np.argmax(shares(t, zone))) == top
    return made, right


def loosest(lines, count):
    """The first line, loosest first, at which enough calls are made and enough of them are right."""
    for line in lines:
        made, right = count(line)[:2]
        if made >= MIN_CALLS and right / made >= RIGHT:
            return float(line)
    return None


def choose_over(pred, true):
    out = {}
    for part in NAMED[1:]:
        line = loosest(np.arange(OVER_DB, OVER_DB + 12.01, 0.5), lambda x, p=part: over_calls(pred, true, p, x))
        if line is not None:
            out[part] = line
    return out


def choose_culprit(pred, true):
    out = {}
    for zone in CALLED_ZONES:
        line = loosest(np.arange(0.4, 0.951, 0.05).round(2), lambda x, z=zone: culprit_calls(pred, true, z, x))
        if line is not None:
            out[zone] = line
    return out


def musdb_parts(levels):
    """A reading or truth for MUSDB's four stems: keys, guitar and other are one stem there."""
    other = 10 * np.log10(sum(10 ** (levels[k] / 10) for k in ("keys", "guitar", "other") if k in levels) + 1e-12)
    return {"voice": levels.get("voice", -40.0), "drums": levels.get("drums", -40.0), "bass": levels.get("bass", -40.0), "other": float(other)}


def real_over(rows, pred, part, line):
    """(made, right, truly) on the real songs' level moves."""
    made = right = truly = 0
    for row, p in zip(rows, pred):
        if isinstance(row["move"], list):
            continue
        read = dict(zip(PARTS, p.tolist()))
        called = read["voice"] > VOICE_PRESENT_DB and read[part] - read["voice"] > line
        true = row["true"]
        top = max(true.values())
        is_true = true["voice"] - top > VOICE_PRESENT_DB and true[part] - true["voice"] > OVER_DB
        made += called
        right += called and is_true
        truly += is_true
    return int(made), int(right), int(truly)


def real_culprit(rows, pred, zone, line):
    """(made, right) on the real songs, for the parts MUSDB can check."""
    z = ZONES.index(zone)
    made = right = 0
    for row, p in zip(rows, pred):
        s = shares(p, zone)
        top = PARTS[int(np.argmax(s))]
        if top not in ("voice", "drums", "bass") or s.max() < line:
            continue
        true = {q: row["true_zones"][q][z] for q in row["true_zones"]}
        made += 1
        right += max(true, key=true.get) == top
    return made, right


def buried_calls(pred, true, line):
    """(made, right, truly): "the singer is buried" at this many dB under the loudest other part."""
    others = [i for i, p in enumerate(PARTS) if p != "voice"]
    v = PARTS.index("voice")
    called = pred[:, v] - pred[:, others].max(1) < line
    truth = true[:, v] - true[:, others].max(1) < UNDER_DB
    return int(called.sum()), int((called & truth).sum()), int(truth.sum())


def real_buried(rows, pred, line, half):
    """(made, right, truly) on one half of the real songs' level moves."""
    songs = sorted({r["song"] for r in rows})
    wanted = set(songs[half::2])
    made = right = truly = 0
    for row, p in zip(rows, pred):
        if isinstance(row["move"], list) or row["song"] not in wanted:
            continue
        read = musdb_parts(dict(zip(PARTS, p.tolist())))
        called = read["voice"] - max(v for k, v in read.items() if k != "voice") < line
        true = row["true"]
        is_true = true["voice"] - max(v for k, v in true.items() if k != "voice") < UNDER_DB
        made += called
        right += called and is_true
        truly += is_true
    return int(made), int(right), int(truly)


def choose_buried(pred, true, rows, musdb_pred):
    """The loosest line right often enough on the held-out scenes and on the first half of the real songs.

    The scenes alone chose a line that was right only 73 times in 100 on real songs, so real songs have a say;
    the second half stays unseen and is what gets reported."""
    for line in np.arange(UNDER_DB, -36.01, -0.5):
        made, right, _ = buried_calls(pred, true, line)
        m, r, _ = real_buried(rows, musdb_pred, line, 0)
        if made >= MIN_CALLS and right / made >= RIGHT and m >= MIN_CALLS and r / m >= RIGHT:
            return float(line)
    return None


def reliable_parts(pred, true, zone, line):
    """The parts that, when named for this zone at this share, are right 8 times in 10 on the held-out scenes."""
    made = {p: 0 for p in NAMED}
    right = {p: 0 for p in NAMED}
    for p, t in zip(pred, true):
        s = shares(p, zone)
        top = int(np.argmax(s))
        if PARTS[top] in NAMED and s[top] >= line:
            made[PARTS[top]] += 1
            right[PARTS[top]] += int(np.argmax(shares(t, zone))) == top
    return [p for p in NAMED if made[p] >= 8 and right[p] / made[p] >= 0.8]


def choose(valid_pred, valid_true, rows, musdb_pred):
    """The lines that hold on both, with what each scored."""
    out = {"voiceBuriedBelowDb": choose_buried(valid_pred, valid_true, rows, musdb_pred), "overVoiceDb": {}, "culpritShare": {}, "culpritParts": {}, "scores": {}}
    if out["voiceBuriedBelowDb"] is not None:
        made, right, truly = buried_calls(valid_pred, valid_true, out["voiceBuriedBelowDb"])
        m, r, t = real_buried(rows, musdb_pred, out["voiceBuriedBelowDb"], 1)
        out["scores"]["buried"] = {
            "line": out["voiceBuriedBelowDb"],
            "valid": {"calls": made, "right": right / made, "caught": right / max(1, truly)},
            "real": {"calls": m, "right": r / m if m else None, "caught": r / max(1, t)},
        }
    for part, line in choose_over(valid_pred, valid_true).items():
        made, right, truly = over_calls(valid_pred, valid_true, part, line)
        score = {"line": line, "valid": {"calls": made, "right": right / made, "caught": right / max(1, truly)}}
        # MUSDB has no keys or guitar stem, so those two rest on the held-out scenes alone.
        if part in ("drums", "bass"):
            m, r, t = real_over(rows, musdb_pred, part, line)
            score["real"] = {"calls": m, "right": r / m if m else None, "caught": r / max(1, t)}
        real = score.get("real")
        score["kept"] = not real or real["calls"] < 10 or real["right"] >= RIGHT
        out["scores"][f"over:{part}"] = score
        if score["kept"]:
            out["overVoiceDb"][part] = line
    for zone, line in choose_culprit(valid_pred, valid_true).items():
        made, right = culprit_calls(valid_pred, valid_true, zone, line)
        m, r = real_culprit(rows, musdb_pred, zone, line)
        score = {"line": line, "valid": {"calls": made, "right": right / made}, "real": {"calls": m, "right": r / m if m else None}}
        score["kept"] = m < 10 or r / m >= RIGHT
        out["scores"][f"culprit:{zone}"] = score
        if score["kept"]:
            out["culpritShare"][zone] = line
            out["culpritParts"][zone] = reliable_parts(valid_pred, valid_true, zone, line)
    return out


def main():
    folder, out = sys.argv[1], sys.argv[2]
    with np.load(os.path.join(folder, "levels-scores.npz")) as z:
        valid_pred, valid_true, musdb_pred = z["valid_pred"], z["valid_true"], z["musdb_pred"]
    with open(os.path.join(folder, "levels-rows.json")) as f:
        rows = json.load(f)
    report = choose(valid_pred, valid_true, rows, musdb_pred)
    with open(out, "w") as f:
        json.dump(report, f, indent=1)
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
