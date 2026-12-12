"""Post-analysis falsification of VAT location specificity. See GEOGRAPHY.md."""
import csv
import hashlib
import itertools
import json
import math
import sys
from pathlib import Path
from statistics import fmean, pstdev
from evaluate import scores, LOSSES
from forecast import groups, run_series
from project import require
from signals import rates
from study import rounded

NAMES = ('raw','persistent','lagRaw','lagPersistent')
RUNS = 10000


def moments(a):
    n = len(a)
    row = list(map(fmean,a))
    col = list(map(fmean,zip(*a)))
    grand = fmean(row)
    ss = math.fsum((x-row[i]-col[j]+grand)**2 for i,r in enumerate(a) for j,x in enumerate(r))
    return grand, math.sqrt(ss/(n*n*(n-1)))


def assign(a, order):
    return fmean(r[j] for r,j in zip(a,order,strict=True))


def diagnostic(a, omit=None):
    indices = [i for i in range(len(a)) if i != omit]
    matched = fmean(a[i][i] for i in indices)
    wrong = fmean(a[i][j] for i in indices for j in indices if i!=j)
    return matched, wrong, matched-wrong


def check_moments():
    example = [[1,3,4,1],[0,3,1,8],[6,2,7,1],[4,5,3,2]]
    ref = [assign(example,order) for order in itertools.permutations(range(4))]
    m, sd = moments(example)
    require(abs(m-fmean(ref))<1e-12 and abs(sd-pstdev(ref))<1e-12, 'permutation variance')


def run(path):
    check_moments()
    original = groups()
    keys = sorted(rates)
    n = len(keys)
    require(n == 23, 'complete schedules')
    reference = json.loads((path/'results.json').read_text())['economy']['measured']['scores']
    scores_by_pair = {}
    with (path/'assignments.csv').open('w', newline='') as f:
        w = csv.writer(f, lineterminator='\n')
        w.writerow(['economy','schedule','model','point','interval'])
        for recipient, donor in itertools.product(keys,repeat=2):
            # Use only the donor VAT schedule. The country's outcomes and all controls are fixed.
            source = original['economy', recipient]
            rows = list(run_series([dict(r, key=donor) for r in source]))
            require([int(r['origin']) for r in rows]==list(range(2005,2024,2)), 'common dates')
            require(sum(bool(r['bands']) for r in rows)==5, 'common intervals')
            v = scores(rows,NAMES)['scores']
            scores_by_pair[recipient,donor] = v
            for name in NAMES:
                w.writerow([recipient,donor,name,*(format(v[name][s],'.12g') for s in LOSSES)])
    shuffles = [tuple(sorted(range(n),key=lambda i:hashlib.sha256(
        f'ENT-2026-12-12-geo|{j}|{keys[i]}'.encode('ascii')).digest())) for j in range(RUNS)]
    require(len(set(shuffles))==RUNS,'duplicate permutations')
    result = dict(economies=n, assignments=n*n, permutations=RUNS,models={})
    for name in NAMES:
        report = result['models'][name] = {}
        both = set(range(RUNS))
        for stat in LOSSES:
            grid = [[scores_by_pair[i,j][name][stat] for j in keys] for i in keys]
            real,wrong,diff = diagnostic(grid)
            require(math.isclose(real,reference[name][stat],rel_tol=1e-9),'diagonal')
            mean,sd = moments(grid)
            wins = {j for j,p in enumerate(shuffles) if assign(grid,p)<=real+1e-12}
            both.intersection_update(wins)
            report[stat] = dict(matched=real, mismatched=wrong, difference=diff,
                                exactMean=mean,exactSD=sd,asGoodOrBetter=len(wins),
                                differenceOmitting={k:diagnostic(grid,j)[2] for j,k in enumerate(keys)})
        report['jointAsGoodOrBetter'] = len(both)
    (path/'geography.json').write_text(json.dumps(rounded(result),sort_keys=True,indent=2)+'\n')


if __name__ == '__main__':
    run(Path(sys.argv[1]))
