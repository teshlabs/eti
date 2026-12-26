"""A new level reader for the ear the app already has, leaving what it names untouched.

    python training/scripts/level_on_ear.py SHIPPED.onnx SHARDS OUT --slakh DIR --solos DIR --musdb DIR --rirs DIR

The shipped file holds the ear and, on the ear's pooled features, the level reader. This reads those
features for rendered scenes whose levels are known (ear2.py's "scenes" shards), trains a fresh reader on
them, and writes only the reader's weights back. The instrument scores come out bit for bit as before,
which is checked. It then reads the held-out scenes and real songs with the old reader and the new, for
level_calls.py.
"""

import argparse
import glob
import io
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
import ear_levels as el  # noqa: E402
import hear_all as ha  # noqa: E402

RATE = 32000
CLIP = 10 * RATE
FEATURES = "/Reshape_output_0"
READER = ["level.0.weight", "level.0.bias", "level.3.weight", "level.3.bias"]


def session(model_bytes):
    import onnxruntime as ort

    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    return ort.InferenceSession(model_bytes, options, providers=["CPUExecutionProvider"])


def with_features(path):
    import onnx

    m = onnx.load(path)
    m.graph.output.append(onnx.helper.make_tensor_value_info(FEATURES, onnx.TensorProto.FLOAT, None))
    return m.SerializeToString()


def peaked(x):
    """A clip at half of full scale at its peak, as the app hands it to the ear (whole-ear-worker.ts)."""
    return (x / max(1e-6, float(np.max(np.abs(x)))) * 0.5).astype(np.float32)


def read(sess, clips):
    """(features, old reader's levels) for clips."""
    f, lv = [], []
    for x in clips:
        out = sess.run(["levels", FEATURES], {sess.get_inputs()[0].name: peaked(x)[None, :]})
        lv.append(out[0][0]), f.append(out[1].reshape(-1))
    return np.array(f, np.float32), np.array(lv, np.float32)


def scenes(folder):
    """Every rendered scene with known levels."""
    import soundfile as sf

    for path in sorted(glob.glob(os.path.join(folder, "**", "scenes-*.npz"), recursive=True)):
        z = np.load(path)
        with open(path[:-4] + ".bin", "rb") as f:
            for offset, size, levels in zip(z["offset"], z["size"], z["levels"]):
                f.seek(int(offset))
                x = sf.read(io.BytesIO(f.read(int(size))), dtype="float32")[0]
                yield np.pad(x, (0, max(0, CLIP - len(x))))[:CLIP], levels.astype(np.float32)


def head():
    import torch

    return torch.nn.Sequential(torch.nn.Linear(960, 256), torch.nn.ReLU(), torch.nn.Dropout(0.2), torch.nn.Linear(256, el.OUTPUTS))


def fit(x, y, epochs=60):
    import torch

    torch.manual_seed(0)
    model = head()
    with torch.no_grad():
        model[-1].bias.fill_(-12.0)
    xt, yt = torch.from_numpy(x), torch.from_numpy(y)
    opt = torch.optim.AdamW(model.parameters(), lr=1.5e-3, weight_decay=2e-2)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, epochs)
    n = len(el.PARTS)
    for epoch in range(epochs):
        total = 0.0
        for b in torch.randperm(len(yt)).split(128):
            opt.zero_grad()
            pred = model(xt[b])
            # ear_levels.py's loss: levels count double against zone shares.
            loss = torch.nn.functional.smooth_l1_loss(pred[:, :n], yt[b][:, :n], beta=2.0) + 0.5 * torch.nn.functional.smooth_l1_loss(pred[:, n:], yt[b][:, n:], beta=2.0)
            loss.backward()
            opt.step()
            total += loss.item() * len(b)
        sched.step()
        if epoch % 10 == 9:
            print(f"epoch {epoch + 1}: {total / len(yt):.3f}", flush=True)
    return model.eval()


def write_reader(path, out, model):
    """The shipped file with the reader's weights replaced, each stored at the size it was stored before."""
    import onnx
    from onnx import numpy_helper

    m = onnx.load(path)
    state = {f"level.{k}": v.numpy() for k, v in model.state_dict().items()}
    found = set()
    for i, init in enumerate(m.graph.initializer):
        name = init.name.removesuffix("_half")
        if name not in READER:
            continue
        kind = numpy_helper.to_array(init).dtype
        m.graph.initializer[i].CopyFrom(numpy_helper.from_array(state[name].astype(kind), init.name))
        found.add(name)
    assert found == set(READER), f"reader weights not found: {set(READER) - found}"
    onnx.save(m, out)


def main():
    import torch

    ap = argparse.ArgumentParser()
    ap.add_argument("shipped")
    ap.add_argument("shards")
    ap.add_argument("out")
    for a in ("--slakh", "--solos", "--musdb", "--rirs"):
        ap.add_argument(a, required=True)
    args = ap.parse_args()
    torch.set_num_threads(4)
    os.makedirs(args.out, exist_ok=True)
    sess = session(with_features(args.shipped))

    xs, ys = [], []
    for i, (clip, levels) in enumerate(scenes(args.shards)):
        f, _ = read(sess, [clip])
        xs.append(f[0]), ys.append(levels)
        if i % 2000 == 1999:
            print(f"{i + 1} scenes read", flush=True)
    model = fit(np.array(xs), np.array(ys))
    patched = os.path.join(args.out, "whole-ear.onnx")
    write_reader(args.shipped, patched, model)
    new = session(with_features(patched))
    for k in range(3):
        noise = (np.random.default_rng(k).standard_normal(CLIP) * 0.1).astype(np.float32)[None, :]
        a, b = (s.run(["scores"], {s.get_inputs()[0].name: noise})[0] for s in (sess, new))
        assert np.array_equal(a, b), "the instrument scores changed"
    print("instrument scores unchanged", flush=True)

    rirs = ha.load_rirs(args.rirs)
    valid = el.skm.load(args.slakh, "validation")
    singers = [s for s in el.sm.load_solos(args.solos, RATE, "valid") if s[1] == "Singing"]
    # Without a singer every scene's singer is "buried" and every call of it right, which once passed unnoticed.
    assert singers, "no held-out singing clips: the solos fetch did not finish"
    vx, vy = [], []
    for i in range(len(valid) * 6):
        x, y = el.scene(valid[i % len(valid)], singers, np.random.default_rng(5_000_000 + i), rirs)
        vx.append(x), vy.append(y)
    tmp = os.path.join(args.out, "_wav")
    os.makedirs(tmp, exist_ok=True)
    rows, mx = [], []
    for name, k, x, db, zp in el.musdb_versions(args.musdb, rirs, tmp):
        rows.append({"song": name, "move": list(k) if isinstance(k, tuple) else k, "true": db, "true_zones": zp})
        mx.append(x)
    for kind, s in (("new", new), ("old", sess)):
        folder = os.path.join(args.out, kind)
        os.makedirs(folder, exist_ok=True)
        np.savez_compressed(os.path.join(folder, "levels-scores.npz"), valid_pred=read(s, vx)[1], valid_true=np.array(vy), musdb_pred=read(s, mx)[1])
        with open(os.path.join(folder, "levels-rows.json"), "w") as f:
            json.dump(rows, f, default=float)
        print(f"--- calls with the {kind} reader", flush=True)
        sys.argv = ["level_calls", folder, os.path.join(folder, "calls.json")]
        import level_calls

        level_calls.main()


if __name__ == "__main__":
    main()
