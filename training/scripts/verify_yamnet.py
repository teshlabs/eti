"""Check the exported ONNX file against Google's reference TensorFlow model, and write the
fixture the TypeScript tests compare against (packages/ml/fixtures/yamnet-reference.json).

Needs tensorflow, tf_keras and onnxruntime, and the reference files params.py, features.py and
yamnet.py from github.com/tensorflow/models/tree/master/research/audioset/yamnet in --reference.

    python verify_yamnet.py --reference ./yamnet_ref --weights yamnet.h5 --onnx yamnet.onnx --out fixture.json
"""

import argparse
import json
import sys

import numpy as np

# The test signal is a formula, not recorded noise, so the TypeScript test can build the same samples.
SAMPLE_RATE = 16000
SECONDS = 3.0


def test_signal():
    t = np.arange(int(SAMPLE_RATE * SECONDS)) / SAMPLE_RATE
    sweep = 0.3 * np.sin(2 * np.pi * (200 * t + 150 * t * t))
    voiced = 0.25 * sum(np.sin(2 * np.pi * 220 * k * t) / k for k in range(1, 8))
    gate = 0.5 * (1 + np.sin(2 * np.pi * 3 * t))
    return (sweep + voiced * gate).astype(np.float32)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--reference", required=True)
    ap.add_argument("--weights", required=True)
    ap.add_argument("--onnx", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    sys.path.insert(0, args.reference)
    import onnxruntime as ort
    import params as params_lib
    import yamnet as yamnet_lib

    params = params_lib.Params()
    model = yamnet_lib.yamnet_frames_model(params)
    model.load_weights(args.weights)
    wave = test_signal()
    # Called directly (not predict) because the whole waveform is one example, not a batch of samples.
    scores, embeddings, log_mel = [np.asarray(o) for o in model(wave)]
    session = ort.InferenceSession(args.onnx)

    # Rebuild the patches the way the reference does: 96 frames, hop of 48 frames.
    patches = np.stack([log_mel[i : i + 96] for i in range(0, len(log_mel) - 96 + 1, 48)]).astype(np.float32)
    onnx_scores, onnx_embeddings = session.run(["scores", "embeddings"], {"patches": patches})
    n = min(len(patches), len(scores))
    max_score = float(np.abs(onnx_scores[:n] - scores[:n]).max())
    max_embed = float(np.abs(onnx_embeddings[:n] - embeddings[:n]).max())
    print(f"patches {len(patches)} (reference gave {len(scores)}); max score difference {max_score:.2e}; max embedding difference {max_embed:.2e}")
    assert max_score < 1e-4 and max_embed < 1e-3, "ONNX output does not match the reference"

    top = np.argsort(-scores[0])[:5]
    fixture = {
        "note": "Made by training/scripts/verify_yamnet.py from Google's reference YAMNet. The signal is defined by the formula in that file.",
        "sampleRate": SAMPLE_RATE,
        "seconds": SECONDS,
        "logMelFrames": {str(i): log_mel[i].tolist() for i in (0, 1, 50, 120, 200)},
        "logMelFrameCount": int(len(log_mel)),
        "patchCount": int(len(scores)),
        "firstPatchTop5": [{"index": int(i), "score": float(scores[0][i])} for i in top],
        "firstPatchEmbeddingHead": embeddings[0][:8].tolist(),
        "firstPatchScoresSample": {str(i): float(scores[0][i]) for i in (0, 24, 137, 494)},
    }
    with open(args.out, "w") as f:
        json.dump(fixture, f, indent=1)
    print("wrote", args.out)


if __name__ == "__main__":
    main()
