"""Fixed timing experiments. The previous research directory is a read-only dependency."""
import csv
import hashlib
import json
import sys
from bisect import bisect_left
from collections import defaultdict
from functools import cache
from math import exp, fsum, log, sqrt
from pathlib import Path
from statistics import fmean, median

ROOT = Path(__file__).resolve().parent
PARENT = ROOT.parent / 'field-constraints-2026-12-12'
sys.path.insert(0, str(PARENT))
import forecast as original
import signals as prior
from project import require
from signals import before

OUT = ROOT / 'out'
OUT.mkdir(exist_ok=True)
MODES = ('raw0','raw1','raw2','raw3','mean4','mean2','entry','persist','memory',
         'witness','coupled','relief','delayed','reverse')
PRIMARY = 'coupled'


def read(path):
    with (ROOT/'data'/path).open(encoding='utf8', newline='') as f:
        return list(csv.DictReader(f))


def clean(v):
    if isinstance(v, float):
        return float(format(v,'.12g'))
    if isinstance(v, dict):
        return {k:clean(z) for k,z in v.items()}
    if isinstance(v,(tuple,list)):
        return [clean(z) for z in v]
    return v


def write(name, obj):
    (OUT/name).write_text(json.dumps(clean(obj), indent=2, sort_keys=True, allow_nan=False)+'\n')


def tabulate(path, rows):
    with path.open('w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]), lineterminator='\n')
        w.writeheader()
        w.writerows(clean(rows))


vix = {r['date']:float(r['close']) for r in read('vix.csv')}
flow = {k:{r['month']:int(r[key]) for r in read(path)} for k,key,path in
        [('gas','withdrawal','gas.csv'),('brent','input_kbd','crude_use.csv')]}
brent = defaultdict(list)
for item in read('brent.csv'):
    brent[int(item['month'][:4])].append(float(item['usd']))
annual = {y:fmean(v) for y,v in brent.items() if len(v)==12}


def rate_end(t,j):
    return bisect_left(prior.dates,t)-1-j*5


@cache
def exposure(field,k,t,j):
    if field=='commodity':
        s = prior.storage(k,before(t,j),'main')
    elif field=='economy':
        s = prior.tax(k,str(int(t)-j),'main')
    else:
        # Position before the first excluded date. For j=0 this is exactly the original clock.
        end = rate_end(t,j)
        require(end>=65 and end+1<len(prior.dates), 'funding endpoints')
        s = prior.funding(prior.dates[end+1] if end+1 < len(prior.dates) else t,'main')
        require(s.through==prior.dates[end-1], 'paired block')
    return s


def witness(field,k,t,j,alternate=False):
    if field=='market':
        end = rate_end(t,j)
        days = prior.dates[end-10:end]
        if len(days)!=10 or not all(d in vix for d in days):
            return None
        revisions = {'2026-02-06':20.37,'2026-11-27':23.81} if alternate else {}
        values = [revisions.get(d,vix[d]) for d in days]
        return log(median(values[5:])/median(values[:5]))
    if field=='commodity':
        data = flow.get(k,{})
        d = before(t,3+j)
        months = [before(d,12*i) for i in range(1,6)]
        if not all(day in data for day in [d,*months]):
            return None
        return log(data[d]/median(data[day] for day in months))
    year = int(t)-j
    return log(annual[year]/annual[year-1]) if year in annual and year-1 in annual else None


def states(now,old,w,w1):
    entry = bool(old and old.strong)
    same = bool(entry and now and now.x*old.x>0)
    persist = same and now.strong
    memory = same and abs(now.x) > now.scale/2
    aligned = bool(old and w is not None and old.x*w>0)
    return dict(entry=entry,persist=persist,memory=memory,witness=aligned,
                coupled=memory and aligned,relief=bool(memory and w is not None and old.x*w<0),
                delayed=bool(memory and w1 is not None and old.x*w1>0))


def forecasts(rows, alternate=False):
    price = rows[0]['field']!='economy'
    raw_history = [[] for _ in range(4)]
    past = []
    baseline = iter(original.run_series(rows))
    for i,row in enumerate(rows):
        f,k,t = row['field'],row['key'],row['origin']
        matched = ((f=='market' and row['currency']=='USD') or (f=='commodity' and k in flow)
                   or (f=='economy' and k in prior.rates))
        xs = [exposure(f,k,t,j) if matched else None for j in range(4)]
        w,w1 = [witness(f,k,t,j,alternate) if matched else None for j in range(2)]
        gates = states(*xs[:2],w,w1)
        fitted = [original.adjust(s,[(x,y) for d,x,y in h if d<t],price,'main')
                  for s,h in zip(xs,raw_history)]
        ready = fitted[1][0]
        effects = [d for _,d in fitted]
        adjustments = {f'raw{j}':v for j,v in enumerate(effects)}
        adjustments.update(mean4=fmean(effects),mean2=fmean(effects[:2]))
        adjustments.update({name:effects[1] if flag else 0. for name,flag in gates.items()})
        adjustments['reverse'] = -adjustments[PRIMARY]
        require(tuple(adjustments)==MODES,'variant list')
        a = row['A']
        if i>=6:
            old = next(baseline)
            require(old['origin']==t and old['signals']['main']==xs[0],'parent clock')
            pts = {name:old['points'][name] for name in ('A','B','median6','recordedENT')
                   if name in old['points']}
            pts['previous'] = old['points']['persistent']
            pts.update({m:original.shift(a,x,price) for m,x in adjustments.items()})
            require(pts['raw0']==old['points']['raw'],'current adjustment')
            error_pool = [v for d,v in past if d<t]
            n = len(error_pool)
            bounds = {}
            if n>=4:
                for name,p in pts.items():
                    q = sorted(e[name] for e in error_pool)[(4*(n+1)+4)//5-1]
                    bounds[name] = (original.shift(p,-q,price),original.shift(p,q,price))
            # The target enters only after prediction and band construction.
            y = row['actual']
            losses = {}
            for m,p in pts.items():
                val = {'point':abs(y-p)*(100/y if price else 1)}
                if bounds:
                    lo,hi = bounds[m]
                    scale = 1/a if price else 1
                    val.update(interval=(hi-lo+10*max(lo-y,0,y-hi))*scale,
                               width=(hi-lo)*scale,coverage=int(lo<=y<=hi))
                losses[m] = val
            require(losses['previous']==old['errors']['persistent'],'parent replay')
            yield {**row,'points':pts,'errors':losses,'bands':bounds,'block':old['block'],
                   'recent':old['recent'],'features':xs,'w':w,'w1':w1,'gates':gates,
                   'ready':ready,'measured':xs[1] is not None,'matched':matched,
                   'common':ready and xs[0] is not None and w is not None,
                   'active':ready and gates[PRIMARY],'changed':pts[PRIMARY]!=a}
            past.append((row['target'],{m:abs(original.distance(y,p,price)) for m,p in pts.items()}))
        for h,s in zip(raw_history,xs):
            if s:
                h.append((row['target'],s.x,original.distance(row['actual'],a,price)))


def panel(alternate=False):
    result = defaultdict(list)
    for (f,_),rows in original.groups().items():
        result[f].extend(forecasts(rows,alternate))
    return result
