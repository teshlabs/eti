"""Church music, composed as notes and rendered through real instrument samples, with an exact answer key.

The last round mixed whole clips. This composes arrangements the way church bands play them (worship
ballads, praise, Afro-gospel grooves with shekere, agogo and talking drum, hymns with organ, choir
pieces, preaching over a pad, offering with playback from the aux), with tempos, keys, chord
progressions, voicings, sections, entrances and exits, and plays every part through sample banks
(samples.py). Because each part is rendered on its own, the key knows exactly which entry and which
drum part sound in every 0.48 s hop and how loud each is in the room.

The same PA, church room, phone microphone and congregation chain as church.py is applied afterwards.
"""

from dataclasses import dataclass, field

import numpy as np

from . import augment, church

RATE = 32000
HOP_SECONDS = church.HOP_SECONDS
WINDOW_SECONDS = church.WINDOW_SECONDS

MAJOR = [0, 2, 4, 5, 7, 9, 11]
# Progressions as scale degrees (0-based); church songs live on these.
PROGRESSIONS = [
    [0, 4, 5, 3], [0, 3, 4, 3], [5, 3, 0, 4], [0, 5, 3, 4], [3, 0, 4, 5], [0, 3, 5, 4], [0, 4, 3, 3],
]


@dataclass
class Note:
    time: float
    dur: float
    pitch: float  # MIDI number; ignored for hits
    vel: float
    part: str = ""  # drum part id or "" for the track's own entry


@dataclass
class Track:
    entry: str
    role: str
    notes: list = field(default_factory=list)
    level_db: float = 0.0
    phrase: bool = False  # a recording laid down as it is (speech, crowd, real talking drum clips)
    spans: list = field(default_factory=list)  # (start, end) seconds the phrase plays


@dataclass
class Song:
    style: str
    tempo: float
    key: int
    bars: int
    progression: list
    sections: list  # (name, first bar, bar count, intensity 0..1)
    tracks: list = field(default_factory=list)

    @property
    def beat(self):
        return 60.0 / self.tempo

    @property
    def seconds(self):
        return self.bars * 4 * self.beat


def chord_at(song, bar):
    degree = song.progression[bar % len(song.progression)]
    root = song.key + MAJOR[degree]
    third = song.key + MAJOR[(degree + 2) % 7] + (12 if degree + 2 >= 7 else 0)
    fifth = song.key + MAJOR[(degree + 4) % 7] + (12 if degree + 4 >= 7 else 0)
    return root, [root, third, fifth]


def voice(chord, low, high):
    """Chord tones spread inside [low, high], closest voicing to the middle of the range."""
    out = []
    for pc in chord:
        n = pc
        while n < low:
            n += 12
        while n > high:
            n -= 12
        out.append(n)
    return sorted(out)


def section_of(song, bar):
    for name, first, count, intensity in song.sections:
        if first <= bar < first + count:
            return name, intensity
    return song.sections[-1][0], song.sections[-1][3]


# ---- parts -------------------------------------------------------------------------------------


def part_pad(song, rng, bars, low=48, high=72, vel=0.5):
    notes = []
    for bar in bars:
        _, chord = chord_at(song, bar)
        for p in voice(chord, low, high):
            notes.append(Note(bar * 4 * song.beat, 4 * song.beat * 1.02, p, vel))
    return notes


def part_comp(song, rng, bars, low=52, high=76, pattern="ballad"):
    """Piano or guitar comping: bass note and chord, arpeggio in ballads, pushes in praise."""
    notes = []
    b = song.beat
    for bar in bars:
        root, chord = chord_at(song, bar)
        t0 = bar * 4 * b
        _, intensity = section_of(song, bar)
        vel = 0.45 + 0.4 * intensity
        tones = voice(chord, low, high)
        if pattern == "ballad":
            notes.append(Note(t0, 4 * b, root + 36 - 12 * ((root + 36) > 52), vel))
            for k, p in enumerate(tones * 2):
                notes.append(Note(t0 + k * b / 2, 2.5 * b, p + 12 * (k >= 3), vel * rng.uniform(0.8, 1.0)))
        elif pattern == "strum":
            for k in range(8):
                if rng.random() < (0.85 if k % 2 == 0 else 0.55):
                    for j, p in enumerate(tones):
                        notes.append(Note(t0 + k * b / 2 + j * 0.012, b / 2 * 0.95, p, vel * (1.0 if k % 2 == 0 else 0.75)))
        else:  # praise pushes
            for k in (0, 1.5, 2.5, 3.5):
                for p in tones:
                    notes.append(Note(t0 + k * b, b * 0.9, p, vel))
    return notes


def part_bass(song, rng, bars, style="root8"):
    notes = []
    b = song.beat
    for bar in bars:
        root, chord = chord_at(song, bar)
        r = root + 24
        while r > 45:
            r -= 12
        t0 = bar * 4 * b
        _, intensity = section_of(song, bar)
        vel = 0.55 + 0.35 * intensity
        if style == "whole":
            notes.append(Note(t0, 4 * b, r, vel))
        elif style == "root8":
            for k in range(8):
                notes.append(Note(t0 + k * b / 2, b / 2 * 0.9, r, vel * (1 if k % 2 == 0 else 0.8)))
        else:  # afro: syncopated walking figure
            figure = [(0, 0), (1.5, 7), (2, 12), (3, 7), (3.5, 10 if rng.random() < 0.3 else 9)]
            for t, iv in figure:
                notes.append(Note(t0 + t * b, b * 0.45, r + iv, vel))
    return notes


def part_melody(song, rng, bars, low=60, high=79, density=0.6, sustain=1.0):
    """A singable line on chord tones and passing steps, phrased in two-bar breaths."""
    notes = []
    b = song.beat
    scale = sorted({(song.key + s) % 12 for s in MAJOR})
    prev = (low + high) // 2
    for bar in bars:
        _, chord = chord_at(song, bar)
        t0 = bar * 4 * b
        if bar % 2 == 1 and rng.random() < 0.35:
            continue  # breathe
        t = 0.0
        while t < 4:
            dur = float(rng.choice([0.5, 1, 1, 1.5, 2])) if rng.random() < density else 2.0
            dur = min(dur, 4 - t)
            on_beat = t in (0.0, 2.0)
            cands = [p for p in range(low, high + 1) if p % 12 in ([c % 12 for c in chord] if on_beat else scale)]
            cands.sort(key=lambda p: abs(p - prev) + rng.uniform(0, 3))
            p = cands[0] if cands else prev
            notes.append(Note(t0 + t * b, dur * b * sustain, p, float(rng.uniform(0.55, 0.85))))
            prev = p
            t += dur
    return notes


def part_harmony(song, rng, bars, low, high, density=0.5):
    """Backing voices or a choir section: chord tones held for half or whole bars."""
    notes = []
    b = song.beat
    for bar in bars:
        _, chord = chord_at(song, bar)
        tones = voice(chord, low, high)
        step = 2 if rng.random() < density else 4
        for t in range(0, 4, step):
            for p in tones:
                notes.append(Note(bar * 4 * b + t * b, step * b * 0.98, p, float(rng.uniform(0.5, 0.7))))
    return notes


def part_stabs(song, rng, bars, low=58, high=77):
    notes = []
    b = song.beat
    for bar in bars:
        if rng.random() < 0.4:
            continue
        _, chord = chord_at(song, bar)
        tones = voice(chord, low, high)
        for t in (rng.choice([0.0, 1.5]), 2.5, 3.0):
            for p in tones:
                notes.append(Note(bar * 4 * b + float(t) * b, b * 0.45, p, 0.8))
    return notes


def part_kit(song, rng, bars, feel="pop"):
    """A drummer: kick, snare, hats or ride, toms in fills, crash on section changes."""
    notes = []
    b = song.beat
    for bar in bars:
        name, intensity = section_of(song, bar)
        t0 = bar * 4 * b
        if bar in {s[1] for s in song.sections}:
            notes.append(Note(t0, 2 * b, 0, 0.9, "crash"))
        ride = intensity > 0.85 and rng.random() < 0.5
        sub = 4 if feel == "afro" or (intensity > 0.6 and feel != "ballad") else 2
        for k in range(4 * sub):
            t = t0 + k * b / sub
            notes.append(Note(t, b / sub, 0, (0.75 if k % sub == 0 else 0.5) * (0.7 + 0.3 * intensity), "ride" if ride else "hi-hat"))
        kicks = {"pop": [0, 2.5], "ballad": [0], "afro": [0, 1.5, 2.75], "rock": [0, 1.5, 2, 3.5]}[feel if feel in ("pop", "ballad", "afro") else "pop"]
        for k in kicks:
            notes.append(Note(t0 + k * b, b, 0, 0.85, "kick"))
        snares = [1, 3] if feel != "ballad" else [2]
        for s in snares:
            notes.append(Note(t0 + s * b, b, 0, 0.8 + 0.15 * intensity, "snare"))
        last_of_section = any(first + count - 1 == bar for _, first, count, _ in song.sections)
        if last_of_section and rng.random() < 0.8:
            for k in range(4):
                notes.append(Note(t0 + (3 + k / 4) * b, b / 4, 0, 0.8, "toms"))
    return notes


def part_pattern(song, rng, bars, hits, subdivision=4, vel=0.6, swing=0.0):
    """A hand-percussion ostinato: `hits` marks which subdivisions of a beat sound, for one bar."""
    notes = []
    b = song.beat
    for bar in bars:
        t0 = bar * 4 * b
        for k, on in enumerate(hits):
            if on and rng.random() < 0.95:
                t = t0 + k * b / subdivision
                if swing and k % 2 == 1:
                    t += swing * b / subdivision
                notes.append(Note(t, b / subdivision, 0, vel * (1.0 if on == 2 else 0.7) * rng.uniform(0.85, 1.0)))
    return notes


# Bell and shaker patterns of West African and Afro-gospel grooves, one bar of sixteenths (2 = accent).
AGOGO_12 = [2, 0, 1, 0, 2, 0, 1, 1, 0, 1, 0, 1, 2, 0, 1, 0]
SHEKERE = [2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1]
SHAKER = [1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1]
TAMB = [0, 0, 0, 0, 2, 0, 1, 0, 0, 0, 0, 0, 2, 0, 1, 0]
CONGA = [0, 0, 1, 0, 1, 0, 2, 2, 0, 0, 1, 0, 1, 0, 2, 0]
DJEMBE = [2, 0, 1, 1, 2, 0, 1, 0, 2, 0, 1, 1, 2, 1, 0, 1]
BONGO = [2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1]
CAJON = [2, 0, 0, 0, 1, 0, 0, 1, 0, 0, 2, 0, 1, 0, 0, 0]
CLAP = [0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0]


def part_talking_drum(song, rng, bars):
    """Talking-drum phrases: strokes whose pitch glides after the strike, in speech-like contours.

    Pitch here is a bend in semitones over the stroke, carried as (start pitch, glide) by render_hit.
    """
    notes = []
    b = song.beat
    for bar in bars:
        if rng.random() < 0.3:
            continue
        t0 = bar * 4 * b
        for k in range(16):
            if rng.random() < 0.45:
                glide = float(rng.choice([-5, -3, 0, 3, 5, 7]))
                notes.append(Note(t0 + k * b / 4, b / 2, glide, float(rng.uniform(0.6, 1.0)), "talking-drum"))
    return notes


# ---- the band per style -----------------------------------------------------------------------

STYLES = {
    # style: (tempo range, feel)
    "worship-ballad": ((60, 78), "ballad"),
    "praise": ((108, 132), "pop"),
    "afro-gospel": ((96, 124), "afro"),
    "hymn": ((70, 92), "ballad"),
    "choir-piece": ((64, 90), "ballad"),
    "preaching": ((60, 70), "none"),
    "offering": ((70, 100), "pop"),
    "strings-and-winds": ((64, 92), "ballad"),
}


def compose(style, rng, seconds=60.0, roster=None):
    """A song plan: sections, chords, and one Track per part with its notes.

    `roster` maps role -> entry choice where the caller wants to force one (e.g. to give a rare entry
    enough material); otherwise the band is drawn as a church would field it.
    """
    roster = roster or {}
    (lo, hi), feel = STYLES[style]
    tempo = float(rng.uniform(lo, hi))
    beat = 60.0 / tempo
    bars = max(4, int(round(seconds / (4 * beat))))
    key = int(rng.integers(0, 12)) + 48
    prog = PROGRESSIONS[int(rng.integers(len(PROGRESSIONS)))]
    # Sections of 4 bars with rising and falling intensity: intro, verse, chorus, bridge, outro.
    plan = []
    names = ["intro", "verse", "chorus", "verse", "chorus", "bridge", "chorus", "outro"]
    bar = 0
    k = 0
    while bar < bars:
        name = names[k % len(names)] if k < len(names) else "chorus"
        count = min(4, bars - bar)
        intensity = {"intro": 0.3, "verse": 0.5, "chorus": 0.85, "bridge": 0.65, "outro": 0.35}[name]
        plan.append((name, bar, count, intensity))
        bar += count
        k += 1
    song = Song(style, tempo, key, bars, prog, plan)
    all_bars = list(range(bars))

    def span(first_frac, last_frac):
        a = int(round(first_frac * bars))
        z = max(a + 2, int(round(last_frac * bars)))
        return list(range(a, min(z, bars)))

    def r(lo_, hi_):
        return float(rng.uniform(lo_, hi_))

    def pick(role, options):
        return roster.get(role) or options[int(rng.integers(len(options)))]

    t = song.tracks
    if style == "preaching":
        t.append(Track("speech", "speech", level_db=0.0, phrase=True, spans=[(0.0, song.seconds)]))
        t.append(Track(pick("pad", ["synth-pad", "organ", "electric-piano"]), "pad", part_pad(song, rng, all_bars, vel=0.4), level_db=r(-24, -12)))
        if rng.random() < 0.3:
            at = r(0.3, 0.8) * song.seconds
            t.append(Track("crowd", "crowd", level_db=r(-12, -4), phrase=True, spans=[(at, at + r(1.5, 4))]))
        return song
    if style == "offering":
        t.append(Track("playback", "playback", level_db=0.0, phrase=True, spans=[(0.0, song.seconds)]))
        if rng.random() < 0.5:
            solo = pick("solo", ["saxophone", "flute", "trumpet", "violin", "electric-guitar", "harmonica", "accordion", "clarinet", "flugelhorn"])
            t.append(Track(solo, "solo", part_melody(song, rng, span(r(0.1, 0.3), r(0.7, 1.0)), 62, 81), level_db=r(-4, 0)))
        return song

    lead_voice = pick("lead", ["lead-vocal"])
    if style in ("worship-ballad", "praise", "afro-gospel", "offering"):
        t.append(Track(lead_voice, "lead", part_melody(song, rng, span(r(0.1, 0.25), r(0.85, 1.0)), 57, 76), level_db=0.0))
        if rng.random() < 0.7:
            t.append(Track("backing-vocals", "backing", part_harmony(song, rng, span(r(0.35, 0.55), r(0.8, 1.0)), 55, 74), level_db=r(-10, -4)))
    if style == "worship-ballad":
        t.append(Track(pick("keys", ["acoustic-piano", "electric-piano", "acoustic-piano"]), "keys", part_comp(song, rng, all_bars, pattern="ballad"), level_db=r(-6, -1)))
        t.append(Track(pick("pad", ["synth-pad", "synth-pad", "organ"]), "pad", part_pad(song, rng, all_bars), level_db=r(-14, -6)))
        if rng.random() < 0.6:
            t.append(Track(pick("bass", ["electric-bass", "synth-bass"]), "bass", part_bass(song, rng, span(r(0.2, 0.4), 1.0), "whole"), level_db=r(-10, -4)))
        if rng.random() < 0.5:
            t.append(Track("kit", "kit", part_kit(song, rng, span(r(0.3, 0.5), r(0.85, 1.0)), "ballad"), level_db=r(-10, -4)))
        if rng.random() < 0.45:
            t.append(Track(pick("guitar", ["acoustic-guitar", "electric-guitar"]), "guitar", part_comp(song, rng, span(r(0.2, 0.5), 1.0), pattern="strum"), level_db=r(-12, -5)))
        if rng.random() < 0.35:
            t.append(Track(pick("strings", ["violin", "cello", "viola", "synth-pad"]), "strings", part_pad(song, rng, span(r(0.4, 0.6), 1.0), 50, 74, 0.5), level_db=r(-14, -6)))
    elif style in ("praise", "afro-gospel"):
        t.append(Track("kit", "kit", part_kit(song, rng, span(0.0, 1.0) if rng.random() < 0.7 else span(r(0.1, 0.3), 1.0), "afro" if style == "afro-gospel" else "pop"), level_db=r(-4, 0)))
        t.append(Track(pick("bass", ["electric-bass", "electric-bass", "synth-bass"]), "bass", part_bass(song, rng, all_bars, "afro" if style == "afro-gospel" else "root8"), level_db=r(-6, -2)))
        t.append(Track(pick("keys", ["acoustic-piano", "electric-piano", "organ", "synth-lead"]), "keys", part_comp(song, rng, all_bars, pattern="praise"), level_db=r(-9, -3)))
        gtr = pick("guitar", ["electric-guitar", "electric-guitar", "acoustic-guitar"])
        t.append(Track(gtr, "guitar", part_comp(song, rng, span(r(0.0, 0.3), 1.0), pattern="strum"), level_db=r(-10, -4)))
        if rng.random() < 0.4:
            t.append(Track("electric-guitar", "guitar-lead", part_melody(song, rng, span(r(0.4, 0.7), r(0.8, 1.0)), 64, 84, 0.8), level_db=r(-10, -4)))
        if rng.random() < 0.55:
            horn = pick("horn", ["trumpet", "saxophone", "trombone", "flugelhorn"])
            t.append(Track(horn, "horn", part_stabs(song, rng, span(r(0.3, 0.6), r(0.8, 1.0))), level_db=r(-10, -4)))
        if style == "afro-gospel":
            perc = [("talking-drum", None), ("shekere", SHEKERE), ("agogo-cowbell", AGOGO_12), ("congas", CONGA), ("djembe", DJEMBE)]
            for entry, pat in perc:
                if roster.get(entry) or rng.random() < 0.55:
                    bars_ = span(r(0.0, 0.4), r(0.7, 1.0))
                    notes = part_talking_drum(song, rng, bars_) if pat is None else part_pattern(song, rng, bars_, pat)
                    t.append(Track(entry, entry, notes, level_db=r(-12, -4)))
        else:
            for entry, pat in [("tambourine", TAMB), ("shaker", SHAKER), ("congas", CONGA), ("bongos", BONGO), ("cajon", CAJON), ("maracas", SHAKER), ("clapping", CLAP)]:
                if roster.get(entry) or rng.random() < 0.25:
                    t.append(Track(entry, entry, part_pattern(song, rng, span(r(0.1, 0.5), r(0.7, 1.0)), pat, swing=0.0), level_db=r(-14, -5)))
    elif style == "hymn":
        t.append(Track(pick("organ", ["organ", "organ", "acoustic-piano"]), "organ", part_harmony(song, rng, all_bars, 48, 72, 0.3), level_db=r(-4, 0)))
        sing = pick("singers", ["congregation-singing", "choir", "congregation-singing"])
        t.append(Track(sing, "singers", part_harmony(song, rng, span(r(0.05, 0.25), 1.0), 55, 72, 0.6), level_db=r(-4, 0)))
        if rng.random() < 0.4:
            t.append(Track("lead-vocal", "lead", part_melody(song, rng, span(r(0.1, 0.3), 0.9), 60, 74, 0.3), level_db=r(-6, -1)))
        if rng.random() < 0.3:
            t.append(Track(pick("solo", ["trumpet", "flute", "violin"]), "descant", part_melody(song, rng, span(r(0.5, 0.75), 1.0), 67, 84, 0.4), level_db=r(-10, -4)))
        if rng.random() < 0.25:
            t.append(Track("gong", "gong", [Note(r(0.2, 0.9) * song.seconds, 4.0, 0, 0.8)], level_db=r(-14, -6)))
    elif style == "choir-piece":
        t.append(Track("choir", "choir", part_harmony(song, rng, all_bars, 48, 76, 0.7), level_db=0.0))
        t.append(Track(pick("accomp", ["acoustic-piano", "organ", "electric-piano"]), "accomp", part_comp(song, rng, all_bars, pattern="ballad"), level_db=r(-10, -4)))
        if rng.random() < 0.4:
            t.append(Track(pick("bass", ["double-bass", "electric-bass"]), "bass", part_bass(song, rng, span(0.25, 1.0), "whole"), level_db=r(-12, -6)))
        if rng.random() < 0.3:
            t.append(Track("clapping", "clapping", part_pattern(song, rng, span(r(0.4, 0.7), 1.0), CLAP), level_db=r(-14, -6)))
    elif style == "strings-and-winds":
        for role, options, lo_, hi_ in [("violin", ["violin"], 62, 86), ("viola", ["viola"], 55, 74), ("cello", ["cello"], 43, 62), ("double-bass", ["double-bass"], 33, 50)]:
            if roster.get(role) or rng.random() < 0.6:
                fn = part_melody if role == "violin" else part_harmony
                notes = fn(song, rng, span(r(0.0, 0.4), r(0.7, 1.0)), lo_, hi_) if fn is part_harmony else fn(song, rng, span(r(0.0, 0.4), r(0.7, 1.0)), lo_, hi_, 0.5)
                t.append(Track(pick(role, options), role, notes, level_db=r(-8, 0)))
        for role, options in [("winds", ["flute", "clarinet", "harmonica", "accordion", "synth-lead"])]:
            if roster.get(role) or rng.random() < 0.7:
                t.append(Track(pick(role, options), role, part_melody(song, rng, span(r(0.1, 0.4), r(0.7, 1.0)), 60, 84, 0.5), level_db=r(-6, 0)))
        t.append(Track(pick("keys", ["acoustic-piano", "organ", "electric-piano"]), "keys", part_comp(song, rng, all_bars, pattern="ballad"), level_db=r(-12, -5)))
    return song


# ---- playback through sample banks -------------------------------------------------------------


def _resample(x, ratio):
    """Play x faster by `ratio` (pitch up), linear interpolation; good enough after a PA and a room."""
    if abs(ratio - 1.0) < 1e-3:
        return x
    n = int(len(x) / ratio)
    if n < 2:
        return x[:1]
    return np.interp(np.arange(n) * ratio, np.arange(len(x)), x).astype(np.float32)


def _sustain(x, need, rate):
    """Hold a sustained sample for `need` samples by looping its steady middle with crossfades."""
    if len(x) >= need:
        return x[:need]
    body_start = min(len(x) // 3, int(0.15 * rate))
    body = x[body_start:]
    if len(body) < int(0.1 * rate):
        return np.pad(x, (0, need - len(x)))
    fade = min(int(0.05 * rate), len(body) // 4)
    out = list(x)
    ramp = np.linspace(0, 1, fade, dtype=np.float32)
    while len(out) < need:
        tail = np.array(out[-fade:], dtype=np.float32)
        joined = tail * (1 - ramp) + body[:fade] * ramp
        out[-fade:] = list(joined)
        out.extend(body[fade:])
    return np.asarray(out[:need], dtype=np.float32)


SUSTAINED = {"organ", "synth-pad", "violin", "viola", "cello", "double-bass", "flute", "clarinet", "trumpet", "trombone",
             "saxophone", "flugelhorn", "harmonica", "accordion", "lead-vocal", "backing-vocals", "choir",
             "congregation-singing", "synth-lead"}


class Player:
    """Plays notes from one bank. Chooses the nearest recorded note and the nearest velocity layer."""

    def __init__(self, bank, rng, rate=RATE):
        self.bank = bank
        self.rng = rng
        self.rate = rate
        self.pitched = [s for s in bank.samples if s.note is not None]
        self.by_part = {}
        for s in bank.samples:
            self.by_part.setdefault(s.part, []).append(s)

    def sample_for(self, note):
        if note.part and note.part in self.by_part:
            pool = self.by_part[note.part]
        elif self.pitched and self.bank.kind == "pitched":
            dist = np.array([abs(s.note - note.pitch) for s in self.pitched])
            near = [s for s, d in zip(self.pitched, dist) if d <= dist.min() + 1.0]
            pool = near
        else:
            pool = self.bank.samples
        vdist = np.array([abs(s.velocity - note.vel) for s in pool])
        pool = [s for s, d in zip(pool, vdist) if d <= vdist.min() + 0.15]
        return pool[int(self.rng.integers(len(pool)))]

    def render(self, notes, n, part_filter=None):
        out = np.zeros(n, dtype=np.float32)
        hold = self.bank.entry in SUSTAINED
        for note in notes:
            if part_filter is not None and note.part != part_filter:
                continue
            if note.part and self.bank.entry == "kit" and note.part not in self.by_part:
                continue  # a kit without this piece stays silent rather than play the wrong drum under the right label
            s = self.sample_for(note)
            x = s.audio.astype(np.float32)
            if s.note is not None and self.bank.kind == "pitched":
                x = _resample(x, 2 ** ((note.pitch - s.note) / 12.0))
            elif note.part == "talking-drum" and note.pitch:
                # The talking drum's own cue: the pitch glides after the strike as the player squeezes.
                glide = np.linspace(0, note.pitch, len(x)) / 12.0
                idx = np.cumsum(2 ** glide)
                idx = idx[idx < len(x) - 1]
                x = np.interp(idx, np.arange(len(x)), x).astype(np.float32)
            need = int(note.dur * self.rate)
            if hold:
                x = _sustain(x, need, self.rate)
            rel = int((0.25 if hold else 0.12) * self.rate)
            if len(x) > need + rel and not (self.bank.kind == "hits"):
                x = x[: need + rel].copy()
                x[need:] *= np.linspace(1, 0, len(x) - need, dtype=np.float32)
            at = int(note.time * self.rate)
            if at >= n:
                continue
            m = min(len(x), n - at)
            out[at : at + m] += x[:m] * (0.25 + 0.75 * note.vel)
        return out


def render_phrase(bank, spans, n, rng, rate=RATE):
    """Lay recordings end to end inside each span, as a real preacher or crowd fills the time."""
    out = np.zeros(n, dtype=np.float32)
    for start, end in spans:
        t = int(start * rate)
        stop = min(n, int(end * rate))
        while t < stop:
            s = bank.samples[int(rng.integers(len(bank.samples)))]
            x = s.audio.astype(np.float32)
            m = min(len(x), stop - t)
            fade = min(int(0.02 * rate), m // 2)
            seg = x[:m].copy()
            if fade:
                seg[:fade] *= np.linspace(0, 1, fade)
                seg[-fade:] *= np.linspace(1, 0, fade)
            out[t : t + m] += seg
            t += m + int(rng.uniform(0.05, 0.5) * rate)
    return out


def ensemble(players, notes, n, rng, spread_cents=12.0, spread_ms=25.0):
    """Several singers on one part: each voice slightly out of tune and late, which is what a choir is."""
    out = np.zeros(n, dtype=np.float32)
    for p in players:
        cents = float(rng.normal(0, spread_cents))
        delay = float(rng.uniform(0, spread_ms)) / 1000.0
        moved = [Note(x.time + delay, x.dur, x.pitch + cents / 100.0, x.vel * float(rng.uniform(0.8, 1.0)), x.part) for x in notes]
        out += p.render(moved, n)
    return out / np.sqrt(max(1, len(players)))


def bus_compressor(x, rate, threshold_db=-18.0, ratio=3.0, attack=0.01, release=0.15):
    """The PA's own compression: a feed-forward RMS compressor on 10 ms blocks."""
    block = int(0.01 * rate)
    n = len(x) // block
    if n == 0:
        return x
    rms = np.sqrt(np.mean(x[: n * block].reshape(n, block) ** 2, axis=1) + 1e-12)
    level = 20 * np.log10(rms / (np.sqrt(np.mean(x**2)) + 1e-12))
    gain_db = np.minimum(0, (threshold_db - level) * (1 - 1 / ratio))
    gain_db = np.where(level > threshold_db, gain_db, 0.0)
    smooth = np.empty(n)
    g = 0.0
    a_up, a_down = np.exp(-0.01 / attack), np.exp(-0.01 / release)
    for i in range(n):
        coef = a_up if gain_db[i] < g else a_down
        g = coef * g + (1 - coef) * gain_db[i]
        smooth[i] = g
    gain = np.repeat(10 ** (smooth / 20), block)
    gain = np.pad(gain, (0, len(x) - len(gain)), mode="edge")
    return x * gain


@dataclass
class Piece:
    audio: np.ndarray  # what the phone heard, at RATE
    key: list  # per hop: [{"entry", "level_db"}], deepest ids (drum parts are their own rows)
    settings: dict


def render_stems(song, banks_for, rng, rate=RATE, choir_size=(4, 9)):
    """Every part of a Song rendered dry and on its own, keyed by entry (drum parts as their own keys).

    `banks_for(entry)` returns the banks this split may use for an entry (an empty list drops the part).
    Returns the stems and the bank used for each entry.
    """
    n = int(song.seconds * rate)
    stems = {}
    used = {}
    for track in song.tracks:
        banks = banks_for(track.entry)
        if not banks:
            continue
        bank = banks[int(rng.integers(len(banks)))]
        gain = 10 ** (track.level_db / 20)
        if track.phrase or bank.kind == "phrase":
            spans = track.spans or [(min(x.time for x in track.notes), max(x.time + x.dur for x in track.notes))] if (track.spans or track.notes) else []
            x = render_phrase(bank, spans, n, rng, rate)
            if rng.random() < 0.5 and track.entry == "playback":
                x = bus_compressor(x, rate, -14, 4)  # mastered tracks arrive already squashed
            parts = {track.entry: x}
        elif track.entry in ("choir", "congregation-singing", "backing-vocals"):
            size = int(rng.integers(*choir_size)) if track.entry != "backing-vocals" else int(rng.integers(2, 4))
            if track.entry == "congregation-singing":
                size = int(rng.integers(10, 20))
            players = [Player(banks[int(rng.integers(len(banks)))], rng, rate) for _ in range(size)]
            x = ensemble(players, track.notes, n, rng, spread_cents=8 if track.entry != "congregation-singing" else 25, spread_ms=20 if track.entry != "congregation-singing" else 60)
            parts = {track.entry: x}
        else:
            player = Player(bank, rng, rate)
            drum_parts = sorted({x.part for x in track.notes if x.part and x.part != "talking-drum" and x.part in player.by_part})
            if drum_parts:
                parts = {p: player.render(track.notes, n, part_filter=p) for p in drum_parts}
            else:
                parts = {track.entry: player.render(track.notes, n)}
        total = sum(float(np.sqrt(np.mean(v**2))) for v in parts.values())
        if total < 1e-7:
            continue
        for name, x in parts.items():
            # Level the whole part (all drums together) to the track level, keeping the drum balance.
            y = x / (total / len(parts)) * gain / np.sqrt(len(parts))
            stems[name] = stems.get(name, 0) + y
        used[track.entry] = bank.bank_id
    if not stems:
        raise ValueError("nothing in this song has a bank in this split")
    return stems, used


def play(song, banks_for, rng, rate=RATE, rt60=None, snr_db=None, speaker=None, choir_size=(4, 9)):
    """Render a Song to one simulated church recording with its answer key.

    `banks_for(entry)` returns the banks this split may use for an entry (an empty list drops the part).
    """
    n = int(song.seconds * rate)
    stems, used = render_stems(song, banks_for, rng, rate, choir_size)

    rt60 = float(rt60 if rt60 is not None else rng.uniform(0.6, 2.6))
    snr_db = float(snr_db if snr_db is not None else rng.uniform(6, 30))
    speaker = speaker or str(rng.choice(["small-pa", "church-tops", "tops-and-sub"]))
    pa = augment.speaker_response(speaker, rate)
    room = augment.synthetic_room_response(rt60, rate, rng)
    from scipy.signal import fftconvolve

    response = fftconvolve(pa, room)  # one response for speaker and room: convolution is linear, so stems still add up to the mix

    def chain(x):
        return fftconvolve(x, response)[:n].astype(np.float32)

    wet_stems = {name: chain(x) for name, x in stems.items()}
    wet = sum(wet_stems.values())
    compressed = bus_compressor(wet, rate)
    pa_gain = np.divide(compressed, wet, out=np.ones_like(wet), where=np.abs(wet) > 1e-9)
    heard = church.people(church.phone_microphone(compressed, rate, rng), rate, rng, snr_db)

    win = int(WINDOW_SECONDS * rate)
    hop = int(HOP_SECONDS * rate)
    key = []
    for end in range(win, n + 1, hop):
        seg = slice(end - win, end)
        mix_level = max(float(np.sqrt(np.mean(compressed[seg] ** 2))), 1e-9)
        playing = []
        for name, stem in wet_stems.items():
            level = 20 * np.log10(max(float(np.sqrt(np.mean((stem[seg] * pa_gain[seg]) ** 2))), 1e-12) / mix_level)
            if level > -40:
                playing.append({"entry": name, "level_db": round(level, 2)})
        key.append({"time": round(end / rate, 3), "playing": playing})
    settings = {"style": song.style, "tempo": round(song.tempo, 1), "key": song.key, "rt60": round(rt60, 2), "snr_db": round(snr_db, 1),
                "speaker": speaker, "banks": used}
    return Piece(heard.astype(np.float32), key, settings)
