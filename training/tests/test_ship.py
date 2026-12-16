import unittest

from eti_training.ship import MIN_TRUE_POSITIVES, PRECISION_FLOOR, measured_precision, ship


def results(rows: dict[str, dict[str, tuple[float | None, int]]]) -> dict:
    """rows: depth -> node -> (precision, true positives), as the fused table has them."""
    return {"tables": {depth: {"fused": {"entries": {n: {"precision": p, "tp": tp} for n, (p, tp) in nodes.items()}}} for depth, nodes in rows.items()}}


def calibration(entries: dict) -> dict:
    return {"bench": "b", "entries": entries, "head": {"ids": ["a"], "weights": [[0.123456, -0.987654]], "bias": [0.55555]}}


class ShipTest(unittest.TestCase):
    def test_finds_a_node_at_whichever_depth_it_sits(self) -> None:
        res = results({"family": {"drums": (0.9, 50)}, "part": {"kick": (0.5, 30)}})
        self.assertEqual(measured_precision(res["tables"], "kick"), (0.5, 30))
        self.assertEqual(measured_precision(res["tables"], "drums"), (0.9, 50))
        self.assertEqual(measured_precision(res["tables"], "nothing"), (None, 0))

    def test_claims_what_measured_well(self) -> None:
        out, report = ship(calibration({"drums": {"fusedAt": 0.4, "presentAt": 0.2}}), results({"family": {"drums": (0.9, 50)}}))
        self.assertEqual(out["entries"]["drums"]["fusedAt"], 0.4)
        self.assertIn("drums", report["claimed"])

    def test_holds_back_below_the_precision_floor_but_keeps_the_rules(self) -> None:
        out, report = ship(calibration({"kick": {"fusedAt": 0.4, "presentAt": 0.2}}), results({"part": {"kick": (PRECISION_FLOOR - 0.01, 99)}}))
        self.assertNotIn("fusedAt", out["entries"]["kick"])
        self.assertEqual(out["entries"]["kick"]["presentAt"], 0.2)
        self.assertIn("kick", report["heldBack"])

    def test_holds_back_what_was_seen_too_rarely(self) -> None:
        out, report = ship(calibration({"kick": {"fusedAt": 0.4}}), results({"part": {"kick": (1.0, MIN_TRUE_POSITIVES - 1)}}))
        self.assertNotIn("kick", out["entries"])
        self.assertIn("kick", report["heldBack"])

    def test_holds_back_an_entry_with_no_test_precision(self) -> None:
        _, report = ship(calibration({"kick": {"fusedAt": 0.4}}), results({"part": {"kick": (None, 0)}}))
        self.assertEqual(report["heldBack"]["kick"], "fused precision below the floor" if False else "no test precision")

    def test_rounds_the_weights_and_changes_nothing_else(self) -> None:
        out, _ = ship(calibration({}), results({}))
        self.assertEqual(out["head"]["weights"], [[0.123, -0.988]])
        self.assertEqual(out["head"]["bias"], [0.556])
        self.assertEqual(out["bench"], "b")


if __name__ == "__main__":
    unittest.main()
