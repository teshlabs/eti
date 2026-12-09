"""Small heads on YAMNet's 1024-number embedding: the service moment and the instruments.

A head is one hidden layer trained with Adam. It is written in numpy so the same code trains on
Kaggle, runs in tests and exports to the ONNX file the app loads, with no framework to match.
"""

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper


class Head:
    def __init__(self, inputs, hidden, outputs, kind, rng):
        assert kind in ("softmax", "sigmoid")
        self.kind = kind
        self.w1 = rng.standard_normal((inputs, hidden)) * np.sqrt(2.0 / inputs)
        self.b1 = np.zeros(hidden)
        self.w2 = rng.standard_normal((hidden, outputs)) * np.sqrt(1.0 / hidden)
        self.b2 = np.zeros(outputs)
        # Inputs are standardised with the training set's mean and spread; the app applies the same.
        self.mean = np.zeros(inputs)
        self.scale = np.ones(inputs)

    def params(self):
        return [self.w1, self.b1, self.w2, self.b2]

    def _forward(self, x):
        h = np.maximum(0.0, x @ self.w1 + self.b1)
        z = h @ self.w2 + self.b2
        if self.kind == "softmax":
            z = z - z.max(axis=1, keepdims=True)
            e = np.exp(z)
            return h, e / e.sum(axis=1, keepdims=True)
        return h, 1.0 / (1.0 + np.exp(-z))

    def predict(self, embeddings):
        x = (np.asarray(embeddings, dtype=np.float64) - self.mean) / self.scale
        return self._forward(x)[1]


def train(head, x, y, epochs=60, lr=3e-3, batch=128, weight_decay=1e-4, seed=0, x_val=None, y_val=None, patience=8):
    """Train in place. `y` is class indices for a softmax head, a 0/1 matrix for a sigmoid head.

    Stops early when the validation loss has not improved for `patience` epochs and returns the
    best weights seen, so a head does not keep memorising the training churches.
    """
    rng = np.random.default_rng(seed)
    x = np.asarray(x, dtype=np.float64)
    head.mean = x.mean(axis=0)
    head.scale = x.std(axis=0) + 1e-6
    xs = (x - head.mean) / head.scale
    xv = None if x_val is None else (np.asarray(x_val, dtype=np.float64) - head.mean) / head.scale
    m = [np.zeros_like(p) for p in head.params()]
    v = [np.zeros_like(p) for p in head.params()]
    step = 0
    best, best_loss, stale = None, np.inf, 0

    def loss_of(inputs, targets):
        _, p = head._forward(inputs)
        if head.kind == "softmax":
            return float(-np.mean(np.log(p[np.arange(len(targets)), targets] + 1e-12)))
        return float(-np.mean(targets * np.log(p + 1e-12) + (1 - targets) * np.log(1 - p + 1e-12)))

    for _ in range(epochs):
        order = rng.permutation(len(xs))
        for start in range(0, len(xs), batch):
            idx = order[start : start + batch]
            xb, yb = xs[idx], np.asarray(y)[idx]
            h, p = head._forward(xb)
            if head.kind == "softmax":
                dz = p.copy()
                dz[np.arange(len(yb)), yb] -= 1.0
            else:
                dz = p - yb
            dz /= len(idx)
            dh = (dz @ head.w2.T) * (h > 0)
            grads = [xb.T @ dh + weight_decay * head.w1, dh.sum(axis=0), h.T @ dz + weight_decay * head.w2, dz.sum(axis=0)]
            step += 1
            for i, (p_, g) in enumerate(zip(head.params(), grads)):
                m[i] = 0.9 * m[i] + 0.1 * g
                v[i] = 0.999 * v[i] + 0.001 * g * g
                p_ -= lr * (m[i] / (1 - 0.9**step)) / (np.sqrt(v[i] / (1 - 0.999**step)) + 1e-8)
        if xv is not None:
            loss = loss_of(xv, np.asarray(y_val))
            if loss < best_loss - 1e-4:
                best_loss, stale = loss, 0
                best = [p_.copy() for p_ in head.params()]
            else:
                stale += 1
                if stale >= patience:
                    break
    if best is not None:
        for p_, b in zip(head.params(), best):
            p_[...] = b
    return head


def confusion_matrix(truth, predicted, classes):
    out = np.zeros((classes, classes), dtype=int)
    for t, p in zip(truth, predicted):
        out[t, p] += 1
    return out


def accuracy(truth, predicted):
    return float(np.mean(np.asarray(truth) == np.asarray(predicted)))


def presence_report(y_true, probabilities, threshold=0.5):
    """Per-label precision and recall for a multi-label head."""
    pred = probabilities >= threshold
    out = []
    for j in range(y_true.shape[1]):
        tp = int(np.sum(pred[:, j] & (y_true[:, j] == 1)))
        fp = int(np.sum(pred[:, j] & (y_true[:, j] == 0)))
        fn = int(np.sum(~pred[:, j] & (y_true[:, j] == 1)))
        out.append({"precision": tp / max(tp + fp, 1), "recall": tp / max(tp + fn, 1), "support": int(np.sum(y_true[:, j]))})
    return out


def export_onnx(head, path, name):
    """Write the head, standardisation included, as an ONNX file taking `embeddings` [N, 1024] and giving `probabilities`."""
    inputs = head.w1.shape[0]
    outputs = head.w2.shape[1]
    f32 = lambda a: np.asarray(a, dtype=np.float32)
    # Fold standardisation into the first layer: ((x - mean) / scale) @ w1 = x @ (w1 / scale) - (mean / scale) @ w1
    w1 = f32(head.w1 / head.scale[:, None])
    b1 = f32(head.b1 - (head.mean / head.scale) @ head.w1)
    inits = [numpy_helper.from_array(f32(a), n) for a, n in [(w1, "w1"), (b1, "b1"), (head.w2, "w2"), (head.b2, "b2")]]
    act = "Softmax" if head.kind == "softmax" else "Sigmoid"
    nodes = [
        helper.make_node("Gemm", ["embeddings", "w1", "b1"], ["h_pre"]),
        helper.make_node("Relu", ["h_pre"], ["h"]),
        helper.make_node("Gemm", ["h", "w2", "b2"], ["z"]),
        helper.make_node(act, ["z"], ["probabilities"], **({"axis": 1} if act == "Softmax" else {})),
    ]
    graph = helper.make_graph(
        nodes,
        name,
        [helper.make_tensor_value_info("embeddings", TensorProto.FLOAT, ["N", inputs])],
        [helper.make_tensor_value_info("probabilities", TensorProto.FLOAT, ["N", outputs])],
        inits,
    )
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 13)])
    model.ir_version = 8
    onnx.checker.check_model(model)
    onnx.save(model, path)
