"""Paired retrospective labels, alternate return translations and blocked omissions."""
import math, csv, sys
from pathlib import Path
from statistics import mean,median
from collections import defaultdict
from rebuild import HERE, check, save
from collect import BARS, DAY, SYMS

OFFICIAL='original'
ALTS=['Bitfinex','Bitstamp','opposite']
METHODS=['ratioReturn','noChange','spotReturn','returnOnly','allReturns','drop_FRED','spot_only']
def read(name):
    with (HERE/name).open() as fp:return list(csv.DictReader(fp))

def observations():
    lookup={}
    for filename in ['observations.csv','opposite_observations.csv']:
        for r in read(filename):
            s=r['symbol'];v=r['venue'];t=int(r['start_s'])
            check(t in BARS and s in SYMS and v in ['Bitfinex','Bitstamp','Coinbase','Kraken'],'unknown')
            key=(s,v,t)
            check(key not in lookup,'duplicate')
            o,c,h,l,z=[float(r[k]) for k in ('open','close','high','low','volume')]
            check(all(math.isfinite(u) and u>0 for u in (o,c,h,l,z)) and l<=min(o,c)<=max(o,c)<=h,'candle')
            lookup[key]=c
    return lookup

def stats(panel,route,calculation,group):
    assets=defaultdict(list);times=defaultdict(list)
    for row in panel:
        assets[row['symbol']].append(row)
        times[row['origin']].append(row)
    def asset_mean(k):return mean(mean(x[k] for x in vals) for vals in assets.values())
    z={key:asset_mean(key) for key in METHODS}
    return dict(group=group,route=route,calculation=calculation,n=len(panel),assets=len(assets),dates=len(times),**z,
                gap_pp=z['ratioReturn']-z['noChange'],wins=sum(r['gap']<0 for r in panel),
                winning_assets=sum(mean(r['gap'] for r in a)<0 for a in assets.values()),
                winning_dates=sum(mean(r['gap'] for r in a)<0 for a in times.values()))

def compute():
    history=read('history.csv');lookup=observations()
    datasets=defaultdict(list);gaps=[];coverage=[]
    check(len(history)==len(set((r['symbol'],r['origin']) for r in history))==432,'history')
    for r in history:
        s=r['symbol'];v=r['venue'];t=int(r['reference_ms'])//1000-DAY
        opp='Kraken' if v=='Coinbase Exchange' else 'Coinbase'
        base=float(r['noChange']);end=float(r['actual'])
        books={name:(lookup.get((s,opp if name=='opposite' else name,t)),lookup.get((s,opp if name=='opposite' else name,t+15*DAY))) for name in ALTS}
        books[OFFICIAL]=(base,end)
        common=all(a and b for a,b in books.values())
        for book,(a,b) in books.items():
            if book!=OFFICIAL:
                gaps.append(dict(symbol=s,origin=r['origin'],venue=v,alternate=opp if book=='opposite' else book,
                    start=a or '',end=b or '',matched=int(bool(a and b)),all_four=int(common),
                    end_gap_bp=10000*(b/end-1) if b else '',start_gap_bp=10000*(a/base-1) if a else ''))
            if not a or not b:continue
            for calc in (['original'] if book==OFFICIAL else ['matched_original','label_only','translated']):
                scale=a/base if calc=='translated' else 1
                actual=end if calc in ('original','matched_original') else b
                loss={k:100*abs(float(r[k])*scale-actual)/actual for k in METHODS}
                row=dict(symbol=s,venue=v,origin=r['origin'],**loss,gap=loss['ratioReturn']-loss['noChange'])
                datasets[book,calc,'available'].append(row)
                if common:datasets[book,calc,'four_book_intersection'].append(row)
    main=datasets[OFFICIAL,'original','available']
    for v in ['Coinbase Exchange','Kraken']:
        datasets[OFFICIAL,'original',v]=[x for x in main if x['venue']==v]
    summaries=[];omissions=[];slices=[]
    for (book,calc,group),rows in datasets.items():
        summaries.append(stats(rows,book,calc,group))
        if group!='available':continue
        for key in ('symbol','origin'):
            for value in sorted({x[key] for x in rows}):
                selected=[x for x in rows if x[key]==value]
                reduced=[x for x in rows if x[key]!=value]
                z=stats(reduced,book,calc,group)
                omissions.append(dict(route=book,calculation=calc,omit=key,value=value,n=z['n'],gap_pp=z['gap_pp']))
                if book==OFFICIAL:slices.append(stats(selected,book,calc,str(value)))
    check(len(gaps)==1296 and len(main)==432,'counts')
    for route in ALTS:
        for s in SYMS:
            records=[r for r in gaps if r['symbol']==s and (r['alternate']==route or
                     route=='opposite' and r['alternate'] in ('Coinbase','Kraken'))]
            check(len(records)==24,'universe')
            ds=[abs(r['end_gap_bp']) for r in records if r['end_gap_bp']!='']
            coverage.append(dict(route=route,symbol=s,book=records[0]['alternate'],pairs=sum(r['matched'] for r in records),
                                 available_ends=len(ds),equal_ends=ds.count(0),median_abs_bp=median(ds) if ds else '',
                                 max_abs_bp=max(ds) if ds else ''))
    return {'paired.csv':gaps,'books.csv':coverage,'scores.csv':summaries,'omissions.csv':omissions,'by_group.csv':slices}
if __name__=='__main__':
    save(compute(),Path(sys.argv[1]) if len(sys.argv)>1 else None)
