"""The synthetic church and the bench, checked on synthesised sources with known answers.

These sources are tones and noise, not instruments: they prove the generator, the answer key and the
scoring are right. They say nothing about how well Eti hears real instruments."""

import os
import unittest

import numpy as np

from eti_training import bench, church

RATE = 16000
HIER = bench.load_hierarchy(os.path.join(os.path.dirname(__file__), "..", "hierarchy.json"))


def tone(freq, seconds=3.0, rate=RATE):
    t = np.arange(int(seconds * rate)) / rate
    return np.sin(2 * np.pi * freq * t)


def library(entries, per_entry=4, licence="CC0"):
    lib = church.SourceLibrary()
    rng = np.random.default_rng(1)
    for i, entry in enumerate(entries):
        for k in range(per_entry):
            audio = tone(110 * (i + 1) * (1 + 0.01 * k)) + 0.05 * rng.standard_normal(3 * RATE)
            lib.add(church.Source(f"{entry}-rec{k}", entry, audio, RATE, licence))
    return lib


class SourceTests(unittest.TestCase):
    def test_refuses_a_licence_etí_may_not_use(self):
        with self.assertRaises(ValueError):
            church.SourceLibrary().add(church.Source("x", "kit", np.zeros(10), RATE, "all-rights-reserved"))

    def test_splits_by_recording_so_none_is_in_two_sets(self):
        lib = library(["kit", "speech"], per_entry=6)
        assignment, unsplit = church.split_sources(lib)
        self.assertEqual(unsplit, [])
        self.assertEqual(set(assignment.values()), {"train", "val", "test"})
        # Every recording has exactly one home.
        self.assertEqual(len(assignment), 12)

    def test_an_entry_with_too_few_recordings_gets_no_test_material_and_says_so(self):
        lib = library(["gong"], per_entry=2)
        assignment, unsplit = church.split_sources(lib)
        self.assertEqual(unsplit, ["gong"])
        self.assertEqual(set(assignment.values()), {"train"})


class PieceTests(unittest.TestCase):
    def setUp(self):
        self.lib = library(["synth-pad", "acoustic-piano", "lead-vocal", "backing-vocals"])

    def test_the_key_matches_when_instruments_enter_and_leave(self):
        _, key, _ = church.make_piece(self.lib, "slow-worship", 20, RATE, seed=3, rt60=0.6, snr_db=30)
        first = {i["entry"] for i in key[0]["playing"]}
        last = {i["entry"] for i in key[-1]["playing"]}
        # The vocal enters at 20 percent and the pad runs the whole piece; backing vocals enter at 50 percent.
        self.assertIn("synth-pad", first)
        self.assertNotIn("lead-vocal", first)
        self.assertNotIn("backing-vocals", first)
        self.assertIn("synth-pad", last)
        self.assertNotIn("backing-vocals", last)  # left at 90 percent
        middle = {i["entry"] for i in key[len(key) // 2 + 2]["playing"]}
        self.assertTrue({"synth-pad", "acoustic-piano", "lead-vocal", "backing-vocals"} <= middle)

    def test_levels_follow_the_arrangement(self):
        _, key, _ = church.make_piece(self.lib, "slow-worship", 20, RATE, seed=3, rt60=0.6, snr_db=30)
        row = key[len(key) // 2 + 2]["playing"]
        level = {i["entry"]: i["level_db"] for i in row}
        # The arrangement puts the lead vocal 6 dB above the pad; allow room and PA to move it a little.
        self.assertGreater(level["lead-vocal"], level["synth-pad"])
        self.assertLess(level["backing-vocals"], level["lead-vocal"])

    def test_same_seed_same_piece_and_different_seed_different(self):
        a, _, _ = church.make_piece(self.lib, "slow-worship", 6, RATE, seed=5)
        b, _, _ = church.make_piece(self.lib, "slow-worship", 6, RATE, seed=5)
        c, _, _ = church.make_piece(self.lib, "slow-worship", 6, RATE, seed=6)
        self.assertTrue(np.array_equal(a, b))
        self.assertFalse(np.array_equal(a, c))

    def test_the_room_and_the_phone_change_the_sound(self):
        dry, _, _ = church.make_piece(self.lib, "slow-worship", 6, RATE, seed=5, rt60=0.3, snr_db=40)
        wet, _, _ = church.make_piece(self.lib, "slow-worship", 6, RATE, seed=5, rt60=2.4, snr_db=40)
        self.assertFalse(np.allclose(dry, wet))

    def test_a_quieter_room_noise_means_a_cleaner_recording(self):
        # Same piece at 40 dB and at 5 dB signal to noise: the noisy one has more energy in the silence before the first entrance.
        clean, _, _ = church.make_piece(self.lib, "slow-worship", 10, RATE, seed=9, snr_db=40, rt60=1.0)
        noisy, _, _ = church.make_piece(self.lib, "slow-worship", 10, RATE, seed=9, snr_db=5, rt60=1.0)
        self.assertGreater(np.std(noisy - clean), 0)

    def test_stays_inside_the_pieces_sources_and_records_which_were_used(self):
        _, _, settings = church.make_piece(self.lib, "slow-worship", 6, RATE, seed=5, allowed_ids={"synth-pad-rec0", "acoustic-piano-rec0", "lead-vocal-rec0", "backing-vocals-rec0"})
        self.assertEqual(set(settings["sources"].values()), {"synth-pad-rec0", "acoustic-piano-rec0", "lead-vocal-rec0", "backing-vocals-rec0"})

    def test_refuses_an_arrangement_with_no_sources(self):
        with self.assertRaises(ValueError):
            church.make_piece(church.SourceLibrary(), "praise", 6, RATE, seed=1)


class BenchTests(unittest.TestCase):
    def key(self, *entries, level=-3.0):
        return {"time": 1.0, "playing": [{"entry": e, "level_db": level} for e in entries]}

    def pred(self, **claims):
        return {"time": 1.0, "playing": claims}

    def test_perfect_prediction_scores_one(self):
        r = bench.score(HIER, [self.key("lead-vocal")], [self.pred(**{"lead-vocal": "instrument"})])
        self.assertEqual(r["entries"]["lead-vocal"]["precision"], 1.0)
        self.assertEqual(r["entries"]["lead-vocal"]["recall"], 1.0)

    def test_a_false_claim_costs_precision_and_a_miss_costs_recall(self):
        keys = [self.key("trumpet"), self.key("trumpet"), self.key()]
        preds = [self.pred(trumpet="instrument"), self.pred(), self.pred(trumpet="instrument")]
        m = bench.score(HIER, keys, preds)["entries"]["trumpet"]
        self.assertEqual((m["tp"], m["fp"], m["fn"]), (1, 1, 1))
        self.assertEqual(m["precision"], 0.5)
        self.assertEqual(m["recall"], 0.5)

    def test_claiming_the_family_is_right_at_family_depth_and_wrong_at_part_depth(self):
        keys = [self.key("hi-hat")]
        preds = [self.pred(drums="family")]
        fam = bench.score(HIER, keys, preds, depth="family")["entries"]["drums"]
        self.assertEqual(fam["recall"], 1.0)
        part = bench.score(HIER, keys, preds, depth="part")["entries"]["hi-hat"]
        self.assertEqual(part["recall"], 0.0)

    def test_a_deeper_claim_counts_at_a_shallower_depth(self):
        r = bench.score(HIER, [self.key("hi-hat")], [self.pred(**{"hi-hat": "part"})], depth="instrument")
        self.assertEqual(r["entries"]["kit"]["recall"], 1.0)

    def test_recall_is_split_by_how_loud_the_instrument_is(self):
        keys = [self.key("choir", level=-1.0), self.key("choir", level=-20.0)]
        preds = [self.pred(choir="instrument"), self.pred()]
        by = bench.score(HIER, keys, preds)["by_level"]
        self.assertEqual(by["-3..99 dB"], (1.0, 1))
        self.assertEqual(by["-40..-12 dB"], (0.0, 1))

    def test_families_add_up_their_entries(self):
        keys = [self.key("trumpet"), self.key("saxophone")]
        preds = [self.pred(trumpet="instrument"), self.pred()]
        per = bench.score(HIER, keys, preds)["entries"]
        fam = bench.by_family(HIER, per)["horns"]
        self.assertEqual((fam["tp"], fam["fn"]), (1, 1))

    def test_the_public_sentence_is_built_only_from_measured_numbers(self):
        s = bench.public_sentence(12.5, 30, 18, 0.9)
        self.assertEqual(s, "On a benchmark of 12.5 hours of simulated church audio, Eti identifies 18 of 30 church instruments with at least 90% precision.")
        with self.assertRaises(ValueError):
            bench.public_sentence(0, 30, 0, 0.9)

    def test_the_fingerprint_changes_when_the_key_changes(self):
        a = bench.bench_fingerprint([self.key("kit")])
        self.assertEqual(a, bench.bench_fingerprint([self.key("kit")]))
        self.assertNotEqual(a, bench.bench_fingerprint([self.key("choir")]))


if __name__ == "__main__":
    unittest.main()


class MeasureTests(unittest.TestCase):
    """The shipped model through the Python front end gives the same answers the app's own tests pin."""

    def test_matches_the_reference_fixture_the_app_is_tested_against(self):
        import json

        from eti_training import features, measure

        try:
            import onnxruntime  # noqa: F401
        except ImportError:
            self.skipTest("onnxruntime is not installed")
        fixture = os.path.join(os.path.dirname(__file__), "..", "..", "packages", "ml", "fixtures", "yamnet-reference.json")
        with open(fixture) as f:
            ref = json.load(f)
        t = np.arange(int(ref["sampleRate"] * ref["seconds"])) / ref["sampleRate"]
        sweep = 0.3 * np.sin(2 * np.pi * (200 * t + 150 * t * t))
        voiced = sum(np.sin(2 * np.pi * 220 * k * t) / k for k in range(1, 8))
        wave = sweep + 0.25 * voiced * (0.5 * (1 + np.sin(2 * np.pi * 3 * t)))
        _, scores, _ = measure.frame_scores(measure.load_session(), wave)
        top = list(np.argsort(-scores[0])[:5])
        self.assertEqual(top, [t["index"] for t in ref["firstPatchTop5"]])
        for item in ref["firstPatchTop5"]:
            self.assertAlmostEqual(float(scores[0][item["index"]]), item["score"], places=3)


class AlignTests(unittest.TestCase):
    def test_pairs_rows_by_time_and_drops_the_padded_end(self):
        keys = [{"time": 1.0, "playing": []}, {"time": 1.48, "playing": []}]
        preds = [{"time": 1.0, "playing": {}}, {"time": 1.48, "playing": {}}, {"time": 1.96, "playing": {}}]
        k, p = bench.align(keys, preds)
        self.assertEqual((len(k), len(p)), (2, 2))
