"""Store an ONNX model's weights at half size, keeping every calculation at full precision.

    python training/scripts/half_weights.py IN.onnx OUT.onnx [--check AUDIO_SECONDS]

Each float weight is kept as a 16-bit number and turned back into a 32-bit one by a Cast node as the model
loads, so the file is about half the size and every operation still runs in 32 bits, which is what
onnxruntime-web runs on a phone. Rounding a weight to 16 bits moves it by at most one part in two
thousand; --check runs both files on random sound and prints the largest change in any score, which for
the retrained ear is far below the gap between any bar and a call.
"""

import argparse

import numpy as np
import onnx
from onnx import helper, numpy_helper


def halve(model: onnx.ModelProto, min_size: int = 64) -> onnx.ModelProto:
    graph = model.graph
    casts = []
    keep = []
    for init in graph.initializer:
        if init.data_type != onnx.TensorProto.FLOAT or int(np.prod(init.dims)) < min_size:
            keep.append(init)
            continue
        # Small tensors (biases, scales) stay as they are: they cost little and some ops need them as constants.
        half = numpy_helper.from_array(numpy_helper.to_array(init).astype(np.float16), init.name + "_half")
        keep.append(half)
        casts.append(helper.make_node("Cast", [half.name], [init.name], to=onnx.TensorProto.FLOAT, name=init.name + "_cast"))
    del graph.initializer[:]
    graph.initializer.extend(keep)
    nodes = list(graph.node)
    del graph.node[:]
    graph.node.extend(casts + nodes)
    return model


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("dst")
    ap.add_argument("--check", type=float, default=0.0, help="seconds of random sound at 32 kHz to compare the two files on")
    args = ap.parse_args()
    model = halve(onnx.load(args.src))
    onnx.checker.check_model(model)
    onnx.save(model, args.dst)
    if args.check:
        import onnxruntime as ort

        a = ort.InferenceSession(args.src, providers=["CPUExecutionProvider"])
        b = ort.InferenceSession(args.dst, providers=["CPUExecutionProvider"])
        name = a.get_inputs()[0].name
        rng = np.random.default_rng(0)
        worst = 0.0
        for _ in range(4):
            x = (rng.standard_normal((1, int(args.check * 32000))) * rng.uniform(0.01, 0.3)).astype(np.float32)
            worst = max(worst, float(np.max(np.abs(a.run(None, {name: x})[0] - b.run(None, {name: x})[0]))))
        print(f"largest score change: {worst:.2e}")


if __name__ == "__main__":
    main()
