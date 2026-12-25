"""The phone ear with the level reader on its own network: one file that names what is playing and reads
how loud each part sits.

    python training/scripts/export_level_ear.py EAR_RESULTS LEVEL_RESULTS SHIPPED_CONFIG OUT_DIR \
        --repo EFFICIENTAT_DIR --weights MN10_AS.pt [--shipped SHIPPED.onnx]

EAR_RESULTS holds the hear-all run the app's ear came from (ear.pt); LEVEL_RESULTS holds the level reader
trained in "frozen" mode on that same network (levels.pt, ear_levels.py), so it reads the very features the
app's ear computes. SHIPPED_CONFIG is the app's whole-ear.json: its classes and bars are kept as they are, so
the names the app shows do not change. The graph gives two outputs:

- scores: exactly what the app's ear gives today (the mean, in log-odds, of each instrument's new output and its
  strongest AudioSet output; see export_mixed_ear.py).
- levels: the level reader's 36 numbers, in dB: each of PARTS against the loudest part, then each part's share of
  each tone zone's power (ear_levels.py truth()).

With --shipped, the new file's scores are checked against the app's current file on random sound, so the app
names exactly what it named before. Weights are stored at half size (half_weights.py), as the app's file is.
"""

import argparse
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
import hear_all as ha  # noqa: E402


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("ear_results")
    ap.add_argument("level_results")
    ap.add_argument("shipped_config")
    ap.add_argument("out")
    ap.add_argument("--repo", required=True)
    ap.add_argument("--weights", required=True)
    ap.add_argument("--shipped", default=None)
    args = ap.parse_args(argv)
    import torch

    shipped = json.load(open(args.shipped_config))
    # The app's classes in the app's order. The ear's head is built for them, so the run's ear.pt loads as is.
    ha.CLASSES = list(shipped["classes"])
    import ear_levels as el  # noqa: E402

    os.makedirs(args.out, exist_ok=True)
    ear = ha.Ear(args.repo, args.weights)
    ear.model.load_state_dict(torch.load(os.path.join(args.ear_results, "ear.pt"), map_location="cpu"))
    m = ear.model.eval()
    saved = torch.load(os.path.join(args.level_results, "levels.pt"), map_location="cpu")
    if saved.get("ear") is not None:
        raise SystemExit("this level reader retrained the ear's network; only a frozen one can share the app's ear")
    level = torch.nn.Sequential(torch.nn.Linear(960, 256), torch.nn.ReLU(), torch.nn.Dropout(0.1), torch.nn.Linear(256, el.OUTPUTS))
    level.load_state_dict(saved["level"])
    level.eval()

    index = [ear.audioset[c] for c in ha.CLASSES]
    width = max(len(ix) for ix in index)
    gather = torch.tensor([ix + [ix[0]] * (width - len(ix)) if ix else [0] * width for ix in index])
    has = torch.tensor([1.0 if ix else 0.0 for ix in index])

    class Phone(torch.nn.Module):
        def __init__(self):
            super().__init__()
            self.m = m
            self.level = level
            self.register_buffer("gather", gather)
            self.register_buffer("has", has)

        def forward(self, audio):
            # The ear's own forward, kept open so the level reader can read the same pooled features.
            n = audio.shape[0]
            spec = self.m.front(audio).unsqueeze(1)
            audioset, emb = self.m.net(spec)
            emb = emb.reshape(n, -1)
            head = self.m.head(self.m.drop(emb))
            audioset = audioset.reshape(n, -1)
            old = audioset[:, self.gather].max(dim=2).values
            return torch.sigmoid(head + self.has * (old - head) / 2), self.level(emb)

    phone = Phone().eval()

    # The open forward must give what the ear's own forward and the level reader's own forward give.
    class Wrap:
        pass

    le = Wrap()
    le.ear, le.level, le.mode = ear, level, "frozen"
    x = torch.randn(2, 10 * ha.RATE) * 0.1
    with torch.no_grad():
        head, audioset = m(x)
        scores, levels = phone(x)
        ref_levels = el.LevelEar.forward(le, x)
        hp, ap_ = torch.sigmoid(head).numpy(), torch.sigmoid(audioset).numpy()
        ref = []
        for i, c in enumerate(ha.CLASSES):
            if ear.audioset[c]:
                old = ap_[:, ear.audioset[c]].max(axis=1)
                lo = lambda p: np.log(np.clip(p, 1e-6, 1 - 1e-6) / (1 - np.clip(p, 1e-6, 1 - 1e-6)))  # noqa: E731
                ref.append(1 / (1 + np.exp(-(lo(hp[:, i]) + lo(old)) / 2)))
            else:
                ref.append(hp[:, i])
    d_scores = float(np.abs(np.stack(ref, 1) - scores.numpy()).max())
    d_levels = float(np.abs(ref_levels.numpy() - levels.numpy()).max())
    print(f"open graph against the ear's scores: {d_scores:.2e}; against the level reader: {d_levels:.2e}", flush=True)
    if d_scores > 1e-3 or d_levels > 1e-3:
        raise SystemExit("the open graph does not compute what the ear and the level reader compute")

    full = os.path.join(args.out, "whole-ear-full.onnx")
    torch.onnx.export(phone, (torch.zeros(1, 10 * ha.RATE),), full, input_names=["audio"], output_names=["scores", "levels"],
                      dynamic_axes={"audio": {0: "n", 1: "t"}, "scores": {0: "n"}, "levels": {0: "n"}}, opset_version=17, dynamo=False)
    import onnx
    import half_weights as hw

    small = hw.halve(onnx.load(full))
    onnx.checker.check_model(small)
    path = os.path.join(args.out, "whole-ear.onnx")
    onnx.save(small, path)

    import onnxruntime as ort

    new = ort.InferenceSession(path, providers=["CPUExecutionProvider"])
    rng = np.random.default_rng(0)
    clips = [(rng.standard_normal((1, 10 * ha.RATE)) * rng.uniform(0.01, 0.3)).astype(np.float32) for _ in range(6)]
    report = {"size_bytes": os.path.getsize(path), "classes": ha.CLASSES}
    with torch.no_grad():
        report["levels_change_from_half_weights_db"] = max(float(np.abs(new.run(["levels"], {"audio": c})[0] - phone(torch.from_numpy(c))[1].numpy()).max()) for c in clips)
    if args.shipped:
        old = ort.InferenceSession(args.shipped, providers=["CPUExecutionProvider"])
        worst = max(float(np.abs(new.run(["scores"], {"audio": c})[0] - old.run(["scores"], {"audio": c})[0]).max()) for c in clips)
        report["scores_change_from_shipped"] = worst
        print(f"largest score change from the app's current ear: {worst:.2e}", flush=True)
        if worst > 1e-3:
            raise SystemExit("the new file does not name what the app's ear names")
    # The level reader's own report: its margin for "singer buried" was chosen on held-out Slakh scenes for 85%
    # right calls, and the app makes the call at exactly that line.
    reports = [f for f in sorted(os.listdir(args.level_results)) if f.endswith(".json")]
    summary = json.load(open(os.path.join(args.level_results, reports[0])))["summary"]
    if summary.get("mode") != "frozen" or summary.get("margin_db") is None:
        raise SystemExit("the level reader's report has no frozen-mode margin")
    config = dict(shipped)
    config["levels"] = {
        "parts": el.PARTS,
        "zones": [z[0] for z in el.ZONES],
        "floorDb": el.FLOOR,
        "underDb": el.UNDER_DB,
        # A singer is called buried when the reading puts them this far under the loudest other part.
        "voiceBuriedBelowDb": el.UNDER_DB - float(summary["margin_db"]),
    }
    json.dump(config, open(os.path.join(args.out, "whole-ear.json"), "w"), indent=1)
    report["level_summary"] = summary
    json.dump(report, open(os.path.join(args.out, "export-report.json"), "w"), indent=1)
    print(json.dumps({k: v for k, v in report.items() if k != "classes"}, indent=1)[:3000], flush=True)


if __name__ == "__main__":
    main()
