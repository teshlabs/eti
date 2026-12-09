"""YAMNet's front end in numpy, matching packages/ml/src/frontend.ts and Google's reference.

Training must see exactly the log-mel patches the phone computes, or the heads learn from a
slightly different signal than they get in the church. tests/test_features.py compares this
against the reference fixture that packages/ml also tests against.
"""

import numpy as np

SAMPLE_RATE = 16000
WINDOW = 400
HOP = 160
FFT_SIZE = 512
MEL_BANDS = 64
PATCH_FRAMES = 96
PATCH_HOP_FRAMES = 48
LOG_OFFSET = 0.001
MEL_MIN_HZ = 125.0
MEL_MAX_HZ = 7500.0


def _hz_to_mel(hz):
    return 1127.0 * np.log(1.0 + np.asarray(hz, dtype=np.float64) / 700.0)


def mel_matrix():
    """[bins, 64] triangular filters, as tf.signal.linear_to_mel_weight_matrix builds them."""
    bins = FFT_SIZE // 2 + 1
    nyquist = SAMPLE_RATE / 2.0
    low, high = _hz_to_mel(MEL_MIN_HZ), _hz_to_mel(MEL_MAX_HZ)
    edges = low + (high - low) * np.arange(MEL_BANDS + 2) / (MEL_BANDS + 1)
    bin_mel = _hz_to_mel(nyquist * np.arange(bins) / (bins - 1))
    bin_mel[0] = 0.0
    lower, centre, upper = edges[:-2], edges[1:-1], edges[2:]
    up = (bin_mel[:, None] - lower[None, :]) / (centre - lower)[None, :]
    down = (upper[None, :] - bin_mel[:, None]) / (upper - centre)[None, :]
    weights = np.maximum(0.0, np.minimum(up, down))
    weights[0, :] = 0.0  # the DC bin is dropped
    return weights


_MEL = mel_matrix()
_HANN = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(WINDOW) / WINDOW)


def pad_waveform(wave):
    """Pad with silence so the waveform holds a whole number of patch hops, as the reference does."""
    wave = np.asarray(wave, dtype=np.float64)
    min_samples = int((0.96 + 0.025 - 0.01) * SAMPLE_RATE)
    hop_samples = int(0.48 * SAMPLE_RATE)
    pad_first = max(0, min_samples - len(wave))
    after_first = max(len(wave), min_samples) - min_samples
    hops = -(-after_first // hop_samples)
    padding = pad_first + hop_samples * hops - after_first
    return np.concatenate([wave, np.zeros(padding)])


def log_mel_frames(wave):
    """[frames, 64] log-mel frames of a 16 kHz waveform."""
    padded = pad_waveform(wave)
    count = 1 + (len(padded) - WINDOW) // HOP
    index = np.arange(WINDOW)[None, :] + HOP * np.arange(count)[:, None]
    windowed = padded[index] * _HANN[None, :]
    spectrum = np.abs(np.fft.rfft(windowed, n=FFT_SIZE, axis=1))
    return np.log(spectrum @ _MEL + LOG_OFFSET)


def patches(frames):
    """[n, 96, 64] patches, a new one every 48 frames."""
    n = (len(frames) - PATCH_FRAMES) // PATCH_HOP_FRAMES + 1
    if n <= 0:
        return np.zeros((0, PATCH_FRAMES, MEL_BANDS))
    return np.stack([frames[i * PATCH_HOP_FRAMES : i * PATCH_HOP_FRAMES + PATCH_FRAMES] for i in range(n)])


def resample_to_16k(wave, rate):
    """Windowed-sinc resampling by FFT, enough for training clips; the phone uses its own streaming resampler."""
    wave = np.asarray(wave, dtype=np.float64)
    if rate == SAMPLE_RATE:
        return wave
    n_out = int(round(len(wave) * SAMPLE_RATE / rate))
    spectrum = np.fft.rfft(wave)
    out = np.zeros(n_out // 2 + 1, dtype=np.complex128)
    keep = min(len(out), len(spectrum))
    out[:keep] = spectrum[:keep]
    if rate > SAMPLE_RATE:
        # Anti-alias taper over the top tenth of the new band.
        edge = int(len(out) * 0.9)
        out[edge:] *= np.linspace(1, 0, len(out) - edge)
    return np.fft.irfft(out, n=n_out) * (n_out / len(wave))
