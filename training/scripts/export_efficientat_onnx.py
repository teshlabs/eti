"""Exports an EfficientAT MobileNet (mn10_as and smaller) to ONNX with its front end inside the graph.

EfficientAT (Schmid, Koutini and Widmer, "Efficient Large-Scale Audio Tagging via Transformer-to-CNN
Knowledge Distillation", ICASSP 2023; https://github.com/fschmid56/EfficientAT, MIT licence) ships
pretrained AudioSet weights on its GitHub releases. Its front end (pre-emphasis, STFT, Kaldi mel
banks, log, fixed normalisation) is written with torch.stft and torchaudio, which ONNX Runtime Web does
not run, so the STFT is rebuilt here as a strided convolution with fixed cosine and sine kernels. The
graph then takes raw 32 kHz audio and returns the 527 AudioSet scores and the pooled embedding, and the
app needs no front-end code of its own for it.

    python training/scripts/export_efficientat_onnx.py REPO_DIR WEIGHTS.pt NAME OUT.onnx [--width 1.0]

The script checks the exported graph against the original PyTorch model (front end and network) on
random audio and on a sine, and fails if they differ by more than 1e-4.
"""

import argparse
import os
import sys

import numpy as np
import torch
import torch.nn as nn

WINDOW_SECONDS = 0.96
RATE = 32000


class ConvFrontEnd(nn.Module):
    """AugmentMelSTFT in evaluation mode, built only from operators ONNX Runtime Web runs."""

    def __init__(self, mel_basis, n_fft=1024, win_length=800, hop=320):
        super().__init__()
        window = torch.hann_window(win_length, periodic=False)
        pad = (n_fft - win_length) // 2
        window = nn.functional.pad(window, (pad, n_fft - win_length - pad))  # torch.stft centres a short window
        k = torch.arange(n_fft // 2 + 1, dtype=torch.float64)[:, None]
        n = torch.arange(n_fft, dtype=torch.float64)[None, :]
        angle = 2 * np.pi * k * n / n_fft
        self.register_buffer("cos", (torch.cos(angle) * window).float()[:, None, :])
        self.register_buffer("sin", (-torch.sin(angle) * window).float()[:, None, :])
        self.register_buffer("mel", mel_basis.float())
        self.register_buffer("pre", torch.tensor([[[-0.97, 1.0]]]))
        self.n_fft = n_fft
        self.hop = hop

    def forward(self, audio):
        x = nn.functional.conv1d(audio.unsqueeze(1), self.pre)
        x = nn.functional.pad(x, (self.n_fft // 2, self.n_fft // 2), mode="reflect")
        re = nn.functional.conv1d(x, self.cos, stride=self.hop)
        im = nn.functional.conv1d(x, self.sin, stride=self.hop)
        power = re * re + im * im  # [N, 513, T]
        mel = torch.matmul(self.mel, power)
        return ((mel + 1e-5).log() + 4.5) / 5.0


class Tagger(nn.Module):
    def __init__(self, front, net):
        super().__init__()
        self.front = front
        self.net = net

    def forward(self, audio):
        spec = self.front(audio).unsqueeze(1)
        logits, emb = self.net(spec)
        n = audio.shape[0]  # the network squeezes a batch of one away; keep the batch axis
        return torch.sigmoid(logits.reshape(n, -1)), emb.reshape(n, -1)


def build(repo, weights, name, width):
    sys.path.insert(0, repo)
    here = os.getcwd()
    os.chdir(repo)  # the package reads its class list by a relative path when imported
    from models.mn.model import get_model  # noqa: E402
    from models.preprocess import AugmentMelSTFT  # noqa: E402

    os.chdir(here)

    net = get_model(width_mult=width, pretrained_name=None)
    state = torch.load(weights, map_location="cpu")
    net.load_state_dict(state)
    net.eval()
    ref_front = AugmentMelSTFT(n_mels=128, sr=RATE, win_length=800, hopsize=320, n_fft=1024, freqm=0, timem=0, fmin=0.0, fmax=None, fmin_aug_range=10, fmax_aug_range=2000)
    ref_front.eval()
    import torchaudio

    fmax = RATE // 2 - 2000 // 2
    mel, _ = torchaudio.compliance.kaldi.get_mel_banks(128, 1024, RATE, 0.0, fmax, vtln_low=100.0, vtln_high=-500.0, vtln_warp_factor=1.0)
    mel = nn.functional.pad(mel, (0, 1), mode="constant", value=0)
    return Tagger(ConvFrontEnd(mel), net).eval(), ref_front, net


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("repo")
    ap.add_argument("weights")
    ap.add_argument("name")
    ap.add_argument("out")
    ap.add_argument("--width", type=float, default=1.0)
    args = ap.parse_args(argv)
    model, ref_front, net = build(args.repo, args.weights, args.name, args.width)
    n = int(WINDOW_SECONDS * RATE)
    rng = np.random.default_rng(0)
    t = np.arange(n) / RATE
    tests = np.stack([rng.standard_normal(n) * 0.1, 0.3 * np.sin(2 * np.pi * 440 * t)]).astype(np.float32)
    audio = torch.from_numpy(tests)
    with torch.no_grad():
        ours = model(audio)
        ref_logits, ref_emb = net(ref_front(audio).unsqueeze(1))
    diff = max(float((ours[0] - torch.sigmoid(ref_logits)).abs().max()), float((ours[1] - ref_emb).abs().max()))
    print(f"front end in the graph vs the original: max difference {diff:.2e}")
    if diff > 1e-4:
        raise SystemExit("the rebuilt front end does not match the original")
    torch.onnx.export(model, (audio,), args.out, input_names=["audio"], output_names=["scores", "embeddings"],
                      dynamic_axes={"audio": {0: "n"}, "scores": {0: "n"}, "embeddings": {0: "n"}}, opset_version=17, dynamo=False)
    import onnxruntime as ort

    sess = ort.InferenceSession(args.out, providers=["CPUExecutionProvider"])
    scores, emb = sess.run(None, {"audio": tests})
    d2 = max(float(np.abs(scores - ours[0].numpy()).max()), float(np.abs(emb - ours[1].numpy()).max()))
    print(f"ONNX vs PyTorch: max difference {d2:.2e}; embedding size {emb.shape[1]}")
    if d2 > 1e-4:
        raise SystemExit("the ONNX graph does not match PyTorch")


if __name__ == "__main__":
    main()
