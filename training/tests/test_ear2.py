import os
import sys
import unittest

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
import ear2  # noqa: E402


class AudiosetLabels(unittest.TestCase):
    def test_a_named_instrument_is_known_and_the_rest_are_not(self):
        y, known = ear2.audioset_labels(["Music", "Clarinet"])
        self.assertEqual(y[ear2.CLASSES.index("clarinet")], 1)
        self.assertEqual(y[ear2.CLASSES.index("winds")], 1)
        self.assertEqual(known[ear2.CLASSES.index("piano")], 0)

    def test_speech_alone_means_no_instrument_plays(self):
        y, known = ear2.audioset_labels(["Speech"])
        self.assertEqual(y.sum(), 0)
        self.assertEqual(known.sum(), len(ear2.CLASSES))

    def test_a_clip_that_says_only_music_is_left_out(self):
        self.assertIsNone(ear2.audioset_labels(["Music", "Speech"]))


class DrumPhrase(unittest.TestCase):
    def test_a_phrase_is_ten_seconds_of_separate_strokes(self):
        stroke = (np.sin(np.arange(3200) * 0.05) * np.exp(-np.arange(3200) / 600)).astype(np.float32)
        x = ear2.drum_phrase({"Do": [stroke]}, np.random.default_rng(1))
        self.assertEqual(len(x), ear2.CLIP)
        self.assertGreater(np.abs(x).max(), 0.4)
        # Gaps between strokes: much of the clip is quiet.
        self.assertGreater(np.mean(np.abs(x) < 0.01), 0.2)


if __name__ == "__main__":
    unittest.main()
