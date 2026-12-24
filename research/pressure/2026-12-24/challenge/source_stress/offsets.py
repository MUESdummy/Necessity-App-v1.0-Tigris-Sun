"""Post hoc schedule stability. Show every earlier daily offset with identical coverage."""
from rebuild import f, JAN, features, past, check, save, mean, csv, Path, sys, H
from concurrent.futures import ProcessPoolExecutor

def replay(item):
    s,p=item;prices=[r[2] for r in p['rows']];x=features(p,lambda s:False)
    out=[]
    for lag in range(H):
        losses=[]
        for i in range(24,0,-1):
            j=len(prices)-1-H*i-lag
            z=past(x,prices,j,dict(ratioReturn=[0,1],returnOnly=[1],spotReturn=[2,3,4,1]))
            z['noChange']=prices[j]
            losses.append({k:100*abs(v-prices[j+H])/prices[j+H] for k,v in z.items()})
        out.append(dict(lag_days=lag,symbol=s,venue=p['receipt']['historyProvider'],cases=len(losses),
                        **{k:mean(r[k] for r in losses) for k in losses[0]}))
    return out

if __name__=='__main__':
    panels=f.read(Path(sys.argv[1])/'inputs.json.gz',f.INPUT)['panels']
    roster=[r['symbol'] for r in csv.DictReader((JAN/'predictions.csv').open())]
    check(len(roster)==len(set(roster))==18,'roster')
    with ProcessPoolExecutor(3) as pool:
        rows=[r for result in pool.map(replay,[(s,panels[s]) for s in roster]) for r in result]
    summary=[]
    for i in range(H):
        data=[r for r in rows if r['lag_days']==i]
        k=['noChange','ratioReturn','returnOnly','spotReturn','allReturns']
        z={key:mean(r[key] for r in data) for key in k}
        summary.append(dict(lag_days=i,**z,gap_pp=z['ratioReturn']-z['noChange'],
                            better_assets=sum(r['ratioReturn']<r['noChange'] for r in data)))
    check(len(rows)==270 and abs(summary[0]['ratioReturn']-12.760048336953982)<1e-10,'phase zero')
    save({'offset_assets.csv':rows,'offsets.csv':summary},Path(sys.argv[2]) if len(sys.argv)>2 else None)
