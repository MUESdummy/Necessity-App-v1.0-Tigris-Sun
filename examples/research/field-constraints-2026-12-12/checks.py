"""Check chronology, field restrictions, source boundaries and independent arithmetic."""
import hashlib
import itertools
import json
import math
from collections import defaultdict
from statistics import fmean, median
from forecast import groups, replay, run_series, require
from signals import ROOT, before, MODES, dates, Signal, year_rates
from bisect import bisect_left

ANCHORS = {
    'market': [9.689314585992623, 9.017180263345644],
    'economy': [3.0130462185202918, 3.510607544176515],
    'commodity': [8.801176785720804, 9.337432343643997]
}


def pins():
    events = json.loads((ROOT/'review.json').read_text())
    for i, event in enumerate(events, 1):
        require(event['id'] == i, 'sequence')
        for f, h in event['pins'].items():
            require(hashlib.sha256((ROOT/f).read_bytes()).hexdigest() == h, f)


def invariants(panel):
    require(not Signal(-1, 1, True, '').persistent, 'strict threshold')
    for xs in itertools.product(range(-2, 3), repeat=5):
        require((abs(median(xs)) > 1) == (xs.count(2) >= 3 or xs.count(-2) >= 3), 'majority')
    require(year_rates('IRL', 2021)[2, 28] == 21 and year_rates('IRL', 2021)[3, 1] == 23, 'Ireland')
    require(len(year_rates('DEU', 2020)) == 366, 'leap day')
    require({k:len(v) for k,v in panel.items()} == dict(commodity=1120, market=486, economy=1205), 'scope')
    source = groups()
    expected = defaultdict(list)
    for f, rows in panel.items():
        keys = sorted({r['key'] for r in rows})
        for name, target in zip(('A', 'B'), ANCHORS[f]):
            loss = fmean(fmean(r['errors'][name]['point'] for r in rows if r['key']==k) for k in keys)
            require(abs(loss-target)<1e-11, (f, name))
        for r in rows:
            expected[f,r['key']].append(r)
            if not r['active']:
                require(not r['changed'], 'fallback')
            require(bool(r['bands']) == (r['calibration']>=4), 'history')
            for name, (lo, hi) in r['bands'].items():
                require(lo <= r['points'][name] <= hi, 'band')
            if f != 'economy':
                ab = r['points']['raw']*r['points']['reverse']
                require(math.isclose(ab, r['A']**2, rel_tol=1e-12), 'log reversal')
            else:
                ab = r['points']['raw'] + r['points']['reverse']
                require(math.isclose(ab, 2*r['A'], abs_tol=1e-12), 'additive reversal')
            for mode in MODES:
                s = r['signals'][mode]
                if s is None:
                    require(not r['ready'][mode], 'missing proxy')
                    continue
                t = r['origin']
                if f == 'market':
                    i = bisect_left(dates, t)-(6 if mode == 'lag' else 1)
                    require(r['currency']=='USD' and s.through==dates[i-1]<t, 'funding embargo')
                    require(s.strong == s.persistent, 'redundant duration')
                elif f == 'commodity':
                    require(r['key'] in ('gas','brent') and s.through==before(t,5 if mode=='lag' else 3), 'stocks')
                else:
                    require(int(s.through) == int(t)-int(mode=='lag'), 'tax date')
    # Perturb the outcome that coincides with a chosen origin and its entire future.
    # Reference values and inherited predictors stay fixed by design.
    require(set(source)==set(expected) and len(source)==164, 'series')
    count = 0
    for pair, original in source.items():
        start = 6+(len(original)-6)//2
        cutoff = original[start]['origin']
        modified = [dict(r, actual=r['actual']+1000.) if r['target']>=cutoff else r for r in original]
        for alt, old in zip(run_series(modified), expected[pair], strict=True):
            if old['origin'] <= cutoff:
                require(alt['points']==old['points'] and alt['bands']==old['bands'], 'leakage')
                count += 1
    print('164 perturbed series,',count,'stable point and interval sets. Controls and cutoffs verified.')


def independent(panel):
    from independent import audit
    keyed = {(r['field'],r['key'],r['origin'],r['model']):r for r in audit}
    require(len(keyed)==len(audit)==8433, 'independent rows')
    comparisons = 0
    for f, rows in panel.items():
        for r in rows:
            for name in ('persistent','A','B'):
                ref = keyed.pop((f,r['key'],r['origin'],name))
                v = r['errors'][name]
                lo, hi = r['bands'].get(name,(None,None))
                fields = {'point': r['points'][name], 'lo':lo, 'hi':hi,
                          'delta': v['point']/(1 if f=='economy' else 100),
                          'covered':v.get('coverage'), 'score':v.get('interval'), 'width':v.get('width'),
                          'latest':r['recent'], 'complete':r['observed'], 'ready':r['ready']['main'],
                          'activated':r['active']}
                for k, x in fields.items():
                    require(ref[k]==x or (None not in (ref[k],x) and
                            math.isclose(ref[k],x,rel_tol=1e-11,abs_tol=1e-11)),
                            (f,r['key'],r['origin'],name,k,x,ref[k]))
                    comparisons += 1
    require(not keyed, 'leftover')
    print('Compared', comparisons, 'values and flags across 8433 independently calculated rows.')


if __name__ == '__main__':
    pins()
    results = replay()
    invariants(results)
    independent(results)
