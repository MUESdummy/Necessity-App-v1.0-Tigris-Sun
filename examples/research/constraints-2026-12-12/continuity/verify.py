"""Independent, read-only verification of the December 12 cross-field filter.

Use --stage-a before the stress trials. With no arguments require all 800.
No original solver or random generator is imported. The input panel and masks
are taken as supplied. This checks scoring and filter logic conditional on them.
"""
import argparse
import csv
import hashlib
import itertools
import json
import math
import re
import statistics
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

BASE = Path(__file__).resolve().parent
PIN = "4ae3311119282604dd15f00fc336d1c1076785ca6178a775d082f97b288498ab"
EXPECTED = {"market": 35, "commodity": 8, "economy": 121, "shipping": 4,
            "brent": 1, "yield": 1, "fx": 1, "gpr": 1}
PRICE = {"market", "commodity"}
FLOOR = {"shipping", "gpr"}
DECAY = 2.0**(-0.5)
N = 800


def require(test, reason):
    if not test:
        raise ValueError(reason)


def flag(x):
    v = str(x).lower()
    if v in ("true", "false"):
        return int(v == "true")
    n = float(v)
    require(n in (0, 1), "nonbinary indicator")
    return int(n)


def chronology(x):
    if re.fullmatch(r"\d+", x):
        return (int(x),)
    return tuple(int(part) for part in re.findall(r"\d+", x))


def read(name, required):
    with (BASE / name).open(encoding="utf-8-sig", newline="") as f:
        r = csv.DictReader(f, strict=True)
        require(r.fieldnames and set(required.split()).issubset(r.fieldnames)
                and len(r.fieldnames) == len(set(r.fieldnames)), "bad columns " + name)
        rows = list(r)
        require(rows and all(None not in x and None not in x.values()
                             for x in rows), "ragged " + name)
        return rows


class Compare:
    def __init__(self):
        self.tests = 0
        self.largest = 0.0

    def __call__(self, reported, expected, context):
        x, y = float(reported), float(expected)
        require(math.isfinite(x) and math.isfinite(y) and
                abs(x-y) <= 1e-10 * max(1.0, abs(y)),
                f"{context}: {x!r} vs recomputed {y!r}")
        self.tests += 1
        self.largest = max(self.largest, abs(x-y))

    def result(self):
        return dict(checked=self.tests, largestAbsoluteDeviation=self.largest)


def panel():
    require(hashlib.sha256((BASE/"protocol.lock").read_bytes()).hexdigest() == PIN,
            "changed protocol")
    rows = read("panel.csv", "field key origin target A B actual available")
    groups = defaultdict(list)
    for index, x in enumerate(rows):
        field = x["field"]
        tag = (field, x["key"])
        require(field in EXPECTED and x["key"] and chronology(x["origin"])
                and chronology(x["origin"]) < chronology(x["target"]), "bad panel key")
        if groups[tag]:
            prior = rows[groups[tag][-1]]
            require(chronology(prior["target"]) <= chronology(x["origin"]),
                    f"unresolved preceding target {tag}, {x['origin']}")
        for k in ("A", "B", "actual"):
            x[k] = float(x[k])
            require(math.isfinite(x[k]) and (x[k] > 0 or field not in PRICE)
                    and (x[k] >= 0 or field not in FLOOR), "panel value outside support")
        x["available"] = flag(x["available"])
        require(x["available"] or x["B"] == x["A"], "fallback mismatch")
        groups[tag].append(index)
    require(Counter(f for f, key in groups) == EXPECTED and
            sum(len(ix) for (f, k), ix in groups.items() if f == "market") == 696 and
            all(len(ix) > 6 for ix in groups.values()), "panel coverage")
    return rows, groups


def scalar_gate(window, memory):
    # Scalar enumeration for the original six-prior-outcome rule.
    ds = []
    for x in window:
        a = abs(x["actual"] - x["A"])
        b = abs(x["actual"] - x["B"])
        ds.append((a-b)/(a+b) if a+b else 0.0)

    def ratio(signs):
        v = [d * signs[j//2] for j, d in enumerate(ds)]
        s = 0.2 + math.fsum(max(0, d) for d in v)/6
        t = 0.2 + math.fsum(max(0, -d) for d in v)/6
        return s/(t + 0.05)

    tau = ratio([1, 1, 1])
    h = max(1.000000001, sorted(ratio(k) for k in itertools.product([-1, 1], repeat=3))[6])
    m = DECAY*memory + (1-DECAY)*math.tanh(tau/h - 1)
    gate = np.round(tau, 12) >= np.round(h, 12) and np.round(m, 12) > 0
    return tau, h, m, bool(gate and all(x["available"] for x in window))


def support(q, value, field):
    if field in PRICE:
        return value*math.exp(-q), value*math.exp(q)
    lo = value-q
    return max(0.0, lo) if field in FLOOR else lo, value+q


def stage(rows, groups):
    rec = read("points.csv", "field key origin target A B actual primary tau h memory active low high")
    point = {(x["field"], x["key"], x["origin"]): x for x in rec}
    require(len(rec) == len(point), "duplicate point")
    cmp = Compare()
    summary = defaultdict(lambda: defaultdict(list))
    counts = defaultdict(Counter)
    for (field, key), indices in groups.items():
        data = [rows[i] for i in indices]
        memory = 0.0
        scores = defaultdict(list)
        residuals = defaultdict(list)
        for i in range(6, len(data)):
            r = data[i]
            tag = (field, key, r["origin"])
            given = point.pop(tag)
            require(r["target"] == given["target"], "wrong target")
            tau, h, memory, ready = scalar_gate(data[i-6:i], memory)
            activate = int(ready and r["available"])
            estimate = r["B" if activate else "A"]
            for name, value in dict(A=r["A"], B=r["B"], actual=r["actual"],
                                    primary=estimate, tau=tau, h=h, memory=memory).items():
                cmp(given[name], value, str(tag)+" "+name)
            require(flag(given["active"]) == activate, "wrong activation "+str(tag))
            counts[field].update(scored=1, active=activate, available=r["available"],
                                 intervals=int(i >= 10))
            for k, value in (("A", r["A"]), ("B", r["B"]), ("primary", estimate)):
                y = r["actual"]
                price = field in PRICE
                delta = abs(y-value)
                scores[k].append(100*delta/y if price else delta)
                past = residuals[k]
                if len(past) >= 4:
                    order = (4*(len(past)+1)+4)//5
                    lo, hi = support(sorted(past)[order-1], value, field)
                    norm = r["A"] if price else 1
                    scores[k+"_interval"].append((hi-lo+10*max(lo-y, y-hi, 0))/norm)
                    scores[k+"_coverage"].append(float(lo <= y <= hi))
                    scores[k+"_width"].append((hi-lo)/norm)
                    if k == "primary":
                        cmp(given["low"], lo, str(tag)+" lower endpoint")
                        cmp(given["high"], hi, str(tag)+" upper endpoint")
                elif k == "primary":
                    require(given["low"] == given["high"] == "", "premature interval")
                past.append(abs(math.log(y/value)) if price else delta)
        for name, seq in scores.items():
            summary[field][name].append(statistics.fmean(seq))
    require(not point, "extra point records")
    result = {f: {**counts[f], "series": EXPECTED[f],
                  **{k: statistics.fmean(v) for k, v in summary[f].items()}}
              for f in EXPECTED}
    return dict(points=len(rec), comparison=cmp.result(), scores=result)


def vector_gate(d):
    # Across eight pair flips total absolute advantage V stays constant.
    # The ratio increases with signed sum Z. Second largest possible Z
    # equals the sum of absolute pair sums minus twice the smallest one.
    # Zero sums imply a tie and are retained with their full multiplicity.
    v = np.lib.stride_tricks.sliding_window_view(d, 6, axis=1)
    norm = np.sum(abs(v), axis=2)
    pair = abs(v[:, :, 0::2]+v[:, :, 1::2])
    z7 = pair.sum(axis=2) - 2*pair.min(axis=2)

    def ratio(z):
        return (2.4+norm+z)/(3.0+norm-z)

    tau = ratio(v.sum(axis=2))
    h = np.maximum(1.000000001, ratio(z7))
    response = np.tanh(tau/h-1)
    m = np.zeros(len(d))
    allowed = np.round(tau, 12) >= np.round(h, 12)
    for i in range(response.shape[1]):
        m = m*DECAY + (1-DECAY)*response[:, i]
        allowed[:, i] &= np.round(m, 12) > 0
    return allowed


def stress(rows, groups):
    with np.load(BASE/"shocks.npz", allow_pickle=False) as z:
        mask, delay, mode = [z[k] for k in ("mask", "delay", "mode")]
    require(mask.shape == (N, len(rows)) and np.all((mask == 0) | (mask == 1)) and
            delay.shape == mode.shape == (N,), "wrong stress arrays")
    require(Counter(zip(mode.tolist(), delay.tolist())) ==
            Counter({(m, e): 80 for m in range(5) for e in range(2)}), "unbalanced stress design")
    score = {f: np.zeros((N, 5)) for f in EXPECTED}
    n_scored = Counter()
    for (field, key), idx in groups.items():
        def values(name):
            return np.array([rows[i][name] for i in idx])
        a, b, y = [values(k) for k in ("A", "B", "actual")]
        available = values("available").astype(bool)
        hit = mask[:, idx].astype(bool)
        price = field in PRICE
        usable = np.broadcast_to(available, hit.shape).copy()
        usable &= ~(hit & (mode[:, None] < 3))
        old = hit & (mode[:, None] == 3)
        usable &= ~old | np.r_[False, available[:-1]]
        alternative = np.where(old, np.r_[0.0, b[:-1]], b)
        other = a*a/b if price else 2*a-b
        if field in FLOOR:
            other = np.maximum(0, other)
        alternative = np.where(hit & (mode[:, None] == 4), other, alternative)
        alternative = np.where(usable, alternative, a)
        err_a = abs(a-y)
        err_b = abs(alternative-y)
        d = np.divide(err_a-err_b, err_a+err_b,
                      out=np.zeros_like(err_b), where=(err_a+err_b) != 0)
        allowed = vector_gate(d)
        required = np.lib.stride_tricks.sliding_window_view(usable, 6, axis=1).all(axis=2)
        positions = np.arange(len(a)-6)[None, :] - delay[:, None].astype(int)
        ready = np.take_along_axis(allowed & required, np.maximum(positions, 0), axis=1)
        active = (positions >= 0) & ready & usable[:, 6:]
        primary = np.where(active, alternative[:, 6:], a[6:])
        coefficients = 100/y[6:] if price else 1
        norm = EXPECTED[field]
        score[field][:, 0] += np.mean(err_a[6:]*coefficients)/norm
        score[field][:, 1] += np.mean(err_b[:, 6:]*coefficients, axis=1)/norm
        score[field][:, 2] += np.mean(abs(primary-y[6:])*coefficients, axis=1)/norm
        score[field][:, 3] += active.sum(axis=1)
        score[field][:, 4] += usable[:, 6:].sum(axis=1)
        n_scored[field] += len(a)-6

    expected = {(i+1, f) for i in range(N) for f in EXPECTED}
    cmp = Compare()
    for row in read("trials.csv", "run field A B primary active available"):
        run, field = int(row["run"]), row["field"]
        require((run, field) in expected, "unexpected or duplicated trial")
        expected.remove((run, field))
        for j, col in enumerate(("A", "B", "primary", "active", "available")):
            cmp(row[col], score[field][run-1, j], f"trial {run} {field} {col}")
    require(not expected, "missing stress trials")
    result = {}
    for f, values in score.items():
        diff = values[:, 2] - values[:, 0]
        result[f] = dict(rowsPerTrial=n_scored[f], meanLossA=float(values[:, 0].mean()),
                         meanLossB=float(values[:, 1].mean()),
                         meanLossPrimary=float(values[:, 2].mean()),
                         active=int(values[:, 3].sum()), available=int(values[:, 4].sum()),
                         primaryBeatsA=int((diff < -1e-12).sum()),
                         primaryTiesA=int((abs(diff) <= 1e-12).sum()),
                         primaryWorseThanA=int((diff > 1e-12).sum()))
    return dict(runs=N, rows=N*len(EXPECTED), scores=result, comparison=cmp.result())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stage-a", action="store_true")
    args = parser.parse_args()
    rows, groups = panel()
    result = dict(protocol=PIN, inputRows=len(rows), stageA=stage(rows, groups))
    if not args.stage_a:
        result["stress"] = stress(rows, groups)
    result["status"] = "pass"
    print(json.dumps(result, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
