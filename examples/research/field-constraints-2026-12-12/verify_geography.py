"""Independent cross-check using daily rational arithmetic from independent.py."""
import csv
import hashlib
import json
import math
import sys
from pathlib import Path
from statistics import fmean
from independent import tax_signals, rows_by_key


def require(ok, detail):
    if not ok:
        raise ValueError(detail)


def close(a, b):
    return math.isclose(a, float(b), rel_tol=1e-9, abs_tol=1e-10)


def score(history, schedule, name):
    prior = []
    intervals = []
    for i, r in enumerate(history[6:]):
        origin = int(r['origin'])
        year = origin - int(name.startswith('lag'))
        effect, _, active = tax_signals[schedule,str(year)]
        use = active or name in ('raw','lagRaw')
        prediction = float(r['A']) - (.5*effect if use else 0)
        error = abs(float(r['actual'])-prediction)
        past = sorted(e for t,e in prior if t<origin)
        if len(past)>=4:
            radius = past[math.ceil(.8*(len(past)+1))-1]
            intervals.append(2*radius + 10*max(0,error-radius))
        prior.append((int(r['target']),error))
    require(len(prior)==10 and len(intervals)==5,'chronology')
    return fmean(e for _,e in prior), fmean(intervals)


def main(root):
    geo = json.loads((root/'geography.json').read_text())
    with (root/'assignments.csv').open() as src:
        pairs = list(csv.DictReader(src))
    require(len(pairs)==2116,'matrix')
    keys = sorted({k for k,t in tax_signals})
    require(len(keys)==23,'countries')
    replicas = [sorted(keys, key=lambda country:hashlib.sha256(
                    ('ENT-2026-12-12-geo|%d|%s' % (j,country)).encode()).hexdigest())
                for j in range(10000)]
    for name, report in geo['models'].items():
        lookup = {}
        for r in pairs:
            if r['model'] != name:
                continue
            key = r['economy'],r['schedule']
            p,s = score(rows_by_key['economy',key[0]],key[1],name)
            require(close(p,r['point']) and close(s,r['interval']),key)
            lookup[key] = p,s
        require(len(lookup)==529,'keys')
        hits = []
        for i, metric in enumerate(('point','interval')):
            result = report[metric]
            actual = fmean(lookup[k,k][i] for k in keys)
            wrong = fmean(z[i] for (k,j),z in lookup.items() if k!=j)
            require(close(actual,result['matched']) and close(wrong,result['mismatched']),metric)
            for omit in keys:
                matched = fmean(lookup[k,k][i] for k in keys if k!=omit)
                mismatched = fmean(z[i] for (k,j),z in lookup.items() if k!=j and omit not in (k,j))
                require(close(matched-mismatched,result['differenceOmitting'][omit]),omit)
            subset = {j for j,shuffled in enumerate(replicas) if
                      fmean(lookup[k][i] for k in zip(keys,shuffled))<=actual+1e-12}
            require(len(subset)==result['asGoodOrBetter'],name)
            hits.append(subset)
        require(len(hits[0] & hits[1])==report['jointAsGoodOrBetter'],name)
    print('Verified 2116 schedule and model pairs plus 10000 shared permutations.')


if __name__ == '__main__':
    main(Path(sys.argv[1]))
