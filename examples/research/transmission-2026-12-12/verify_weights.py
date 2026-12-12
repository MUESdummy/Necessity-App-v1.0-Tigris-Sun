"""Recompute equal-series statistics and period sensitivity from the long prediction trace.

Usage: python verify_weights.py RESULTS_DIRECTORY TRACE.csv
The trace supplies predictions, bounds and metadata only. The script does not run
the forecasting engine or use any of its code for losses, draws or summaries.
"""
import argparse
import csv
import hashlib
import json
import math
import os
from collections import Counter, defaultdict
from pathlib import Path

for thread_setting in ('OPENBLAS_NUM_THREADS','OMP_NUM_THREADS','MKL_NUM_THREADS'):
    os.environ[thread_setting] = '1'
import numpy as np

CONTROLS = ['A','B','previous','raw1']
METHODS = ['raw0','raw2','raw3','mean4','mean2','entry','persist','memory',
           'witness','coupled','relief','delayed','reverse']
LOSSES = ['point','interval']
DRAWS = 800
SEED = 'ENT-2026-12-12-transmission'
COUNTS = {'commodity':1120, 'economy':1205, 'market':486}
TIE = 1e-10
stats = Counter()
largest = defaultdict(float)


def require(test, error):
    if not test:
        raise ValueError(error)


def verify(label, got, ref):
    if isinstance(got, dict):
        require(got.keys()==ref.keys(), (label, got.keys() ^ ref.keys()))
        for k, v in got.items():
            verify(f'{label}/{k}', v, ref[k])
    elif isinstance(got, (float,np.floating)):
        # The published CSV and JSON values have 12 significant digits.
        error = abs(got - float(ref))
        require(math.isclose(got,float(ref),rel_tol=5.1e-12,abs_tol=1.5e-12), (label,got,ref))
        case = label.split('/')[0]
        largest[case] = max(float(error),largest[case])
        stats[case + '_numbers'] += 1
    else:
        require(got == ref, (label,got,ref))
        stats[label.split('/')[0] + '_exact'] += 1


def read_csv(path):
    with path.open(encoding='utf-8',newline='') as src:
        yield from csv.DictReader(src)


def indexed(path, columns):
    result = {}
    for row in read_csv(path):
        key = tuple(row[c] for c in columns)
        require(key not in result, ('duplicate',path,key))
        result[key] = {c:float(x) if x else None for c,x in row.items() if c not in columns}
    return result


def trace(path):
    data = defaultdict(dict)
    for row in read_csv(path):
        field = row['field']
        key = row['key'], row['origin']
        line = data[field].setdefault(key, {})
        name = row['model']
        require(name not in line, ('duplicate trace',field,key,name))
        line[name] = row
    verify('case_counts', {f:len(cases) for f,cases in data.items()}, COUNTS)
    return data


def build(field, cases, names):
    keys, origins, targets, actual, recent = [], [], [], [], []
    p, lo, hi, measured, common = [], [], [], [], []
    sizes = Counter(k for k,o in cases)
    for k, t in sorted(cases):
        group = cases[k,t]
        require(group.keys()==set(names), ('model list',field,k,t,group.keys()))
        first = group['A']
        for r in group.values():
            require(all(r[col]==first[col] for col in
                        ('actual','target','x0','x1','ready','w','common','activated')), ('inconsistent',field,k,t))
            require(bool(r['low'])==bool(r['high'])==bool(first['low']), ('missing bounds',field,k,t))
        keys.append(k)
        origins.append(t)
        targets.append(first['target'][:7])
        actual.append(float(first['actual']))
        measured.append(first['x1']!='')
        common.append(first['ready']=='True' and first['x0']!='' and first['w']!='')
        require(common[-1]==(first['common']=='True'), ('common',k,t))
        recent.append(False)
        for col, arr in [('prediction',p),('low',lo),('high',hi)]:
            arr.append([float(group[name][col]) if group[name][col] else np.nan for name in names])
    keys, origins, targets = map(np.asarray,(keys,origins,targets))
    recent = np.asarray(recent)
    for k,n in sizes.items():
        recent[np.flatnonzero(keys==k)[-math.ceil(n/3):]] = True
    p,lo,hi = map(np.asarray,(p,lo,hi))
    y = np.asarray(actual)[:,None]
    bands = np.isfinite(lo[:,0])
    require(np.isfinite(p).all() and np.all(lo[bands]<=hi[bands]), 'malformed forecasts')
    require(np.isfinite(y).all() and (field=='economy' or np.min(y)>0), 'invalid observation')
    base = p[:,0:1]
    unit = 1 if field=='economy' else base
    losses = {
        'point':np.abs(y-p) if field=='economy' else 100*np.abs(y-p)/y,
        'interval':(hi-lo+10*(np.maximum(0,lo-y)+np.maximum(0,y-hi)))/unit,
        'width':(hi-lo)/unit,
        'coverage':((lo<=y)&(y<=hi)).astype(float)
    }
    changed = p!=base
    common = np.asarray(common)
    masks = dict(all=np.ones(len(keys),bool), measured=np.asarray(measured), common=common,
                 changed=changed[:,names.index('coupled')], latest=recent, commonRecent=common & recent)
    return keys,origins,targets,bands,losses,changed,masks


def field_views(field,names,ref,series,keys,origins,blocks,bands,losses,changed,masks):
    def summarize(mask):
        group = {k:mask & (keys==k) for k in np.unique(keys[mask])}
        band_groups = [g & bands for g in group.values() if np.any(g & bands)]
        result = dict(n=int(mask.sum()),series=len(group),intervalSeries=len(band_groups),
                      intervals=int((bands & mask).sum()),origins=len(set(origins[mask])),
                      periods=len(set(blocks[mask])),scores={m:{} for m in names})
        for metric, matrix in losses.items():
            subset = list(group.values()) if metric=='point' else band_groups
            means = np.mean([matrix[g].mean(axis=0) for g in subset],axis=0) if subset else [None]*len(names)
            for name,v in zip(names,means):
                result['scores'][name][metric] = v
        return result

    for k in np.unique(keys):
        which = keys==k
        item = summarize(which)
        for i,name in enumerate(names):
            row = dict(n=item['n'],changed=int(changed[which,i].sum()),bandN=item['intervals'],
                       **item['scores'][name])
            verify(f'series/{field}/{k}/{name}',row,series.pop((field,k,name)))
    checks = {}
    for label, mask in masks.items():
        summary = summarize(mask)
        verify(f'views/{field}/{label}',summary,ref[label])
        if label not in ('all','common','latest'):
            continue
        s = summary['scores']
        def gain(model, controls):
            return {m:100*(1-s[model][m]/min(s[c][m] for c in controls)) for m in LOSSES}
        g = gain('coupled',CONTROLS)
        checks[label] = dict(gainPercent=g, improves=min(g.values())>0,
           coverage=s['coupled']['coverage']>=max(.75,s['A']['coverage']-.02),
           hysteresis=min(gain('memory',['persist','raw1']).values())>0,
           components=min(gain('coupled',['memory','witness']).values())>0,
           large=min(g.values())>=20)
    verify('tests/'+field,checks,ref['tests'])
    verify('changes/'+field,{m:int(changed[:,names.index(m)].sum()) for m in METHODS+['raw1']}, ref['changes'])
    return all(all(check[m] for m in ('improves','coverage','hysteresis','components')) for check in checks.values())


def draw_weight(index, block):
    # Exactly 52 leading bits, plus half a unit, map to (0,1) before the exponential transform.
    key = f'{SEED}|{index}|{block}'.encode('ascii')
    first_13 = hashlib.sha256(key).hexdigest()[:13]
    return -math.log(math.ldexp(int(first_13,16)+.5, -52))


def summarize_stress(values,names):
    # Each draw is compared with the lowest field loss among four controls,
    # chosen separately for point and interval losses on that same draw.
    minimum = values[:,:,:len(CONTROLS)].min(axis=2,keepdims=True)
    require(np.all(minimum>0), 'nonpositive reference')
    gains = 100*(minimum-values)/minimum
    def describe(g):
        return dict(min=g.min(), median=np.median(g), max=g.max(),
                    wins=int((g>TIE).sum()), ties=int((np.abs(g)<=TIE).sum()))
    out = {}
    for j,name in enumerate(names):
        if name in CONTROLS:
            continue
        g = gains[:,:,j]
        out[name] = dict(jointWins=int((g>TIE).all(axis=1).sum()),
                         joint20=int((g>=20).all(axis=1).sum()),
                         point=describe(g[:,0]),interval=describe(g[:,1]))
    return out


def weighted(keys,blocks,losses,bands,method_weights,series_weights):
    # Align period multipliers to observations, then normalize within each surviving
    # series. Removing the final interval of a series removes that series only for
    # that loss. A series can have multiple observations with the same target month.
    unique_keys, series_idx = np.unique(keys,return_inverse=True)
    _, block_idx = np.unique(blocks,return_inverse=True)
    result,remaining = [],[]
    for metric in LOSSES:
        h = method_weights[:,block_idx] * series_weights[:,series_idx]
        if metric == 'interval':
            h[:,~bands] = 0.
        surviving = np.zeros(len(h),dtype=int)
        for j in range(len(unique_keys)):
            cols = series_idx==j
            den = h[:,cols].sum(axis=1)
            surviving += den>0
            h[:,cols] /= np.where(den>0,den,1.)[:,None]
        require((surviving>0).all(),'empty fold')
        result.append((h @ np.nan_to_num(losses[metric])) / surviving[:,None])
        remaining.append(surviving)
    return np.stack(result,axis=1),np.stack(remaining,axis=1)


def sensitivity(field,names,reference,omissions,keys,blocks,losses,bands):
    periods,series = np.unique(blocks),np.unique(keys)
    n,k = len(periods),len(series)
    random = np.array([[draw_weight(i,b) for b in periods] for i in range(DRAWS)])
    runs = dict(block=(1-np.eye(n),np.ones((n,k)),periods),
                key=(np.ones((k,n)),1-np.eye(k),series),
                reweight=(random,np.ones((DRAWS,k)),None))
    require(reference.keys()==runs.keys(),'missing stress test')
    report = {}
    for kind,(period,unit,omitted) in runs.items():
        values,remaining = weighted(keys,blocks,losses,bands,period,unit)
        summary = summarize_stress(values,names)
        calculated = {m:summary[m] for m in METHODS}
        verify(f'stress/{field}/{kind}',dict(n=len(period),models=calculated),reference[kind])
        if omitted is not None:
            for i,item in enumerate(omitted):
                for j,metric in enumerate(LOSSES):
                    row = dict(series=int(remaining[i,j]), **dict(zip(CONTROLS+METHODS,values[i,j])))
                    ident = field,kind,item,metric
                    verify('omissions/'+'/'.join(ident), row, omissions.pop(ident))
        report[kind] = dict(n=len(period),primary=summary['coupled']['jointWins'],
            jointWins={m:summary[m]['jointWins'] for m in METHODS},
            maxJoint20=max(m['joint20'] for m in calculated.values()))
    return report


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('results',type=Path)
    p.add_argument('trace',type=Path)
    args = p.parse_args()
    ref = json.loads((args.results/'results.json').read_text())
    require(ref.keys()==COUNTS.keys(),'unexpected fields')
    omissions = indexed(args.results/'omissions.csv', ('field','variable','omitted','metric'))
    series = indexed(args.results/'series.csv', ('field','key','model'))
    report = {'omission_rows':len(omissions),'series_rows':len(series),'fields':{}}
    for field,records in trace(args.trace).items():
        names = CONTROLS+METHODS+['median6']+(['recordedENT'] if field=='market' else [])
        arrays = build(field,records,names)
        keys,_,blocks,bands,losses,_,_ = arrays
        views_ok = field_views(field,names,ref[field],series,*arrays)
        panel = sensitivity(field,names,ref[field]['stress'],omissions,keys,blocks,losses,bands)
        accepted = views_ok and panel['block']['primary']==panel['block']['n']
        verify('decision/'+field,accepted,ref[field]['promising'])
        report['fields'][field] = panel
    require(not omissions and not series, 'unmatched CSV rows')
    report.update(check_counts=stats, max_absolute_difference=largest, verified=True)
    print(json.dumps(report,sort_keys=True,indent=2))


if __name__=='__main__':
    main()
