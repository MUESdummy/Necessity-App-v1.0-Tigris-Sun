"""A second 800 calendar and series stress evaluations, with forecast rules frozen."""
from trials import check
from experiment import *
import bisect
R=800
def dated(t,field):
    if field in ('market','shipping'):return 'daily',datetime.date.fromisoformat(t[:10]).toordinal(),15 if field=='market' else 14
    if field=='economy':return 'annual',int(t),2
    return 'monthly',ym(t),2
def weights(rows,groups):
    clocks=[dated(r['target'],r['field']) for r in rows]
    positions={c:np.array([j for j,v in enumerate(clocks) if (v[0],v[2])==c]) for c in sorted({(c,u) for c,t,u in clocks})}
    specs=list(product([1,2,4,8],[0,1],range(100)))
    raw=np.zeros((R,len(rows)));graw=np.ones_like(raw)
    for trial,(width,rescale,j) in enumerate(specs):
        g=np.random.Generator(np.random.PCG64(int(sha(f'ENT26-calendar-800:{width}:{rescale}:{j}'.encode()),16)))
        for (clock,unit),ix in positions.items():
            span=unit*width
            offset=int(g.integers(span))
            blocks,ids=np.unique([(clocks[i][1]+offset)//span for i in ix],return_inverse=True)
            raw[trial,ix]=g.exponential(size=len(blocks))[ids]
        for field,slices in groups.items():
            w=g.exponential(size=len(slices)) if rescale else np.ones(len(slices))
            for sl,v in zip(slices,w/w.sum()):graw[trial,sl]=v
    guard(raw.min()>0 and graw.min()>0,'weight')
    W=np.zeros_like(raw);U=np.zeros_like(raw)
    for slices in groups.values():
        for sl in slices:
            for array,gap in [(W,0),(U,4)]:
                pick=slice(sl.start+gap,sl.stop)
                v=raw[:,pick]
                array[:,pick]=graw[:,pick]*v/v.sum(1,keepdims=True)
    return W,U,specs
def solve():
    guard(sha((ROOT/'replication.lock').read_bytes())=='7e28d00b30691076b27d9389e428aa8c24a38e7cda6061d739185df28d9fe494','review protocol')
    for f in ('stage.frozen','design.frozen','stress.frozen'):check(f)
    verify()
    r0,by0=readpanel()
    metrics=json.loads((ROOT/'metrics.json').read_bytes())
    a,b,y,ok,pos=arrays(r0,by0)
    select=pos>=6
    rows=[r for r,s in zip(r0,select) if s]
    by=defaultdict(list);j=0
    for (f,k),g in groupby(rows,lambda r:(r['field'],r['key'])):
        n=len(list(g));by[f].append(slice(j,j+n));j+=n
    sh,ent=starters()
    info=gate(a,b[None],y,ok[None],pos)
    choose=lambda v:np.where(v[0],b,a)
    pred=dict(A=a,B=b,primary=choose(info['active']),midpoint=(a+b)/2,sign=choose(info['sign']),hOnly=choose(info['hOnly']),
              local=np.array([r['local'] for r in r0]),pool=np.array([r['pool'] for r in r0]))
    for t,e,r in product((1,2,4),(.05,.10),(6,7,8)):
        pred[f'v{t}_{e}_{r}']=choose(gate(a,b[None],y,ok[None],pos,half=t,eps=e,rank=r)['active'])
    pred={k:v[select] for k,v in pred.items()}
    for ctrl,field,source in [('recent4','shipping',sh),('recordedENT','market',ent)]:
        pred[ctrl]=np.array([source[r['key'],r['origin']] if r['field']==field else 0 for r in rows])
    a,b,y=[x[select] for x in (a,b,y)]
    W,U,design=weights(rows,by)
    np.savez_compressed(ROOT/'calendar.npz',wp=W,wi=U)
    output=[];obj={}
    for field,slices in by.items():
        ix=np.concatenate([np.arange(sl.start,sl.stop) for sl in slices])
        w=W[:,ix];u=U[:,ix]
        guard(np.allclose(w.sum(1),1) and np.allclose(u.sum(1),1),'mass')
        norms=(100/y[ix]) if field in PRICE else np.ones(len(ix))
        m=metrics[field]['scores'];store={};means={}
        for name in m:
            p=pred[name]
            loss=abs(p[ix]-y[ix])*norms
            intervals=[];coverage=[]
            for sl in slices:
                past=[]
                for i in range(sl.start,sl.stop):
                    if len(past)>=4:
                        q=past[(4*(len(past)+1)+4)//5-1]
                        lo=p[i]-q;hi=p[i]+q
                        if field in PRICE:lo=p[i]*math.exp(-q);hi=p[i]*math.exp(q)
                        if field in FLOOR:lo=max(0,lo)
                        intervals.append((hi-lo+10*max(lo-y[i],y[i]-hi,0))/(a[i] if field in PRICE else 1))
                        coverage.append(float(lo<=y[i]<=hi))
                    else:intervals.append(0);coverage.append(0)
                    bisect.insort(past,abs(math.log(y[i]/p[i])) if field in PRICE else abs(p[i]-y[i]))
            store[name]=dict(loss=loss,interval=np.array(intervals),coverage=np.array(coverage))
        store['oracleChoice']=dict(loss=np.minimum(store['A']['loss'],store['B']['loss']))
        store['oracleBlend']=dict(loss=abs(np.clip(y[ix],np.minimum(a[ix],b[ix]),np.maximum(a[ix],b[ix]))-y[ix])*norms)
        store['oracleIntervals']=dict(interval=np.minimum(store['A']['interval'],store['B']['interval']))
        baseweights=np.concatenate([np.full(sl.stop-sl.start,1/len(slices)/(sl.stop-sl.start)) for sl in slices])
        intweights=np.concatenate([np.r_[np.zeros(4),np.full(sl.stop-sl.start-4,1/len(slices)/(sl.stop-sl.start-4))] for sl in slices])
        values={}
        for model,columns in store.items():
            means[model]={};values[model]={}
            for k,v in columns.items():
                means[model][k]=float(np.sum(v*(baseweights if k=='loss' else intweights)))
                if model in m:guard(abs(means[model][k]-m[model][k])<1e-9,'original metric')
                values[model][k]=np.einsum('ij,j->i',w if k=='loss' else u,v)
            for i,(width,flag,rep) in enumerate(design):
                output.append(dict(run=i+1,field=field,model=model,periods=width,seriesRandom=flag,replicate=rep,
                    **{k:v[i] if (v:=values[model].get(k)) is not None else '' for k in ['loss','interval','coverage']}))
        def best(key):return np.minimum(values['A'][key],values['B'][key])
        bounds={}
        for model,metric in [('oracleChoice','loss'),('oracleBlend','loss'),('oracleIntervals','interval')]:
            ceiling=1-means[model][metric]/min(means[k][metric] for k in ['A','B'])
            bounds[model]=dict(maxGain=ceiling,lossFloor=means[model][metric],
                        runsReaching20=int(sum(values[model][metric]<=.8*best(metric))))
        summary={}
        for model,v in values.items():
            if model.startswith('oracle'):continue
            point=v['loss']<=.8*best('loss')
            interv=v['interval']<=.8*best('interval')
            adequate=(v['coverage']>=.75)&(v['coverage']>=values['A']['coverage']-.02)
            summary[model]=dict(point20=int(sum(point)),interval20=int(sum(interv)),joint20andCoverage=int(sum(point & interv & adequate)),
                pointBetterBoth=int(sum(v['loss']<best('loss')-1e-12)),
                pointBetterA=int(sum(v['loss']<values['A']['loss']-1e-12)),
                pairedQuantiles={k:np.quantile(1-v['loss']/values[k]['loss'],[.05,.5,.95]).tolist() for k in ['A','B']})
        obj[field]=dict(bounds=bounds,summary=summary)
        print(field,*[round(z['maxGain']*100,2) for z in bounds.values()],summary['primary']['pointBetterBoth'])
    writer(ROOT/'calendar.csv',output)
    (ROOT/'calendar.json').write_text(json.dumps(obj,allow_nan=False,indent=1)+'\n')
if __name__=='__main__':solve()
