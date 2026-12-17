"""Builds sample banks for the church renderer from the downloaded open libraries, with licences.

    python training/scripts/build_banks.py LIBS_DIR HF_DIR OUT_DIR [--only NAME]

LIBS_DIR holds the git clones (training/scripts/fetch_libraries.sh), HF_DIR the Hugging Face
parquet files (NSynth, LibriSpeech), and OUT_DIR gets one .npz + .json per bank and banks.json, the
record of every bank: library, entry, licence, origin URL, sample count. A bank is one library's
recordings of one entry; the bench splits by library, never by sample, unless an entry has only one
library (then by sample, and the record says so).

Every catalogue line names its licence as the library states it. Only CC0 and CC BY material is
catalogued here; non-commercial sets are handled by build_eval_banks.py and never train weights.
"""

import argparse
import json
import os
import re
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from eti_training import samples, sfz  # noqa: E402

GH = "https://github.com/"

# (library id, folder in LIBS_DIR, licence, origin, [(path regex, entry, part, kind)]).
# kind: "pitched" (notes), "hits" (unpitched strokes, part tells kick from snare), "phrase" (recordings
# played as they are). Paths are matched case-insensitively against the path inside the library.
# Release-trigger and noise samples are skipped by EXCLUDE.
CATALOGUE = [
    ("vsco2ce", "sgossner_VSCO-2-CE", "CC0", GH + "sgossner/VSCO-2-CE", [
        (r"^Brass/Trumpet/(sus|straightM-sus|stac)/", "trumpet", "", "pitched"),
        (r"^Brass/Tenor Trombone/", "trombone", "", "pitched"),
        (r"^Brass/OldTrombone/", "trombone", "", "pitched", "oldtrombone"),
        (r"^Woodwinds/Flute/(susNV|susvib|stac|expvib)/", "flute", "", "pitched"),
        (r"^Woodwinds/Clarinet/", "clarinet", "", "pitched"),
        (r"^Strings/Solo Violin/(Arco Vib|spic)", "violin", "", "pitched"),
        (r"^Strings/Violin Section/(susvib|sus|spic)", "violin", "", "pitched", "violinsection"),
        (r"^Strings/Viola Section/", "viola", "", "pitched"),
        (r"^Strings/Cello Section/(susvib|spic|sus)", "cello", "", "pitched"),
        (r"^Strings/Solo Contrabass/(SusVib|SusNV|Pizz)", "double-bass", "", "pitched"),
        (r"^Keys/Organ/", "organ", "pipe-organ", "pitched"),
        (r"^Keys/Upright Piano/", "acoustic-piano", "", "pitched"),
        (r"^Keys/Upright Nr1/", "acoustic-piano", "", "pitched", "uprightnr1"),
        (r"^Percussion/gongHit", "gong", "", "hits"),
        (r"^VSCO 1 Percussion/varMetal/Gong/", "gong", "", "hits"),
        (r"^Percussion/(Conga-HitN|Quinto-HitN|Tumba-HitN)", "congas", "", "hits"),
        (r"^VSCO 1 Percussion/drums/other/ethnic/congo/", "congas", "", "hits"),
        (r"^VSCO 1 Percussion/drums/other/Bongos/", "bongos", "", "hits"),
        (r"^Percussion/Cowbell1", "agogo-cowbell", "", "hits"),
        (r"^Percussion/Tamb1-Hit", "tambourine", "", "hits"),
        (r"^VSCO 1 Percussion/varWood/Camo's Shaker/", "shaker", "", "hits"),
        (r"^VSCO 1 Percussion/drums/other/ethnic/giant/hand/", "hand-drum", "", "hits"),
    ]),
    ("virtuosity", "sfzinstruments_virtuosity_drums", "CC0", GH + "sfzinstruments/virtuosity_drums", [
        (r"^Samples/mid/kick/", "kit", "kick", "hits"),
        (r"^Samples/mid/snare/mid_snare_(center|offcenter|rimshot)", "kit", "snare", "hits"),
        (r"^Samples/mid/hh/mid_hh_(closed|half|34|open)", "kit", "hi-hat", "hits"),
        (r"^Samples/mid/(htom|ltom)/.*(center|offcenter)", "kit", "toms", "hits"),
        (r"^Samples/mid/crash/mid_crash_crash", "kit", "crash", "hits"),
        (r"^Samples/mid/ride/mid_ride_ride", "kit", "ride", "hits"),
        (r"^Samples/perc/mid/conga/", "congas", "", "hits"),
        (r"^Samples/perc/mid/tumba/", "congas", "", "hits"),
        (r"^Samples/perc/mid/bongo", "bongos", "", "hits"),
        (r"^Samples/perc/mid/(agogo|cowbell)/", "agogo-cowbell", "", "hits"),
        (r"^Samples/perc/mid/shaker/", "shaker", "", "hits"),
        (r"^Samples/perc/mid/tambourine/", "tambourine", "", "hits"),
        (r"^Samples/perc/mid/cabasa/", "shekere", "", "hits"),
    ]),
    ("bigrusty", "sfzinstruments_karoryfer.big-rusty-drums", "CC0", GH + "sfzinstruments/karoryfer.big-rusty-drums", [
        (r"^Samples/kick_24/.*/oh/", "kit", "kick", "hits"),
        (r"^Samples/snare_14/.*/oh/", "kit", "snare", "hits"),
        (r"^Samples/hihat_14/(cl|ho|lc)/oh/", "kit", "hi-hat", "hits"),
        (r"^Samples/tom_(14|15|18)/.*/oh/", "kit", "toms", "hits"),
        (r"^Samples/crash_17/.*/oh/", "kit", "crash", "hits"),
        (r"^Samples/ride_22/.*/oh/", "kit", "ride", "hits"),
    ]),
    ("swirly", "sfzinstruments_karoryfer.swirly-drums", "CC0", GH + "sfzinstruments/karoryfer.swirly-drums", [
        (r"^Samples/kick_buzz/", "kit", "kick", "hits"),
        (r"^Samples/snare_main/.*_top", "kit", "snare", "hits"),
        (r"^Samples/hat_(closed|half|open|tight)/", "kit", "hi-hat", "hits"),
        (r"^Samples/tom_(floor|mhi|mlow|xmed)/", "kit", "toms", "hits"),
        (r"^Samples/crash/", "kit", "crash", "hits"),
        (r"^Samples/ride/", "kit", "ride", "hits"),
        (r"^Samples/djembe/", "djembe", "", "hits"),
        (r"^Samples/(hbongo|lbongo)/", "bongos", "", "hits"),
        (r"^Samples/cajon_kick/.*front", "cajon", "", "hits"),
        (r"^Samples/cowbell/", "agogo-cowbell", "", "hits"),
        (r"^Samples/darbouka/", "hand-drum", "", "hits"),
    ]),
    ("muldjord", "sfzinstruments_DrumGizmo.MuldjordKit", "CC-BY", GH + "sfzinstruments/DrumGizmo.MuldjordKit", [
        (r"/Samples/KdrumL/.*-AmbL\.flac$", "kit", "kick", "hits"),
        (r"/Samples/Snare/.*-AmbL\.flac$", "kit", "snare", "hits"),
        (r"/Samples/Hihat(Closed|Open)/.*-AmbL\.flac$", "kit", "hi-hat", "hits"),
        (r"/Samples/Tom[1-4]/.*-AmbL\.flac$", "kit", "toms", "hits"),
        (r"/Samples/CrashL/.*-AmbL\.flac$", "kit", "crash", "hits"),
        (r"/Samples/RideL/.*-AmbL\.flac$", "kit", "ride", "hits"),
    ]),
    ("frankensnare", "sfzinstruments_karoryfer.frankensnare", "CC0", GH + "sfzinstruments/karoryfer.frankensnare", []),
    ("hatwithphat", "sfzinstruments_karoryfer.TheHatWithThePhat", "CC0", GH + "sfzinstruments/karoryfer.TheHatWithThePhat", []),
    ("worldperc", "world-percussion", "CC0", GH + "freepats/world-percussion", [
        (r"^samples/CajonFlamenco/", "cajon", "", "hits"),
        (r"^samples/Bongos/", "bongos", "", "hits"),
        (r"^samples/EggShaker/", "shaker", "", "hits"),
        (r"^samples/Tambourine/", "tambourine", "", "hits"),
        (r"^samples/Maracas/", "maracas", "", "hits"),
        (r"^samples/(Conga|HighConga|LowConga)/", "congas", "", "hits"),
        (r"^samples/Darbuka/", "hand-drum", "", "hits"),
        (r"^samples/HandClap/", "clapping", "", "hits"),
    ]),
    ("bearsax", "sfzinstruments_karoryfer.bear-sax", "CC0", GH + "sfzinstruments/karoryfer.bear-sax", [(r"^Samples/[a-g]b?\d_vl", "saxophone", "", "pitched")]),
    ("weresax", "sfzinstruments_karoryfer.weresax", "CC0", GH + "sfzinstruments/karoryfer.weresax", [(r"^Samples/alto/.*_cnd", "saxophone", "alto-sax", "pitched")]),
    ("mtgsax", "sfzinstruments_MTG.SoloSax", "CC-BY", GH + "sfzinstruments/MTG.SoloSax", [(r"Samples/(alt|ten)_", "saxophone", "", "pitched")]),
    ("bgguitars", "sfzinstruments_karoryfer.black-and-green-guitars", "CC0", GH + "sfzinstruments/karoryfer.black-and-green-guitars", [(r"^Samples/(black|green)/ord/", "electric-guitar", "", "pitched")]),
    ("shinyguitar", "sfzinstruments_karoryfer.shinyguitar", "CC0", GH + "sfzinstruments/karoryfer.shinyguitar", [
        (r"^Samples/acoustic/[a-g]b?\d_(?!release)", "acoustic-guitar", "", "pitched"),
        (r"^Samples/electric/[a-g]b?\d_(?!release)", "electric-guitar", "", "pitched"),
    ]),
    ("emilyguitar", "sfzinstruments_karoryfer.emilyguitar", "CC0", GH + "sfzinstruments/karoryfer.emilyguitar", [(r"^notes/", "electric-guitar", "", "pitched")]),
    ("bigcatcello", "sfzinstruments_karoryfer-bigcat.cello", "CC0", GH + "sfzinstruments/karoryfer-bigcat.cello", [(r"^Samples/(?!pizz)", "cello", "", "pitched")]),
    ("biglittlebass", "sfzinstruments_karoryfer.big-little-bass", "CC0", GH + "sfzinstruments/karoryfer.big-little-bass", [(r"pluck", "electric-bass", "", "pitched")]),
    ("pastabass", "sfzinstruments_karoryfer.pastabass", "CC0", GH + "sfzinstruments/karoryfer.pastabass", [(r"^samples/", "electric-bass", "", "pitched")]),
    ("meatbass", "sfzinstruments_karoryfer.meatbass", "CC0", GH + "sfzinstruments/karoryfer.meatbass", [(r"^Samples/(arco|pizz)/", "double-bass", "", "pitched")]),
    ("sneakybass", "sfzinstruments_karoryfer.sneakybass", "CC0", GH + "sfzinstruments/karoryfer.sneakybass", [(r"^Samples/(?!mute)", "double-bass", "", "pitched")]),
    ("smolkenbass", "sfzinstruments_dsmolken.double-bass", "CC0", GH + "sfzinstruments/dsmolken.double-bass", [(r"", "double-bass", "", "pitched")]),
    ("osiris", "sfzinstruments_Osiris_Piano", "CC0", GH + "sfzinstruments/Osiris_Piano", [(r"/B/Piano_", "acoustic-piano", "", "pitched")]),
    ("ixoxflute", "sfzinstruments_Ixox.Flute", "CC-BY", GH + "sfzinstruments/Ixox.Flute", [(r"", "flute", "", "pitched")]),
    ("dimcabasa", "sfzinstruments_kinwie.dim-cabasa", "CC-BY", GH + "sfzinstruments/kinwie.dim-cabasa", [(r"", "shekere", "", "hits")]),
    ("bodyperc", "sfzinstruments_body_percussion", "CC0", GH + "sfzinstruments/body_percussion", [(r"clap", "clapping", "", "hits")]),
    ("fp-upright", "freepats_upright-piano-KW", "CC0", GH + "freepats/upright-piano-KW", [(r"", "acoustic-piano", "", "pitched")]),
    ("fp-oldpiano", "freepats_old-piano-FB", "CC0", GH + "freepats/old-piano-FB", [(r"", "acoustic-piano", "", "pitched")]),
    ("fp-fmpiano1", "freepats_fm-piano1", "CC0", GH + "freepats/fm-piano1", [(r"", "electric-piano", "", "pitched")]),
    ("fp-fmpiano2", "freepats_fm-piano2", "CC0", GH + "freepats/fm-piano2", [(r"", "electric-piano", "", "pitched")]),
    ("fp-ebass", "freepats_electric-bass-YR", "CC0", GH + "freepats/electric-bass-YR", [(r"", "electric-bass", "", "pitched")]),
    ("fp-synthbass1", "freepats_synth-bass-1", "CC0", GH + "freepats/synth-bass-1", [(r"", "synth-bass", "", "pitched")]),
    ("fp-synthbass2", "freepats_synth-bass-2", "CC0", GH + "freepats/synth-bass-2", [(r"", "synth-bass", "", "pitched")]),
    ("fp-latelybass", "freepats_lately-bass", "CC0", GH + "freepats/lately-bass", [(r"", "synth-bass", "", "pitched")]),
    ("fp-sweeppad", "freepats_sweep-pad", "CC0", GH + "freepats/sweep-pad", [(r"", "synth-pad", "", "pitched")]),
    ("fp-padbowed", "freepats_synth-pad-bowed", "CC0", GH + "freepats/synth-pad-bowed", [(r"", "synth-pad", "", "pitched")]),
    ("fp-padchoir", "freepats_synth-pad-choir", "CC0", GH + "freepats/synth-pad-choir", [(r"", "synth-pad", "", "pitched")]),
    ("fp-strings1", "freepats_synth-strings-1", "CC0", GH + "freepats/synth-strings-1", [(r"", "synth-pad", "", "pitched")]),
    ("fp-strings2", "freepats_synth-strings-2", "CC0", GH + "freepats/synth-strings-2", [(r"", "synth-pad", "", "pitched")]),
    ("fp-square", "freepats_synth-square", "CC0", GH + "freepats/synth-square", [(r"", "synth-lead", "", "pitched")]),
    ("fp-calliope", "freepats_synth-calliope", "CC0", GH + "freepats/synth-calliope", [(r"", "synth-lead", "", "pitched")]),
    ("fp-basslead", "freepats_synth-bass-lead", "CC0", GH + "freepats/synth-bass-lead", [(r"", "synth-lead", "", "pitched")]),
    ("fp-accordion", "freepats_button-accordion-HN", "CC0", GH + "freepats/button-accordion-HN", [(r"", "accordion", "", "pitched")]),
    ("fp-classical", "freepats_spanish-classical-guitar", "CC0", GH + "freepats/spanish-classical-guitar", [(r"", "acoustic-guitar", "", "pitched")]),
    ("fp-fsbsclean", "freepats_electric-guitar-FSBS-clean", "CC0", GH + "freepats/electric-guitar-FSBS-clean", [(r"", "electric-guitar", "", "pitched")]),
    ("fp-synthperc", "freepats_synthesizer-percussion", "CC0", GH + "freepats/synthesizer-percussion", [(r"", "electronic-kit", "", "hits")]),
]
EXCLUDE = re.compile(r"(release|_rel[_.]|/rel/|noise|fret|squeak|/fx/|mech_|bleed|pedal|_up\.|thump|bkg|/fb/)", re.I)

# NSynth (CC BY 4.0; Engel et al. 2017, https://magenta.tensorflow.org/datasets/nsynth), mirrored on
# Hugging Face as jg583/NSynth. Families whose instruments are unambiguous at entry level only.
NSYNTH = {
    "keyboard_acoustic": "acoustic-piano",
    "keyboard_electronic": "electric-piano",
    "organ_electronic": "organ",
    "guitar_acoustic": "acoustic-guitar",
    "guitar_electronic": "electric-guitar",
    "bass_electronic": "electric-bass",
    "bass_synthetic": "synth-bass",
    "synth_lead_synthetic": "synth-lead",
    "vocal_acoustic": "lead-vocal",
    "vocal_synthetic": "synth-pad",
    "flute_acoustic": "flute",
}


def audio_files(root):
    for dirpath, _, files in os.walk(root):
        for f in files:
            if f.lower().endswith(samples.AUDIO_EXT):
                yield os.path.join(dirpath, f)


def sfz_roots(root):
    """sample path -> (root key, velocity 0..1) from every SFZ file in the library, release regions skipped."""
    out = {}
    for dirpath, _, files in os.walk(root):
        for f in files:
            if not f.lower().endswith(".sfz"):
                continue
            try:
                for region in sfz.parse(os.path.join(dirpath, f)):
                    lo, hi, rt, lovel, hivel, tune, vol, release = sfz.mapping(region)
                    if release:
                        continue
                    out.setdefault(os.path.normpath(region["sample_path"]), (rt - tune / 100.0, (lovel + hivel) / 254.0))
            except Exception:  # noqa: BLE001  one broken SFZ must not stop the library
                continue
    return out


def load_one(args):
    path, kind, sfz_hint = args
    try:
        x = samples.load_audio(path, max_seconds=6.0 if kind != "phrase" else 30.0)
    except Exception as e:  # noqa: BLE001
        return path, None, None, f"unreadable: {e}"
    if len(x) < int(0.03 * samples.RATE) or float(np.max(np.abs(x))) < 1e-4:
        return path, None, None, "silent"
    x = x / float(np.max(np.abs(x))) * 0.8
    note = None
    if kind == "pitched":
        named = sfz_hint if sfz_hint is not None else samples.note_from_name(path)
        est = samples.estimate_pitch(x, samples.RATE)
        if named is None:
            note = est
        else:
            note = float(named)
            if est is not None:
                octaves = round((est - note) / 12.0)
                if octaves != 0 and abs(est - note - 12 * octaves) < 1.0:
                    note += 12 * octaves  # names and SFZ files disagree on which C is C4; trust the sound
        if note is None:
            return path, None, None, "no pitch"
    return path, x, note, ""


def build_library(lib_id, folder, licence, origin, rules, libs_dir, out_dir, workers):
    root = os.path.join(libs_dir, folder)
    if not os.path.isdir(root):
        return [], [f"{lib_id}: not downloaded"]
    hints = sfz_roots(root)
    jobs = {}
    for path in audio_files(root):
        rel = os.path.relpath(path, root).replace("\\", "/")
        if EXCLUDE.search(rel):
            continue
        for rule in rules:
            pattern, entry, part, kind = rule[:4]
            if re.search(pattern, rel, re.I):
                hint = hints.get(os.path.normpath(path))
                # A fifth field names a separate recording inside the same download (another instrument, another session).
                lib = f"{lib_id}-{rule[4]}" if len(rule) > 4 else lib_id
                jobs[path] = (entry, part, kind, hint[0] if hint else None, hint[1] if hint else samples.velocity_from_name(rel), lib)
                break
    banks = {}
    problems = []
    with ProcessPoolExecutor(workers) as pool:
        for path, x, note, why in pool.map(load_one, [(p, j[2], j[3]) for p, j in jobs.items()], chunksize=8):
            if x is None:
                problems.append(f"{lib_id}: {os.path.relpath(path, root)}: {why}")
                continue
            entry, part, kind, _, vel, lib = jobs[path]
            bank_id = f"{lib}/{entry}"
            bank = banks.setdefault(bank_id, samples.Bank(bank_id, lib, entry, licence, kind, origin=origin))
            bank.samples.append(samples.Sample(x, note, float(vel), part or entry, os.path.relpath(path, root)))
    for bank in banks.values():
        samples.rank_velocities(bank)
        bank.save(out_dir)
    return list(banks.values()), problems


def build_nsynth(hf_dir, out_dir, max_per_instrument=60):
    import pyarrow.parquet as pq

    banks = {}
    for name in ("nsynth_test.parquet", "nsynth_valid.parquet", "nsynth_train0.parquet", "nsynth_train1.parquet"):
        path = os.path.join(hf_dir, name)
        if not os.path.exists(path):
            continue
        pf = pq.ParquetFile(path)
        for batch in pf.iter_batches(batch_size=256, columns=["instrument_str", "instrument_family_str", "instrument_source_str", "pitch", "velocity", "audio"]):
            rows = batch.to_pylist()
            for r in rows:
                fam = f"{r['instrument_family_str']}_{r['instrument_source_str']}"
                entry = NSYNTH.get(fam)
                if entry is None or not (24 <= r["pitch"] <= 96):
                    continue
                bank_id = f"nsynth-{r['instrument_str']}/{entry}"
                bank = banks.setdefault(bank_id, samples.Bank(bank_id, f"nsynth-{r['instrument_str']}", entry, "CC-BY", "pitched",
                                                              origin="https://huggingface.co/datasets/jg583/NSynth"))
                if len(bank.samples) >= max_per_instrument:
                    continue
                x = np.asarray(r["audio"]["array"], dtype=np.float32)
                from scipy.signal import resample_poly

                x = samples.trim(resample_poly(x, 2, 1).astype(np.float32), samples.RATE)
                if len(x) < 1600 or np.max(np.abs(x)) < 1e-4:
                    continue
                bank.samples.append(samples.Sample(x / np.max(np.abs(x)) * 0.8, float(r["pitch"]), r["velocity"] / 127.0, entry, f"{r['instrument_str']}-{r['pitch']}-{r['velocity']}"))
    kept = [b for b in banks.values() if len(b.samples) >= 12]
    for b in kept:
        b.save(out_dir)
    return kept


def build_librispeech(hf_dir, out_dir, max_speakers=40, per_speaker=12):
    """Speech, one bank per speaker (LibriSpeech test-clean, CC BY 4.0, Panayotov et al. 2015, https://www.openslr.org/12)."""
    import io

    import pyarrow.parquet as pq
    import soundfile as sf

    path = os.path.join(hf_dir, "librispeech_test_clean.parquet")
    if not os.path.exists(path):
        return []
    banks = {}
    for batch in pq.ParquetFile(path).iter_batches(batch_size=64, columns=["speaker_id", "audio"]):
        for r in batch.to_pylist():
            sid = r["speaker_id"]
            bank_id = f"librispeech-{sid}/speech"
            if bank_id not in banks and len(banks) >= max_speakers:
                continue
            bank = banks.setdefault(bank_id, samples.Bank(bank_id, f"librispeech-{sid}", "speech", "CC-BY", "phrase", origin="https://huggingface.co/datasets/openslr/librispeech_asr"))
            if len(bank.samples) >= per_speaker:
                continue
            data, sr = sf.read(io.BytesIO(r["audio"]["bytes"]), dtype="float32")
            from scipy.signal import resample_poly

            x = resample_poly(data, samples.RATE // 1000, sr // 1000).astype(np.float32)
            bank.samples.append(samples.Sample(x / max(1e-6, float(np.max(np.abs(x)))) * 0.8, None, 0.7, "speech", f"spk{sid}"))
    for b in banks.values():
        b.save(out_dir)
    return list(banks.values())


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("libs")
    ap.add_argument("hf")
    ap.add_argument("out")
    ap.add_argument("--only", default="")
    ap.add_argument("--workers", type=int, default=4)
    args = ap.parse_args(argv)
    os.makedirs(args.out, exist_ok=True)
    record_path = os.path.join(args.out, "banks.json")
    record = json.load(open(record_path)) if os.path.exists(record_path) else {"banks": {}, "problems": []}
    targets = [c for c in CATALOGUE if not args.only or c[0] == args.only]
    for lib_id, folder, licence, origin, rules in targets:
        if not rules:
            continue
        banks, problems = build_library(lib_id, folder, licence, origin, rules, args.libs, args.out, args.workers)
        for b in banks:
            record["banks"][b.bank_id] = {"library": b.library, "entry": b.entry, "licence": b.licence, "kind": b.kind, "origin": b.origin,
                                          "samples": len(b.samples), "parts": sorted({s.part for s in b.samples})}
        record["problems"] += problems[:50]
        print(f"{lib_id}: {[(b.entry, len(b.samples)) for b in banks]} ({len(problems)} skipped)", flush=True)
        json.dump(record, open(record_path, "w"), indent=1)
    if not args.only or args.only == "nsynth":
        for b in build_nsynth(args.hf, args.out):
            record["banks"][b.bank_id] = {"library": b.library, "entry": b.entry, "licence": b.licence, "kind": b.kind, "origin": b.origin, "samples": len(b.samples), "parts": [b.entry]}
        print("nsynth done", flush=True)
    if not args.only or args.only == "librispeech":
        for b in build_librispeech(args.hf, args.out):
            record["banks"][b.bank_id] = {"library": b.library, "entry": b.entry, "licence": b.licence, "kind": b.kind, "origin": b.origin, "samples": len(b.samples), "parts": ["speech"]}
        print("librispeech done", flush=True)
    json.dump(record, open(record_path, "w"), indent=1)


if __name__ == "__main__":
    main()
