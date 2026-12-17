"""The music head's labels and clip rule, on made-up rows with known answers."""

import os
import sys
import unittest

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
import music_head as mh  # noqa: E402


def row(on=(), off=()):
    true = np.zeros(20, np.float32)
    mask = np.zeros(20, np.int8)
    for c in on:
        true[mh.OPENMIC_CLASSES.index(c)] = 1
        mask[mh.OPENMIC_CLASSES.index(c)] = 1
    for c in off:
        mask[mh.OPENMIC_CLASSES.index(c)] = 1
    return true, mask


class Labels(unittest.TestCase):
    def test_a_direct_class_is_known_only_when_asked(self):
        y, known = mh.clip_labels(*row(on=["voice"], off=["guitar"]))
        self.assertEqual(y[mh.OUTPUTS.index("voices")], 1)
        self.assertEqual(known[mh.OUTPUTS.index("guitars")], 1)
        self.assertEqual(y[mh.OUTPUTS.index("guitars")], 0)
        self.assertEqual(known[mh.OUTPUTS.index("bass")], 0)

    def test_a_family_is_on_with_any_member_and_off_only_when_every_member_was_asked(self):
        y, known = mh.clip_labels(*row(on=["organ"]))
        self.assertEqual((y[mh.OUTPUTS.index("keys")], known[mh.OUTPUTS.index("keys")]), (1, 1))
        y, known = mh.clip_labels(*row(off=["piano", "organ"]))
        self.assertEqual(known[mh.OUTPUTS.index("keys")], 0, "synthesizer was not asked, so keys is unknown")
        y, known = mh.clip_labels(*row(off=["piano", "organ", "synthesizer"]))
        self.assertEqual((y[mh.OUTPUTS.index("keys")], known[mh.OUTPUTS.index("keys")]), (0, 1))

    def test_classes_with_no_entry_train_but_are_never_nodes(self):
        y, known = mh.clip_labels(*row(on=["banjo"]))
        self.assertEqual(y[mh.OUTPUTS.index("openmic:banjo")], 1)
        self.assertNotIn("openmic:banjo", mh.NODES)


class ClipRule(unittest.TestCase):
    def test_a_clip_claims_when_a_third_of_its_hops_pass(self):
        # Six hops: two at 0.9 is exactly a third, so the clip value is 0.9; three hops in the second clip.
        hops = np.array([0.9, 0.9, 0.1, 0.1, 0.1, 0.1, 0.2, 0.8, 0.3])
        clip = np.array([0, 0, 0, 0, 0, 0, 1, 1, 1])
        np.testing.assert_allclose(mh.clip_level(hops, clip), [0.9, 0.8])


if __name__ == "__main__":
    unittest.main()
