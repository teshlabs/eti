"""Room and speaker augmentation.

The app listens from the seats, so the sound it hears is the music after a speaker and a room
have changed it. Clean audio is convolved with a speaker response and a room response so the
heads learn from what a phone in a church actually hears. Everything is seeded: the same seed
gives the same clip, which keeps experiments comparable.
"""

import numpy as np


def fft_convolve(a, b):
    n = len(a) + len(b) - 1
    size = 1 << (n - 1).bit_length()
    return np.fft.irfft(np.fft.rfft(a, size) * np.fft.rfft(b, size), size)[:n]


def synthetic_room_response(rt60, rate, rng, direct_to_reverberant_db=-6.0, early_reflections=8):
    """A room impulse response: a direct sound, a few early reflections, and an exponential diffuse tail.

    Churches in Lagos are often hard-walled halls with RT60 from about 0.8 to 2.5 s. The tail is
    noise shaped to fall 60 dB in `rt60` seconds, and darker with time as air and soft furnishings
    take the highs first.
    """
    length = int(rate * min(max(rt60 * 1.2, 0.3), 4.0))
    t = np.arange(length) / rate
    tail = rng.standard_normal(length) * 10 ** (-3.0 * t / rt60)
    # Highs decay faster: blend a low-passed copy in as time goes on.
    smooth = np.convolve(tail, np.ones(8) / 8, mode="same")
    mix = np.clip(t / rt60, 0, 1)
    tail = tail * (1 - 0.7 * mix) + smooth * (0.7 * mix)
    start = int(0.012 * rate)
    tail[:start] = 0
    # Scale the tail so the direct sound stands at the chosen level above it.
    tail_energy = np.sqrt(np.sum(tail**2))
    tail *= 10 ** (direct_to_reverberant_db / 20) / max(tail_energy, 1e-12)
    response = tail
    response[0] += 1.0
    for _ in range(early_reflections):
        delay = int(rng.uniform(0.004, 0.06) * rate)
        response[delay] += rng.uniform(0.15, 0.5) * rng.choice([-1, 1])
    return response


SPEAKERS = {
    # (low corner Hz, high corner Hz): rough shapes of what sits in a church, not measurements of a model.
    "small-pa": (120.0, 9000.0),
    "church-tops": (70.0, 14000.0),
    "tops-and-sub": (35.0, 14000.0),
    "phone-speaker": (400.0, 8000.0),
}


def speaker_response(kind, rate, taps=1025):
    """A linear-phase band-pass FIR for a kind of speaker, built by windowed frequency sampling."""
    low, high = SPEAKERS[kind]
    freqs = np.fft.rfftfreq(taps * 4, 1.0 / rate)
    # Fourth-order slopes at both corners.
    gain = 1.0 / np.sqrt(1.0 + (low / np.maximum(freqs, 1e-3)) ** 8) / np.sqrt(1.0 + (freqs / high) ** 8)
    impulse = np.fft.fftshift(np.fft.irfft(gain))
    centre = len(impulse) // 2
    half = taps // 2
    window = np.hanning(taps)
    return impulse[centre - half : centre + half + 1][:taps] * window


def pink_noise(n, rng):
    from scipy.fft import irfft, next_fast_len, rfft

    m = next_fast_len(n, real=True)  # an awkward length makes the FFT ten times slower; the extra is cut off
    spectrum = rfft(rng.standard_normal(m))
    scale = 1.0 / np.sqrt(np.maximum(np.arange(len(spectrum)), 1))
    noise = irfft(spectrum * scale, m)[:n]
    return noise / max(np.sqrt(np.mean(noise**2)), 1e-12)


def rms(x):
    return float(np.sqrt(np.mean(np.asarray(x, dtype=np.float64) ** 2)))


def augment_clip(clip, rate, rng, rt60_range=(0.6, 2.4), snr_range=(8.0, 30.0), speakers=None):
    """Make one training example from a clean clip.

    The result keeps the clip's loudness, then adds pink room noise at a random signal-to-noise
    ratio and a random overall level, because the phone's gain varies from church to church.
    Returns the audio and a dict describing what was done, for the training log.
    """
    clip = np.asarray(clip, dtype=np.float64)
    kinds = speakers or list(SPEAKERS)
    kind = kinds[int(rng.integers(len(kinds)))]
    rt60 = float(rng.uniform(*rt60_range))
    through_speaker = fft_convolve(clip, speaker_response(kind, rate))
    through_room = fft_convolve(through_speaker, synthetic_room_response(rt60, rate, rng))[: len(clip)]
    dry = rms(clip)
    wet = rms(through_room)
    if wet > 0:
        through_room *= dry / wet
    snr = float(rng.uniform(*snr_range))
    noise = pink_noise(len(through_room), rng) * dry * 10 ** (-snr / 20)
    gain_db = float(rng.uniform(-12, 6))
    out = (through_room + noise) * 10 ** (gain_db / 20)
    return out, {"speaker": kind, "rt60": rt60, "snr_db": snr, "gain_db": gain_db}


def mix_clips(clips, levels_db):
    """Layer clips (for example speech over soft keys) at the given relative levels, as a live mix has."""
    n = max(len(c) for c in clips)
    out = np.zeros(n)
    for clip, level in zip(clips, levels_db):
        out[: len(clip)] += np.asarray(clip, dtype=np.float64) * 10 ** (level / 20)
    return out
