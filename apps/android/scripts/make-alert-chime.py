"""Writes Etí's alert chime, res/raw/eti_alert.wav. Own work, released as CC0 (docs/data-sources.md).

Two soft notes, rising a fourth, with a short wooden attack and a quick fade: noticeable across a
room without the sting of a phone ringtone. Peak is kept at -14 dBFS so the phone's own alert volume,
not the file, decides how loud it is. Standard library only, so it runs anywhere and is reproducible.
"""

import math
import struct
import sys
import wave

RATE = 44100
PEAK_DB = -14.0


def note(freq: float, start: float, length: float, out: list) -> None:
    for i in range(int(length * RATE)):
        t = i / RATE
        # A slow body decay and a fast bright partial at about four times the pitch (marimba-like),
        # with a 6 ms rise so the start does not click.
        body = math.sin(2 * math.pi * freq * t) * math.exp(-t * 4.5)
        bright = 0.25 * math.sin(2 * math.pi * freq * 3.93 * t) * math.exp(-t * 28.0)
        rise = min(1.0, t / 0.006)
        j = int(start * RATE) + i
        out[j] += rise * (body + bright)


def main(path: str) -> None:
    length = 1.25
    samples = [0.0] * int(length * RATE)
    note(784.0, 0.0, 0.85, samples)  # G5
    note(1046.5, 0.16, 1.05, samples)  # C6
    # Fade the last 120 ms to exact silence.
    fade = int(0.12 * RATE)
    for k in range(fade):
        samples[-fade + k] *= 1 - k / fade
    peak = max(abs(s) for s in samples)
    gain = 10 ** (PEAK_DB / 20) / peak
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(b"".join(struct.pack("<h", round(s * gain * 32767)) for s in samples))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "eti_alert.wav")
