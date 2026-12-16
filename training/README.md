# training

Trains the small heads that sit on YAMNet's embedding: the service moment and the instruments.
Runs on Kaggle, Colab or a laptop. Numpy only, so there is no framework to match between training
and the app. The tests run in CI (`python -m unittest discover -s tests -t .` from this folder).
Training clips are never committed; see docs/plan.md section 9.

Until heads are trained on consented church recordings, the app uses interim rules over YAMNet's own
class scores (packages/ml/src/interim.ts). A trained head replaces them behind the same outputs.

## What is here

| Path | What it does |
| --- | --- |
| `scripts/export_yamnet_onnx.py` | Builds the YAMNet ONNX file the app runs from Google's published weights |
| `scripts/verify_yamnet.py` | Checks that file against Google's TensorFlow model and writes the reference fixture |
| `eti_training/features.py` | The log-mel front end in numpy, tested against the same fixture as the app's TypeScript copy |
| `eti_training/augment.py` | Speaker and room convolution, noise, level, layering of clips |
| `eti_training/splits.py` | Splits by church, with a leak check |
| `eti_training/dataset.py` | Reads `clips.csv`, refuses rows without consent, builds embeddings |
| `eti_training/heads.py` | The heads, training with early stopping, metrics, ONNX export |
| `eti_training/church.py` | The synthetic church: arranges isolated instrument recordings, puts them through PA, room, phone and people, and writes the answer key |
| `eti_training/bench.py`, `scripts/score_bench.py` | Scores predictions against a key per entry, family, depth and level in the mix |
| `eti_training/measure.py`, `scripts/predict_rules.mjs` | Runs the shipped model, then the app's own rules, so the measured thing is what ships |
| `eti_training/session.py`, `scripts/session_to_bench.py` | Turns a real church session (XR18 multitrack plus phone) into a labelled key |
| `hierarchy.json` | The instrument hierarchy exported from packages/ml (`npx tsx training/scripts/export_hierarchy.mjs`) |
| `notebooks/` | Three Kaggle notebooks: embeddings, train, check the export |
| `scripts/make_notebooks.py` | Writes the notebooks, so their code is reviewable here |

## Running it

1. Make a private Kaggle dataset with the clips and a `clips.csv`
   (columns in `eti_training/dataset.py`). Every clip needs a consent reference.
2. Put this repository on Kaggle (clone in a notebook, or add it as a dataset).
3. Run the notebooks in order. Notebook 2 prints moment accuracy on churches the heads have never
   heard, the confusion matrix and per-instrument precision and recall.
4. Do not ship a head until it meets the targets in docs/plan.md and Daniel has checked it against a
   real Sunday (docs/later.md, Field checks pending).

## Rules this pipeline keeps

- Churches never appear in two of train, validation and test.
- Test clips are never augmented.
- The front end here and in the app are checked against the same reference, so training sees what the phone computes.
- Label order is checked against `packages/ml/src/interim.ts`.
