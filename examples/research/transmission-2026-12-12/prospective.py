"""First-release pilot and the fixed annual VAT cohort. No current target is scored."""
from collections import defaultdict
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from functools import cache
from math import log, exp, fsum, isclose
from statistics import fmean, median
import json
import sys
from pathlib import Path

from paths_model import read, write, tabulate, original, prior, require, OUT

DEC = Decimal


def monthly():
    medians={}
    data = read('cpi.csv')
    require(len(data)==35,'months')
    levels, change, spreads, history = {}, {}, {}, []
    values, fits, stored, omitted = {}, [], [], {}
    errors = defaultdict(list)
    for i,row in enumerate(data):
        d = row['month']
        require(d==f'{2024+i//12}-{1+i%12:02d}','calendar gap')
        if d=='2025-10':
            require(not any(row[k] for k in ('index','published','headline','core','energy')),d)
            omitted[d] = 'No release'
            continue
        issued = date.fromisoformat(row['published'])
        require(row['url'].endswith(issued.strftime('cpi_%m%d%Y.htm')),'release link')
        require(d < row['published'][:7] and row['published'] <= '2026-12-12','release date')
        require(not history or history[-1]<issued,'release order')
        history.append(issued)
        levels[i] = float(row['index'])
        if i-1 in levels:
            change[i] = log(levels[i]/levels[i-1])
        if d!='2026-10':
            values[i] = float(row['headline'])
            spreads[i] = float(DEC(row['energy'])-DEC(row['core']))
            if i-12 in levels:
                actual = 100*(DEC(row['index'])/DEC(data[i-12]['index'])-1)
                require(actual.quantize(DEC('.1'),rounding=ROUND_HALF_UP)==DEC(row['headline']),d)
        else:
            require(not any(row[k] for k in ('headline','core','energy')),'missing year')
            omitted[d]='No year-earlier index'
        # Only completed monthly responses can be used in a slope.
        if i in change and i-1 in spreads and i-1 in medians:
            fits.append((spreads[i-1],change[i]-medians[i-1]))
        recent=[change[k] for k in range(i-5,i+1) if k in change]
        if len(recent)>=4:
            medians[i] = median(recent)
        if stored and stored[-1]['target']==d and i in values:
            prev = stored[-1]
            prev['actual'] = values[i]
            for m,p in prev['forecasts'].items():
                errors[m].append(abs(values[i]-p))
        if i not in values or i-11 not in levels or i not in medians:
            continue
        n=len(fits)
        den=fsum(x*x for x,y in fits)
        require(n>=6 and den>0, 'slope')
        slope=fsum(x*y for x,y in fits)/den*n/(n+6)
        x=spreads.get(i)
        window=[abs(spreads[t]) for t in range(i-12,i) if t in spreads]
        limit=median(window) if len(window)>=8 else None
        prev=spreads.get(i-1)
        gate=x is not None and limit is not None and abs(x)>limit and prev is not None and x*prev>0
        base=levels[i-11]
        def annual(delta):
            return 100*(levels[i]*exp(delta)/base-1)
        adjustment=x*slope if x is not None else 0.
        points=dict(repeat=values[i],flat=annual(0),median=annual(medians[i]),
                    spread=annual(medians[i]+adjustment),gated=annual(medians[i]+(adjustment if gate else 0)))
        b={}
        for name,point in points.items():
            residuals=sorted(errors[name])
            if len(residuals)>=4:
                q=residuals[(4*(len(residuals)+1)+4)//5-1]
                b[name]=[point-q,point+q]
        stored.append(dict(target=f'{2024+(i+1)//12}-{1+(i+1)%12:02d}',origin=d,sourcePublished=row['published'],
                      actual=None,n=n,slope=slope,median=medians[i],x=x,previous=prev,threshold=limit,
                      threshold_obs=len(window),gate=gate,base=base,current=levels[i],forecasts=points,
                      ranges=b,history=len(errors['spread'])))
    scored=[z for z in stored if z['actual'] is not None]
    require(len(history)==34 and len(values)==33 and len(scored)==19,'denominator')
    require(stored[-1]['target']=='2026-12' and stored[-1]['actual'] is None, 'pending')
    perf={}
    for m,v in errors.items():
        bands=[(z['actual'],*z['ranges'][m]) for z in scored if m in z['ranges']]
        perf[m]=dict(mae=fmean(v),n=len(v),intervalN=len(bands),
                     coverage=fmean(lo<=a<=hi for a,lo,hi in bands),
                     interval=fmean(hi-lo+10*max(0,lo-a,a-hi) for a,lo,hi in bands))
    return dict(scored=len(scored), withheld=omitted, gateCount=sum(x['gate'] for x in scored),
                performance=perf,rows=stored[:-1],pending=stored[-1])


def annual_panel():
    # A separate calendar extension for this cohort only. Never mutate the parent VAT data.
    schedule={k:list(v) for k,v in prior.rates.items()}
    for r in read('vat/changes.csv'):
        start=date.fromisoformat(r['effective'])
        require(start.year==2025 and r['key'] in schedule,'dated change')
        schedule[r['key']].append((start,float(r['rate'])))

    @cache
    def average(k,year):
        start=date(year,1,1)
        stop=date(year+1,1,1)
        changes=[(start,max(r for r in schedule[k] if r[0]<=start)[1])]
        changes.extend((d,v) for d,v in schedule[k] if start<d<stop)
        days=(stop-start).days
        return fsum((b-a).days*v for (a,v),b in zip(changes,
                    [d for d,_ in changes[1:]]+[stop],strict=True))/days

    def wedge(k,year):
        return 100*((100+average(k,year))/(100+average(k,year-1))-1)

    def signal(k,year):
        x=wedge(k,year)
        threshold=median(abs(wedge(k,u)) for u in range(year-5,year))
        if year==2024:
            s=prior.tax(k,'2024','main')
            require(isclose(s.x,x,abs_tol=1e-12),'annual integration')
            return x,s.persistent
        now=prior.year_rates(k,2024)
        index=0
        for day in range(1,366):
            d=date.fromordinal(date(year,1,1).toordinal()+day-1)
            rate=max(v for v in schedule[k] if v[0]<=d)[1]
            index+=int((rate-now[d.month,d.day])*x>0)
        return x,abs(x)>threshold and 2*index>=365

    entries=[]
    for (field,key),hist in sorted(original.groups().items()):
        if field!='economy':
            continue
        a=hist[-1]['actual'] if hist[-1]['target']=='2025' else None
        r=dict(key=key,origin=2025,target=2027,A=a,measured=key in schedule,
               state='missing reference' if a is None else 'pending')
        for y,name in [(2025,'current'),(2024,'lag')]:
            x,gate=signal(key,y) if key in schedule else (None,False)
            raw=a-.5*(x or 0) if a is not None else None
            r[name+'Wedge']=x
            r[name+'Active']=gate
            r[name+'Raw']=raw
            r[name+'Persistent']=raw if gate else a
        entries.append(r)
    require(len(entries)==121 and sum(x['measured'] for x in entries)==23,'countries')
    require(sum(x['A'] is not None for x in entries)==118,'reference')
    tabulate(OUT/'pending-2027.csv',entries)
    print('annual',[(r['key'],r['currentActive'],r['lagActive']) for r in entries
                    if r['currentRaw']!=r['A'] or r['lagRaw']!=r['A']])


def verify(report,ref):
    d=json.loads(Path(ref).read_text())
    rows=[r for r in report['rows'] if r['actual'] is not None]+[report['pending']]
    reference=d['forecast_history']+[d['summary']['latest']]
    for r,b in zip(rows,reference,strict=True):
        for k in ('target','origin','gate','n','history'):
            require(r[k]==b[k],(r['target'],k))
        for m,p in r['forecasts'].items():
            require(isclose(p,float(b['forecasts'][m]),abs_tol=1e-10),'point')
            require(set(r['ranges'])==set(b['ranges']),'ranges')
            if m in r['ranges']:
                require(all(isclose(x,float(y),abs_tol=1e-10)
                        for x,y in zip(r['ranges'][m],b['ranges'][m],strict=True)),'interval')
    for m,v in report['performance'].items():
        require(isclose(v['mae'],float(d['summary']['mae'][m]),abs_tol=1e-10),'loss')


if __name__=='__main__':
    pilot=monthly()
    verify(pilot,sys.argv[1])
    # Store the predictions as machine floats, with no presentation rounding before scoring.
    (OUT/'first-release.json').write_text(json.dumps(pilot,indent=2,sort_keys=True,allow_nan=False)+'\n')
    print('Verified',pilot['scored'],'common dates plus the pending US release.')
    annual_panel()
