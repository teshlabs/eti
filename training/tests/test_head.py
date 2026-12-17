import unittest

import numpy as np

from eti_training import head

HIER = {"drums": {"parent": None}, "kit": {"parent": "drums"}, "kick": {"parent": "kit"}, "voices": {"parent": None}}


class HeadTest(unittest.TestCase):
    def test_a_path_runs_from_the_entry_up_to_its_family(self) -> None:
        self.assertEqual(head.path_ids(HIER, "kick"), ["kick", "kit", "drums"])
        self.assertEqual(head.path_ids(HIER, "voices"), ["voices"])

    def test_a_node_is_on_when_it_lies_on_the_path_of_anything_playing(self) -> None:
        ids = ["drums", "kit", "kick", "voices"]
        keys = [{"playing": [{"entry": "kick"}]}, {"playing": []}, {"playing": [{"entry": "voices"}]}]
        y = head.label_matrix(HIER, keys, ids)
        self.assertEqual(y.tolist(), [[1, 1, 1, 0], [0, 0, 0, 0], [0, 0, 0, 1]])

    def test_it_learns_a_separable_signal_and_ignores_the_rest(self) -> None:
        rng = np.random.default_rng(1)
        x = rng.normal(size=(600, 8)).astype(np.float32)
        y = (x[:, [0]] > 0).astype(np.float32)
        w, b, _ = head.train(x[:400], y[:400], x[400:], y[400:], iterations=300)
        p = head.probabilities(x[400:], w, b)
        accuracy = float(((p > 0.5) == (y[400:] > 0.5)).mean())
        self.assertGreater(accuracy, 0.95)
        # The weight that matters is the one on the first number.
        self.assertGreater(abs(float(w[0, 0])), 5 * float(np.abs(w[1:, 0]).max()))

    def test_probabilities_stay_between_zero_and_one(self) -> None:
        p = head.probabilities(np.array([[1e4], [-1e4]], dtype=np.float32), np.ones((1, 1), dtype=np.float32), np.zeros(1, dtype=np.float32))
        self.assertTrue(((p >= 0) & (p <= 1)).all())


if __name__ == "__main__":
    unittest.main()
