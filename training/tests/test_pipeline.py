"""Tests on synthetic signals with known answers. Run from training/:  python -m unittest discover -s tests -t ."""

import json
import os
import re
import tempfile
import unittest

import numpy as np

from eti_training import augment, features, heads, labels, splits

FIXTURE = os.path.join(os.path.dirname(__file__), "..", "..", "packages", "ml", "fixtures", "yamnet-reference.json")


def reference_signal(rate, seconds):
    t = np.arange(int(rate * seconds)) / rate
    sweep = 0.3 * np.sin(2 * np.pi * (200 * t + 150 * t * t))
    voiced = sum(np.sin(2 * np.pi * 220 * k * t) / k for k in range(1, 8))
    gate = 0.5 * (1 + np.sin(2 * np.pi * 3 * t))
    return sweep + 0.25 * voiced * gate


def sine(freq, rate, seconds, amp=0.3):
    return amp * np.sin(2 * np.pi * freq * np.arange(int(rate * seconds)) / rate)


class FeatureTests(unittest.TestCase):
    def test_matches_the_reference_frames_the_app_is_also_tested_against(self):
        with open(FIXTURE) as f:
            ref = json.load(f)
        frames = features.log_mel_frames(reference_signal(ref["sampleRate"], ref["seconds"]))
        self.assertEqual(len(frames), ref["logMelFrameCount"])
        self.assertEqual(len(features.patches(frames)), ref["patchCount"])
        for index, expected in ref["logMelFrames"].items():
            self.assertLess(np.max(np.abs(frames[int(index)] - np.array(expected))), 0.01)

    def test_a_tone_lands_in_the_right_mel_band(self):
        frame = features.log_mel_frames(sine(1000, 16000, 1.2))[40]
        self.assertTrue(18 < int(np.argmax(frame)) < 28)

    def test_resampling_keeps_pitch(self):
        out = features.resample_to_16k(sine(1000, 48000, 1.0), 48000)
        self.assertEqual(len(out), 16000)
        peak = np.argmax(np.abs(np.fft.rfft(out))) 
        self.assertEqual(peak, 1000)


class AugmentTests(unittest.TestCase):
    def test_room_response_decays_at_the_asked_rate(self):
        rng = np.random.default_rng(1)
        rate = 16000
        ir = augment.synthetic_room_response(1.4, rate, rng, early_reflections=0)
        # Schroeder backward integration, then the time to fall from -5 to -25 dB, doubled-and-a-half to T60.
        energy = np.cumsum(ir[::-1] ** 2)[::-1]
        db = 10 * np.log10(energy / energy[0] + 1e-12)
        t5 = np.argmax(db < -5) / rate
        t25 = np.argmax(db < -25) / rate
        rt60 = 3 * (t25 - t5)
        self.assertAlmostEqual(rt60, 1.4, delta=0.35)

    def test_speaker_response_cuts_below_its_corner_and_keeps_the_middle(self):
        rate = 16000
        fir = augment.speaker_response("phone-speaker", rate)
        spectrum = np.abs(np.fft.rfft(fir, 8192))
        freqs = np.fft.rfftfreq(8192, 1 / rate)
        at = lambda hz: spectrum[np.argmin(np.abs(freqs - hz))]
        self.assertLess(at(100), 0.15 * at(1500))
        self.assertGreater(at(1500), 0.8)

    def test_augment_keeps_loudness_close_when_the_noise_is_low(self):
        rng = np.random.default_rng(2)
        clip = reference_signal(16000, 3)
        out, info = augment.augment_clip(clip, 16000, rng, snr_range=(40, 40))
        expected = augment.rms(clip) * 10 ** (info["gain_db"] / 20)
        self.assertAlmostEqual(augment.rms(out) / expected, 1.0, delta=0.1)
        self.assertEqual(len(out), len(clip))

    def test_same_seed_same_clip(self):
        clip = reference_signal(16000, 1)
        a, _ = augment.augment_clip(clip, 16000, np.random.default_rng(9))
        b, _ = augment.augment_clip(clip, 16000, np.random.default_rng(9))
        self.assertTrue(np.array_equal(a, b))

    def test_mix_puts_clips_at_the_asked_levels(self):
        loud = sine(300, 16000, 1, 0.5)
        soft = sine(900, 16000, 1, 0.5)
        mixed = augment.mix_clips([loud, soft], [0, -20])
        spectrum = np.abs(np.fft.rfft(mixed))
        self.assertAlmostEqual(20 * np.log10(spectrum[300] / spectrum[900]), 20, delta=0.5)


class SplitTests(unittest.TestCase):
    def test_no_church_is_in_two_sets(self):
        churches = [f"church-{i}" for i in range(10)]
        split = splits.split_by_church(churches, seed=3)
        splits.assert_no_leak(split)
        self.assertEqual(set().union(*split.values()), set(churches))
        self.assertTrue(all(len(v) >= 1 for v in split.values()))

    def test_clips_follow_their_church(self):
        clips = [{"church": f"c{i % 5}", "id": i} for i in range(50)]
        split = splits.split_by_church([c["church"] for c in clips])
        out = splits.assign(clips, split)
        for name, items in out.items():
            self.assertTrue(all(c["church"] in split[name] for c in items))
        self.assertEqual(sum(len(v) for v in out.values()), 50)

    def test_refuses_to_split_two_churches(self):
        with self.assertRaises(ValueError):
            splits.split_by_church(["a", "b", "a"])

    def test_leak_check_catches_a_leak(self):
        with self.assertRaises(AssertionError):
            splits.assert_no_leak({"train": {"a"}, "val": {"a"}, "test": {"b"}})


def clusters(n_classes, per_class, dim, rng, spread=1.0):
    centres = rng.standard_normal((n_classes, dim)) * 3
    x = np.concatenate([centres[c] + rng.standard_normal((per_class, dim)) * spread for c in range(n_classes)])
    y = np.repeat(np.arange(n_classes), per_class)
    return x, y


class HeadTests(unittest.TestCase):
    def test_label_sets_match_the_app(self):
        self.assertEqual(len(labels.MOMENTS), 7)
        self.assertEqual(len(labels.INSTRUMENTS), 13)
        # The app lists these in packages/ml/src/interim.ts; the order is the contract.
        here = os.path.dirname(__file__)
        with open(os.path.join(here, "..", "..", "packages", "ml", "src", "interim.ts")) as f:
            source = f.read()
        for const, expected in (("MOMENTS", labels.MOMENTS), ("INSTRUMENTS", labels.INSTRUMENTS)):
            body = re.search(const + r" = \[(.*?)\] as const", source, re.S).group(1)
            self.assertEqual(re.findall(r'"([^"]+)"', body), expected)

    def test_moment_head_learns_separable_clusters_and_exports_the_same_answers(self):
        rng = np.random.default_rng(0)
        x, y = clusters(9, 60, 1024, rng)
        order = rng.permutation(len(x))
        x, y = x[order], y[order]
        head = heads.Head(1024, 64, 9, "softmax", rng)
        heads.train(head, x[:400], y[:400], x_val=x[400:], y_val=y[400:], epochs=40)
        predicted = head.predict(x[400:]).argmax(axis=1)
        self.assertGreater(heads.accuracy(y[400:], predicted), 0.95)

        import onnxruntime as ort

        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "moment.onnx")
            heads.export_onnx(head, path, "moment")
            session = ort.InferenceSession(path)
            got = session.run(None, {"embeddings": x[400:].astype(np.float32)})[0]
        self.assertLess(np.max(np.abs(got - head.predict(x[400:]))), 1e-4)

    def test_instrument_head_finds_each_label(self):
        rng = np.random.default_rng(1)
        dim, n = 256, 600
        directions = rng.standard_normal((4, dim))
        y = (rng.random((n, 4)) < 0.4).astype(float)
        x = y @ directions * 1.5 + rng.standard_normal((n, dim))
        head = heads.Head(dim, 32, 4, "sigmoid", rng)
        heads.train(head, x[:450], y[:450], x_val=x[450:], y_val=y[450:], epochs=60)
        report = heads.presence_report(y[450:], head.predict(x[450:]))
        for label in report:
            self.assertGreater(label["recall"], 0.85)
            self.assertGreater(label["precision"], 0.85)

    def test_confusion_matrix_counts(self):
        m = heads.confusion_matrix([0, 0, 1, 2], [0, 1, 1, 2], 3)
        self.assertEqual(m.tolist(), [[1, 1, 0], [0, 1, 0], [0, 0, 1]])


if __name__ == "__main__":
    unittest.main()


class DatasetTests(unittest.TestCase):
    def table(self, text):
        d = tempfile.mkdtemp()
        path = os.path.join(d, "clips.csv")
        with open(path, "w") as f:
            f.write(text)
        return path

    def test_refuses_a_clip_without_consent(self):
        from eti_training import dataset

        path = self.table("path,church,moment,instruments,consent\na.wav,c1,speaking,speech,\n")
        with self.assertRaises(ValueError):
            dataset.read_table(path)

    def test_old_tables_with_sermon_and_announcements_read_as_speaking(self):
        from eti_training import dataset

        rows = dataset.read_table(
            self.table("path,church,moment,instruments,consent\na.wav,c1,sermon,speech,yes\nb.wav,c1,announcements,speech,yes\n")
        )
        self.assertEqual([r["moment"] for r in rows], ["speaking", "speaking"])

    def test_refuses_unknown_labels(self):
        from eti_training import dataset

        with self.assertRaises(ValueError):
            dataset.read_table(self.table("path,church,moment,instruments,consent\na.wav,c1,dancing,speech,yes\n"))
        with self.assertRaises(ValueError):
            dataset.read_table(self.table("path,church,moment,instruments,consent\na.wav,c1,speaking,kazoo,yes\n"))

    def test_builds_one_row_per_patch_with_labels_and_augmented_copies(self):
        from eti_training import dataset

        rows = dataset.read_table(self.table("path,church,moment,instruments,consent\na.wav,c1,praise,singing|kit,yes\n"))
        wave = reference_signal(16000, 3)
        infer = lambda p: (np.zeros((len(p), 521)), np.ones((len(p), 1024)))
        x, m, p, c = dataset.build(rows, lambda _: (wave, 16000), infer, copies=0)
        self.assertEqual(x.shape, (6, 1024))
        self.assertEqual(set(m), {labels.MOMENTS.index("praise")})
        self.assertEqual(p[0, labels.INSTRUMENTS.index("kit")], 1.0)
        self.assertEqual(p[0, labels.INSTRUMENTS.index("organ")], 0.0)
        x2, *_ = dataset.build(rows, lambda _: (wave, 16000), infer, copies=2)
        self.assertEqual(len(x2), 18)


class NotebookTests(unittest.TestCase):
    def test_every_notebook_cell_is_valid_python(self):
        import ast
        import glob

        files = glob.glob(os.path.join(os.path.dirname(__file__), "..", "notebooks", "*.ipynb"))
        self.assertEqual(len(files), 3)
        for path in files:
            with open(path) as f:
                nb = json.load(f)
            for cell in nb["cells"]:
                if cell["cell_type"] == "code":
                    ast.parse("".join(cell["source"]))
