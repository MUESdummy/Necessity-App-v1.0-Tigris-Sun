"""Replay each forecast. Report all controls and ablations without variant selection."""
import sys
import csv
import math
from collections import Counter, defaultdict
from paths_model import (MODES, OUT, PRIMARY, panel, write, tabulate, require, states,
                         original, forecasts, prior)
from evaluate import scores, group
import stress

CONTROLS = ('A','B','previous','raw1')
METRICS = ('point','interval')
VIEWS = ('all','common','latest','commonRecent','measured','changed')
stress.SEED = 'ENT-2026-12-12-transmission'
stress.COMPARED = tuple(m for m in MODES if m!='raw1')
stress.NAMES = CONTROLS + stress.COMPARED


def compare(table, method, controls):
    result = {}
    for metric in METRICS:
        best = min(table[m][metric] for m in controls)
        result[metric] = 100*(1-table[method][metric]/best)
    return result


def decision(views):
    tests = {}
    for key in ('all','common','latest'):
        table = views[key]['scores']
        gains = compare(table, PRIMARY, CONTROLS)
        coverage = table[PRIMARY]['coverage']
        tests[key] = dict(gainPercent=gains, improves=min(gains.values())>0,
                          coverage=coverage>=.75 and coverage>=table['A']['coverage']-.02,
                          hysteresis=min(compare(table,'memory',['persist','raw1']).values())>0,
                          components=min(compare(table,PRIMARY,['memory','witness']).values())>0,
                          large=min(gains.values())>=20)
    return tests


def summarize(rows):
    selections = dict(all=rows,common=[r for r in rows if r['common']],
                      latest=[r for r in rows if r['recent']],
                      commonRecent=[r for r in rows if r['common'] and r['recent']],
                      measured=[r for r in rows if r['measured']],
                      changed=[r for r in rows if r['changed']])
    info = {name:scores(subset) for name,subset in selections.items()}
    info['tests'] = decision(info)
    info['changes'] = {name:sum(r['points'][name]!=r['A'] for r in rows) for name in MODES}
    info['additionalHalfBand'] = sum(r['changed'] and not r['gates']['persist'] for r in rows)
    info['changedByTarget'] = dict(Counter(r['target'] for r in selections['changed']))
    info['winsAmongChangedVsA'] = sum(r['errors'][PRIMARY]['point']<r['errors']['A']['point']
                                      for r in selections['changed'])
    info['intervalChangesVsA'] = dict(Counter(r['key'] for r in rows if r['bands'] and
           abs(r['errors'][PRIMARY]['interval']-r['errors']['A']['interval'])>1e-11))
    return info


def stress_test(field, rows, full, deletion_rows):
    # Use the parent's weighting implementation with the new seed and four controls.
    blocks = sorted(group(rows,'block'))
    matrix = stress.build(rows)

    def score(weights, skip=None):
        result = stress.weighted(matrix,weights,skip)
        for metric,entry in result.items():
            v = entry['losses']
            best = min(v[c] for c in CONTROLS)
            entry['gain'] = {m:100*(1-v[m]/best) for m in stress.COMPARED}
        return result

    ones = dict.fromkeys(blocks,1.)
    unit = score(ones)
    for metric,entry in unit.items():
        for name,v in entry['losses'].items():
            require(abs(v-full[name][metric])<1e-11, 'unit weights')
    result = {}
    for attr in ('block','key'):
        folds = []
        for x in sorted(group(rows,attr)):
            fold = score({b:float(attr!='block' or b!=x) for b in blocks}, x if attr=='key' else None)
            folds.append(fold)
            for metric,entry in fold.items():
                deletion_rows.append(dict(field=field,variable=attr,omitted=x,metric=metric,
                                          series=entry['remaining'],**entry['losses']))
        result[attr] = stress.summarize(folds)
    runs = [score({b:stress.weight(i,b) for b in blocks}) for i in range(800)]
    result['reweight'] = stress.summarize(runs)
    return result


def verify_numeric(reference, results):
    with open(reference,newline='') as h:
        d = {(r['field'],r['key'],r['origin']):r for r in csv.DictReader(h)}
    require(len(d)==2811,'reference size')
    for f,rows in results.items():
        for r in rows:
            ref = d.pop((f,r['key'],r['origin']))
            values = [r['points'][PRIMARY],*r['bands'].get(PRIMARY,(None,None)),int(r['active'])]
            for k,x in zip(('pred','lo','hi','activated'),values):
                require(ref[k]=='' if x is None else math.isclose(x,float(ref[k]),abs_tol=1e-10,
                        rel_tol=1e-11),(r['origin'],r['key'],k,x,ref[k]))
    require(not d,'unmatched')


def verify_boundaries(results):
    def sig(x):
        return prior.Signal(x,1,False,'')
    for side in (-1,1):
        def check(x,old,w):
            return states(sig(x*side),sig(old*side),w*side,0)
        require(not check(2,1,1)['entry'],'entry equality')
        require(not check(.5,2,1)['memory'],'exit equality')
        require(not check(.7,.8,1)['memory'],'same reading without prior entry')
        require(check(.7,2,1)['coupled'] and not check(.7,2,1)['persist'],'separating path')
        require(check(.7,2,-1)['relief'] and not check(.7,2,0)['coupled'],'sign')
    count = 0
    for (field,k),series in original.groups().items():
        cutoff = series[6+(len(series)-6)//2]['origin']
        changed = [dict(r, actual=r['actual']+150) if r['target']>=cutoff else r for r in series]
        base = [r for r in results[field] if r['key']==k]
        for a,b in zip(base,forecasts(changed),strict=True):
            if a['origin']<=cutoff:
                require(a['points']==b['points'] and a['bands']==b['bands'],'unresolved response')
                count += 1
    alt = [x for (f,_),ss in original.groups().items() if f=='market' for x in forecasts(ss,True)]
    changes = sum(a['points']!=b['points'] for a,b in zip(results['market'],alt,strict=True))
    return dict(unchangedAfterPerturbation=count,changedOnAlternativeVIX=changes)


def run(reference, traces=None):
    result = panel()
    verify_numeric(reference,result)
    report = {}
    omissions = []
    detail = []
    audit = verify_boundaries(result)
    for field,rows in result.items():
        info = report[field] = summarize(rows)
        info['stress'] = stress_test(field,rows,info['all']['scores'],omissions)
        tests = info['tests']
        info['promising'] = (all(v['improves'] and v['coverage'] and v['hysteresis'] and
                                  v['components'] for v in tests.values()) and
                              info['stress']['block']['models'][PRIMARY]['jointWins']==info['all']['periods'])
        for k,series in sorted(group(rows).items()):
            full = scores(series)
            for model,v in full['scores'].items():
                detail.append(dict(field=field,key=k,model=model,n=len(series),
                     changed=sum(r['points'][model]!=r['A'] for r in series),
                     bandN=full['intervals'],**v))
        print(field,info['changed']['n'],'changed. Passed',info['promising'])
    write('results.json',report)
    write('integrity.json',audit)
    tabulate(OUT/'omissions.csv',omissions)
    tabulate(OUT/'series.csv',detail)
    if traces:
        with open(traces,'w',newline='') as h:
            w = csv.writer(h,lineterminator='\n')
            w.writerow(['field','key','origin','target','model','prediction','actual','low','high',
                        'x0','x1','x2','x3','scale0','scale1','w','w1','ready','common','activated'])
            for field,rows in result.items():
                for r in rows:
                    xs = r['features']
                    for m,p in r['points'].items():
                        w.writerow([field,r['key'],r['origin'],r['target'],m,p,r['actual'],
                                  *r['bands'].get(m,('','')),*(x.x if x else '' for x in xs),
                                  *(x.scale if x else '' for x in xs[:2]),r['w'],r['w1'],
                                  r['ready'],r['common'],r['active']])


if __name__=='__main__':
    run(*sys.argv[1:])
