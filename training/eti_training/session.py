"""Turns a recorded church session into labelled bench material.

The room recording is what the phone heard from the seats. The multitrack is what each input was
sending, recorded at the same time on the mixer (an XR18 over USB records every channel). From the
multitrack we know exactly which instrument was sounding at every moment, so the room recording needs
no hand labelling. The channel map says which channel carries which entry of the instrument hierarchy.

Levels in the key are the multitrack levels relative to the sum of the mapped channels, which is the
mix before the room. They are labelled `source: "multitrack"` so they are never confused with the
levels the simulated church computes after the room.
"""

import json
import wave

import numpy as np

HOP_SECONDS = 0.48
WINDOW_SECONDS = 0.96


def read_wav(path):
    """Mono float samples in -1..1 and the sample rate. 16, 24 and 32 bit integer PCM; channels are averaged."""
    with wave.open(path, "rb") as w:
        rate, width, channels, frames = w.getframerate(), w.getsampwidth(), w.getnchannels(), w.getnframes()
        raw = w.readframes(frames)
    if width == 2:
        data = np.frombuffer(raw, dtype="<i2").astype(np.float64) / 32768.0
    elif width == 3:
        b = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 3).astype(np.int32)
        value = b[:, 0] | (b[:, 1] << 8) | (b[:, 2] << 16)
        value = np.where(value >= 1 << 23, value - (1 << 24), value)
        data = value.astype(np.float64) / (1 << 23)
    elif width == 4:
        data = np.frombuffer(raw, dtype="<i4").astype(np.float64) / (1 << 31)
    else:
        raise ValueError(f"{path}: {8 * width}-bit WAV is not supported")
    return data.reshape(-1, channels).mean(axis=1), rate


def rms(x):
    return float(np.sqrt(np.mean(np.square(x)))) if len(x) else 0.0


def label_session(stems, rate, entry_for_channel, offset_seconds=0.0, floor_db=-40.0, silence_db=-60.0):
    """Answer key rows from multitrack stems.

    stems: {channel name: samples}, all the same length and rate.
    entry_for_channel: {channel name: entry id}. Channels not in the map (the talkback mic, a click) are ignored.
    offset_seconds: how much later the room recording started than the multitrack, so keys line up with the room audio.
    A row lists every entry whose channels are within `floor_db` of the mix in that window; windows where the whole
    mix is below `silence_db` (dBFS) have no one playing.
    """
    n = min(len(s) for s in stems.values())
    win, hop = int(WINDOW_SECONDS * rate), int(HOP_SECONDS * rate)
    mapped = {c: s[:n] for c, s in stems.items() if c in entry_for_channel}
    if not mapped:
        raise ValueError("no channel in the map matches a recorded channel")
    key = []
    for end in range(win, n + 1, hop):
        per_entry = {}
        for ch, s in mapped.items():
            e = entry_for_channel[ch]
            per_entry[e] = per_entry.get(e, 0.0) + rms(s[end - win : end]) ** 2
        total = sum(per_entry.values())
        mix_db = 10 * np.log10(max(total, 1e-20))
        playing = []
        if mix_db > silence_db:
            for e, p in per_entry.items():
                level = 10 * np.log10(max(p, 1e-20) / total)
                if level > floor_db:
                    playing.append({"entry": e, "level_db": round(float(level), 2), "source": "multitrack"})
        t = end / rate - offset_seconds
        if t >= WINDOW_SECONDS:
            key.append({"time": round(t, 3), "playing": playing})
    return key


def load_channel_map(path):
    """JSON of {channel file name: entry id}. Entries are checked against the hierarchy by the caller."""
    with open(path) as f:
        return json.load(f)


def estimate_offset(room, multitrack_sum, rate, max_seconds=5.0):
    """Seconds by which the room recording started after the multitrack, from the peak of their envelope cross-correlation.

    Envelopes, not waveforms: the room adds delay and reverb, but the shape of when sound is loud and quiet survives.
    """
    block = int(0.05 * rate)

    def env(x):
        m = len(x) // block
        return np.sqrt(np.mean(np.square(x[: m * block]).reshape(m, block), axis=1))

    a, b = env(room), env(multitrack_sum)
    a, b = a - a.mean(), b - b.mean()
    size = 1 << (len(a) + len(b)).bit_length()
    corr = np.fft.irfft(np.fft.rfft(a, size) * np.conj(np.fft.rfft(b, size)), size)
    max_lag = int(max_seconds / 0.05)
    lags = np.r_[np.arange(0, max_lag + 1), np.arange(-max_lag, 0)]
    best = lags[int(np.argmax(corr[lags % size]))]
    # A negative lag means the room heard each event earlier on its own clock: it started later.
    return -best * 0.05
