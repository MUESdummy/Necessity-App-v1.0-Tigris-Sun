"""Check every unrounded stress score using a separate NumPy calculation."""
import json
import sys
from pathlib import Path
from collections import Counter
import numpy as np
import verify_stress as audit
if not __debug__:
    raise RuntimeError('Enable assertions')

runs = Path(sys.argv[1]).resolve()
reports = json.loads((runs/'results.json').read_text())
forecasts = audit.load_csv(runs/'forecasts.csv', ('field', 'key', 'origin', 'target', 'model'))
calc = {f:audit.rebuild(forecasts, f, r) for f,r in reports.items()}

import stress
from forecast import replay

original = replay()
assert tuple(stress.NAMES) == audit.MODELS
assert audit.METRICS == stress.LOSSES
n = Counter()
for field, (keys, blocks, scores, sizes) in calc.items():
    matrix = stress.build(original[field])
    w = {k:1.0 for k in blocks}
    folds = {'all':[stress.weighted(matrix,w)], 'block':[], 'reweight':[], 'key':[]}
    for kind, levels in [('block', blocks), ('key', keys)]:
        for label, (record, val) in zip(levels, stress.deletions(original[field], matrix, kind), strict=True):
            assert label == record
            folds[kind].append(val)
    for j in range(800):
        folds['reweight'].append(stress.weighted(matrix,{b:stress.weight(j,b) for b in blocks}))
    start = 0
    print(field)
    for kind, group in folds.items():
        computed = scores[start:start+len(group)]
        remaining = sizes[start:start+len(group)]
        other = np.array([[[r[m]['losses'][name] for name in audit.MODELS] for m in audit.METRICS] for r in group])
        count = np.array([[r[m]['remaining'] for m in audit.METRICS] for r in group])
        gains = np.array([[[r[m]['gain'][name] for name in audit.MODELS[2:]] for m in audit.METRICS] for r in group])
        best = computed[:,:,:2].min(axis=2, keepdims=True)
        pct = (best-computed[:,:,2:])*100/best
        np.testing.assert_allclose(computed,other,rtol=1e-13,atol=1e-13)
        np.testing.assert_array_equal(remaining,count)
        np.testing.assert_allclose(pct,gains,rtol=1e-12,atol=2e-12)
        np.testing.assert_array_equal(pct>audit.TIE,gains>audit.TIE)
        np.testing.assert_array_equal(pct>=20,gains>=20)
        np.testing.assert_array_equal(abs(pct)<=audit.TIE,abs(gains)<=audit.TIE)
        print(kind, 'draws',len(group),'scores',other.size,'gains',gains.size,'max loss delta',np.max(abs(computed-other)),'max gain delta',np.max(abs(gains-pct)),'primary wins',np.sum((pct[:,:,0]>audit.TIE).all(axis=1)))
        n[kind+' scores'] += other.size
        n[kind+' gains'] += gains.size
        n[kind+' counts'] += count.size
        start += len(group)
    assert start==len(scores)
print(n)
