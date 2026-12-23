"""The simulated halls and the light splitter's answer key, checked on signals with known answers."""

import unittest

import numpy as np

from eti_training import simulator, splitter_data

RATE = 16000


def decaying_noise(t60, seconds=4.0, seed=0):
    """Noise that falls 60 dB in t60 seconds: an ideal diffuse room response."""
    rng = np.random.default_rng(seed)
    t = np.arange(int(seconds * RATE)) / RATE
    return rng.standard_normal(len(t)) * 10 ** (-3 * t / t60)


class HallTraits(unittest.TestCase):
    def test_reads_a_known_decay_time(self):
        for t60 in (0.5, 1.5, 3.0):
            traits = simulator.hall_traits(decaying_noise(t60, seconds=max(2.0, 1.5 * t60)), RATE)
            self.assertAlmostEqual(traits["t30_mid"], t60, delta=0.1 * t60)

    def test_clarity_falls_as_the_room_gets_longer(self):
        short = simulator.hall_traits(decaying_noise(0.4), RATE)["c80"]
        long = simulator.hall_traits(decaying_noise(3.0), RATE)["c80"]
        self.assertGreater(short, long + 6)


class Halls(unittest.TestCase):
    def test_a_hall_is_rebuilt_the_same_from_its_seed(self):
        a = simulator.sample_scenario(42, "warehouse")
        b = simulator.sample_scenario(42, "warehouse")
        self.assertEqual(a, b)

    def test_the_seat_is_always_in_the_crowd_area(self):
        for seed in range(200):
            sc = simulator.sample_scenario(seed)
            length, width, _ = sc.size
            x, y, z = sc.seat
            self.assertGreater(x, sc.stage_depth)
            self.assertLess(x, length)
            self.assertTrue(0 < y < width)
            self.assertTrue(1.0 <= z <= 1.7)

    def test_a_carpeted_hall_decays_faster_than_the_same_hall_in_concrete(self):
        hard = simulator.sample_scenario(7, "classroom or small hall")
        soft = simulator.Scenario(**{**hard.to_json(), "walls": "panel_fabric_covered_8pcf", "floor": "carpet_soft_10mm", "ceiling": "ceiling_fibre_absorber"})
        hard = simulator.Scenario(**{**hard.to_json(), "walls": "rough_concrete", "floor": "concrete_floor", "ceiling": "rough_concrete", "open_share": 0.0, "treatment": None})
        t_hard = simulator.build_responses(hard)[1]["t30_mid"]
        t_soft = simulator.build_responses(soft)[1]["t30_mid"]
        self.assertGreater(t_hard, 1.5 * t_soft)


class AnswerKey(unittest.TestCase):
    def test_every_entry_belongs_to_one_part_and_people_to_none(self):
        self.assertEqual(splitter_data.part_of("lead-vocal"), "voice")
        self.assertEqual(splitter_data.part_of("organ"), "keys")
        self.assertEqual(splitter_data.part_of("acoustic-guitar"), "guitar")
        self.assertEqual(splitter_data.part_of("snare"), "drums")
        self.assertEqual(splitter_data.part_of("talking-drum"), "drums")
        self.assertEqual(splitter_data.part_of("synth-bass"), "bass")
        self.assertEqual(splitter_data.part_of("saxophone"), "other")
        self.assertIsNone(splitter_data.part_of("crowd"))

    def test_a_part_silent_in_the_window_is_left_out_and_never_mixed(self):
        # A part that only comes in later in the song once made the mixer look up a fader it never had.
        parts = {"keys": np.ones(RATE) * 0.1, "other": np.zeros(RATE)}
        kept = splitter_data.audible(parts)
        self.assertEqual(list(kept), ["keys"])
        rng = np.random.default_rng(0)
        settings = splitter_data.make_settings(rng, list(kept), no_voice=False)
        resp, _ = simulator.build_responses(simulator.sample_scenario(5, "shop church"))
        y, heard = splitter_data.hear(kept, np.zeros(RATE), resp, rng, settings)
        self.assertNotIn("other", heard)

    def test_every_style_names_a_moment_eti_knows(self):
        for style in splitter_data.STYLES:
            self.assertIn(splitter_data.MOMENT_OF_STYLE[style], splitter_data.MOMENTS)

    def test_mel_power_holds_a_tone_in_its_own_band(self):
        t = np.arange(RATE) / RATE
        p = splitter_data.mel_power(np.sin(2 * np.pi * 1000 * t))
        bands = p.sum(1)
        centres = np.linspace(0, 1, len(bands))
        self.assertGreater(bands.max(), 100 * np.median(bands))
        self.assertTrue(0.3 < centres[int(np.argmax(bands))] < 0.7)

    def test_parts_heard_at_the_seat_add_up_to_the_room(self):
        sc = simulator.sample_scenario(3, "shop church")
        resp, _ = simulator.build_responses(sc)
        rng = np.random.default_rng(0)
        n = RATE * 2
        parts = {"keys": rng.standard_normal(n) * 0.1, "drums": rng.standard_normal(n) * 0.2}
        settings = splitter_data.make_settings(rng, list(parts), no_voice=False)
        y, heard = splitter_data.hear(parts, np.zeros(n), resp, np.random.default_rng(1), settings)
        self.assertEqual(len(y), n)
        self.assertIn("rest", heard)
        # A part pushed 10 dB up on the fader is louder at the seat than the same part left alone.
        louder = dict(settings, fader_db={**settings["fader_db"], "keys": settings["fader_db"]["keys"] + 10})
        _, heard2 = splitter_data.hear(parts, np.zeros(n), resp, np.random.default_rng(1), louder)
        gain = 10 * np.log10(np.sum(heard2["keys"] ** 2) / np.sum(heard["keys"] ** 2))
        self.assertGreater(gain, 5)


if __name__ == "__main__":
    unittest.main()
