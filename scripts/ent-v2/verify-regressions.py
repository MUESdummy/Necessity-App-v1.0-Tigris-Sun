"""Optional numerical cross-check on the original market panels with NumPy.

The production and experimental JavaScript fits use normal equations. Here we
solve rectangular least-squares problems with a ridge penalty appended as rows.
Independent threshold and path verification runs first. No network access.
"""
import csv
import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

from audit import H, audit, check, date_ms, digest

PRICES_PIN = "e2faf95127fc03bc5296013b7c7e25bebf225c57f4c366b99cc3b1137e2accfb"
CASES_PIN = "3e60a535002f1c27ecf5eeecb8ab44d2d57d32f6362349071e3c083d20d07f87"


def pressure(panel, sources):
    # Average within each family first, then give each family one vote.
    groups = defaultdict(list)
    groups["spot"] = [4, 5]
    for j, source in enumerate(sources, 7):
        groups[source["family"]].append(j)
    blocks = np.stack([panel[:, ids].mean(axis=1) for ids in groups.values()], axis=1)
    support = .2 + blocks.clip(0).mean(axis=1) / 3
    disruption = .2 + (-blocks).clip(0).mean(axis=1) / 3
    disruption += (blocks.std(axis=1) + panel[:, 6].clip(0)) / 12
    return support / (disruption + .05)


def design(prefix, tau, boundary):
    x = prefix[:, 4:]
    blocks = prefix[:, 1]
    decay = 2 ** (-1 / 7)
    memory = np.zeros((len(prefix), 2))
    velocity = np.zeros_like(tau)
    acceleration = np.zeros_like(tau)
    duration = np.ones_like(tau)
    side = np.where(tau >= boundary, 1, -1)
    # Use convolution instead of a recursive memory update. Restart after gaps.
    check(np.all(np.diff(blocks) >= 0), "reused history block")
    for block in np.unique(blocks):
        j = np.flatnonzero(blocks == block)
        velocity[j[1:]] = np.diff(tau[j])
        acceleration[j[2:]] = np.diff(tau[j], n=2)
        changed = np.r_[True, np.diff(side[j]) != 0]
        starts = np.maximum.accumulate(np.where(changed, np.arange(len(j)), 0))
        duration[j] = np.arange(1, len(j) + 1) - starts
        kernel = (1 - decay) * decay ** np.arange(len(j))
        for k, cutoff in enumerate((boundary, 1.0)):
            memory[j, k] = np.convolve(np.tanh(tau[j] - cutoff), kernel)[:len(j)]
    full = np.column_stack([
        x, np.log(tau), np.log(tau / boundary).clip(0), memory[:, 0] * x[:, 0],
        tau - boundary, velocity, acceleration, side * np.log1p(duration), memory[:, 0],
        np.log(tau).clip(0), memory[:, 1] * x[:, 0],
    ])
    p = x.shape[1]
    return {
        "standard": x, "ratio": full[:, :p + 1], "hinge": full[:, :p + 2],
        "ent": full[:, :p + 3], "dynamics": full[:, :p + 8],
        "placebo": np.column_stack([full[:, :p + 1], full[:, -2:]]),
    }


def estimate(x, idx, y, close, scale):
    sd = np.maximum(.1, x[idx].std(axis=0))
    z = ((x - x[idx].mean(axis=0)) / sd).clip(-5, 5)
    z -= z[idx].mean(axis=0)
    d = z.shape[1]
    augmented = np.vstack((z[idx], np.eye(d) * np.sqrt(.18 * len(y))))
    response = np.r_[y - y.mean(), np.zeros(d)]
    coefficients, _, rank, _ = np.linalg.lstsq(augmented, response, rcond=None)
    check(rank == d, "rank-deficient fit")
    return close * np.exp(scale * np.clip(y.mean() + z[-1] @ coefficients, -6, 6))


def verify(folder, panels):
    check(digest((folder / "cases.csv").read_bytes()) == CASES_PIN, "changed cases")
    frozen = (folder / "forecasts.json").read_bytes()
    check(digest(frozen) == PRICES_PIN, "changed forecasts")
    audit(folder, panels)
    by_symbol = defaultdict(list)
    with (folder / "cases.csv").open() as stream:
        for r in csv.DictReader(stream):
            by_symbol[r["symbol"]].append((r["origin"], float(r["threshold"]), r))
    for f in json.loads(frozen)["forecasts"]:
        by_symbol[f["symbol"]].append((f["asOf"], f["threshold"], f["prices"]))

    errors = defaultdict(list)
    for symbol, points in by_symbol.items():
        data = json.loads((panels / (symbol + ".json")).read_bytes())
        rows = data["rows"]
        dates = [date_ms(r[0]) for r in rows]
        for origin, boundary, expected in points:
            prefix = np.asarray(rows[:dates.index(origin) + 1], dtype=float)
            tau = pressure(prefix, data["receipt"]["sources"])
            blocks, prices, scales = prefix[:, 1:4].T
            idx = np.flatnonzero(blocks[H:] == blocks[:-H])
            check(len(idx) >= 120, "short training history")
            y = (np.log(prices[idx + H] / prices[idx]) / scales[idx]).clip(-8, 8)
            for model, x in design(prefix, tau, boundary).items():
                price = estimate(x, idx, y, prices[-1], scales[-1])
                err = abs(float(price) / float(expected[model]) - 1)
                check(err < 1e-9, f"price mismatch {symbol} {origin} {model}")
                errors[model].append(err)
    check(len(errors) == 6 and all(len(v) == 731 for v in errors.values()), "incomplete replay")
    return {k: {"estimates": len(v), "maxRelativeDifference": max(v)} for k, v in errors.items()}


if __name__ == "__main__":
    check(__debug__ and len(sys.argv) == 3, "usage: python3 verify-regressions.py RESULTS_DIR PANEL_DIR")
    print(json.dumps(verify(*map(Path, sys.argv[1:])), indent=2, allow_nan=False))
