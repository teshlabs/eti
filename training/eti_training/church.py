"""The synthetic church: test data whose answers are known for every frame.

A real recording says what was playing only if someone labels it. A mix built from separate
instrument recordings knows exactly what plays in every frame. This module arranges isolated
instrument recordings the way church bands play, puts the result through a PA, a room and a phone
microphone with people in it, and writes the answer key.

Nothing here downloads or stores audio. Sources come in through a SourceLibrary that Daniel's
data-fetching scripts fill from openly licensed material (docs/data-sources.md); the tests fill
it with synthesised stand-ins so the generator itself can be checked with known answers.
Figures measured on this data are "simulated church" figures until real church recordings confirm them.
"""

from dataclasses import dataclass, field

import numpy as np

from . import augment, splits

HOP_SECONDS = 0.48  # YAMNet's patch hop, so one answer-key row per model output.
WINDOW_SECONDS = 0.96

# Licences a model that ships may learn from. Anything else is for evaluation only.
COMMERCIAL_OK = {"CC0", "CC-BY", "own-consented"}
EVAL_ONLY = {"CC-BY-NC", "CC-BY-NC-SA"}


@dataclass(frozen=True)
class Source:
    """One isolated recording of one entry of the instrument hierarchy."""

    source_id: str  # the recording it came from; splits are made by this, never by clip
    entry: str  # an id from packages/ml/src/instruments.ts
    audio: np.ndarray
    rate: int
    licence: str
    origin: str = ""


@dataclass
class SourceLibrary:
    sources: list = field(default_factory=list)

    def add(self, source):
        if source.licence not in COMMERCIAL_OK | EVAL_ONLY:
            raise ValueError(f"{source.source_id}: licence {source.licence!r} is not one Etí may use (see docs/data-sources.md)")
        self.sources.append(source)

    def for_entry(self, entry, allowed_ids=None):
        return [s for s in self.sources if s.entry == entry and (allowed_ids is None or s.source_id in allowed_ids)]

    def entries(self):
        return sorted({s.entry for s in self.sources})


def split_sources(library, seed=0):
    """Assign every source recording to train, val or test, per entry, so no recording is in two sets.

    An entry with fewer than three recordings cannot be split honestly; it is reported in
    `unsplit` and used for training only, and the bench says it has no test material for it.
    """
    assignment = {}
    unsplit = []
    for entry in library.entries():
        ids = sorted({s.source_id for s in library.for_entry(entry)})
        if len(ids) < 3:
            unsplit.append(entry)
            for i in ids:
                assignment[i] = "train"
            continue
        parts = splits.split_by_church(ids, seed=seed)
        splits.assert_no_leak(parts)
        for name, members in parts.items():
            for i in members:
                assignment[i] = name
    return assignment, unsplit


# What a church plays, as (entry, enters at, leaves at, level in dB relative to the loudest part).
# Times are fractions of the piece, so the same arrangement fits any length.
ARRANGEMENTS = {
    "slow-worship": [("synth-pad", 0.0, 1.0, -6), ("acoustic-piano", 0.1, 1.0, -3), ("lead-vocal", 0.2, 0.95, 0), ("backing-vocals", 0.5, 0.9, -8)],
    "praise": [("kit", 0.0, 1.0, -2), ("electric-bass", 0.0, 1.0, -4), ("electric-guitar", 0.1, 1.0, -7), ("lead-vocal", 0.15, 0.95, 0), ("congas", 0.3, 1.0, -10), ("saxophone", 0.5, 0.8, -9), ("clapping", 0.4, 0.9, -14)],
    "choir": [("choir", 0.05, 1.0, 0), ("organ", 0.0, 1.0, -8)],
    "preaching": [("speech", 0.0, 1.0, 0), ("synth-pad", 0.0, 1.0, -22)],
    "offering": [("playback", 0.0, 1.0, 0)],
    "talking-drum-praise": [("kit", 0.0, 1.0, -3), ("electric-bass", 0.0, 1.0, -5), ("talking-drum", 0.2, 0.9, -8), ("lead-vocal", 0.1, 0.95, 0), ("shekere", 0.3, 1.0, -12)],
}


def _fit(audio, rate, target_rate, n, rng):
    """Resample by linear interpolation and cut or loop to n samples, starting somewhere inside the source."""
    if rate != target_rate:
        t = np.arange(int(len(audio) * target_rate / rate)) / target_rate
        audio = np.interp(t, np.arange(len(audio)) / rate, audio)
    if len(audio) == 0:
        return np.zeros(n)
    start = int(rng.integers(len(audio)))
    return np.resize(np.roll(audio, -start), n)


def phone_microphone(x, rate, rng):
    """A phone microphone: loses the lowest octave and the top, and an automatic gain that breathes with the level."""
    from scipy.fft import irfft, next_fast_len, rfft

    m = next_fast_len(len(x), real=True)
    spectrum = rfft(x, m)
    freqs = np.fft.rfftfreq(m, 1.0 / rate)
    gain = 1.0 / np.sqrt(1.0 + (90.0 / np.maximum(freqs, 1e-3)) ** 4) / np.sqrt(1.0 + (freqs / 7500.0) ** 4)
    y = irfft(spectrum * gain, m)[: len(x)]
    block = int(0.25 * rate)
    out = y.copy()
    smooth = 1.0
    for i in range(0, len(y), block):
        level = max(augment.rms(y[i : i + block]), 1e-6)
        want = 0.1 / level
        smooth += 0.3 * (np.clip(want, 0.25, 4.0) - smooth)
        out[i : i + block] = y[i : i + block] * smooth
    return out


def people(x, rate, rng, snr_db):
    """Congregation noise at a signal-to-noise ratio, and now and then a knock of handling noise."""
    noise = augment.pink_noise(len(x), rng) * augment.rms(x) * 10 ** (-snr_db / 20)
    out = x + noise
    for _ in range(int(rng.integers(0, 3))):
        at = int(rng.integers(0, max(1, len(x) - int(0.1 * rate))))
        out[at : at + int(0.05 * rate)] += rng.standard_normal(int(0.05 * rate)) * augment.rms(x) * 2.0
    return out


def make_piece(library, arrangement, seconds, rate, seed, allowed_ids=None, rt60=None, snr_db=None, speaker="church-tops"):
    """Build one simulated church recording and its answer key.

    Returns (audio, key, settings). `key` has one row per 0.48 s hop: the entries playing in the
    window that ends there, each with its level in dB relative to the mix, so detection can be
    scored when an instrument is loud and when it is barely audible.
    """
    rng = np.random.default_rng(seed)
    n = int(seconds * rate)
    stems = {}
    for entry, start, end, level_db in ARRANGEMENTS[arrangement] if isinstance(arrangement, str) else arrangement:
        candidates = library.for_entry(entry, allowed_ids)
        if not candidates:
            continue
        src = candidates[int(rng.integers(len(candidates)))]
        stem = _fit(src.audio, src.rate, rate, n, rng)
        stem = stem / max(augment.rms(stem), 1e-9)
        gate = np.zeros(n)
        gate[int(start * n) : int(end * n)] = 1.0
        ramp = int(0.05 * rate)
        gate = np.convolve(gate, np.ones(ramp) / ramp, mode="same")
        stems[entry] = (stem * gate * 10 ** (level_db / 20), src.source_id)
    if not stems:
        raise ValueError("no source recordings for this arrangement")

    dry = sum(s for s, _ in stems.values())
    rt60 = float(rt60 if rt60 is not None else rng.uniform(0.6, 2.4))
    snr_db = float(snr_db if snr_db is not None else rng.uniform(8, 30))
    # Stems go through the same PA and room as the mix, so levels in the key describe what reaches the seats.
    pa = augment.speaker_response(speaker, rate)
    room = augment.synthetic_room_response(rt60, rate, rng)

    def chain(x):
        return augment.fft_convolve(augment.fft_convolve(x, pa), room)[:n]

    wet_stems = {e: chain(s) for e, (s, _) in stems.items()}
    wet = sum(wet_stems.values())
    heard = people(phone_microphone(wet, rate, rng), rate, rng, snr_db)

    win = int(WINDOW_SECONDS * rate)
    hop = int(HOP_SECONDS * rate)
    mix_rms = []
    key = []
    for end in range(win, n + 1, hop):
        mix_level = max(augment.rms(wet[end - win : end]), 1e-9)
        playing = []
        for entry, stem in wet_stems.items():
            level = 20 * np.log10(max(augment.rms(stem[end - win : end]), 1e-12) / mix_level)
            if level > -40:  # quieter than this is not "playing" in that window, it is the end of a note
                playing.append({"entry": entry, "level_db": round(float(level), 2)})
        mix_rms.append(mix_level)
        key.append({"time": round(end / rate, 3), "playing": playing})
    settings = {"arrangement": arrangement if isinstance(arrangement, str) else "custom", "seed": seed, "rt60": rt60, "snr_db": snr_db, "speaker": speaker, "sources": {e: sid for e, (_, sid) in stems.items()}}
    return heard, key, settings
