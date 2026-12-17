"""A small SFZ reader: enough of the format to know which sample plays which note at which velocity.

Etí renders church arrangements through openly licensed sample libraries, most of which ship as SFZ.
Only the mapping is read (sample, key range, root key, velocity range, tuning, volume, round robin,
release triggers); playback itself is done by render.py, so no audio engine is needed.

Supported: <control> default_path, <global>/<master>/<group>/<region> inheritance, #define
variables, #include files, note names (c4, f#3, eb2) with middle C as c4 = 60.
"""

import os
import re

NOTE = {"c": 0, "d": 2, "e": 4, "f": 5, "g": 7, "a": 9, "b": 11}
HEADERS = ("control", "global", "master", "group", "region", "curve", "effect", "midi")


def note_number(value):
    """Key value as a MIDI number. Accepts numbers and names such as c4, F#3, eb-1."""
    v = str(value).strip().lower()
    if re.fullmatch(r"-?\d+", v):
        return int(v)
    m = re.fullmatch(r"([a-g])([#b]?)(-?\d+)", v)
    if not m:
        raise ValueError(f"not a key: {value!r}")
    n = NOTE[m.group(1)] + (1 if m.group(2) == "#" else -1 if m.group(2) == "b" else 0)
    return n + 12 * (int(m.group(3)) + 1)


def _read_text(path, defines, seen):
    if path in seen:  # an include loop would never end
        return ""
    seen = seen | {path}
    text = open(path, encoding="utf-8", errors="replace").read()
    text = re.sub(r"/\*.*?\*/", " ", text, flags=re.S)
    text = re.sub(r"//[^\n]*", " ", text)
    out = []
    for line in text.splitlines():
        d = re.match(r'\s*#define\s+(\$\w+)\s+(.*\S)', line)
        if d:
            defines[d.group(1)] = d.group(2)
            continue
        inc = re.match(r'\s*#include\s+"([^"]+)"', line)
        if inc:
            out.append(_read_text(os.path.join(os.path.dirname(path), inc.group(1)), defines, seen))
            continue
        for name in sorted(defines, key=len, reverse=True):
            line = line.replace(name, defines[name])
        out.append(line)
    return "\n".join(out)


def _opcodes(chunk):
    """key=value pairs; a sample path may contain spaces, so it runs until the next opcode."""
    ops = {}
    for m in re.finditer(r"(\w+)=(.*?)(?=\s+\w+=|\s*$)", chunk.strip(), flags=re.S):
        ops[m.group(1)] = m.group(2).strip()
    return ops


def parse(path):
    """Regions of an SFZ file as dicts with every inherited opcode resolved, plus `sample_path`."""
    text = _read_text(path, {}, frozenset())
    parts = re.split(r"<(\w+)>", text)
    control, glob, master, group = {}, {}, {}, {}
    regions = []
    for i in range(1, len(parts), 2):
        header, body = parts[i].lower(), parts[i + 1]
        ops = _opcodes(body)
        if header == "control":
            control = ops
        elif header == "global":
            glob, master, group = ops, {}, {}
        elif header == "master":
            master, group = ops, {}
        elif header == "group":
            group = ops
        elif header == "region":
            r = {**glob, **master, **group, **ops}
            if "sample" not in r:
                continue
            base = os.path.dirname(path)
            sample = r["sample"].replace("\\", "/")
            if sample.startswith("*"):  # built-in oscillators are not recordings
                continue
            r["sample_path"] = os.path.normpath(os.path.join(base, control.get("default_path", "").replace("\\", "/"), sample))
            regions.append(r)
    return regions


def mapping(region):
    """(lokey, hikey, root, lovel, hivel, tune_cents, volume_db, is_release) for one region."""
    key = region.get("key")
    lo = note_number(region.get("lokey", key if key is not None else 0))
    hi = note_number(region.get("hikey", key if key is not None else 127))
    try:
        root = note_number(region.get("pitch_keycenter", key if key is not None else lo))
    except ValueError:  # pitch_keycenter=sample means "read it from the file"; the key is the best guess
        root = lo
    lovel = int(float(region.get("lovel", 0)))
    hivel = int(float(region.get("hivel", 127)))
    tune = float(region.get("tune", 0)) + 100.0 * float(region.get("transpose", 0))
    vol = float(region.get("volume", 0))
    release = region.get("trigger", "attack").lower() == "release"
    return lo, hi, root, lovel, hivel, tune, vol, release
