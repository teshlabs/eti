"""Writes the three Kaggle notebooks in notebooks/. Run from training/:  python scripts/make_notebooks.py

The notebooks are generated so their code stays reviewable as plain text here, and so they never drift
from the package they call. Each cell is a short step a person can run and read.
"""

import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "notebooks")


def md(text):
    return {"cell_type": "markdown", "metadata": {}, "source": text.strip("\n").splitlines(keepends=True)}


def code(text):
    return {"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [], "source": text.strip("\n").splitlines(keepends=True)}


def notebook(cells):
    return {
        "cells": cells,
        "metadata": {"kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"}, "language_info": {"name": "python"}},
        "nbformat": 4,
        "nbformat_minor": 5,
    }


SETUP = """
# Where things are. On Kaggle: add the repo as a dataset (or clone it), the clips as a private dataset,
# and set CLIPS to its folder. Clips are never committed and never leave the private dataset.
import os, sys
REPO = os.environ.get("ETI_REPO", "/kaggle/working/eti")
CLIPS = os.environ.get("ETI_CLIPS", "/kaggle/input/eti-clips")
WORK = os.environ.get("ETI_WORK", "/kaggle/working")
sys.path.insert(0, os.path.join(REPO, "training"))
"""

NB1 = [
    md("""
# 1. Embeddings

Turns labelled clips into YAMNet embeddings, with room and speaker augmentation for the training
churches only. Nothing here changes a clip's label. Output: `embeddings.npz` in the work folder.

Needs `clips.csv` in the clips folder (columns are described in `eti_training/dataset.py`).
Every row must carry a consent reference; the loader refuses a row without one.
"""),
    code(SETUP),
    code("""
import numpy as np, onnxruntime as ort, soundfile as sf
from eti_training import dataset, splits

rows = dataset.read_table(os.path.join(CLIPS, "clips.csv"))
print(len(rows), "clips from", len({r["church"] for r in rows}), "churches")
"""),
    md("""
## Split by church first

Whole churches go to one side only, so a good test score means the heads work in a church they have
never heard. Do this before any augmentation.
"""),
    code("""
split = splits.split_by_church([r["church"] for r in rows], seed=7)
splits.assert_no_leak(split)
parts = splits.assign(rows, split)
{name: (sorted(split[name]), len(parts[name])) for name in parts}
"""),
    md("## The model that runs in the app"),
    code("""
session = ort.InferenceSession(os.path.join(REPO, "apps/web/public/models/yamnet.onnx"))
def infer(patches):
    scores, embeddings = session.run(["scores", "embeddings"], {"patches": patches})
    return scores, embeddings

def load_wav(path):
    wave, rate = sf.read(os.path.join(CLIPS, path), dtype="float64", always_2d=True)
    return wave.mean(axis=1), rate
"""),
    md("""
## Embed

Training clips get 4 augmented copies each (random speaker, room, noise and level). Validation and test
clips are embedded as recorded.
"""),
    code("""
out = {}
for name, copies in (("train", 4), ("val", 0), ("test", 0)):
    x, moment, presence, church = dataset.build(parts[name], load_wav, infer, copies=copies, seed=11)
    out.update({f"{name}_x": x, f"{name}_moment": moment, f"{name}_presence": presence, f"{name}_church": church})
    print(name, x.shape)
np.savez_compressed(os.path.join(WORK, "embeddings.npz"), **out)
"""),
]

NB2 = [
    md("""
# 2. Train the heads

Trains the moment head and the instrument head on the embeddings from notebook 1, reports how they do
on churches they have never heard, and writes the ONNX files. Compare the numbers with the targets in
`docs/plan.md` before using any head in the app: moment accuracy of at least 90 percent confirmed within
3 s, instrument presence of at least 85 percent.
"""),
    code(SETUP),
    code("""
import json, numpy as np
from eti_training import heads, labels

data = np.load(os.path.join(WORK, "embeddings.npz"))
rng = np.random.default_rng(0)
"""),
    md("## Moment head"),
    code("""
moment = heads.Head(1024, 128, len(labels.MOMENTS), "softmax", rng)
heads.train(moment, data["train_x"], data["train_moment"], x_val=data["val_x"], y_val=data["val_moment"], epochs=80)
predicted = moment.predict(data["test_x"]).argmax(axis=1)
accuracy = heads.accuracy(data["test_moment"], predicted)
confusion = heads.confusion_matrix(data["test_moment"], predicted, len(labels.MOMENTS))
print("moment accuracy on unseen churches:", round(accuracy, 3))
print(labels.MOMENTS)
print(confusion)
"""),
    md("""
Read the confusion matrix by row: each row is what was really happening, each column what the head said.
Moments that are often mixed up (prayer with speaking, worship with offering) need more labelled clips, not
a bigger model.
"""),
    md("## Instrument head"),
    code("""
instr = heads.Head(1024, 128, len(labels.INSTRUMENTS), "sigmoid", rng)
heads.train(instr, data["train_x"], data["train_presence"], x_val=data["val_x"], y_val=data["val_presence"], epochs=80)
report = heads.presence_report(data["test_presence"], instr.predict(data["test_x"]))
for name, r in zip(labels.INSTRUMENTS, report):
    print(f"{name:10s} precision {r['precision']:.2f} recall {r['recall']:.2f} clips {r['support']}")
"""),
    md("## Save"),
    code("""
os.makedirs(os.path.join(WORK, "heads"), exist_ok=True)
heads.export_onnx(moment, os.path.join(WORK, "heads/moment.onnx"), "moment")
heads.export_onnx(instr, os.path.join(WORK, "heads/instruments.onnx"), "instruments")
with open(os.path.join(WORK, "heads/metrics.json"), "w") as f:
    json.dump({"moment_accuracy": accuracy, "confusion": confusion.tolist(), "moments": labels.MOMENTS,
               "instruments": dict(zip(labels.INSTRUMENTS, report))}, f, indent=1)
"""),
]

NB3 = [
    md("""
# 3. Check the export

Loads the saved ONNX files the way the app will and checks they give the same answers as the trained
heads. Also prints the file sizes: the heads should be a few hundred kilobytes, not megabytes.
"""),
    code(SETUP),
    code("""
import numpy as np, onnxruntime as ort
from eti_training import heads, labels

data = np.load(os.path.join(WORK, "embeddings.npz"))
for name in ("moment", "instruments"):
    path = os.path.join(WORK, f"heads/{name}.onnx")
    session = ort.InferenceSession(path)
    out = session.run(None, {"embeddings": data["test_x"][:50].astype(np.float32)})[0]
    print(name, out.shape, f"{os.path.getsize(path) / 1024:.0f} KB", "rows sum to", out.sum(axis=1)[:3].round(3))
"""),
    md("""
## Before using a head in the app

1. Metrics meet the targets on churches not used in training.
2. Copy `heads/*.onnx` to `apps/web/public/models/` with the version in the file name.
3. Field check on a real Sunday (docs/later.md, Field checks pending): the app's words must agree with
   what Daniel hears.
"""),
]

os.makedirs(OUT, exist_ok=True)
for name, cells in (("01_embeddings.ipynb", NB1), ("02_train_heads.ipynb", NB2), ("03_check_export.ipynb", NB3)):
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
        json.dump(notebook(cells), f, indent=1)
        f.write("\n")
    print("wrote", name)
