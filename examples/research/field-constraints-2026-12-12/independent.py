"""Independent reference calculation of the persistent forecasts with fixed rules."""
from bisect import bisect_left
from collections import defaultdict
import csv
from datetime import date, timedelta
from fractions import Fraction
from functools import lru_cache
from hashlib import sha256
from math import exp, log, sqrt, fsum
from pathlib import Path
from statistics import median, mean

here = Path(__file__).resolve().parent
root = here / "data"
if not __debug__:
    raise RuntimeError("Enable assertions for independent replay")
assert sha256((root / "panel.csv").read_bytes()).hexdigest() == "8e6d009a1e6fa8b3a91bb49067a273327c63093ef97b317028fdace1cdbb2ce8"

def rows(name):
    with open(root / name, newline="") as f:
        yield from csv.DictReader(f)

def month_number(value):
    return int(value[:4])*12 + int(value[5:7])-1

gas = {month_number(r['month']): int(r['working_mmcf']) for r in rows('energy/us_gas.csv')}
official = {month_number(r['month']): int(r['commercial_kb']) for r in rows('energy/crude.csv')}
older = {month_number(r['month']): int(r['non_spr_including_leases_kb']) - int(r['leases_kb']) for r in rows('energy/crude_history.csv')}
assert len(older.keys() & official.keys()) == 132
assert all(older[m] == official[m] for m in older.keys() & official.keys())
assert all(int(r['derived_commercial_kb']) == older[month_number(r['month'])] for r in rows('energy/crude_history.csv'))
stocks = {'brent': {**older, **official}, 'gas': gas}
pressure = defaultdict(dict)
for k, history in stocks.items():
    for m in range(min(history)+60, max(history)+1):
        previous = [history[m-12*j] for j in range(1,6)]
        ref = median(previous)
        noise = median(abs(log(ref/z)) for z in previous)
        pressure[k][m] = log(ref/history[m]), noise

def inventory(k, origin):
    if k not in pressure:
        return None
    m = month_number(origin) - 3
    today, earlier, oldest = [pressure[k][m-j] for j in range(3)]
    x, limit = today
    agree = sum((v > s if x > 0 else v < -s) for v, s in (earlier, oldest))
    return x, abs(x) > limit, abs(x) > limit and agree >= 1

spreads = {}
for r in rows('funding/funding.csv'):
    if not all(r.values()):
        continue
    sv, ev = int(r['SOFRVOL']), int(r['EFFRVOL'])
    if sv > 0 and ev > 0:
        bp = (Fraction(r['SOFR']) - Fraction(r['EFFR']))*100
        assert bp.denominator == 1
        spreads[r['date']] = (bp.numerator, sv, ev)
days = sorted(spreads)

@lru_cache(None)
def get_financing(origin):
    stop = bisect_left(days, origin)-1
    assert stop >= 65 and days[stop] < origin
    hist = [spreads[d] for d in days[stop-65:stop-5]]
    center, svol, evol = map(median, zip(*hist))
    noise = max(1,median(abs(v[0]-center) for v in hist))
    readings = [(x-center)/sqrt((s/svol)*(e/evol)) for x,s,e in
                (spreads[d] for d in days[stop-5:stop])]
    x = median(readings)
    sufficient = abs(x) > noise
    agree = sum((v > noise if x > 0 else v < -noise) for v in readings)
    return x, sufficient, sufficient and agree >= 3

def financing(k, origin):
    return None if k in ('IOZ.AX', 'XIU.TO') else get_financing(origin)

dates = defaultdict(dict)
for r in rows('tax/vat.csv'):
    dates[r['key']][date.fromisoformat(r['effective'])] = Fraction(r['rate'])
tax_signals = {}
for k, changes in dates.items():
    daily = {}
    avg = {}
    wedge = {}
    for year in range(2000, 2024):
        day = date(year,1,1)
        lastday = date(year+1,1,1)
        n = (lastday-day).days
        total = 0
        directions = []
        while day < lastday:
            rate = changes.get(day, daily.get(day-timedelta(days=1)))
            assert rate is not None
            daily[day] = rate
            total += rate
            if year > 2000:
                try:
                    last = day.replace(year=year-1)
                except ValueError:
                    last = date(year-1,2,28)
                directions.append(rate - daily[last])
            day += timedelta(days=1)
        avg[year] = total/n
        if year == 2000:
            continue
        x = wedge[year] = 100*((100+avg[year])/(100+avg[year-1])-1)
        prior = [abs(wedge[t]) for t in range(max(2001,year-5), year)]
        if len(prior) >= 3:
            strong = abs(x) > median(prior)
            sustained = 2*sum((x*d > 0) for d in directions) >= n
            tax_signals[k,str(year)] = (float(x), strong, strong and sustained)

def tax(k, origin):
    return tax_signals.get((k, origin))

fields = dict(commodity=inventory, market=financing, economy=tax)
models = ['persistent','A','B']
rows_by_key = defaultdict(list)
for row in rows('panel.csv'):
    if row['field'] in fields:
        rows_by_key[row['field'], row['key']].append(row)

audit = []
for (field, key), history in sorted(rows_by_key.items()):
    prices = field != 'economy'
    prior_x = {}
    errors = {m:{} for m in models}
    assert [r['origin'] for r in history] == sorted(set(r['origin'] for r in history))
    for index, row in enumerate(history):
        origin, target = row['origin'], row['target']
        assert target > origin and target not in prior_x
        a,b,y = [float(row[col]) for col in ['A','B','actual']]
        signal = fields[field](key, origin)
        point = a
        complete = signal is not None
        strong = persisted = ready = False
        n = 0
        if complete:
            x, strong, persisted = signal
            if prices:
                resolved = [pair for t, pair in prior_x.items() if t < origin]
                n = len(resolved)
                denom = fsum(v*v for v,_ in resolved)
                ready = n>=6 and denom>0
                if ready and persisted:
                    slope = fsum(v*z for v,z in resolved)/denom*n/(n+6)
                    point = a*exp(x*slope)
                prior_x[target] = x, log(y/a)
            else:
                ready = True
                if persisted:
                    point = a-x*.5
        if index < 6:
            continue
        for model,p in zip(models,(point,a,b)):
            past = sorted(err for t,err in errors[model].items() if t < origin)
            lo = hi = score = covered = width = None
            delta = abs(y-p)/y if prices else abs(y-p)
            if len(past) >= 4:
                q = past[((4*(len(past)+1)+4)//5)-1]
                lo,hi = (p*exp(-q), p*exp(q)) if prices else (p-q,p+q)
                width = (hi-lo)/(a if prices else 1)
                score = width + 10*max(lo-y,0,y-hi)/(a if prices else 1)
                covered = int(lo<=y<=hi)
            errors[model][target] = abs(log(y/p)) if prices else delta
            audit.append(dict(field=field,key=key,origin=origin,target=target,model=model,
                              point=p,lo=lo,hi=hi,delta=delta,score=score,covered=covered,width=width,
                              complete=complete,ready=ready,strong=strong,persisted=persisted,
                              activated=persisted and ready,changed=p!=a,
                              latest=index>=len(history)-(len(history)-6+2)//3))
