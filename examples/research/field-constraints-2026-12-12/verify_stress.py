#!/usr/bin/env python3
"""Independently verify the published field stress tests. Requires NumPy.

Usage: python verify_stress.py runs
Inputs: forecasts.csv (generated with --details), deletions.csv and results.json.
No study modules are imported. This checks scoring of frozen forecasts, not their
construction. The archive publishes deletion losses and reweight summaries only.
"""
import argparse
import csv
import hashlib
import json
import math
from pathlib import Path

import numpy as np

MODELS = ('A', 'B', 'persistent', 'raw', 'magnitude', 'reverse',
          'lagRaw', 'lagPersistent', 'altRaw', 'altPersistent')
METRICS = ('point', 'interval')
CASES = {'commodity': 1120, 'market': 486, 'economy': 1205}
DRAWS = 800
TIE = 1e-10


def check(condition, where):
    if not condition:
        raise ValueError(f'Verification failed at {where}')


def compare(expected, actual, where, digits=10):
    """Allow half a unit of the last published digit plus floating point noise."""
    if isinstance(expected, dict):
        check(expected.keys() == actual.keys(), f'{where} keys')
        for k, v in expected.items():
            compare(v, actual[k], f'{where}/{k}', digits)
    elif isinstance(expected, (float, np.floating)):
        unit = 10.0 ** (math.floor(math.log10(abs(expected))) + 1 - digits) if expected else 0
        noise = (2e-12 if digits == 10 else 2e-14) * max(1, abs(expected))
        check(abs(expected - actual) <= unit / 2 + noise,
              f'{where}: calculated {expected}, reported {actual}')
    else:
        check(expected == actual, f'{where}: calculated {expected}, reported {actual}')


def load_csv(path, columns):
    out = {}
    with path.open(encoding='utf-8', newline='') as stream:
        for row in csv.DictReader(stream):
            key = tuple(row[k] for k in columns)
            check(key not in out, f'{path.name} duplicate {key}')
            out[key] = row
    return out


def loss_arrays(rows, field, names, cases):
    """Build observation-by-model arrays from forecasts and verify row-level losses."""
    table = [[rows.pop((field, *c, m)) for m in names] for c in cases]

    def numeric(column, optional=False):
        def parse(value):
            if value == '' and optional:
                return np.nan
            number = float(value)
            check(math.isfinite(number), (field, column, value))
            return number

        return np.array([[parse(r[column]) for r in row] for row in table])

    y, ref, p = map(numeric, ('actual', 'reference', 'point'))
    check(np.all(y == y[:, :1]) and np.all(ref == p[:, :1]), (field, 'shared inputs'))
    prices = field != 'economy'
    if prices:
        check(np.all((y > 0) & (p > 0)), (field, 'price domain'))
    point = abs(y - p) / (y / 100 if prices else 1)
    lo, hi = numeric('low', True), numeric('high', True)
    band = np.isfinite(lo[:, :1])
    calibration = numeric('calibration')
    check(np.all(calibration == calibration[:, :1]) and np.all((calibration >= 4) == band),
          (field, 'calibration mask'))
    check(np.all(np.isfinite(lo) == band) and np.all(np.isfinite(hi) == band)
          and np.all(~band | ((lo <= p) & (p <= hi))), (field, 'interval mask'))
    outside = np.maximum(lo - y, 0) + np.maximum(y - hi, 0)
    interval = (hi - lo + 10 * outside) / (ref if prices else 1)
    for label, values in zip(METRICS, (point, interval)):
        np.testing.assert_allclose(values, numeric(label + 'Loss', label == 'interval'),
                                   rtol=2e-15, atol=0, equal_nan=True, err_msg=field + '/' + label)
    return point, interval


def multipliers(blocks):
    """Generate the specified SHA-256 midpoint uniforms, then transform in bulk."""
    def prefix(i, block):
        raw = f'ENT-2026-12-12-fields|{i}|{block}'.encode()
        return int(hashlib.sha256(raw).hexdigest()[:13], 16)

    bits = np.array([[prefix(i, b) for b in blocks] for i in range(DRAWS)], dtype=float)
    return -np.log((bits + 0.5) * 2.0**-52)


def score(loss, series, period, weights):
    """Normalize within each series, then assign equal weight to retained series."""
    use = np.isfinite(loss[:, 0])
    s, b, values = series[use], period[use], loss[use]
    starts = np.r_[0, 1 + np.flatnonzero(np.diff(s))]
    keys = s[starts]
    # Repeated targets in the same calendar month share a weight, even within a series.
    w = weights[:, b]
    sums = np.add.reduceat(w, starts, axis=1)
    remaining = (sums > 0).sum(axis=1)
    check(np.all(remaining > 0), 'empty calendar fold')
    norm = np.repeat(sums, np.diff(np.r_[starts, len(s)]), axis=1)
    w /= np.where(norm > 0, norm, 1)
    scores = (w @ values) / remaining[:, None]

    # For series deletions, average only the other series' unweighted means.
    means = np.add.reduceat(values, starts, axis=0) / sums[0, :, None]
    keep = np.arange(series.max() + 1)[:, None] != keys
    count = keep.sum(axis=1)
    check(np.all(count > 0), 'empty series fold')
    deleted = (keep @ means) / count[:, None]
    return np.vstack((scores, deleted)), np.r_[remaining, count]


def summary(loss):
    """Input axes are fold, metric and model. Select A or B afresh for each metric."""
    best = loss[:, :, :2].min(axis=2, keepdims=True)
    check(np.all(best > 0), 'control loss')
    gain = (best - loss[:, :, 2:]) * 100 / best
    models = {}
    for model, g in zip(MODELS[2:], gain.transpose(2, 0, 1)):
        item = models[model] = dict(jointWins=int((g > TIE).all(axis=1).sum()),
                                    joint20=int((g >= 20).all(axis=1).sum()))
        for metric, x in zip(METRICS, g.T):
            item[metric] = dict(min=x.min(), median=np.median(x), max=x.max(),
                                wins=int((x > TIE).sum()), ties=int((abs(x) <= TIE).sum()))
    return dict(n=len(loss), models=models)


def rebuild(rows, field, reported):
    cases = sorted({(k, o, t) for f, k, o, t, _ in rows if f == field})
    check(len(cases) == CASES[field], f'{field} case count')
    names = MODELS + ('median6',) + (('recordedENT',) if field == 'market' else ())
    points, bands = loss_arrays(rows, field, names, cases)
    keys, s = np.unique([k for k, _, _ in cases], return_inverse=True)
    blocks, b = np.unique([t[:7] for _, _, t in cases], return_inverse=True)
    # Row zero is the full sample, followed by calendar omissions and all 800 draws.
    weights = np.vstack((np.ones(len(blocks)), 1 - np.eye(len(blocks)), multipliers(blocks)))
    scores, counts = zip(*(score(v, s, b, weights) for v in (points, bands)))
    loss, nseries = np.stack(scores, axis=1), np.stack(counts, axis=1)
    baseline = reported['all']
    compare(set(names), set(baseline['scores']), field + '/models')
    for i, metric in enumerate(METRICS):
        for j, name in enumerate(names):
            compare(loss[0, i, j], baseline['scores'][name][metric], f'{field}/{name}/{metric}')
    for key, n in dict(n=len(cases), periods=len(blocks), series=len(keys),
                       intervals=int(np.isfinite(bands[:, 0]).sum()),
                       intervalSeries=int(nseries[0, 1])).items():
        compare(n, baseline[key], f'{field}/{key}')
    return keys.tolist(), blocks.tolist(), loss[:, :, :len(MODELS)], nseries


def verify(directory):
    reports = json.loads((directory / 'results.json').read_text(encoding='utf-8'))
    forecasts = load_csv(directory / 'forecasts.csv', ('field', 'key', 'origin', 'target', 'model'))
    deleted = load_csv(directory / 'deletions.csv', ('field', 'leaveOut', 'omitted', 'metric'))
    check(reports.keys() == CASES.keys(), 'field list')
    nrows, ndeleted = len(forecasts), len(deleted)
    for field, report in reports.items():
        keys, blocks, loss, counts = rebuild(forecasts, field, report)
        start = 1 + len(blocks)
        cuts = {'block': slice(1, start), 'reweight': slice(start, start + DRAWS),
                'key': slice(start + DRAWS, None)}
        test = {kind: summary(loss[sl]) for kind, sl in cuts.items()}
        compare(dict(blocks=blocks, **test), report['stress'], field + '/stress')
        for kind, labels in [('block', blocks), ('key', keys)]:
            for i, label in enumerate(labels, start=cuts[kind].start):
                for j, metric in enumerate(METRICS):
                    index = (field, kind, label, metric)
                    row = deleted.pop(index)
                    compare(int(counts[i, j]), int(row['nSeries']), str(index))
                    for m, v in zip(MODELS, loss[i, j]):
                        compare(v, float(row[m]), f'{index}/{m}', digits=12)
        wins = [test[k]['models']['persistent']['jointWins'] for k in ('block', 'key', 'reweight')]
        print(f'{field} persistent joint wins: {wins[0]}/{len(blocks)} calendar, '
              f'{wins[1]}/{len(keys)} series, {wins[2]}/{DRAWS} reweightings')
    check(not forecasts and not deleted, 'unexpected forecast or deletion keys')
    print(f'PASS: {nrows} forecast rows, {ndeleted * len(MODELS)} deletion losses, '
          f'{len(CASES) * 3 * (len(MODELS)-2)} model summaries.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path, help='directory of detailed study outputs')
    verify(parser.parse_args().directory)
