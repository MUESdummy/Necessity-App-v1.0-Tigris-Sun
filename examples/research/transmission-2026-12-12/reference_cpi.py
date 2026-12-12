"""Independent expanding-window CPI check with decimal arithmetic."""
from pathlib import Path
from decimal import Decimal as D, getcontext
from statistics import median
from csv import DictReader
import json, sys
getcontext().prec = 42
root = Path(__file__).resolve().parent
rows=list(DictReader((root/'data/cpi.csv').open()))
def addmonth(i):
    return f'{2024+i//12}-{1+i%12:02d}'
assert all(addmonth(i)==r['month'] for i,r in enumerate(rows)) and len(rows)==35
def present(x):
    return [v for v in x if v is not None]
def series(k):
    return [D(r[k]) if r[k] else None for r in rows]
level,head,energy,core=map(series,('index','headline','energy','core'))
logs=[None]+[(new/old).ln() if new and old else None for old,new in zip(level,level[1:])]
medians=[]
for i in range(len(rows)):
    changes=present(logs[max(0,i-5):i+1])
    medians.append(median(changes) if len(changes)>=4 else None)
spread=[e-c if e is not None and c is not None else None for e,c in zip(energy,core)]
pairs=[]
eligible=[]
skip={}
methods=('repeat','flat','median','spread','gated')
errors={m:[] for m in methods}
for i,r in enumerate(rows):
    if i>0 and spread[i-1] is not None and medians[i-1] is not None and logs[i] is not None:
        pairs.append((i-1,spread[i-1],logs[i]-medians[i-1]))
    if i<11:
        skip[addmonth(i+1)]='pre-sample base index'
        continue
    if head[i] is None:
        skip[addmonth(i+1)]='missing origin headline'
        continue
    if i+1<len(rows) and head[i+1] is None:
        skip[addmonth(i+1)]='missing target headline'
        continue
    if level[i-11] is None or medians[i] is None:
        skip[addmonth(i+1)]='missing base or median'
        continue
    n=len(pairs)
    assert n>=6
    slope=sum(x*y for _,x,y in pairs)/sum(x*x for _,x,y in pairs)*D(n)/(n+6)
    x=spread[i]
    previous=spread[i-1]
    absx=[abs(z) for z in present(spread[max(0,i-12):i])]
    threshold=median(absx) if len(absx)>=8 else None
    gate=x is not None and threshold is not None and abs(x)>threshold and previous is not None and x*previous>0
    adj=x*slope if x is not None else D(0)
    base=level[i-11]
    annual=lambda r: 100*(level[i]*r.exp()/base-1)
    forecasts=dict(repeat=head[i], flat=annual(D(0)), median=annual(medians[i]),spread=annual(medians[i]+adj),gated=annual(medians[i]+(adj if gate else D(0))))
    history=len(errors['repeat'])
    rank=(4*(history+1)+4)//5
    widths={m:sorted(e)[rank-1] for m,e in errors.items()} if rank<=history else {}
    ranges={m:(forecasts[m]-width,forecasts[m]+width) for m,width in widths.items()}
    target=head[i+1] if i+1<len(rows) else None
    eligible.append(dict(origin=addmonth(i),target=addmonth(i+1),actual=target,n=n,slope=slope,x=x,previous=previous,threshold=threshold,threshold_obs=len(absx),gate=gate,median=medians[i],base=base,current=level[i],forecasts=forecasts,ranges=ranges,history=history,rank=rank))
    if target is not None:
        for m,v in forecasts.items():
            errors[m].append(abs(v-target))
historical=eligible[:-1]
loss={m:sum(err)/len(err) for m,err in errors.items()}
summary=dict(scored=len(historical),historical_with_spread=sum(z['x'] is not None for z in historical),gate_on=[z['target'] for z in historical if z['gate']],mae=loss,latest=eligible[-1],skip=skip,fit_origins=[addmonth(i) for i,x,y in pairs])
print(json.dumps(summary,default=float,indent=2))
(Path(sys.argv[1])).write_text(json.dumps(dict(summary=summary,forecast_history=historical),default=str,indent=2))
