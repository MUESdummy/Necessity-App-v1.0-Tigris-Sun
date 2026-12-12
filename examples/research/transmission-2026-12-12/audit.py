"""Input, result identity and reach checks. No downloads or writes."""
import calendar
import hashlib
import json
import math
import sys
from collections import Counter
from pathlib import Path
from paths_model import ROOT, PARENT, OUT, require, read
from datetime import date

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def inputs(pink, wdi):
    require(digest(pink)=='db9a6c6e0359ea211a0570631e9fc316be7680e1b441109024154c7c4c3d2cbf','pink sheet')
    require(digest(wdi)=='5f90351d934d59d249d2e0b8cbbc08b3e9088b6f565ea05afaf096007404799a','WDI vintage')
    prices = json.loads(pink.read_text())['rows']
    for r,p in zip(prices,read('brent.csv'),strict=True):
        y,m=divmod(r['month'],12)
        require(p['month']==f'{y}-{m+1:02d}' and float(p['usd'])==r['values']['brent'],'Brent')
    rates=json.loads(wdi.read_text())['indicators']['FP.CPI.TOTL.ZG']['values']
    import csv
    with (OUT/'pending-2027.csv').open() as src:
        years=list(csv.DictReader(src))
    require(len(years)==len({r['key'] for r in years})==121,'annual scope')
    for r in years:
        v=rates[r['key']][-1]
        require(r['A']=='' if v is None else math.isclose(v,float(r['A']),rel_tol=1e-10),r['key'])
    crude=read('crude_use.csv')
    require(len(crude)==393 and len(read('gas.csv'))==393,'energy span')
    for i,(r,g) in enumerate(zip(crude,read('gas.csv'),strict=True)):
        require(r['month']==g['month']==f'{1994+i//12}-{i%12+1:02d}','energy continuity')
    for row in read('crude_use_annual_check.csv'):
        y=int(row['year'])
        days=[calendar.monthrange(y,m)[1] for m in range(1,13)]
        use=[int(r['input_kbd']) for r in crude if int(r['month'][:4])==y]
        mean=math.sumprod(days,use)/sum(days)
        require(abs(mean-float(row['day_weighted_monthly_rates_kbd']))<.0001,'day weighting')
        require(round(float(row['annual_from_monthly_volumes_kbd']))==int(row['eia_annual_kbd']),'oil')
    dates=[date.fromisoformat(r['date']) for r in read('vix.csv')]
    require(len(dates)==520 and dates==sorted(set(dates)),'VIX')
    omissions={'2024-12-25','2025-01-01','2025-04-18','2025-12-25','2026-01-01','2026-04-03'}
    expected={date.fromordinal(d) for d in range(date(2024,11,22).toordinal(),date(2026,11,27).toordinal()+1)}
    require({d.isoformat() for d in expected-set(dates) if d.weekday()<5}==omissions,'VIX closures')
    print('Source projection and calendar checks passed.')


def verify():
    events=json.loads((ROOT/'review.json').read_text())
    for i,e in enumerate(events,1):
        require(e['id']==i,'review order')
        for file,h in e['pins'].items():
            require(digest(ROOT/file)==h,file)
    require(len(events)>=12,'checkpoint count')
    require(digest(OUT/'first-release.json')=='e7068e9ac5f4d67b2c104f6f007b8f542cb3cac4c79c1fff337762fe1a567173','US lock')
    require(digest(OUT/'pending-2027.csv')=='6560f1b5c0116e28ddf303a42f7af4f49da0af3310243f6ba7b03e4deefacc35','annual lock')
    report=json.loads((OUT/'results.json').read_text())
    for f,d in report.items():
        require(not d['promising'],f)
        require(d['stress']['reweight']['n']==800,'stress')
        require(not any(v['joint20'] for v in d['stress']['reweight']['models'].values()),'large gain')
    print('Review pins and prospective records agree.')


if __name__=='__main__':
    verify()
    inputs(*(Path(p) for p in sys.argv[1:]))
