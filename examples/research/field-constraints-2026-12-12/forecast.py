"""Fixed-target replay. The forecast function has no access to the target response."""
import csv
from collections import defaultdict
from math import exp, fsum, isfinite, log
from statistics import median
from signals import MODES, read, measure, require


def groups():
    panel = defaultdict(list)
    for r in read('panel.csv'):
        series = panel[r['field'], r['key']]
        require(r['origin'] < r['target'], 'window')
        require(not series or series[-1]['target'] <= r['origin'], 'overlap')
        for col in ('A', 'B', 'actual', 'ent'):
            if r[col] != '':
                r[col] = float(r[col])
                require(isfinite(r[col]) and (r['field']=='economy' or r[col]>0), col)
        series.append(r)
    return panel


def prices(field):
    return field != 'economy'


def shift(a, d, price):
    return a*exp(d) if price else a+d


def distance(y, p, price):
    return log(y/p) if price else y-p


def adjust(s, pairs, price, mode):
    if s is None:
        return False, 0.
    if not price:
        return True, -s.x * (1. if mode == 'alt' else .5)
    n = len(pairs)
    den = fsum(x*x for x, _ in pairs)
    if n < 6 or not den:
        return False, 0.
    return True, s.x * (fsum(x*y for x, y in pairs)/den) * (n/(n+6))


def estimate(meta, resolved):
    """meta contains dated predictors only. resolved contains strictly older outcomes."""
    a = meta['A']
    price = prices(meta['field'])
    d = median(r['response'] for r in resolved[-6:]) if len(resolved) >= 6 else 0.
    points = {'A': a, 'B': meta['B'], 'median6': shift(a, d, price)}
    if meta['field'] == 'market':
        points['recordedENT'] = meta['ent']
    signals = {mode: measure(meta, mode) for mode in MODES}
    ready, counts = {}, {}
    for mode, s in signals.items():
        pairs = [(r['signals'][mode].x, r['response']) for r in resolved
                 if r['signals'][mode] is not None]
        counts[mode] = len(pairs)
        ready[mode], effect = adjust(s, pairs, price, mode)
        raw = shift(a, effect, price)
        persistent = raw if s and s.persistent else a
        if mode == 'main':
            points.update(raw=raw, magnitude=raw if s and s.strong else a,
                          persistent=persistent, reverse=shift(a, -effect, price))
        else:
            points[mode + 'Raw'] = raw
            points[mode + 'Persistent'] = persistent
    bands = {}
    calibrated = [r['residual'] for r in resolved if r['residual']]
    n = len(calibrated)
    if n >= 4:
        rank = (4*(n+1)+4)//5
        for name, p in points.items():
            scale = sorted(v[name] for v in calibrated)[rank-1]
            bands[name] = (shift(p, -scale, price), shift(p, scale, price))
    return dict(points=points, bands=bands, signals=signals, ready=ready, train=counts, calibration=n)


def run_series(rows):
    history = []
    price = prices(rows[0]['field'])
    n = len(rows) - 6
    for i, row in enumerate(rows):
        meta = {k: row[k] for k in ('field', 'key', 'origin', 'currency', 'A', 'B', 'ent')}
        resolved = [r for r in history if r['target'] < row['origin']]
        pred = estimate(meta, resolved)
        y, a = row['actual'], row['A']
        errors, residual = {}, {}
        if i >= 6:
            for name, p in pred['points'].items():
                residual[name] = abs(distance(y, p, price))
                z = {'point': abs(y-p) * (100/y if price else 1.)}
                if pred['bands']:
                    lo, hi = pred['bands'][name]
                    scale = 1/a if price else 1.
                    z.update(interval=(hi-lo+10*max(0., lo-y, y-hi))*scale,
                             coverage=int(lo <= y <= hi), width=(hi-lo)*scale)
                require(all(isfinite(v) and v >= 0 for v in z.values()), 'loss domain')
                errors[name] = z
            s = pred['signals']['main']
            yield {**row, **pred, 'errors': errors, 'recent': i >= len(rows)-(n+2)//3,
                   'block': row['target'][:7], 'observed': s is not None,
                   'active': bool(s and pred['ready']['main'] and s.persistent),
                   'changed': pred['points']['persistent'] != a}
        history.append(dict(target=row['target'], signals=pred['signals'],
                            response=distance(y, a, price), residual=residual))


def replay():
    by_field = defaultdict(list)
    for (f, _), rows in groups().items():
        by_field[f].extend(run_series(rows))
    return by_field


def write_details(panel, out):
    w = csv.writer(out, lineterminator='\n')
    w.writerow(['field','key','origin','target','model','reference','point','low','high',
                'actual','pointLoss','intervalLoss','through','signal','scale','duration',
                'resolvedPairs','ready','calibration'])
    for rows in panel.values():
        for r in rows:
            for name, p in r['points'].items():
                mode = 'lag' if name.startswith('lag') else 'alt' if name.startswith('alt') else 'main'
                s = r['signals'][mode]
                info = [s.through, s.x, s.scale, int(s.duration)] if s else ['']*4
                info += [r['train'][mode], int(r['ready'][mode])]
                if name in ('A','B','median6','recordedENT'):
                    info = ['']*6
                w.writerow([r['field'], r['key'], r['origin'], r['target'], name, r['A'], p,
                            *r['bands'].get(name, ('','')), r['actual'], r['errors'][name]['point'],
                            r['errors'][name].get('interval',''), *info, r['calibration']])
