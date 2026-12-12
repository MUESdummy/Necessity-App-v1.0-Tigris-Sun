"""All 800 stress trials in fixed lexicographic order, without early stopping."""
from experiment import *
import platform
MODE=['scattered','contiguous','shared_date','stale','reversed']
FRAC=[5,15,30,50]
LABEL='ENT26-second-800'
def check(f):
    for line in (ROOT/f).read_text().splitlines():
        h,name=line.split('  ',1)
        guard(sha((ROOT/name).read_bytes())==h,'freeze '+name)
def measures(group):
    mean=lambda k:float(np.mean([r[k] for r in group]))
    result={k:mean(k) for k in ['A','B','primary','active','available','affected']}
    for j in ['A','B']:
        diff=np.array([r['primary']-r[j] for r in group])
        result['vs'+j]=dict(wins=int(sum(diff < -1e-12)),ties=int(sum(abs(diff)<=1e-12)),losses=int(sum(diff>1e-12)),
            relativeGain=1-result['primary']/result[j],lossDifferenceQuantiles=np.quantile(diff,[0,.05,.5,.95,1]).tolist())
    return result
def run():
    check('stage.frozen');verify()
    rows,groups=readpanel()
    a,b,y,ok,pos=arrays(rows,groups)
    fields=np.array([r['field'] for r in rows])
    price=np.isin(fields,list(PRICE))
    reflected=2*a-b
    reflected[price]=a[price]**2/b[price]
    floor=np.isin(fields,list(FLOOR))
    reflected[floor]=np.maximum(0,reflected[floor])
    _,dates=np.unique([r['origin'] for r in rows],return_inverse=True)
    dates=dates.reshape(-1)
    factor=np.ones(len(rows));factor[price]=100/y[price]
    output=[];masks=[];delays=[];modes=[];fractions=[]
    scored={f:np.where((pos>=6)&(fields==f))[0] for f in groups}
    weights=np.zeros(len(a))
    for f,slices in groups.items():
        for sl in slices:
            weights[sl.start+6:sl.stop]=1/len(slices)/(sl.stop-sl.start-6)
        guard(abs(weights[scored[f]].sum()-1)<1e-12,'equal weights')
    for mode,delay,q in product(range(5),range(2),FRAC):
        mask=[];seeds=[]
        for replicate in range(20):
            seed=sha(f'{LABEL}:{mode}:{delay}:{q}:{replicate}'.encode())
            seeds.append(seed)
            g=np.random.Generator(np.random.PCG64(int(seed,16)))
            if mode==1:
                m=np.zeros(len(a),bool)
                for slices in groups.values():
                    for sl in slices:
                        n=math.ceil((sl.stop-sl.start)*q/100)
                        start=g.integers(sl.start,sl.stop-n+1)
                        m[start:start+n]=True
            elif mode==2:m=(g.random(dates.max()+1)<q/100)[dates]
            else:m=g.random(len(a))<q/100
            mask.append(m)
        mask=np.stack(mask)
        B=np.tile(b,(20,1));use=np.tile(ok,(20,1))
        if mode<=2:use[mask]=False
        elif mode==3:
            use &= (~mask)|((pos>0)&np.roll(ok,1))
            B=np.where(mask,np.roll(b,1),B)
        elif mode==4:B=np.where(mask,reflected,B)
        B=np.where(use,B,a)
        active=gate(a,B,y,use,pos,delay=delay)['active']
        guard(not np.any(active & (~use|(pos<6+delay))),'false activation')
        pred=np.where(active,B,a)
        losses=[abs(z-y)*weights*factor for z in (np.tile(a,(20,1)),B,pred)]
        for i in range(20):
            masks.append(mask[i]);delays.append(delay);modes.append(mode);fractions.append(q)
            for field,idx in scored.items():
                metrics=dict(zip(['A','B','primary'],[float(v[i,idx].sum()) for v in losses]))
                output.append(dict(run=len(masks),field=field,mode=MODE[mode],delay=delay,percentage=q,replicate=i,seed=seeds[i],
                                rows=len(idx),affected=int(mask[i,idx].sum()),active=int(active[i,idx].sum()),available=int(use[i,idx].sum()),**metrics))
    guard(len(set(r['seed'] for r in output))==800 and len(output)==6400,'design')
    writer(ROOT/'trials.csv',output)
    np.savez_compressed(ROOT/'shocks.npz',mask=np.stack(masks).astype('uint8'),delay=np.array(delays),mode=np.array(modes),percentage=np.array(fractions))
    byfield={}
    for f in groups:
        rs=[r for r in output if r['field']==f]
        byfield[f]=dict(all=measures(rs),byMode={k:measures([r for r in rs if r['mode']==k]) for k in MODE},
             byDelay={k:measures([r for r in rs if r['delay']==k]) for k in range(2)},
             byPercentage={k:measures([r for r in rs if r['percentage']==k]) for k in FRAC})
    main=['market','commodity','shipping','economy']
    both={f:sum(r['primary']<=.8*min(r['A'],r['B']) for r in output if r['field']==f) for f in main}
    (ROOT/'trials.json').write_text(json.dumps(dict(summary=byfield,pointGainAtLeast20VsBoth=both,runs=len(masks),
             observationsPerRun=int((pos>=6).sum()),inputRows=len(a)),allow_nan=False,indent=1)+'\n')
    print('Executed',len(masks),'trials,',len(output),'field aggregates. 20% against both controls:',both)
if __name__=='__main__':run()
