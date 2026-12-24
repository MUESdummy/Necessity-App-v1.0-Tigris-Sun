"""Reproduce the new research forecasts. Only the two pinned pre-event files enter."""
import argparse, csv, gzip, hashlib, io, json, math
from pathlib import Path
from statistics import median
from datetime import datetime,timezone

HERE = Path(__file__).resolve().parent
INPUT = 'b45cdc8fa5924a925ed4b038d9b4f48073dc145f5810497803390d4cc04b5d52'
LEDGER = 'd21899b14f669c8a4038c715beb37269b112f0668b53a336a013be6ddde5e070'
BATCH = '1798115733011-ff4e9e103103'
REF = 1798070400000
DAY = 86400000
H = 15
SETS = {'returnOnly':[4], 'ratioReturn':[0,4], 'spotReturn':[5,6,7,4],
        'withoutMemory':[0,1,2,4], 'analog':[0,1,2,3,4]}
VENUES = ('Coinbase Exchange','Kraken')

def check(ok, why):
    if not ok:
        raise ValueError(why)

def read(path, expected):
    raw=path.read_bytes()
    check(hashlib.sha256(raw).hexdigest()==expected, 'Pin mismatch '+path.name)
    return json.loads(gzip.decompress(raw))

def avg(xs):
    total=0.
    for x in xs:
        total+=x
    return total/len(xs)

def tau(row, sources, omit):
    _,_,_,_,trend,volume,stress,*scores=row
    check(len(scores)==len(sources),'source count')
    groups={'spot':[trend,volume]}
    for score,s in zip(scores,sources):
        if not omit(s):
            groups.setdefault(s['family'],[]).append(score)
    blocks=[avg(g) for g in groups.values()]
    m=avg(blocks)
    syn=.2+avg([max(0,x)/3 for x in blocks])
    dispersion=math.sqrt(avg([(x-m)**2 for x in blocks]))/3
    drift=.2+avg([max(0,-x)/3 for x in blocks])+.25*dispersion+.25*max(0,stress)/3
    return syn/(drift+.05)

def forecast(panel,omit=None):
    rows=panel['rows']
    r=panel['receipt']
    check(all(row[0]==REF-(len(rows)-i-1)*DAY and row[1]==rows[0][1] and row[2]>0
              for i,row in enumerate(rows)), 'dates or gap')
    prices=[z[2] for z in rows]
    check(prices[-1]==r['referencePrice'],'reference')
    t=[tau(row,r['sources'],omit or (lambda s:False)) for row in rows]
    d=math.exp(-math.log(2)/7)
    m=0.
    x=[]
    for i,z in enumerate(t):
        m=d*m+(1-d)*math.tanh(z-r['state']['threshold'])
        if i>=2:
            v=z-t[i-1]
            x.append([z,v,v-(t[i-1]-t[i-2]),m,math.log(prices[i])-math.log(prices[i-1]),*rows[i][4:7]])
    if omit is None:
        check(abs(t[-1]-r['state']['tau'])<1e-12 and abs(m-r['state']['persistence'])<1e-12,'state')
    train=x[:-H]
    n=len(train)
    check(n>=120,'short training')
    k=math.ceil(math.sqrt(n))
    gross=[prices[j+2+H]/prices[j+2] for j in range(n)]
    check(rows[n+1+H][0]==REF,'training end')
    sd=[]
    for col in zip(*train):
        center=avg(col)
        sd.append(math.sqrt(avg([(z-center)**2 for z in col])))
    pred={'allReturns':prices[-1]*median(gross)}
    for name,idx in SETS.items():
        if omit is not None and name!='ratioReturn':
            continue
        dist=[sum(((row[j]-x[-1][j])/sd[j])**2 if sd[j]>=1e-12 else 0 for j in idx) for row in train]
        limit=sorted(dist)[k-1]
        pred[name]=prices[-1]*median([z for z,q in zip(gross,dist) if q<=limit])
    return pred,n,k

def render(a):
    f=io.StringIO()
    w=csv.DictWriter(f,list(a[0]),lineterminator='\n')
    w.writeheader()
    w.writerows(a)
    return f.getvalue().encode()

def build(folder):
    d=read(folder/'inputs.json.gz',INPUT)
    ledger=read(folder/'ledger.json.gz',LEDGER)
    check(ledger['inputsSha256']==INPUT and ledger['key']==BATCH and not ledger['added'],'batch')
    records={r['instrument']:r for r in ledger['records']}
    universe=d['status']['feed']['markets']
    check(len(universe)==75 and set(records)==set(d['panels']) and len(records)==len(ledger['records'])==32,'roster')
    roster=[]; forecasts=[]
    for symbol,entry in sorted(universe.items()):
        rec=records.get(symbol)
        keep=rec is not None and rec['venue'] in VENUES
        roster.append(dict(symbol=symbol,status=entry['status'],in_scope=int(keep),
                         reason='included' if keep else 'listed instrument' if rec else entry.get('reason','unmeasured')))
        if not keep:continue
        panel=d['panels'][symbol];r=panel['receipt']
        check(rec['currency']=='USD' and rec['referenceAt']==REF and rec['maturesAt']==REF+H*DAY
              and r['evidenceHash']==rec['id'] and rec['venue']==r['historyProvider']
              and REF<=rec['issuedAt']<=ledger['asOf']<rec['maturesAt'],'identity')
        hosted={k:v['estimate'] for k,v in rec['models'].items()}
        check(len(hosted)==17 and hosted['noChange']==r['referencePrice'],'hosted methods')
        prices,n,k=forecast(panel)
        check(all(math.isfinite(z) and z>0 for z in [*prices.values(),*hosted.values()]),'prices')
        forecasts.append(dict(symbol=symbol,venue=rec['venue'],currency='USD',reference_utc='2026-12-24T00:00:00Z',
                              target_utc='2027-01-08T00:00:00Z',receipt=rec['id'],training=n,k=k,**prices,**hosted))
    check(len(forecasts)==18 and sum(x['venue']==VENUES[0] for x in forecasts)==15,'venue count')
    return {'predictions.csv':render(forecasts),'roster.csv':render(roster)}

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('folder',type=Path)
    p.add_argument('--export',type=Path)
    args=p.parse_args()
    for name,data in build(args.folder).items():
        if args.export:
            with (args.export/name).open('xb') as f:f.write(data)
        else:
            check((HERE/name).read_bytes()==data,'output mismatch '+name)
        print(name,hashlib.sha256(data).hexdigest())
