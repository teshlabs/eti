"""The church path: what happens to a sound between the band and a phone in the seats.

A phone in a church never hears a clean recording. It hears the mix after a PA speaker has coloured
it and its limiter has squeezed it, after the room has smeared it, with the congregation, fans and a
generator under it, through a small phone microphone that rolls off the lows and highs and rides the
gain. A model trained on clean songs meets all of that for the first time on a Sunday. This module
puts training and test audio through that path, each stage drawn at random within the range real
churches show, so a model learns the instrument and not the recording.

Each stage is a plain function with a seeded generator, so the same seed gives the same clip and
every stage can be tested with a signal whose answer is known.

What is here, in path order:
  pa_speaker      a PA box: band limits that vary by speaker, peaks and dips of a few dB, a tilt.
  small_speaker   instead of the PA, now and then: a phone, a Bluetooth box or a small portable PA,
                  with no low end, a narrow top, strong resonances and an amplifier pushed hard.
  pa_limiter      the limiter or a slightly hot amplifier: soft clipping with a drive.
  room            a measured impulse response when a bank is given (ChurchIR, Aachen: CC BY or MIT,
                  fetched by the workflow), otherwise the synthetic room in augment.py.
  congregation    room tone with people in it, now and then clapping, a fan, a generator's hum.
  phone_mic       a phone microphone drawn at random: low cut, high roll-off, a ripple, then the
                  automatic gain that church.phone_microphone already models.

Not here: Freq-MixStyle and other changes inside a network. The heads here sit on frozen embeddings,
so the path is applied to the audio instead.
"""

import numpy as np
from scipy.fft import irfft, next_fast_len, rfft

from . import augment, church


def _filter(x, rate, gain_of_freq):
    """Apply a zero-phase gain curve, given as a function of frequency in Hz."""
    m = next_fast_len(len(x), real=True)
    freqs = np.fft.rfftfreq(m, 1.0 / rate)
    return irfft(rfft(x, m) * gain_of_freq(freqs), m)[: len(x)]


def _bell(freqs, centre, gain_db, q):
    """A peaking filter's magnitude, a smooth bump of gain_db at centre with bandwidth set by q."""
    f = np.maximum(freqs, 1e-3)
    width = np.log2(f / centre) * q * 2.0
    return 10 ** (gain_db * np.exp(-0.5 * width**2) / 20)


def pa_speaker(x, rate, rng):
    """A PA speaker: high-pass and low-pass where the box runs out, a few peaks and dips, a tilt."""
    low = float(rng.uniform(45.0, 140.0))  # a box with a sub reaches 45 Hz, small tops stop near 140
    high = float(rng.uniform(9000.0, 17000.0))
    bells = [(float(np.exp(rng.uniform(np.log(150.0), np.log(8000.0)))), float(rng.uniform(-6.0, 6.0)), float(rng.uniform(0.7, 2.5))) for _ in range(int(rng.integers(2, 5)))]
    tilt_db_per_octave = float(rng.uniform(-1.5, 0.5))

    def gain(freqs):
        f = np.maximum(freqs, 1e-3)
        g = 1.0 / np.sqrt(1.0 + (low / f) ** 4) / np.sqrt(1.0 + (f / high) ** 6)
        for c, db, q in bells:
            g = g * _bell(f, c, db, q)
        # The tilt is a voicing of the box's working range; outside it the band limits rule.
        return g * 10 ** (tilt_db_per_octave * np.log2(np.clip(f, 100.0, 10000.0) / 1000.0) / 20)

    return _filter(x, rate, gain)


def small_speaker(x, rate, rng):
    """A small speaker: a phone or Bluetooth box played into the room, or a small portable PA.

    Daniel tests Etí by playing songs from a phone, and many small churches run a portable PA; both
    lose everything under a few hundred hertz and colour the middle strongly. A model that only ever
    heard full-range boxes names instruments from that thin sound that are not playing (19 Dec 2026).
    """
    low = float(rng.uniform(180.0, 450.0))
    high = float(rng.uniform(6000.0, 12000.0))
    bells = [(float(np.exp(rng.uniform(np.log(400.0), np.log(6000.0)))), float(rng.uniform(-9.0, 9.0)), float(rng.uniform(1.0, 3.0))) for _ in range(int(rng.integers(3, 6)))]

    def gain(freqs):
        f = np.maximum(freqs, 1e-3)
        # Steeper than a PA box: a small driver's output falls away fast under its resonance.
        g = 1.0 / np.sqrt(1.0 + (low / f) ** 8) / np.sqrt(1.0 + (f / high) ** 6)
        for c, db, q in bells:
            g = g * _bell(f, c, db, q)
        return g

    return _filter(x, rate, gain)


def pa_limiter(x, rng, drive_db=None):
    """Soft clipping: a limiter working hard, or an amplifier pushed a little past clean."""
    # From well under the knee (barely touched) to a limiter working hard.
    drive_db = float(rng.uniform(-6.0, 9.0) if drive_db is None else drive_db)
    peak = max(float(np.max(np.abs(x))), 1e-9)
    y = np.tanh(x / peak * 10 ** (drive_db / 20))
    return y / max(float(np.max(np.abs(y))), 1e-9) * peak


def room(x, rate, rng, bank=None):
    """A room. From the bank of measured impulse responses when one is given, else a synthetic one."""
    if bank:
        ir = np.asarray(bank[int(rng.integers(len(bank)))], dtype=np.float64)
    else:
        ir = augment.synthetic_room_response(float(rng.uniform(0.6, 2.6)), rate, rng, direct_to_reverberant_db=float(rng.uniform(-12.0, 3.0)))
    ir = ir / max(float(np.max(np.abs(ir))), 1e-9)
    return augment.fft_convolve(x, ir)[: len(x)]


def _hum(n, rate, rng):
    """A generator outside: the 50 Hz mains and its harmonics, and an engine firing about 25 times a second."""
    t = np.arange(n) / rate
    mains = sum(float(rng.uniform(0.2, 1.0)) / k * np.sin(2 * np.pi * 50.0 * k * t + float(rng.uniform(0, 2 * np.pi))) for k in range(1, 6))
    engine = float(rng.uniform(0.2, 1.0)) * np.sin(2 * np.pi * float(rng.uniform(20.0, 30.0)) * t)
    return mains + engine


def _claps(n, rate, rng):
    """Bursts of hand claps: short noise bursts a few hundred milliseconds apart."""
    out = np.zeros(n)
    at = int(rng.integers(0, max(1, n // 2)))
    while at < n:
        burst = int(0.02 * rate)
        seg = rng.standard_normal(min(burst, n - at)) * np.exp(-np.arange(min(burst, n - at)) / (0.004 * rate))
        out[at : at + len(seg)] += seg
        at += int(rng.uniform(0.25, 0.6) * rate)
    return out


def congregation(x, rate, rng, snr_db=None, noises=None, hum_chance=0.3, clap_chance=0.15):
    """The room's people and machines under the sound, at a signal-to-noise ratio.

    `noises` is an optional list of recorded beds (crowd murmur, people singing along, a fan), each a
    mono array at `rate`; one is picked and looped. Without them the bed is pink noise.
    """
    n = len(x)
    snr_db = float(rng.uniform(6.0, 30.0) if snr_db is None else snr_db)
    if noises:
        src = np.asarray(noises[int(rng.integers(len(noises)))], dtype=np.float64)
        bed = np.resize(np.roll(src, -int(rng.integers(max(1, len(src))))), n)
    else:
        bed = augment.pink_noise(n, rng)
    if rng.random() < hum_chance:
        bed = bed + _hum(n, rate, rng) * augment.rms(bed) * float(rng.uniform(0.3, 1.5))
    if rng.random() < clap_chance:
        bed = bed + _claps(n, rate, rng) * augment.rms(bed) * float(rng.uniform(1.0, 4.0))
    bed = bed / max(augment.rms(bed), 1e-12) * augment.rms(x) * 10 ** (-snr_db / 20)
    return x + bed


def phone_mic(x, rate, rng):
    """A phone microphone drawn at random, then the automatic gain that breathes with the level."""
    low = float(rng.uniform(60.0, 200.0))
    high = float(rng.uniform(6500.0, 12000.0))
    ripple = [(float(np.exp(rng.uniform(np.log(500.0), np.log(6000.0)))), float(rng.uniform(-3.0, 3.0)), float(rng.uniform(1.0, 3.0))) for _ in range(2)]

    def gain(freqs):
        f = np.maximum(freqs, 1e-3)
        g = 1.0 / np.sqrt(1.0 + (low / f) ** 4) / np.sqrt(1.0 + (f / high) ** 4)
        for c, db, q in ripple:
            g = g * _bell(f, c, db, q)
        return g

    y = _filter(x, rate, gain)
    # church.phone_microphone applies its own fixed band limits as well; mild extra roll-off is realistic.
    return church.phone_microphone(y, rate, rng) if rng.random() < 0.7 else y


def through_church(x, rate, rng, rirs=None, noises=None, small_chance=0.0):
    """The whole path, in order, at the clip's own peak level. With `small_chance` the speaker is a
    small one (phone, Bluetooth box, portable PA) instead of a PA box, pushed harder."""
    x = np.asarray(x, dtype=np.float64)
    level = max(float(np.max(np.abs(x))), 1e-9)
    if rng.random() < small_chance:
        y = small_speaker(x, rate, rng)
        y = pa_limiter(y, rng, drive_db=float(rng.uniform(0.0, 12.0)))
    else:
        y = pa_speaker(x, rate, rng)
        y = pa_limiter(y, rng)
    y = room(y, rate, rng, rirs)
    y = congregation(y, rate, rng, noises=noises)
    y = phone_mic(y, rate, rng)
    # The same peak level the clean clips use, so level is not a clue.
    return y / max(float(np.max(np.abs(y))), 1e-9) * level
