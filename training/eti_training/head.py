"""The trained head: multi-label logistic regression over YAMNet's 1024-number embedding.

One output per node of the instrument hierarchy that has recordings behind it (families, instruments
and parts alike). Numpy only, like the rest of training, so there is no framework to match between
training and the app; packages/ml/src/live-fusion.ts runs the same dot product and sigmoid.
"""

import numpy as np


def path_ids(hier, entry):
    out = []
    while entry is not None:
        out.append(entry)
        entry = hier[entry]["parent"]
    return out


def label_matrix(hier, keys, ids):
    """[frames, len(ids)] of 0/1: a node is on when it lies on the path of any entry playing in the frame."""
    index = {n: i for i, n in enumerate(ids)}
    y = np.zeros((len(keys), len(ids)), dtype=np.float32)
    for r, row in enumerate(keys):
        for item in row["playing"]:
            for n in path_ids(hier, item["entry"]):
                if n in index:
                    y[r, index[n]] = 1.0
    return y


def standardiser(x):
    mean = x.mean(axis=0)
    std = x.std(axis=0) + 1e-3
    return mean, std


def train(x, y, val_x, val_y, l2=1e-3, rate=0.02, iterations=400, patience=40, seed=0):
    """Full-batch Adam with early stopping on validation log loss. Returns weights folded back to raw embeddings."""
    mean, std = standardiser(x)
    xs = (x - mean) / std
    vs = (val_x - mean) / std
    rng = np.random.default_rng(seed)
    n_out = y.shape[1]
    w = rng.normal(0, 0.01, (xs.shape[1], n_out)).astype(np.float32)
    b = np.zeros(n_out, dtype=np.float32)
    mw, vw, mb, vb = np.zeros_like(w), np.zeros_like(w), np.zeros_like(b), np.zeros_like(b)
    best, best_state, since = np.inf, (w.copy(), b.copy()), 0
    for it in range(1, iterations + 1):
        p = 1 / (1 + np.exp(-(xs @ w + b)))
        gw = xs.T @ (p - y) / len(xs) + l2 * w
        gb = (p - y).mean(axis=0)
        for g, m, v, param in ((gw, mw, vw, w), (gb, mb, vb, b)):
            m *= 0.9
            m += 0.1 * g
            v *= 0.999
            v += 0.001 * g * g
            param -= rate * (m / (1 - 0.9**it)) / (np.sqrt(v / (1 - 0.999**it)) + 1e-8)
        pv = 1 / (1 + np.exp(-(vs @ w + b)))
        loss = float(-np.mean(val_y * np.log(pv + 1e-7) + (1 - val_y) * np.log(1 - pv + 1e-7)))
        if loss < best - 1e-5:
            best, best_state, since = loss, (w.copy(), b.copy()), 0
        else:
            since += 1
            if since >= patience:
                break
    w, b = best_state
    # Fold the standardiser in, so the app feeds raw embeddings.
    wf = w / std[:, None]
    bf = b - (mean / std) @ w
    return wf.astype(np.float32), bf.astype(np.float32), best


def probabilities(x, w, b):
    # Clipped so an extreme embedding cannot overflow the exponential.
    return 1 / (1 + np.exp(-np.clip(x @ w + b, -60, 60)))
