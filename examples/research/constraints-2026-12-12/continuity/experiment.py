"""Precommitted filter, series-balanced scores, all variants and controls."""
from data import *
from itertools import product,groupby
PRICE={'market','commodity'}
FLOOR={'shipping','gpr'}
def readpanel():
    locks()
    rows=list(csv.DictReader((ROOT/'panel.csv').open()))
    for r in rows:
        for k in ['A','B','actual','local','pool']:r[k]=float(r[k])
        r['available']=int(r['available'])
    groups=defaultdict(list)
    ix=0
    for (f,key),g in groupby(rows,lambda r:(r['field'],r['key'])):
        r=list(g);n=len(r)
        guard(n>6 and all(i['target']<=j['origin'] for i,j in zip(r,r[1:])) and all(i['origin']<i['target'] for i in r),'timing')
        groups[f].append(slice(ix,ix+n));ix+=n
    return rows,groups
def gate(a,b,y,available,pos,delay=0,half=2,eps=.05,rank=7):
    # b and available are batch by observations. Other inputs are vectors.
    ea=abs(a-y);eb=abs(b-y)
    d=np.divide(ea-eb,ea+eb,out=np.zeros_like(eb),where=(ea+eb)!=0)
    start=6+delay
    loc=np.where(pos>=start)[0]
    idx=loc[:,None]-np.arange(start,delay,-1)
    window=d[:,idx]
    ok=available[:,loc]&available[:,idx].all(2)
    def ratios(w):
        return (.2+np.maximum(w,0).mean(2))/(.2+eps+np.maximum(-w,0).mean(2))
    tau=ratios(window)
    refs=np.stack([ratios(window*np.repeat(s,2)) for s in product([-1,1],repeat=3)])
    h=np.maximum(1.000000001,np.sort(refs,axis=0)[rank-1])
    decay=2**(-1/half)
    update=(1-decay)*np.tanh(tau/h-1)
    mem=np.zeros_like(update)
    for i in range(start,int(pos.max())+1):
        cols=np.where(pos[loc]==i)[0]
        mem[:,cols]=update[:,cols] if i==start else update[:,cols]+decay*mem[:,cols-1]
    threshold=ok & (np.round(tau,12)>=np.round(h,12))
    def full(x):
        v=np.zeros_like(b,dtype=x.dtype);v[:,loc]=x
        return v
    return dict(active=full(threshold & (np.round(mem,12)>0)),tau=full(tau),h=full(h),memory=full(mem),
                hOnly=full(threshold),sign=full(ok&(window.sum(2)>0)))
def arrays(rows,groups):
    col=lambda k:np.array([r[k] for r in rows])
    pos=np.zeros(len(rows),int)
    for group in groups.values():
        for sl in group:pos[sl]=np.arange(sl.stop-sl.start)
    return col('A'),col('B'),col('actual'),col('available').astype(bool),pos
def starters():
    ships=read('shipping-publication')['routes']
    totals={}
    for k,v in ships.items():
        d=[z['attributes'] for z in json.loads(unpack(v,'gzip'))['features']][::-1]
        for t in range(13,258,2):
            end=7*(t+1)
            totals[k,d[end-1]['date']]=sum(x['n_total'] for x in d[end-28:end])/4
    ent={(r['symbol'],r['origin']):float(r['ent']) for r in csv.DictReader((I/'cases.csv').open())}
    return totals,ent
def score(pred,rows,sl,field,record=False):
    price=field in PRICE
    history=[];values=defaultdict(list)
    for i in range(sl.start+6,sl.stop):
        p=float(pred[i]);r=rows[i];y=r['actual'];a=r['A']
        guard(math.isfinite(p) and (not price or p>0),'support')
        err=abs(p-y)
        values['loss'].append(100*err/y if price else err)
        if len(history)>=4:
            q=sorted(history)[math.ceil(4*(len(history)+1)/5)-1]
            lo,hi=(p*math.exp(-q),p*math.exp(q)) if price else (p-q,p+q)
            if field in FLOOR:lo=max(0,lo)
            if record:r.update(low=lo,high=hi)
            norm=a if price else 1
            values['interval'].append((hi-lo+10*max(0,lo-y,y-hi))/norm)
            values['width'].append((hi-lo)/norm)
            values['coverage'].append(int(lo<=y<=hi))
        history.append(abs(math.log(y/p)) if price else err)
    def stats(v):return float(np.mean(v)) if v else None
    # Latest quarter of point records for each series, same dates for intervals if available.
    n=math.ceil(len(history)/4)
    return {**{k:stats(v) for k,v in values.items()},**{'recent_'+k:stats(v[-n:]) for k,v in values.items()}}
def summary(out):
    return {k:float(np.mean([r[k] for r in out if k in r])) for k in set().union(*out)}
def decision(vals):
    m=vals['primary']
    change={k:{metric:1-m[metric]/vals[k][metric] for metric in ('loss','interval','recent_loss','recent_interval')} for k in ('A','B')}
    tests={'coverage':m['coverage']>=.75 and m['coverage']>=vals['A']['coverage']-.02,
           'point':all(row['loss']>=.20 for row in change.values()),
           'interval':all(row['interval']>=.20 for row in change.values()),
           'recent':all(row[k]>=0 for row in change.values() for k in ('recent_loss','recent_interval'))}
    return dict(reductions=change,requirements=tests,passes=all(tests.values()))
def run():
    verify()
    rows,groups=readpanel()
    a,b,y,ok,pos=arrays(rows,groups)
    def calc(**kwargs):return {k:v[0] for k,v in gate(a,b[None],y,ok[None],pos,**kwargs).items()}
    info=calc();active=info['active']
    sh,ent=starters()
    pred=dict(A=a,B=b,primary=np.where(active,b,a),midpoint=(a+b)/2,
              sign=np.where(info['sign'],b,a),hOnly=np.where(info['hOnly'],b,a),
              local=[r['local'] for r in rows],pool=[r['pool'] for r in rows])
    for t,e,r in product((1,2,4),(.05,.10),(6,7,8)):
        gateinfo=calc(half=t,eps=e,rank=r)
        pred[f'v{t}_{e}_{r}']=np.where(gateinfo['active'],b,a)
    guard(np.array_equal(pred['primary'],pred['v2_0.05_7']),'primary')
    for i,row in enumerate(rows):
        row.update(primary=pred['primary'][i],tau=info['tau'][i],h=info['h'][i],memory=info['memory'][i],
                   active=int(active[i]),low='',high='')
    report={};series={}
    for field,slices in groups.items():
        models={**pred}
        if field in ('shipping','market'):
            control=sh if field=='shipping' else ent
            models['recent4' if field=='shipping' else 'recordedENT']=[control[r['key'],r['origin']] if r['field']==field else None for r in rows]
        bykey={rows[sl.start]['key']:{name:score(v,rows,sl,field,name=='primary') for name,v in models.items()} for sl in slices}
        series[field]=bykey
        vals={name:summary([r[name] for r in bykey.values()]) for name in models}
        ind=np.concatenate([np.arange(sl.start+6,sl.stop) for sl in slices])
        report[field]=dict(series=len(slices),scored=len(ind),intervals=sum(rows[i]['low']!='' for i in ind),
            active=int(active[ind].sum()),available=int(ok[ind].sum()),scores=vals,decision=decision(vals))
    writer(ROOT/'points.csv',[r for r,t in zip(rows,pos) if t>=6])
    for f,obj in [('metrics',report),('byseries',series)]:
        (ROOT/(f+'.json')).write_text(json.dumps(obj,sort_keys=True,allow_nan=False,indent=1)+'\n')
    for f,o in report.items():
        print(f,o['scored'],o['intervals'],o['active'],o['available'],o['decision']['passes'],[round(o['scores'][k]['loss'],5) for k in ('A','B','primary')])
if __name__=='__main__':run()
