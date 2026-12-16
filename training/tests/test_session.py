import os
import tempfile
import unittest
import wave

import numpy as np

from eti_training import session

RATE = 16000


def write_wav(path, samples, width=2):
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(width)
        w.setframerate(RATE)
        if width == 2:
            w.writeframes((np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())
        else:
            v = (np.clip(samples, -1, 1) * (2**23 - 1)).astype(np.int32)
            w.writeframes(np.stack([v & 255, (v >> 8) & 255, (v >> 16) & 255], axis=1).astype(np.uint8).tobytes())


def tone(f, seconds, amp):
    return amp * np.sin(2 * np.pi * f * np.arange(int(seconds * RATE)) / RATE)


class SessionTests(unittest.TestCase):
    def test_reads_16_and_24_bit_wav(self):
        x = tone(440, 0.5, 0.5)
        with tempfile.TemporaryDirectory() as d:
            for width in (2, 3):
                p = os.path.join(d, f"t{width}.wav")
                write_wav(p, x, width)
                got, rate = session.read_wav(p)
                self.assertEqual(rate, RATE)
                self.assertLess(np.max(np.abs(got - x)), 1e-3)

    def test_labels_who_is_playing_from_the_multitrack(self):
        # Vocal the whole 10 s, kick only in the second half, a talkback channel that is not mapped.
        vocal = tone(300, 10, 0.5)
        kick = np.concatenate([np.zeros(5 * RATE), tone(60, 5, 0.5)])
        talk = tone(1000, 10, 0.9)
        key = session.label_session({"v": vocal, "k": kick, "t": talk}, RATE, {"v": "lead-vocal", "k": "kick"})
        early = {i["entry"] for i in key[0]["playing"]}
        late = {i["entry"] for i in key[-1]["playing"]}
        self.assertEqual(early, {"lead-vocal"})
        self.assertEqual(late, {"lead-vocal", "kick"})
        self.assertTrue(all(i["source"] == "multitrack" for r in key for i in r["playing"]))

    def test_a_silent_mix_has_nobody_playing(self):
        key = session.label_session({"v": np.zeros(5 * RATE)}, RATE, {"v": "lead-vocal"})
        self.assertTrue(all(r["playing"] == [] for r in key))

    def test_a_quiet_instrument_is_listed_with_its_low_level(self):
        loud, quiet = tone(300, 5, 0.5), tone(900, 5, 0.01)
        key = session.label_session({"a": loud, "b": quiet}, RATE, {"a": "lead-vocal", "b": "tambourine"})
        levels = {i["entry"]: i["level_db"] for i in key[2]["playing"]}
        self.assertLess(levels["tambourine"], -25)

    def test_refuses_a_map_that_matches_nothing(self):
        with self.assertRaises(ValueError):
            session.label_session({"a": np.zeros(RATE * 2)}, RATE, {"zzz": "kit"})

    def test_finds_how_much_later_the_room_started(self):
        rng = np.random.default_rng(0)
        burst = np.zeros(20 * RATE)
        for t in (1, 3.5, 4, 8, 12, 15.5):
            s = int(t * RATE)
            burst[s : s + 4000] = rng.standard_normal(4000)
        room = burst[int(1.5 * RATE) :]  # the room recording started 1.5 s after the multitrack
        self.assertAlmostEqual(session.estimate_offset(room, burst, RATE), 1.5, delta=0.1)


if __name__ == "__main__":
    unittest.main()
