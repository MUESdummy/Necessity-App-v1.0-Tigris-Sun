"""Read-only check of the additional calendar weightings.

All score inputs are fixed by stage hashes. Reconstruct each interval from
earlier model residuals, then apply the supplied point and interval weights.
The calendar generator and original solver are never imported.
"""
import base64
import bisect
import csv
from collections import defaultdict
import datetime
import gzip
import hashlib
import itertools
import json
import math
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
N = 800
P = 3647
PIN = {
    'replication.lock': '7e28d00b30691076b27d9389e428aa8c24a38e7cda6061d739185df28d9fe494',
    'panel.csv': '891118e5a1cae95bc38504ebe7078b15d9f0dd299f322f6917a2d170422c88a3',
    'points.csv': '7404b64e481e59c41c96c7311b4144fbd0bee2162d786ac1a0507b27e3fc9b32',
    'inputs/cases.csv': '3e60a535002f1c27ecf5eeecb8ab44d2d57d32f6362349071e3c083d20d07f87',
    'inputs/shipping-publication.json': '276c51c2e0bc897516d6fb5eb3466cd15548188fd266ce88c6c0dada6ca8b3c3',
}
FIELDS = {'market': 35, 'economy': 121, 'commodity': 8, 'shipping': 4,
          'brent': 1, 'yield': 1, 'fx': 1, 'gpr': 1}
PRICE = {'market', 'commodity'}
GRID = list(itertools.product((1, 2, 4), (.05, .10), (6, 7, 8)))
METRICS = ('loss', 'interval', 'coverage')
MAIN = 'v2_0.05_7'
DESIGN = set(itertools.product((1, 2, 4, 8), (0, 1), range(100)))


def check(valid, reason):
    if not valid:
        raise ValueError(reason)


def records(path):
    with (ROOT / path).open(newline='') as f:
        r = csv.DictReader(f, strict=True)
        check(len(set(r.fieldnames)) == len(r.fieldnames), 'duplicate columns')
        for row in r:
            check(None not in row and None not in row.values(), 'ragged row')
            yield row


def inputs():
    for path, digest in PIN.items():
        check(hashlib.sha256((ROOT / path).read_bytes()).hexdigest() == digest, path)
    rows = list(records('points.csv'))
    series = defaultdict(lambda: defaultdict(list))
    for i, r in enumerate(rows):
        series[r['field']][r['key']].append(i)
    check(len(rows) == P and {f: len(v) for f, v in series.items()} == FIELDS, 'panel size')
    panel = defaultdict(list)
    for r in records('panel.csv'):
        panel[r['field'], r['key']].append(r)
    controls = {('market', r['symbol'], r['origin']): float(r['ent'])
                for r in records('inputs/cases.csv')}
    routes = json.loads((ROOT / 'inputs/shipping-publication.json').read_bytes())['routes']
    for key, route in routes.items():
        raw = json.loads(gzip.decompress(base64.b64decode(route['gzip'])))['features']
        daily = {datetime.date.fromisoformat(z['attributes']['date']): z['attributes']['n_total']
                 for z in raw}
        for idx in series['shipping'][key]:
            date = rows[idx]['origin']
            end = datetime.date.fromisoformat(date)
            controls['shipping', key, date] = sum(daily[end-datetime.timedelta(days=j)]
                                               for j in range(28))/4
    return rows, series, panel, controls


def forecasts(history, controls):
    # For six signed gains d, let V = sum(abs(d)), z = sum(d).
    # Then S/D_e = (2.4 + V + z)/(2.4 + 12e + V - z).
    # The ratio increases with z, so sorting signed pair sums suffices.
    gains = []
    memories = defaultdict(float)
    for r in history:
        y, a, b = (float(r[k]) for k in ('actual', 'A', 'B'))
        l, q = abs(y-a), abs(y-b)
        if len(gains) >= 6:
            prior = gains[-6:]
            good = r['available'] == '1' and all(flag for _, flag in prior)
            d = [v for v, _ in prior]
            mag, z = math.fsum(map(abs, d)), math.fsum(d)
            pair = [d[i]+d[i+1] for i in range(0, 6, 2)]
            ordered = sorted(math.fsum(s*x for s, x in zip(signs, pair))
                             for signs in itertools.product((-1, 1), repeat=3))

            def ratio(u, epsilon):
                return (2.4 + mag + u)/(2.4 + 12*epsilon + mag - u)

            result = dict(A=a, B=b, midpoint=(a+b)/2, local=float(r['local']),
                          pool=float(r['pool']), sign=b if good and z > 0 else a)
            name = {'market': 'recordedENT', 'shipping': 'recent4'}.get(r['field'])
            if name:
                result[name] = controls[r['field'], r['key'], r['origin']]
            for half, eps, rank in GRID:
                variable = f'v{half}_{eps}_{rank}'
                tau = ratio(z, eps)
                h = max(1.000000001, ratio(ordered[rank-1], eps))
                decay = 2**(-1/half)
                memories[variable] = decay*memories[variable] + (1-decay)*math.tanh(tau/h-1)
                allowed = good and np.round(tau, 12) >= np.round(h, 12)
                result[variable] = b if allowed and np.round(memories[variable], 12) > 0 else a
                if variable == MAIN:
                    result['hOnly'] = b if allowed else a
                if rank == 8:
                    check(result[variable] == a, 'maximum-rank identity')
            yield r['origin'], result
        gains.append(((l-q)/(l+q) if l+q else 0, r['available'] == '1'))


def score_cases(rows, series, panel, controls):
    per_field = {}
    for field, collection in series.items():
        price = field in PRICE
        # One matrix column per reported metric, in the same order as the weights.
        cols = defaultdict(lambda: np.zeros(P))
        for key, indices in collection.items():
            errors = defaultdict(list)
            estimates = forecasts(panel[field, key], controls)
            for i, (date, pred) in zip(indices, estimates, strict=True):
                row = rows[i]
                check(row['origin'] == date, 'warm-up alignment')
                pred['primary'] = float(row['primary'])
                check(pred[MAIN] == pred['primary'], 'primary mismatch')
                actual = float(row['actual'])
                anchor = float(row['A'])
                factor = 100/actual if price else 1
                scale = anchor if price else 1
                for name, value in pred.items():
                    miss = abs(value-actual)
                    cols[name, 'loss'][i] = miss*factor
                    history = errors[name]
                    n = len(history)
                    if n >= 4:
                        radius = history[n - (n+1)//5]
                        if price:
                            low, high = value*math.exp(-radius), value*math.exp(radius)
                        else:
                            low, high = value-radius, value+radius
                            if field in ('gpr', 'shipping'):
                                low = max(0, low)
                        if name == 'primary':
                            check(low == float(row['low']) and high == float(row['high']),
                                  f'interval endpoints at {i}')
                        cols[name, 'interval'][i] = (high-low+10*max(0, low-actual, actual-high))/scale
                        cols[name, 'coverage'][i] = float(low <= actual <= high)
                    bisect.insort(history, abs(math.log(actual/value)) if price else miss)
                a, b = sorted([pred['A'], pred['B']])
                cols['oracleChoice', 'loss'][i] = factor*min(abs(a-actual), abs(b-actual))
                cols['oracleBlend', 'loss'][i] = factor*max(0, actual-b, a-actual)
                cols['oracleIntervals', 'interval'][i] = min(cols[k, 'interval'][i] for k in ('A', 'B'))
        per_field[field] = dict(cols)
    return per_field


def structural_weights(series, point, interval):
    check(point.shape == interval.shape == (N, P), 'weight shapes')
    check(np.isfinite(point).all() and np.isfinite(interval).all()
          and (point > 0).all() and (interval >= 0).all(), 'weight support')
    for field, group in series.items():
        totals = []
        for cols in group.values():
            check((interval[:, cols[:4]] == 0).all() and (interval[:, cols[4:]] > 0).all(),
                  'interval warm-up')
            mass = point[:, cols].sum(axis=1)
            wp = point[:, cols[4:]]
            expected = wp/wp.sum(axis=1, keepdims=True)*mass[:, None]
            check(np.allclose(interval[:, cols[4:]], expected, rtol=1e-11, atol=0),
                  'interval weight normalization')
            totals.append(mass)
        check(np.max(abs(np.sum(totals, axis=0)-1)) < 1e-12, f'{field} weights')


def reduce_scores(series, values, wp, wi):
    expected = {}
    for field, scores in values.items():
        ix = sum(series[field].values(), [])
        for score in METRICS:
            names = [name for name, metric in scores if metric == score]
            terms = np.array([scores[name, score][ix] for name in names])
            weights = wp[:, ix] if score == 'loss' else wi[:, ix]
            result = np.einsum('ij,kj->ki', weights, terms, optimize=False)
            for name, values_by_run in zip(names, result, strict=True):
                expected.setdefault((field, name), {})[score] = values_by_run
    return expected


def check_table(expected):
    tags = {}
    seen = set()
    max_abs_error = 0.
    comparisons = 0
    for r in records('calendar.csv'):
        index = int(r['run'])-1
        key = r['field'], r['model']
        tag = tuple(int(r[k]) for k in ('periods', 'seriesRandom', 'replicate'))
        check(0 <= index < N and key in expected and (index, key) not in seen,
              f'unrecognized or duplicate row {index+1}, {key}')
        check(tags.setdefault(index, tag) == tag, 'inconsistent calendar metadata')
        seen.add((index, key))
        for metric in METRICS:
            if metric not in expected[key]:
                check(r[metric] == '', 'unexpected metric for oracle')
                continue
            observed = float(r[metric])
            reference = expected[key][metric][index]
            error = abs(observed-reference)
            check(error <= 1e-10*max(1., abs(reference)),
                  f'run {index+1} {key} {metric}: {observed} vs {reference}')
            max_abs_error = max(max_abs_error, float(error))
            comparisons += 1
    check(len(seen) == N*len(expected) and set(tags.values()) == DESIGN,
          'incomplete calendar or model coverage')
    return tags, dict(rows=len(seen), scores=comparisons, maxAbsoluteDifference=max_abs_error)


def check_seeds(rows, series, tags, wp, wi):
    # Derive random variates directly from the specified digest. Calendar
    # weights are shared by target bucket, then renormalized by series.
    times = defaultdict(list)
    for i, r in enumerate(rows):
        f, t = r['field'], r['target']
        if f == 'economy':
            times[0].append((i, int(t)))
        elif f in ('market', 'shipping'):
            times[2 if f == 'market' else 1].append((i, datetime.date.fromisoformat(t).toordinal()))
        else:
            year, month = map(int, t.split('-'))
            times[3].append((i, year*12 + month-1))
    clocks = [np.array(times[k], dtype=int).T for k in range(4)]
    raw = np.zeros(P)
    max_error = 0.
    for idx in range(N):
        width, flag, repeat = tags[idx]
        label = f'ENT26-calendar-800:{width}:{flag}:{repeat}'.encode()
        seed = int.from_bytes(hashlib.sha256(label).digest(), 'big')
        rng = np.random.Generator(np.random.PCG64(seed))
        for (ids, stamp), unit in zip(clocks, (2, 14, 15, 2)):
            span = unit*width
            blocks = (stamp + int(rng.integers(span)))//span
            labels, where = np.unique(blocks, return_inverse=True)
            raw[ids] = rng.exponential(size=len(labels))[where]
        p, q = np.zeros(P), np.zeros(P)
        for group in series.values():
            masses = rng.exponential(size=len(group)) if flag else np.ones(len(group))
            for cols, share in zip(group.values(), masses/math.fsum(masses), strict=True):
                w = raw[cols]
                p[cols] = share*w/math.fsum(w)
                q[cols[4:]] = share*w[4:]/math.fsum(w[4:])
        for calc, reported in ((p, wp[idx]), (q, wi[idx])):
            check(np.allclose(calc, reported, rtol=1e-11, atol=0), f'seeded weights run {idx+1}')
            max_error = max(max_error, float(np.max(abs(calc-reported))))
    return dict(uniqueDesigns=len(tags), weightCells=2*N*P, maxAbsoluteDifference=max_error)


def main():
    rows, series, panel, controls = inputs()
    with np.load(ROOT/'calendar.npz', allow_pickle=False) as arrays:
        wp, wi = arrays['wp'], arrays['wi']
    structural_weights(series, wp, wi)
    case_scores = score_cases(rows, series, panel, controls)
    expected = reduce_scores(series, case_scores, wp, wi)
    check(len(expected) == 234, 'model inventory')
    tags, results = check_table(expected)
    weights = check_seeds(rows, series, tags, wp, wi)
    print(json.dumps(dict(status='pass', cases=P, fields=len(series), runs=N,
                          variantsPerField=len(GRID), primaryMatches=MAIN, rankEightEqualsAnchor=True,
                          weights=weights, reconstructed=results), indent=2))


if __name__ == '__main__':
    main()
