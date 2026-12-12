"""Leave one period or series out of scoring, then stress common calendar shocks."""
import csv
import hashlib
import math
from functools import cache
from statistics import fmean, median
from evaluate import group, PRIMARY, CONTROLS, LOSSES
from project import require

SEED = 'ENT-2026-12-12-fields'
N = 800
COMPARED = (PRIMARY,'raw','magnitude','reverse','lagRaw','lagPersistent','altRaw','altPersistent')
NAMES = CONTROLS + COMPARED


@cache
def weight(index, block):
    # One positive multiplier shared by every series ending in a given month or year.
    s = f'{SEED}|{index}|{block}'
    b = hashlib.sha256(s.encode('ascii')).digest()
    u = ((int.from_bytes(b[:8], 'big') >> 12) + .5) / 2**52
    return -math.log(u)


def build(rows):
    # One matrix per series and metric. Interval masks may differ from point masks.
    def cells(series, stat):
        cells = [r for r in series if stat in r['errors']['A']]
        return ([r['block'] for r in cells], [[r['errors'][m][stat] for r in cells] for m in NAMES])
    return {s:{k:cells(g,s) for k,g in group(rows).items()} for s in LOSSES}


def weighted(matrix, multipliers, skip_key=None):
    summary = {}
    for stat, series in matrix.items():
        totals = []
        for k, (blocks, values) in series.items():
            if k == skip_key:
                continue
            w = [multipliers[b] for b in blocks]
            den = math.fsum(w)
            if den:
                totals.append(tuple(math.sumprod(w, v)/den for v in values))
        require(totals, 'empty deletion fold')
        means = list(map(fmean,zip(*totals)))
        best = min(means[:2])
        require(best>0, 'zero control loss')
        summary[stat] = dict(remaining=len(totals), losses=dict(zip(NAMES,means)),
                             gain={m:100*(1-means[i]/best) for i,m in enumerate(NAMES) if i>=2})
    return summary


def deletions(rows, matrix, attribute):
    base = dict.fromkeys(group(rows,'block'), 1.)
    for item in sorted(group(rows, attribute)):
        weights = base.copy()
        if attribute=='block':
            weights[item] = 0.
        yield item, weighted(matrix,weights,item if attribute=='key' else None)


def summarize(runs):
    report = {}
    for name in COMPARED:
        values = {s:[r[s]['gain'][name] for r in runs] for s in LOSSES}
        combined = list(map(min,zip(*values.values())))
        item = {'jointWins':sum(x>1e-10 for x in combined),
                'joint20':sum(x>=20 for x in combined)}
        for stat,v in values.items():
            item[stat] = dict(min=min(v),median=median(v),max=max(v),
                              wins=sum(x>1e-10 for x in v),ties=sum(abs(x)<=1e-10 for x in v))
        report[name] = item
    return dict(n=len(runs),models=report)


def stress(field, rows, full, deletion_writer=None):
    blocks = sorted(group(rows, 'block'))
    matrix = build(rows)
    one = weighted(matrix,dict.fromkeys(blocks,1.))
    for s in LOSSES:
        for name in NAMES:
            require(abs(one[s]['losses'][name]-full[name][s]) < 1e-11, 'weights')
    out = {'blocks':blocks}
    for attr in ('block','key'):
        folds = list(deletions(rows,matrix,attr))
        out[attr] = summarize([r for _,r in folds])
        if deletion_writer is not None:
            for item, result in folds:
                for s in LOSSES:
                    info = result[s]
                    deletion_writer.writerow([field,attr,item,s,info['remaining'],
                                              *(format(info['losses'][m],'.12g') for m in NAMES)])
    runs = [weighted(matrix,{b:weight(j,b) for b in blocks}) for j in range(N)]
    out['reweight'] = summarize(runs)
    return out
