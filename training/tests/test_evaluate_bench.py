import importlib.util
import os
import unittest

import numpy as np

HERE = os.path.dirname(__file__)
spec = importlib.util.spec_from_file_location("evaluate_bench", os.path.join(HERE, "..", "scripts", "evaluate_bench.py"))
ev = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ev)


def hops(n, playing):
    """Truth for n hops; playing maps node id to the hops it plays in."""
    true = np.zeros((n, len(ev.IDS)), dtype=bool)
    for node, where in playing.items():
        true[where, ev.COL[node]] = True
    return true


class KnownMaskTests(unittest.TestCase):
    def test_everything_is_known_by_default(self):
        true = hops(4, {"kit": [0, 1]})
        self.assertTrue(ev.known_mask(true, np.zeros(4, int)).all())

    def test_playback_hides_every_other_node_but_not_itself_or_its_family(self):
        true = hops(3, {"playback": [1], "other": [1]})
        known = ev.known_mask(true, np.zeros(3, int), playback_unknown=True)
        self.assertFalse(known[1, ev.COL["voices"]])
        self.assertFalse(known[1, ev.COL["kit"]])
        self.assertTrue(known[1, ev.COL["playback"]])
        self.assertTrue(known[1, ev.COL["other"]])
        self.assertTrue(known[0].all() and known[2].all())

    def test_the_tail_after_a_stop_counts_neither_way_but_only_inside_one_piece(self):
        true = hops(6, {"organ": [0, 1, 4]})
        piece = np.array([0, 0, 0, 0, 0, 1])
        known = ev.known_mask(true, piece, tail=1)[:, ev.COL["organ"]]
        self.assertEqual(known.tolist(), [True, True, False, True, True, False][:5] + [True])

    def test_score_leaves_unknown_hops_out(self):
        true = hops(4, {"kit": [0, 1]})
        pred = hops(4, {"kit": [0, 1, 2]})
        levels = np.where(true, 0.0, -99.0)
        known = np.ones_like(true)
        self.assertAlmostEqual(ev.score(pred, true, levels)["kit"]["precision"], 2 / 3)
        known[2, ev.COL["kit"]] = False
        self.assertEqual(ev.score(pred, true, levels, known)["kit"]["precision"], 1.0)


if __name__ == "__main__":
    unittest.main()
