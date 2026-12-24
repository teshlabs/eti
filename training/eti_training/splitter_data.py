"""Training and test scenes for the light splitter: church songs heard by a phone in a simulated hall.

Each scene is a composed song (render.py) whose parts are rendered on their own from open-licence sample
banks, mixed at known levels on a mixer, sent through a PA into a hall from simulator.py, joined there by
the band's own stage sound (drums, amps and wedges that never go through the PA) and the crowd, and
heard by a phone microphone. Because every part travels on its own up to the seat, the answer key is
exactly how loud each part is where the congregation sits, before the phone colours it.

Etí reports six parts: voice, keys, guitar, drums, bass and other. Every entry the renderer knows
belongs to one of them; people in the room (crowd, congregation singing) are noise, never a part.
"""

from __future__ import annotations

from typing import Dict, List, Optional, Tuple

import numpy as np
from scipy.signal import fftconvolve, lfilter, resample_poly

from . import augment, church, church_path, render, simulator

RATE = 16000
N_FFT = 1024
HOP = 256
N_MELS = 96
# Truth is kept per block of frames: about a quarter second, enough to follow a part coming and going.
BLOCK = 16
PARTS = ["voice", "keys", "guitar", "drums", "bass", "other"]

VOICE = {"lead-vocal", "backing-vocals", "choir", "speech"}
KEYS = {"acoustic-piano", "electric-piano", "organ", "synth-pad", "synth-lead", "accordion"}
GUITAR = {"acoustic-guitar", "electric-guitar"}
BASS = {"electric-bass", "double-bass", "synth-bass"}
OTHER = {"trumpet", "trombone", "saxophone", "flugelhorn", "flute", "clarinet", "violin", "viola", "cello", "harmonica", "playback", "gong"}
ROOM_NOISE = {"crowd", "congregation-singing"}

STYLES = ["worship-ballad", "praise", "afro-gospel", "hymn", "choir-piece", "strings-and-winds", "praise", "afro-gospel", "worship-ballad", "preaching", "solo-keys"]

# The service moment each rendered style stands for, in Etí's own moments. Keys alone is a worship
# ballad with only its keys and pad kept. Preaching is speech over a soft pad.
MOMENT_OF_STYLE = {
    "worship-ballad": "worship", "hymn": "worship", "strings-and-winds": "worship",
    "praise": "praise", "afro-gospel": "praise",
    "choir-piece": "choir", "preaching": "speaking", "solo-keys": "solo-keys",
}
MOMENTS = ["worship", "praise", "choir", "speaking", "solo-keys"]
# How many voices are singing: none, one lead, a few (lead and backing), many (a choir or the congregation).
VOICES = ["none", "one", "few", "many"]

# Where each part is heard from on stage without the PA, and how loud that is, in dB against what the
# same part sends through the PA. Drums are loud acoustically; amps less; wedges leak the least.
STAGE_DB = {"drums": (-10.0, 6.0), "bass": (-24.0, -2.0), "guitar": (-24.0, -2.0), "keys": (-34.0, -12.0), "voice": (-34.0, -12.0), "other": (-30.0, -6.0)}


def part_of(entry: str) -> Optional[str]:
    if entry in ROOM_NOISE:
        return None
    for name, group in (("voice", VOICE), ("keys", KEYS), ("guitar", GUITAR), ("bass", BASS), ("other", OTHER)):
        if entry in group:
            return name
    # Kit pieces (kick, snare, hats) and every hand drum and shaker.
    return "drums"


_MEL = None


def mel_filters() -> np.ndarray:
    global _MEL
    if _MEL is None:
        import librosa

        _MEL = librosa.filters.mel(sr=RATE, n_fft=N_FFT, n_mels=N_MELS, fmin=40, fmax=8000).astype(np.float32)
    return _MEL


def mel_power(x: np.ndarray) -> np.ndarray:
    """Mel band power per frame, [bands, frames], with the same framing as the phone model's input."""
    x = np.asarray(x, dtype=np.float32)
    n = 1 + (len(x) - N_FFT) // HOP
    idx = np.arange(N_FFT)[None, :] + HOP * np.arange(n)[:, None]
    frames = x[idx] * np.hanning(N_FFT + 1)[:-1].astype(np.float32)
    spec = np.abs(np.fft.rfft(frames, axis=1)) ** 2
    return (mel_filters() @ spec.T).astype(np.float32)


def blocks(p: np.ndarray) -> np.ndarray:
    n = p.shape[-1] // BLOCK
    return p[..., : n * BLOCK].reshape(*p.shape[:-1], n, BLOCK).sum(-1)


def group_parts(stems: Dict[str, np.ndarray], rate_in: int) -> Tuple[Dict[str, np.ndarray], np.ndarray]:
    """Sum the renderer's stems into Etí's six parts at RATE, and the people in the room as noise."""
    out: Dict[str, np.ndarray] = {}
    noise = None
    for entry, x in stems.items():
        y = resample_poly(np.asarray(x, dtype=np.float64), RATE, rate_in)
        p = part_of(entry)
        if p is None:
            noise = y if noise is None else noise + y
        else:
            out[p] = out.get(p, 0) + y
    n = max(len(v) for v in out.values())
    return out, (noise if noise is not None else np.zeros(n))


def _conv(x: np.ndarray, hs: List[np.ndarray], n: int) -> np.ndarray:
    y = np.zeros(n)
    for h in hs:
        y += fftconvolve(x, h)[:n]
    return y


def hear(parts: Dict[str, np.ndarray], noise: np.ndarray, resp: Dict[str, List[np.ndarray]], rng: np.random.Generator, settings: dict):
    """The parts through the mixer, PA and hall, plus the stage sound and the crowd, at one seat.

    Returns the phone's audio and each part as heard at the seat (before the phone colours it).
    """
    n = len(noise)
    speaker = settings["speaker"]
    pa_ir = augment.speaker_response(speaker, RATE)
    # A channel EQ changes only what that channel sends to the PA; the stage sound of the part stays as it was.
    eqd = {p: channel_eq(x, settings.get("eq", {}).get(p)) for p, x in parts.items()}
    feeds = {p: fftconvolve(x, pa_ir)[:n] * 10 ** (settings["fader_db"][p] / 20) for p, x in eqd.items()}
    total = sum(feeds.values())
    # The PA limiter squeezes the sum; the same gain is applied to every part, so the parts still add up.
    limited = church_path.pa_limiter(total, rng, drive_db=settings["limiter_db"])
    gain = np.divide(limited, total, out=np.ones_like(total), where=np.abs(total) > 1e-9)
    heard: Dict[str, np.ndarray] = {}
    pa_level = augment.rms(limited) + 1e-12
    for p, f in feeds.items():
        via_pa = _conv(f * gain, resp["pa"], n)
        # The stage sound is set against the part's own PA feed, so a quiet fader does not quieten the kit.
        dry = parts[p] / (augment.rms(parts[p]) + 1e-12) * augment.rms(f * gain) if settings["fader_db"][p] > -60 else parts[p] * 0
        stage = _conv(dry * 10 ** (settings["stage_db"][p] / 20), resp[p], n)
        heard[p] = via_pa + stage
    room = sum(heard.values())
    people = _conv(noise / (augment.rms(noise) + 1e-12) * pa_level * 10 ** (settings["people_db"] / 20), resp["pa"][:1], n) if np.any(noise) else 0
    at_seat = church_path.congregation(room + people, RATE, rng, snr_db=settings["snr_db"])
    # Everything at the seat that is not a part: the crowd, people singing along, fans, a generator.
    heard["rest"] = at_seat - room
    y = church_path.phone_mic(at_seat, RATE, rng)
    return y.astype(np.float32), heard


def peaking(freq: float, gain_db: float, q: float, rate: int = RATE):
    """RBJ peaking bell, the shape of a channel EQ's mid band."""
    a = 10 ** (gain_db / 40)
    w = 2 * np.pi * min(freq, 0.45 * rate) / rate
    alpha = np.sin(w) / (2 * q)
    b = np.array([1 + alpha * a, -2 * np.cos(w), 1 - alpha * a])
    den = np.array([1 + alpha / a, -2 * np.cos(w), 1 - alpha / a])
    return b / den[0], den / den[0]


def channel_eq(x: np.ndarray, band) -> np.ndarray:
    if not band:
        return x
    b, a = peaking(*band)
    return lfilter(b, a, x)


def make_settings(rng: np.random.Generator, present: List[str], no_voice: bool) -> dict:
    fader = {}
    for p in PARTS:
        if p not in present:
            continue
        # Most parts sit near a sensible mix; a share are badly off, which is what Etí must catch.
        off = rng.uniform(-14, 10) if rng.random() < 0.6 else rng.normal(0, 2.5)
        fader[p] = float(off)
    if no_voice and "voice" in fader:
        fader["voice"] = -120.0
    # Channel EQ as churches set it, often badly: about half the parts carry one band pushed or pulled
    # 3 to 12 dB, so a part's tone in the room is not always its usual tone, and the splitter learns to
    # follow each part's sound band by band rather than guess it from the part's usual timbre.
    eq = {}
    for p in present:
        if rng.random() < 0.5:
            gain = float(rng.uniform(3, 12)) * (1 if rng.random() < 0.7 else -1)
            eq[p] = (float(np.exp(rng.uniform(np.log(120), np.log(6000)))), gain, float(rng.uniform(0.7, 2.5)))
    return {
        "eq": eq,
        "fader_db": fader,
        "stage_db": {p: float(rng.uniform(*STAGE_DB[p])) for p in PARTS},
        "limiter_db": float(rng.uniform(-6, 8)),
        "speaker": str(rng.choice(["small-pa", "church-tops", "tops-and-sub"])),
        "people_db": float(rng.uniform(-30, -8)),
        "snr_db": float(rng.uniform(8, 35)),
        "no_voice": bool(no_voice),
    }


def audible(parts: Dict[str, np.ndarray]) -> Dict[str, np.ndarray]:
    """The parts that play in the window. One that is silent here (it comes in later in the song) is left out
    altogether, so it gets no fader and is never mixed."""
    return {p: v for p, v in parts.items() if augment.rms(v) > 1e-6}


def voice_count(song, parts, no_voice: bool) -> str:
    """How many voices sing in the window, from the song's own tracks."""
    if no_voice or "voice" not in parts or augment.rms(parts["voice"]) < 1e-6:
        return "none"
    entries = {t.entry for t in song.tracks}
    if entries & {"choir", "congregation-singing"}:
        return "many"
    if "backing-vocals" in entries:
        return "few"
    return "one"


def scene(song_seed: int, banks_for, resp: Dict[str, List[np.ndarray]], seconds: float = 6.0, no_voice_share: float = 0.25):
    """One scene: log-mel of the phone [bands, frames]; truth in dB [six parts, the rest of the room, the
    phone's own sound][bands, blocks]; and what the scene was built from."""
    rng = np.random.default_rng(song_seed)
    style = STYLES[int(rng.integers(len(STYLES)))]
    song = render.compose("worship-ballad" if style == "solo-keys" else style, rng, seconds=max(seconds + 4, 14.0))
    if style == "solo-keys":
        song.tracks = [t for t in song.tracks if part_of(t.entry) == "keys"]
    stems, used = render.render_stems(song, banks_for, rng)
    parts, noise = group_parts(stems, render.RATE)
    # A window from the middle of the song, where most parts are in.
    total_n = min(len(v) for v in parts.values())
    need = int(seconds * RATE)
    start = int(rng.integers(0, max(1, total_n - need)))
    parts = {p: v[start : start + need] for p, v in parts.items()}
    noise = np.resize(noise[start : start + need], need)
    parts = audible(parts)
    if not parts:
        raise ValueError("nothing plays in this window")
    present = list(parts)
    # Preaching and keys alone keep their voice as it is: a sermon without the preacher is not a sermon.
    no_voice = "voice" in present and style not in ("preaching", "solo-keys") and rng.random() < no_voice_share
    settings = make_settings(rng, present, no_voice)
    y, heard = hear(parts, noise, resp, rng, settings)
    m = mel_power(y)
    logmel = np.log10(m + 1e-10)
    logmel = (logmel - logmel.mean()).astype(np.float16)
    nb = m.shape[1] // BLOCK
    # Truth in dB per band and block: each part at the seat, then the rest of the room, then the phone.
    truth = np.full((len(PARTS) + 2, N_MELS, nb), -120.0, dtype=np.float32)
    for k, p in enumerate(PARTS + ["rest"]):
        if p in heard:
            truth[k] = 10 * np.log10(blocks(mel_power(heard[p]))[:, :nb] + 1e-12)
    truth[-1] = 10 * np.log10(blocks(m)[:, :nb] + 1e-12)
    voices = voice_count(song, parts, no_voice)
    info = {"style": style, "moment": MOMENT_OF_STYLE[style], "voices": voices, "tempo": round(song.tempo, 1), "settings": settings, "banks": used, "present": present}
    return logmel, truth.astype(np.float16), info


def slakh_scene(song_seed: int, track_dir: str, banks_for, resp: Dict[str, List[np.ndarray]], seconds: float = 6.0, voice_share: float = 0.7):
    """One scene from a real arrangement: a Slakh2100 song (fetch_slakh.py: every instrument on its own
    track, summed into Etí's parts), with a singer from the open singing recordings over it most of the
    time, through the same mixer, PA, hall, stage sound, crowd and phone as `scene`. Composed songs teach
    the parts' sounds; these teach how real arrangements stack them, which a phone in a church hears."""
    import json as _json
    import os as _os

    rng = np.random.default_rng(song_seed)
    meta = _json.load(open(_os.path.join(track_dir, "parts.json")))
    rate = int(meta["rate"])
    groups = {g: np.load(_os.path.join(track_dir, f"{g}.npy")).astype(np.float64) / 32767.0 for g in meta["groups"]}
    if rate != RATE:
        groups = {g: resample_poly(v, RATE, rate) for g, v in groups.items()}
    total_n = min(len(v) for v in groups.values())
    need = int(seconds * RATE)
    if total_n <= need:
        raise ValueError("song too short")
    parts: Dict[str, np.ndarray] = {}
    for _ in range(12):
        start = int(rng.integers(0, total_n - need))
        parts = audible({g: v[start : start + need] for g, v in groups.items()})
        if len(parts) >= 2:
            break
    if not parts:
        raise ValueError("nothing plays in this window")
    noise = np.zeros(need)
    voices = "none"
    if rng.random() < voice_share:
        song = render.compose(str(rng.choice(["praise", "worship-ballad", "afro-gospel"])), rng, seconds=seconds + 6)
        song.tracks = [t for t in song.tracks if part_of(t.entry) == "voice" or part_of(t.entry) is None]
        try:
            stems, _ = render.render_stems(song, banks_for, rng)
            sung, people = group_parts(stems, render.RATE)
        except ValueError:
            sung, people = {}, np.zeros(need)
        if "voice" in sung and len(sung["voice"]) >= need:
            k = int(rng.integers(0, len(sung["voice"]) - need + 1))
            v = sung["voice"][k : k + need]
            if augment.rms(v) > 1e-6:
                # The singer sits where the song's own melody would: about as loud as the band, give or take.
                parts["voice"] = v / augment.rms(v) * augment.rms(sum(parts.values())) * 10 ** (rng.uniform(-6, 3) / 20)
                voices = voice_count(song, {"voice": v}, False)
            noise = np.resize(people[k : k + need], need) if len(people) >= need else noise
    present = list(parts)
    settings = make_settings(rng, present, False)
    y, heard = hear(parts, noise, resp, rng, settings)
    m = mel_power(y)
    logmel = np.log10(m + 1e-10)
    logmel = (logmel - logmel.mean()).astype(np.float16)
    nb = m.shape[1] // BLOCK
    truth = np.full((len(PARTS) + 2, N_MELS, nb), -120.0, dtype=np.float32)
    for k, p in enumerate(PARTS + ["rest"]):
        if p in heard:
            truth[k] = 10 * np.log10(blocks(mel_power(heard[p]))[:, :nb] + 1e-12)
    truth[-1] = 10 * np.log10(blocks(m)[:, :nb] + 1e-12)
    info = {"style": "slakh", "moment": None, "voices": voices, "settings": settings, "slakh": _os.path.basename(track_dir), "present": present}
    return logmel, truth.astype(np.float16), info
