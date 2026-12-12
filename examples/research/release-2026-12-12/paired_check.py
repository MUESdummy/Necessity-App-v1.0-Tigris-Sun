"""Reproduce paired scores and resampling counts from out/trace.csv alone.

Run python3 paired_check.py after scoring. Uses only the standard library.
"""

import csv
import hashlib
import json
import math
import random
from collections import Counter
from itertools import product
from pathlib import Path


OUT = Path(__file__).resolve().parent / "out"
MODELS = "flat momentum pressure stock trade joint open reverse".split()
KEYS = list(product(("gas", "oil"), ("1", "3", "5")))
MONTHS = [f"{2005 + i // 12}-{i % 12 + 1:02d}" for i in range(261)]
RESOLVED = MONTHS[:-2]
TOL = 1e-12


def draws():
    """Build literal lists of sampled origins, including repeated observations."""
    n = len(RESOLVED)
    groups = [[i for i, t in enumerate(RESOLVED) if int(t[:4]) == year]
              for year in range(2005, 2027)]
    year_rng, block_rng = random.Random(121201), random.Random(121202)
    samples = {"years": [], "blocks": []}
    for _ in range(800):
        years = [groups[year_rng.randrange(len(groups))] for _ in groups]
        samples["years"].append([i for group in years for i in group])
        months = []
        while len(months) < n:
            start = block_rng.randrange(n)
            months.extend((start + k) % n for k in range(12))
        samples["blocks"].append(months[:n])

    # Reference hashes from counting year multiplicities and block visits directly.
    expected = {
        "years": "0276f808bbbcba211c14c10ce447371f3f50aebc0270d58269f4ed841864d2e1",
        "blocks": "21467e87bfba933461a0427b6242cdefadaedc8b4eaee546fd03b9f1d880f1b5",
    }
    for family, sample in samples.items():
        digest = hashlib.sha256()
        for indices in sample:
            counts = Counter(indices)
            digest.update(bytes(counts[i] for i in range(n)))
        if digest.hexdigest() != expected[family]:
            raise ValueError(f"Unexpected {family} weights")
    return samples


def read_trace():
    panels = {key: {} for key in KEYS}
    with (OUT / "trace.csv").open(newline="", encoding="utf-8") as source:
        for row in csv.DictReader(source):
            panel = panels[row["field"], row["threshold"]]
            t = row["month"]
            if t in panel or bool(row["target"]) != (t in RESOLVED):
                raise ValueError(f"Duplicate or unexpected target status at {t}")
            panel[t] = row
    for key, panel in panels.items():
        if sorted(panel) != MONTHS:
            raise ValueError(f"Incomplete monthly panel for {key}")
    return panels


def loss_vectors(panel):
    vectors = {loss: {m: [] for m in MODELS} for loss in ("mae", "interval")}
    for i, t in enumerate(RESOLVED):
        row = panel[t]
        anchor, target = float(row["anchor"]), float(row["target"])
        if not (0 < anchor < math.inf and 0 < target < math.inf):
            raise ValueError(f"Invalid price at {t}")
        # Observation j first enters calibration at origin j + 2.
        ready = i >= 25
        for m in MODELS:
            prediction = float(row[m])
            vectors["mae"][m].append(abs(target - prediction) / anchor)
            lo, hi = row[m + "_lo"], row[m + "_hi"]
            if bool(lo) != ready or bool(hi) != ready:
                raise ValueError(f"Unexpected interval availability for {m} at {t}")
            score = None
            if ready:
                lo, hi = float(lo), float(hi)
                if not 0 <= lo <= prediction <= hi < math.inf:
                    raise ValueError(f"Invalid interval for {m} at {t}")
                score = (hi - lo + 10 * max(lo - target, target - hi, 0)) / anchor
            vectors["interval"][m].append(score)
    return vectors


def paired_means(loss, indices):
    # All models share the availability mask, checked in loss_vectors.
    usable = [i for i in indices if loss["joint"][i] is not None]
    if not usable:
        return {}
    return {m: math.fsum(values[i] for i in usable) / len(usable)
            for m, values in loss.items()}


def wins(vectors, indices):
    for loss in vectors.values():
        means = paired_means(loss, indices)
        if not means or any(means[m] - means["joint"] <= TOL
                            for m in MODELS if m != "joint"):
            return False
    return True


def main():
    samples = draws()
    reference = json.loads((OUT / "scores.json").read_text(encoding="utf-8"))
    reported = json.loads((OUT / "resampling.json").read_text(encoding="utf-8"))
    counts = {"gas": {}, "oil": {}}
    for (field, cutoff), panel in read_trace().items():
        vectors = loss_vectors(panel)
        for metric, loss in vectors.items():
            for m, value in paired_means(loss, range(len(RESOLVED))).items():
                expected = reference[field][cutoff]["full"][m][metric]
                if not math.isclose(value, expected, rel_tol=0, abs_tol=TOL):
                    raise ValueError(f"{field} {cutoff}% {m} {metric}: {value} vs {expected}")
        counts[field][cutoff] = {
            family: sum(wins(vectors, indices) for indices in sample)
            for family, sample in samples.items()
        }
    if counts != reported or any(type(reported[field][cutoff][family]) is not int
                                 for field, cutoff in KEYS for family in samples):
        raise ValueError(f"Recomputed {counts}, found {reported}")
    print("Verified 96 full-sample scores and 12 paired resampling counts.")
    print(json.dumps(counts, indent=2))


if __name__ == "__main__":
    main()
