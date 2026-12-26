import os
import sys
import unittest

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "scripts"))
import level_calls as lc  # noqa: E402


def vector(voice, drums, zone_share_drums=0.5):
    v = np.full(len(lc.PARTS) * (1 + len(lc.ZONES)), -40.0)
    v[0], v[lc.PARTS.index("drums")] = voice, drums
    for z in range(len(lc.ZONES)):
        v[len(lc.PARTS) + z] = 10 * np.log10(1 - zone_share_drums)
        v[len(lc.PARTS) + lc.PARTS.index("drums") * len(lc.ZONES) + z] = 10 * np.log10(zone_share_drums)
    return v


class LevelCalls(unittest.TestCase):
    def test_a_reading_that_runs_high_is_given_a_wider_line(self):
        # The reader hears drums 2 dB louder than they are, against the singer.
        gaps = np.linspace(0, 14, 200)
        true = np.array([vector(-g, 0) for g in gaps])
        pred = np.array([vector(-g - 2, 0) for g in gaps])
        line = lc.choose_over(pred, true)["drums"]
        made, right, _ = lc.over_calls(pred, true, "drums", line)
        self.assertGreaterEqual(right / made, lc.RIGHT)
        self.assertGreater(line, lc.OVER_DB)

    def test_no_line_when_the_reading_is_noise(self):
        rng = np.random.default_rng(0)
        true = np.array([vector(0, 0) for _ in range(300)])
        pred = np.array([vector(-rng.uniform(0, 19), 0) for _ in range(300)])
        self.assertNotIn("drums", lc.choose_over(pred, true))

    def test_the_part_carrying_a_zone_is_the_one_with_the_largest_share(self):
        true = np.array([vector(0, 0, 0.8)] * 40)
        self.assertEqual(lc.culprit_calls(true, true, "Warmth", 0.6), (40, 40))
        self.assertEqual(lc.culprit_calls(true, np.array([vector(0, 0, 0.1)] * 40), "Warmth", 0.6), (40, 0))


if __name__ == "__main__":
    unittest.main()
