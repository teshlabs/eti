"""Splits by church, so no church is ever in two sets.

A model that has heard a church's piano and room in training will look good on that church's
test clips without having learned anything general. Whole churches go to one side only.
"""

import numpy as np


def split_by_church(churches, test_fraction=0.2, val_fraction=0.2, seed=0):
    """Return {"train": set, "val": set, "test": set} of church names.

    Needs at least three churches, one for each side. Every side gets at least one.
    """
    names = sorted(set(churches))
    if len(names) < 3:
        raise ValueError(f"Need at least 3 churches to split by church, got {len(names)}")
    rng = np.random.default_rng(seed)
    order = list(rng.permutation(names))
    n_test = max(1, round(len(names) * test_fraction))
    n_val = max(1, round(len(names) * val_fraction))
    if n_test + n_val >= len(names):
        n_test, n_val = 1, 1
    test = set(order[:n_test])
    val = set(order[n_test : n_test + n_val])
    train = set(order[n_test + n_val :])
    return {"train": train, "val": val, "test": test}


def assign(clips, split):
    """Group clip records (dicts with a "church" key) into train, val and test lists."""
    out = {"train": [], "val": [], "test": []}
    for clip in clips:
        for name, churches in split.items():
            if clip["church"] in churches:
                out[name].append(clip)
                break
    return out


def assert_no_leak(split):
    seen = {}
    for name, churches in split.items():
        for church in churches:
            if church in seen:
                raise AssertionError(f"{church} is in both {seen[church]} and {name}")
            seen[church] = name
