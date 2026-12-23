"""The light splitter: how loud each part is in the room, from the phone's sound, small enough for a phone.

It never rebuilds audio. For every mel band and moment it says what share of the room's sound belongs to
each of Etí's six parts (and to the rest of the room: crowd, fans, people singing along), and it says how
the phone has coloured the room's spectrum, so shares can be turned into each part's level as the
congregation hears it. Both answers come from one small convolutional network over the log-mel spectrum.
"""

from __future__ import annotations

from typing import Dict

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

from .splitter_data import BLOCK, MOMENTS, N_MELS, PARTS, VOICES

OUT = len(PARTS) + 1  # six parts and the rest of the room
FLOOR_DB = -40.0  # shares below this are as good as absent; no level call is ever made down there


class Block(nn.Module):
    def __init__(self, i: int, o: int, dilation: int = 1):
        super().__init__()
        self.c1 = nn.Conv2d(i, o, 3, padding=(1, dilation), dilation=(1, dilation))
        self.b1 = nn.BatchNorm2d(o)
        self.c2 = nn.Conv2d(o, o, 3, padding=1)
        self.b2 = nn.BatchNorm2d(o)

    def forward(self, x):
        return F.elu(self.b2(self.c2(F.elu(self.b1(self.c1(x))))))


class LevelSplitter(nn.Module):
    def __init__(self, width=(16, 32, 64, 128)):
        super().__init__()
        self.down = nn.ModuleList()
        c = 1
        for w in width:
            self.down.append(Block(c, w))
            c = w
        # Wider time context at the bottom: an instrument is told apart by how it moves over a second or
        # two (strums, chords, a kit's pattern), not by one frame.
        self.context = nn.Sequential(Block(c, c, dilation=2), Block(c, c, dilation=4))
        self.up = nn.ModuleList()
        self.upconv = nn.ModuleList()
        for w in reversed(width[:-1]):
            self.upconv.append(nn.ConvTranspose2d(c, w, 2, stride=2))
            self.up.append(Block(2 * w, w))
            c = w
        self.share = nn.Conv2d(c, OUT, 1)
        self.eq = nn.Linear(width[-1], N_MELS)
        # What is happening, from the same ear: the moment, and how many voices sing. Both read the whole
        # window (tempo, how busy and loud it is, which parts play), so they sit on the pooled bottom layer.
        self.moment = nn.Linear(width[-1], len(MOMENTS))
        self.voices = nn.Linear(width[-1], len(VOICES))

    def forward(self, logmel):
        """logmel [batch, bands, frames] -> shares [batch, 7, bands, frames], phone colouring [batch, bands] in dB,
        moment scores [batch, moments] and voice-count scores [batch, 4] (logits)."""
        t = logmel.shape[-1]
        k = 2 ** (len(self.down) - 1)
        h = F.pad(logmel, (0, (-t) % k)).unsqueeze(1)
        skips = []
        for i, blk in enumerate(self.down):
            h = blk(h)
            if i < len(self.down) - 1:
                skips.append(h)
                h = F.max_pool2d(h, 2)
        h = self.context(h)
        pooled = h.mean(dim=(2, 3))
        eq = self.eq(pooled)
        moment = self.moment(pooled)
        voices = self.voices(pooled)
        for up, blk in zip(self.upconv, self.up):
            h = up(h)
            s = skips.pop()
            h = blk(torch.cat([s, h[:, :, : s.shape[2], : s.shape[3]]], dim=1))
        shares = torch.softmax(self.share(h), dim=1)[..., :t]
        return shares, eq - eq.mean(dim=1, keepdim=True), moment, voices


def phone_power(logmel: torch.Tensor) -> torch.Tensor:
    return torch.pow(10.0, logmel.float())


def pool_blocks(x: torch.Tensor, nb: int) -> torch.Tensor:
    return x[..., : nb * BLOCK].reshape(*x.shape[:-1], nb, BLOCK).sum(-1)


def block_shares(shares: torch.Tensor, logmel: torch.Tensor, nb: int) -> torch.Tensor:
    """Each part's share of a block, weighting every frame by how much sound it carries."""
    m = phone_power(logmel).unsqueeze(1)
    return pool_blocks(shares * m, nb) / (pool_blocks(m, nb) + 1e-12)


def targets(truth_db: torch.Tensor):
    """From the answer key: each part's share of the room per block in dB, and the phone's colouring."""
    t = truth_db.float()
    room = torch.pow(10.0, t[:, :OUT] / 10).sum(1, keepdim=True)
    share_db = 10 * torch.log10(torch.pow(10.0, t[:, :OUT] / 10) / (room + 1e-12) + 1e-12)
    room_db = 10 * torch.log10(room[:, 0] + 1e-12)
    eq = (room_db - t[:, -1]).mean(-1)
    return share_db, eq - eq.mean(dim=1, keepdim=True), room_db


def label_loss(moment, voices, moment_t, voices_t):
    """Moment and voice count, each a plain classification; -1 marks a scene without that label."""
    loss = torch.zeros(())
    if (moment_t >= 0).any():
        loss = loss + F.cross_entropy(moment[moment_t >= 0], moment_t[moment_t >= 0])
    if (voices_t >= 0).any():
        loss = loss + F.cross_entropy(voices[voices_t >= 0], voices_t[voices_t >= 0])
    return loss


def loss_fn(shares, eq, logmel, truth_db):
    nb = truth_db.shape[-1]
    share_db_t, eq_t, room_db = targets(truth_db)
    est = 10 * torch.log10(block_shares(shares, logmel, nb) + 1e-12)
    # Bands that carry the room's sound count most; a band 50 dB below the loudest one hardly counts.
    top = room_db.amax(dim=(1, 2), keepdim=True)
    w = torch.clamp((room_db - top + 50) / 50, 0.05, 1.0).unsqueeze(1)
    share_loss = (w * (est.clamp(min=FLOOR_DB) - share_db_t.clamp(min=FLOOR_DB)).abs()).sum() / (w.sum() * OUT)
    eq_loss = (eq - eq_t).abs().mean()
    return share_loss + 0.5 * eq_loss, {"share": float(share_loss), "eq": float(eq_loss)}


def levels(shares: torch.Tensor, eq: torch.Tensor, logmel: torch.Tensor, nb: int) -> torch.Tensor:
    """Each part's level in the room over the clip, in dB on a scale shared by the parts of one clip."""
    m = pool_blocks(phone_power(logmel), nb)  # [batch, bands, blocks]
    room = m * torch.pow(10.0, eq / 10).unsqueeze(-1)
    p = block_shares(shares, logmel, nb) * room.unsqueeze(1)
    return 10 * torch.log10(p.sum(dim=(2, 3)) + 1e-12)


def true_levels(truth_db: np.ndarray) -> np.ndarray:
    """The key's level of each part (and the rest) over the clip, on the same footing as `levels`."""
    t = truth_db.astype(np.float64)
    return 10 * np.log10(np.power(10.0, t[:, :OUT] / 10).sum(axis=(2, 3)) + 1e-12)


def relative(lv: np.ndarray, against: str) -> Dict[str, np.ndarray]:
    """Each part against the whole band (the other parts, voice excluded) or against the voice."""
    out = {}
    power = np.power(10.0, lv / 10)
    for k, p in enumerate(PARTS):
        if against == "voice":
            if p == "voice":
                continue
            out[p] = lv[:, k] - lv[:, 0]
        else:
            others = [j for j, q in enumerate(PARTS) if q not in (p, "voice")]
            out[p] = lv[:, k] - 10 * np.log10(power[:, others].sum(1) + 1e-12)
    return out


class PhoneSplitter(nn.Module):
    """What ships to the phone: power spectrum frames in, each part's level and the moment out.

    The phone computes only the power spectrum (1024-point periodic Hann window, 256-sample hop, 16 kHz),
    which is easy to match exactly in TypeScript. The mel bands, the log, the level of each part and the
    class probabilities are all inside the model, so the app and the training can never drift apart.
    """

    def __init__(self, model: LevelSplitter, mel: np.ndarray):
        super().__init__()
        self.model = model
        self.register_buffer("mel", torch.tensor(mel, dtype=torch.float32))

    def forward(self, power):
        """power [1, 513, frames] -> levels_db [1, 7] (six parts and the rest of the room), moment [1, 5], voices [1, 4]."""
        m = torch.matmul(self.mel, power)
        logmel = torch.log10(m + 1e-10)
        logmel = logmel - logmel.mean(dim=(1, 2), keepdim=True)
        shares, eq, moment, voices = self.model(logmel)
        # The same as `levels`, but over the whole window at once, so no frame count has to be a multiple of a block.
        phone = torch.pow(10.0, logmel)
        room = phone * torch.pow(10.0, eq / 10).unsqueeze(-1)
        parts = (shares * room.unsqueeze(1)).sum(dim=(2, 3))
        levels = 10 * torch.log10(parts + 1e-12)
        return levels, torch.softmax(moment, dim=1), torch.softmax(voices, dim=1)


def export_phone_model(model: LevelSplitter, path: str, frames: int = 313) -> None:
    from .splitter_data import mel_filters

    wrapped = PhoneSplitter(model, mel_filters()).eval()
    torch.onnx.export(
        wrapped,
        torch.rand(1, 513, frames),
        path,
        input_names=["power"],
        output_names=["levels_db", "moment", "voices"],
        opset_version=17,
        dynamo=False,
        dynamic_axes={"power": {2: "frames"}},
    )
