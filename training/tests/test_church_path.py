"""The church path, checked stage by stage on signals whose answer is known."""

import unittest

import numpy as np

from eti_training import augment, church_path

RATE = 16000


def tone(freq, seconds=2.0, amp=0.5):
    t = np.arange(int(seconds * RATE)) / RATE
    return amp * np.sin(2 * np.pi * freq * t)


def level_db(x, freq):
    """Level of one frequency in x, dB, from the middle of the signal so edges do not count."""
    mid = x[len(x) // 4 : 3 * len(x) // 4]
    t = np.arange(len(mid)) / RATE
    c = np.abs(np.dot(mid, np.exp(-2j * np.pi * freq * t))) * 2 / len(mid)
    return 20 * np.log10(max(c, 1e-12))


class PaSpeakerTest(unittest.TestCase):
    def test_cuts_below_the_box_and_passes_the_middle(self):
        for seed in range(10):
            rng = np.random.default_rng(seed)
            low = church_path.pa_speaker(tone(20.0), RATE, np.random.default_rng(seed))
            mid = church_path.pa_speaker(tone(1000.0), RATE, rng)
            # The box starts at 45 Hz at the lowest, so 20 Hz loses at least 12 dB.
            self.assertLess(level_db(low, 20.0) - level_db(tone(20.0), 20.0), -12.0)
            # Peaks and dips of up to 6 dB each, a few of them, and a tilt: the middle stays within 15 dB.
            self.assertLess(abs(level_db(mid, 1000.0) - level_db(tone(1000.0), 1000.0)), 15.0)

    def test_same_seed_same_speaker(self):
        x = np.random.default_rng(0).standard_normal(RATE)
        a = church_path.pa_speaker(x, RATE, np.random.default_rng(5))
        b = church_path.pa_speaker(x, RATE, np.random.default_rng(5))
        np.testing.assert_allclose(a, b)


class LimiterTest(unittest.TestCase):
    def test_keeps_the_peak_and_squeezes_more_with_more_drive(self):
        # A loud transient over a quiet tone: a limiter brings the tone up against the peak.
        x = tone(200.0, amp=0.1)
        x[RATE // 2 : RATE // 2 + 50] += 0.9
        crest = []
        for drive in (-6.0, 3.0, 9.0):
            y = church_path.pa_limiter(x, np.random.default_rng(0), drive_db=drive)
            self.assertAlmostEqual(float(np.max(np.abs(y))), float(np.max(np.abs(x))), places=6)
            crest.append(float(np.max(np.abs(y)) / augment.rms(y)))
        self.assertGreater(crest[0], crest[1])
        self.assertGreater(crest[1], crest[2])


class RoomTest(unittest.TestCase):
    def test_uses_a_measured_response_from_the_bank(self):
        ir = np.zeros(400)
        ir[100] = 1.0
        x = np.zeros(1000)
        x[10] = 1.0
        y = church_path.room(x, RATE, np.random.default_rng(0), bank=[ir])
        self.assertEqual(int(np.argmax(np.abs(y))), 110)

    def test_without_a_bank_the_sound_rings_on(self):
        x = np.zeros(RATE * 2)
        x[100] = 1.0
        y = church_path.room(x, RATE, np.random.default_rng(1))
        # Energy well after the click: the room's tail.
        self.assertGreater(augment.rms(y[RATE // 2 : RATE]), 1e-5)


class CongregationTest(unittest.TestCase):
    def test_adds_the_bed_at_the_asked_ratio(self):
        x = tone(1000.0)
        for snr in (6.0, 18.0, 30.0):
            y = church_path.congregation(x, RATE, np.random.default_rng(2), snr_db=snr, hum_chance=0.0, clap_chance=0.0)
            measured = 20 * np.log10(augment.rms(x) / augment.rms(y - x))
            self.assertAlmostEqual(measured, snr, delta=0.1)

    def test_a_generator_puts_its_hum_on_50_hz_and_its_harmonics(self):
        x = tone(3000.0, amp=0.01)
        y = church_path.congregation(x, RATE, np.random.default_rng(3), snr_db=0.0, hum_chance=1.0, clap_chance=0.0)
        bed = y - x
        self.assertGreater(level_db(bed, 50.0), level_db(bed, 75.0) + 10.0)
        self.assertGreater(level_db(bed, 100.0), level_db(bed, 75.0) + 10.0)

    def test_a_recorded_bed_is_used_when_given(self):
        x = tone(1000.0)
        hum = tone(440.0, seconds=0.5)
        y = church_path.congregation(x, RATE, np.random.default_rng(4), snr_db=10.0, noises=[hum], hum_chance=0.0, clap_chance=0.0)
        self.assertGreater(level_db(y - x, 440.0), level_db(y - x, 700.0) + 20.0)


class PhoneMicTest(unittest.TestCase):
    def test_loses_the_lowest_octave(self):
        for seed in range(5):
            y = church_path.phone_mic(tone(30.0), RATE, np.random.default_rng(seed))
            z = church_path.phone_mic(tone(1000.0), RATE, np.random.default_rng(seed))
            # The automatic gain can lift both, so compare 30 Hz against 1 kHz through the same phone.
            self.assertLess(level_db(y, 30.0) - level_db(z, 1000.0), -12.0)


class WholePathTest(unittest.TestCase):
    def test_same_seed_same_clip_and_the_peak_is_kept(self):
        x = np.random.default_rng(9).standard_normal(RATE * 2) * 0.2
        a = church_path.through_church(x, RATE, np.random.default_rng(1))
        b = church_path.through_church(x, RATE, np.random.default_rng(1))
        np.testing.assert_allclose(a, b)
        self.assertAlmostEqual(float(np.max(np.abs(a))), float(np.max(np.abs(x))), places=6)
        self.assertEqual(len(a), len(x))

    def test_different_seeds_give_different_churches(self):
        x = np.random.default_rng(9).standard_normal(RATE * 2) * 0.2
        a = church_path.through_church(x, RATE, np.random.default_rng(1))
        b = church_path.through_church(x, RATE, np.random.default_rng(2))
        self.assertGreater(float(np.max(np.abs(a - b))), 0.01)




class SmallSpeakerTest(unittest.TestCase):
    def test_loses_the_low_end_and_keeps_the_middle(self):
        rate = 16000
        t = np.arange(rate) / rate
        rng = np.random.default_rng(3)
        low = church_path.small_speaker(np.sin(2 * np.pi * 80 * t), rate, rng)
        rng = np.random.default_rng(3)
        mid = church_path.small_speaker(np.sin(2 * np.pi * 1500 * t), rate, rng)
        # 80 Hz is more than an octave under the lowest cutoff drawn (180 Hz), about 28 dB down on the
        # 24 dB per octave slope; a resonance can lift it some, so the bound is 25 dB for this seed.
        self.assertLess(np.std(low[2000:-2000]) / np.std(np.sin(2 * np.pi * 80 * t)), 0.056)
        self.assertGreater(np.std(mid[2000:-2000]), 0.1)

    def test_the_path_uses_it_only_when_asked(self):
        rate = 16000
        x = np.random.default_rng(0).standard_normal(rate)
        a = church_path.through_church(x, rate, np.random.default_rng(5))
        b = church_path.through_church(x, rate, np.random.default_rng(5), small_chance=0.0)
        np.testing.assert_allclose(a, b)
        c = church_path.through_church(x, rate, np.random.default_rng(5), small_chance=1.0)
        self.assertFalse(np.allclose(a, c))


if __name__ == "__main__":
    unittest.main()
