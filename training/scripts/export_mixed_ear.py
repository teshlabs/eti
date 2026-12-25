"""The phone file of the retrained ear, with both of its readings combined and the bars chosen in a church.

    python training/scripts/export_mixed_ear.py RESULTS_DIR OUT_DIR --repo EFFICIENTAT_DIR --weights MN10_AS.pt

The retrained ear has two readings of each instrument: its new outputs, trained on real songs, and its
AudioSet outputs (the classes the network was first trained on, now reading the retrained features).
On the validation clips heard through a church, their average in log-odds names more of what is playing
at the same share of right calls than either alone (rethreshold.py), so the phone file gives that
average, computed inside the graph, as its one score per instrument. A talking drum has no AudioSet
class and keeps its new output.

Bars: per instrument, the lowest at which the church validation clips reach 90% of calls right with at
least 10 right (a margin over Daniel's 85%, because validation clips include solos, which are easier
than songs). An instrument is shown only when, on the held-out test songs heard through a church, at
least 85% of its calls are right; that is the bar the plan sets, checked on songs it never trained or
was tuned on. Every figure behind each choice goes to OUT_DIR/whole-ear-choice.json.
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

VALID_BAR = 0.90
SHOWN_BAR = 0.85
JUDGE_PLAYING = 10
JUDGE_ABSENT = 50


def logit(p):
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return np.log(p / (1 - p))


def mixed(z, prefix, rows=None):
    new, old = z[f"{prefix}_new"], z[f"{prefix}_old"]
    if rows is not None:
        new, old = new[rows[0] : rows[1]], old[rows[0] : rows[1]]
    out = 1 / (1 + np.exp(-(logit(new) + logit(old)) / 2))
    for i, c in enumerate(ha.CLASSES):
        if not ha.AUDIOSET.get(c):
            out[:, i] = new[:, i]
    return out


def judged(m):
    """True when a set can say how often a class is named wrongly: enough clips with it and without it."""
    return bool(m) and m.get("playing", 0) >= JUDGE_PLAYING and m.get("not_playing", 0) >= JUDGE_ABSENT


def choose(z):
    """Bars and the shown classes. The real OpenMIC test songs decide every class they can judge; a class they
    cannot (the sections: OpenMIC never says a section is absent) is decided on the held-out Slakh songs,
    with its bar set on Slakh validation songs alone, so OpenMIC clips that can only be right do not flatter it."""
    n = len(z["valid_known"]) // len(ha.HOW)
    church = (ha.HOW.index("church") * n, (ha.HOW.index("church") + 1) * n)
    ha.PRECISION = VALID_BAR
    v = mixed(z, "valid", church)
    vy, vk = z["valid_y"][church[0] : church[1]], z["valid_known"][church[0] : church[1]]
    bars = {c: ha.pick(v[:, i], vy[:, i], vk[:, i]) for i, c in enumerate(ha.CLASSES)}
    t = mixed(z, "test_church")
    has_slakh = "slakh_test_church_y" in z.files
    if has_slakh:
        sv, st = mixed(z, "slakh_valid_church"), mixed(z, "slakh_test_church")
    shown, figures = {}, {}
    for i, c in enumerate(ha.CLASSES):
        m = ha.measure(t[:, i], z["test_church_y"][:, i], z["test_church_known"][:, i], bars[c])
        figures[c] = {"bar": bars[c], "test_church": m, "decided_on": "OpenMIC church test"}
        if judged(m):
            shown[c] = bars[c] if (m.get("passes") and m["right_when_named"] >= SHOWN_BAR) else None
        elif has_slakh:
            bar = ha.pick(sv[:, i], z["slakh_valid_church_y"][:, i], z["slakh_valid_church_known"][:, i])
            ms = ha.measure(st[:, i], z["slakh_test_church_y"][:, i], z["slakh_test_church_known"][:, i], bar)
            figures[c].update({"bar": bar, "slakh_test_church": ms, "decided_on": "Slakh church test"})
            shown[c] = bar if (judged(ms) and ms.get("passes") and ms["right_when_named"] >= SHOWN_BAR) else None
        else:
            figures[c]["decided_on"] = "no set can judge it"
            shown[c] = None
        if has_slakh and "slakh_test_church" not in figures[c]:
            figures[c]["slakh_test_church"] = ha.measure(st[:, i], z["slakh_test_church_y"][:, i], z["slakh_test_church_known"][:, i], bars[c])
    return shown, figures


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("results")
    ap.add_argument("out")
    ap.add_argument("--repo", required=True)
    ap.add_argument("--weights", required=True)
    args = ap.parse_args(argv)
    import torch

    os.makedirs(args.out, exist_ok=True)
    z = np.load(os.path.join(args.results, "scores.npz"))
    shown, figures = choose(z)
    ear = ha.Ear(args.repo, args.weights)
    ear.model.load_state_dict(torch.load(os.path.join(args.results, "ear.pt"), map_location="cpu"))
    m = ear.model.eval()
    # For each instrument, the AudioSet outputs that read it; an instrument with none keeps its own output.
    index = [ear.audioset[c] for c in ha.CLASSES]
    width = max(len(ix) for ix in index)
    gather = torch.tensor([ix + [ix[0]] * (width - len(ix)) if ix else [0] * width for ix in index])
    has = torch.tensor([1.0 if ix else 0.0 for ix in index])

    class Phone(torch.nn.Module):
        def __init__(self):
            super().__init__()
            self.m = m
            self.register_buffer("gather", gather)
            self.register_buffer("has", has)

        def forward(self, audio):
            head, audioset = self.m(audio)
            # The strongest AudioSet class of each instrument, as a log-odds, averaged with the new output.
            old = audioset[:, self.gather].max(dim=2).values
            return torch.sigmoid(head + self.has * (old - head) / 2)

    phone = Phone().eval()
    x = torch.randn(2, 10 * ha.RATE) * 0.1
    with torch.no_grad():
        head, audioset = m(x)
        ref = []
        hp, ap_ = torch.sigmoid(head).numpy(), torch.sigmoid(audioset).numpy()
        for i, c in enumerate(ha.CLASSES):
            old = ap_[:, ear.audioset[c]].max(axis=1) if ear.audioset[c] else hp[:, i]
            ref.append(1 / (1 + np.exp(-(logit(hp[:, i]) + logit(old)) / 2)) if ear.audioset[c] else hp[:, i])
        diff = float(np.abs(np.stack(ref, 1) - phone(x).numpy()).max())
    print(f"phone graph against the combination used to choose the bars: max difference {diff:.2e}", flush=True)
    if diff > 1e-3:
        raise SystemExit("the phone graph does not compute the combination the bars were chosen on")
    path = os.path.join(args.out, "hear-all.onnx")
    torch.onnx.export(phone, (torch.zeros(1, 10 * ha.RATE),), path, input_names=["audio"], output_names=["scores"],
                      dynamic_axes={"audio": {0: "n", 1: "t"}, "scores": {0: "n"}}, opset_version=17, dynamo=False)
    json.dump({"classes": ha.CLASSES, "thresholds": shown, "rate": ha.RATE}, open(os.path.join(args.out, "hear-all-classes.json"), "w"), indent=1)
    json.dump(figures, open(os.path.join(args.out, "whole-ear-choice.json"), "w"), indent=1)
    print("shown:", {c: round(t, 3) for c, t in shown.items() if t is not None}, flush=True)


if __name__ == "__main__":
    main()
