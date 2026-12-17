import unittest

import numpy as np

from eti_training import render, samples
from eti_training.render import Note, Song, Track

RATE = 16000


def tone_bank(entry, library="lib-a", base=60):
    bank = samples.Bank(f"{library}/{entry}", library, entry, "CC0", "pitched")
    for note in range(base - 24, base + 25, 6):
        t = np.arange(int(0.6 * RATE)) / RATE
        f = 440 * 2 ** ((note - 69) / 12)
        bank.samples.append(samples.Sample((0.3 * np.sin(2 * np.pi * f * t) * np.exp(-t)).astype(np.float32), float(note), 0.7, entry, f"n{note}"))
    return bank


def hit_bank(entry, parts, library="kit-a"):
    bank = samples.Bank(f"{library}/{entry}", library, entry, "CC0", "hits")
    rng = np.random.default_rng(1)
    for p in parts:
        x = (rng.standard_normal(int(0.2 * RATE)) * np.exp(-np.arange(int(0.2 * RATE)) / 800)).astype(np.float32)
        bank.samples.append(samples.Sample(x, None, 0.7, p, p))
    return bank


class NotesFromNames(unittest.TestCase):
    def test_note_names(self):
        self.assertEqual(samples.note_from_name("Sum_SHTrumpet_harmonM-sus_A#2_v1_rr1.wav"), 46)
        self.assertEqual(samples.note_from_name("piano_C4_mf.flac"), 60)
        self.assertEqual(samples.note_from_name("Db3.wav"), 49)
        self.assertIsNone(samples.note_from_name("Bach_chorale.wav"))

    def test_pitch_estimate_of_a_sine(self):
        t = np.arange(RATE) / RATE
        est = samples.estimate_pitch(np.sin(2 * np.pi * 220 * t), RATE)
        self.assertAlmostEqual(est, 57.0, delta=0.2)


class Rendering(unittest.TestCase):
    def test_pitch_follows_the_note(self):
        bank = tone_bank("organ")
        out = render.Player(bank, np.random.default_rng(0), RATE).render([Note(0.0, 0.5, 64.0, 0.8)], RATE)
        spec = np.abs(np.fft.rfft(out[: RATE // 2] * np.hanning(RATE // 2)))
        peak = np.argmax(spec) * 2.0  # bin width 2 Hz
        self.assertAlmostEqual(peak, 440 * 2 ** ((64 - 69) / 12), delta=4)

    def test_key_names_only_what_plays_and_drum_parts(self):
        song = Song("praise", 120.0, 60, 8, [0, 4, 5, 3], [("verse", 0, 8, 0.6)])
        song.tracks.append(Track("organ", "keys", [Note(0.0, 4.0, 60, 0.7)], level_db=0))
        song.tracks.append(Track("kit", "kit", [Note(6.0 + k * 0.25, 0.25, 0, 0.8, "kick" if k % 2 == 0 else "hi-hat") for k in range(16)], level_db=0))
        banks = {"organ": [tone_bank("organ")], "kit": [hit_bank("kit", ["kick", "hi-hat"])]}
        piece = render.play(song, lambda e: banks.get(e, []), np.random.default_rng(3), rate=RATE, rt60=0.5, snr_db=40)
        early = [r for r in piece.key if r["time"] <= 3.5]
        late = [r for r in piece.key if 7.5 <= r["time"] <= 9.5]
        self.assertTrue(all({p["entry"] for p in r["playing"]} == {"organ"} for r in early))
        self.assertTrue(all({"kick", "hi-hat"} <= {p["entry"] for p in r["playing"]} for r in late))
        self.assertTrue(all("organ" not in {p["entry"] for p in r["playing"]} for r in piece.key if r["time"] >= 13))

    def test_every_style_composes(self):
        for style in render.STYLES:
            song = render.compose(style, np.random.default_rng(7), seconds=30)
            self.assertGreater(len(song.tracks), 0, style)
            self.assertGreater(song.seconds, 20, style)


if __name__ == "__main__":
    unittest.main()
