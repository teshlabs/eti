"""Build the YAMNet ONNX file the app runs, from Google's published weights.

YAMNet is Apache 2.0 licensed (github.com/tensorflow/models/tree/master/research/audioset/yamnet).
The app computes the log-mel patches itself (packages/ml/src/frontend.ts), so this model starts at
a patch: input "patches" of shape [N, 96, 64] (96 frames of 10 ms, 64 mel bands), outputs
"scores" [N, 521] (class probabilities) and "embeddings" [N, 1024].

Batch norm layers have no scale in YAMNet, so each one folds into the convolution before it,
which leaves only Conv, Relu, GlobalAveragePool, Gemm and Sigmoid for the runtime to execute.

    python export_yamnet_onnx.py yamnet.h5 yamnet.onnx

The weights file is https://storage.googleapis.com/audioset/yamnet.h5.
"""

import sys

import h5py
import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

EPSILON = 1e-4  # params.batchnorm_epsilon in the reference code

# (kind, stride, filters) for layer1 to layer14, as in the reference model definition.
LAYERS = [("conv", 2, 32)] + [
    ("sep", s, f)
    for s, f in [(1, 64), (2, 128), (1, 128), (2, 256), (1, 256), (2, 512)] + [(1, 512)] * 5 + [(2, 1024), (1, 1024)]
]


def weight(h5, path):
    """Every dataset sits under a path repeated twice in this file, e.g. layer1/conv/layer1/conv/kernel:0."""
    return np.array(h5[path])


def fold_bn(kernel_oihw, bn):
    """Fold a centre-only batch norm into the convolution: w' = w / sqrt(var + eps); b' = beta - mean / sqrt(var + eps)."""
    gamma = 1.0 / np.sqrt(bn["var"] + EPSILON)
    return (kernel_oihw * gamma.reshape(-1, 1, 1, 1)).astype(np.float32), (bn["beta"] - bn["mean"] * gamma).astype(np.float32)


def bn_params(h5, base):
    p = f"{base}/bn/{base}/bn"
    return {"beta": weight(h5, f"{p}/beta:0"), "mean": weight(h5, f"{p}/moving_mean:0"), "var": weight(h5, f"{p}/moving_variance:0")}


def build(h5):
    nodes, inits = [], []

    def add_conv(name, x, kernel_oihw, bias, stride, group=1):
        inits.append(numpy_helper.from_array(kernel_oihw, f"{name}.w"))
        inits.append(numpy_helper.from_array(bias, f"{name}.b"))
        k = kernel_oihw.shape[2]
        nodes.append(helper.make_node(
            "Conv", [x, f"{name}.w", f"{name}.b"], [f"{name}.out"], name=name,
            kernel_shape=[k, k], strides=[stride, stride], group=group,
            # TensorFlow's SAME padding puts any extra pixel at the end.
            auto_pad="SAME_UPPER",
        ))
        nodes.append(helper.make_node("Relu", [f"{name}.out"], [f"{name}.relu"], name=f"{name}.relu"))
        return f"{name}.relu"

    # [N, 96, 64] -> [N, 1, 96, 64]: time is the height, mel band the width, as in the reference model.
    inits.append(numpy_helper.from_array(np.array([1], dtype=np.int64), "axes1"))
    nodes.append(helper.make_node("Unsqueeze", ["patches", "axes1"], ["x0"], name="add_channel"))
    x = "x0"

    for i, (kind, stride, _filters) in enumerate(LAYERS, start=1):
        name = f"layer{i}"
        if kind == "conv":
            k = weight(h5, f"{name}/conv/{name}/conv/kernel:0")  # HWIO
            kernel, bias = fold_bn(np.transpose(k, (3, 2, 0, 1)), bn_params(h5, f"{name}/conv"))
            x = add_conv(name, x, kernel, bias, stride)
        else:
            dw = weight(h5, f"{name}/depthwise_conv/{name}/depthwise_conv/depthwise_kernel:0")  # HW C 1
            channels = dw.shape[2]
            kernel, bias = fold_bn(np.transpose(dw, (2, 3, 0, 1)), bn_params(h5, f"{name}/depthwise_conv"))
            x = add_conv(f"{name}.dw", x, kernel, bias, stride, group=channels)
            pw = weight(h5, f"{name}/pointwise_conv/{name}/pointwise_conv/kernel:0")  # 1 1 I O
            kernel, bias = fold_bn(np.transpose(pw, (3, 2, 0, 1)), bn_params(h5, f"{name}/pointwise_conv"))
            x = add_conv(f"{name}.pw", x, kernel, bias, 1)

    nodes.append(helper.make_node("GlobalAveragePool", [x], ["pooled"], name="pool"))
    nodes.append(helper.make_node("Flatten", ["pooled"], ["embeddings"], name="embeddings", axis=1))
    inits.append(numpy_helper.from_array(weight(h5, "logits/logits/kernel:0").astype(np.float32), "logits.w"))
    inits.append(numpy_helper.from_array(weight(h5, "logits/logits/bias:0").astype(np.float32), "logits.b"))
    nodes.append(helper.make_node("Gemm", ["embeddings", "logits.w", "logits.b"], ["logits"], name="logits"))
    nodes.append(helper.make_node("Sigmoid", ["logits"], ["scores"], name="scores"))

    graph = helper.make_graph(
        nodes, "yamnet_patches",
        [helper.make_tensor_value_info("patches", TensorProto.FLOAT, ["N", 96, 64])],
        [helper.make_tensor_value_info("scores", TensorProto.FLOAT, ["N", 521]), helper.make_tensor_value_info("embeddings", TensorProto.FLOAT, ["N", 1024])],
        initializer=inits,
    )
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 13)], producer_name="eti-export")
    model.ir_version = 8  # old enough for every ONNX Runtime build the browser ships
    model.doc_string = "YAMNet (Apache 2.0) from log-mel patches. Exported by training/scripts/export_yamnet_onnx.py."
    onnx.checker.check_model(model)
    return model


if __name__ == "__main__":
    src, dst = sys.argv[1], sys.argv[2]
    with h5py.File(src, "r") as h5:
        onnx.save(build(h5), dst)
    print("wrote", dst)
