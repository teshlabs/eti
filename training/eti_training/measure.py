"""Runs exactly the model the app ships, with the front end the app is tested against, and writes per-frame class scores.

The model is apps/web/public/models/yamnet.onnx. The front end is features.py, which the tests check
against the same reference fixture as the app's TypeScript copy, so what is measured here is what a
phone computes. Requires onnxruntime (pip install onnxruntime).
"""

import os

import numpy as np

from . import features

MODEL = os.path.join(os.path.dirname(__file__), "..", "..", "apps", "web", "public", "models", "yamnet.onnx")
HOP_SECONDS = 0.48


def load_session(path=MODEL):
    import onnxruntime

    return onnxruntime.InferenceSession(path, providers=["CPUExecutionProvider"])


def frame_scores(session, wave16k):
    """(times, scores [n, 521], embeddings [n, 1024]) for a 16 kHz waveform; times are the end of each patch in seconds."""
    p = features.patches(features.log_mel_frames(wave16k))
    if len(p) == 0:
        return np.zeros(0), np.zeros((0, 521)), np.zeros((0, 1024))
    scores, embeddings = session.run(["scores", "embeddings"], {"patches": p.astype(np.float32)})
    times = 0.96 + HOP_SECONDS * np.arange(len(p))
    return times, scores, embeddings
