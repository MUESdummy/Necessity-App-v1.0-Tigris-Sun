"""Historical 24-origin panel and sensitivity of frozen J08 forecasts to data-family deletion."""
import csv, datetime as dt, itertools, math, sys
from pathlib import Path
from statistics import median, mean
HERE=Path(__file__).resolve().parent
JAN=(HERE/'../../prospective/january').resolve()
sys.path.insert(0,str(JAN))
import freeze as f
from freeze import check, render, avg, DAY, REF, H

def variants(sources):
    families=sorted(set(s['family'] for s in sources))
    check(len(families)==8 and len(sources)==17 and sum('FRED' in s['provider'] for s in sources)==12,'feeds')
    tests={'drop_FRED':lambda s:'FRED' in s['provider'],
           'spot_only':lambda s:True,
           'drop_shared_crypto':lambda s:s['id'].startswith('btc-market-') or s['id']=='stablecoins'}
    for size in (1,2):
        for names in itertools.combinations(families,size):
            tests['drop_'+'+'.join(names)]=lambda s,names=names:s['family'] in names
    return tests

def past(series,prices,j,dimensions):
    # j is the issue index in prices. Feature index 0 represents price index 2.
    n=j-2+1-H
    check(n>=120 and j+H<len(prices),'training support')
    k=math.ceil(math.sqrt(n))
    gross=[prices[i+2+H]/prices[i+2] for i in range(n)]
    check(n-1+2+H==j,'leakage')
    out={'allReturns':prices[j]*median(gross)}
    for name,idx in dimensions.items():
        cols=[series[a][:n] for a in idx]
        scale=[]
        for col in cols:
            center=avg(col)
            scale.append(math.sqrt(avg([(v-center)**2 for v in col])))
        ds=[sum(((series[a][i]-series[a][j-2])/sd)**2 if sd>=1e-12 else 0 for a,sd in zip(idx,scale)) for i in range(n)]
        limit=sorted(ds)[k-1]
        out[name]=prices[j]*median([g for g,d in zip(gross,ds) if d<=limit])
    return out

def features(panel,omit):
    a=panel['rows'];src=panel['receipt']['sources']
    return [[f.tau(r,src,omit) for r in a[2:]],
            [math.log(r[2])-math.log(p[2]) for p,r in zip(a[1:],a[2:])],
            *[[r[j] for r in a[2:]] for j in (4,5,6)]]

def compute(folder):
    for name,data in f.build(folder).items():
        check((JAN/name).read_bytes()==data,'registration mismatch')
    panels=f.read(folder/'inputs.json.gz',f.INPUT)['panels']
    history=[];masks=[]
    for r in csv.DictReader((JAN/'predictions.csv').open()):
        s,v=r['symbol'],r['venue']
        p=panels[s];prices=[row[2] for row in p['rows']];src=p['receipt']['sources']
        orig,ref=float(r['ratioReturn']),float(r['noChange'])
        masks0=variants(src)
        for label,omit in masks0.items():
            values,_,_=f.forecast(p,omit=omit)
            alt=values['ratioReturn']
            masks.append(dict(symbol=s,venue=v,mask=label,ratioReturn=alt,noChange=ref,original=orig,
                        delta_bp=1e4*(alt/orig-1),flip=int((alt-ref)*(orig-ref)<0)))
        x=features(p,lambda s:False)
        m={key:features(p,masks0[key]) for key in ('drop_FRED','spot_only')}
        for offset in range(24,0,-1):
            j=len(prices)-1-H*offset
            when=REF-offset*DAY*H
            check(p['rows'][j][0]==when and p['rows'][j+H][0]==when+H*DAY,'clock')
            z=past(x,prices,j,dict(ratioReturn=[0,1],returnOnly=[1],spotReturn=[2,3,4,1]))
            z.update({key:past(feat,prices,j,dict(ratioReturn=[0,1]))['ratioReturn'] for key,feat in m.items()})
            history.append(dict(symbol=s,venue=v,reference_ms=when,origin=dt.datetime.fromtimestamp(when/1000,dt.timezone.utc).date(),
                        actual=prices[j+H],noChange=prices[j],**z))
    check(len(history)==432 and len(masks)==702,'roster')
    summary=[]
    for key in masks0:
        a=[r for r in masks if r['mask']==key]
        summary.append(dict(mask=key,n=len(a),changed=sum(abs(r['delta_bp'])>1e-6 for r in a),
                  reversals=sum(r['flip'] for r in a),median_abs_bp=median(abs(r['delta_bp']) for r in a),
                  max_abs_bp=max(abs(r['delta_bp']) for r in a),largest_symbol=max(a,key=lambda r:abs(r['delta_bp']))['symbol']))
    return {'history.csv':history,'masks.csv':masks,'mask_summary.csv':summary}

def save(outputs,dest):
    for name,table in outputs.items():
        body=render(table)
        if dest:
            with (dest/name).open('xb') as fp:fp.write(body)
        else:check((HERE/name).read_bytes()==body,'mismatch '+name)
        print(name,len(table))

if __name__=='__main__':
    save(compute(Path(sys.argv[1])),Path(sys.argv[2]) if len(sys.argv)>2 else None)
