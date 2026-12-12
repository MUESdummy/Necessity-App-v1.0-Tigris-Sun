"""Gate executed before trials. Raises on discrepancies even with -O."""
from experiment import *
import tempfile
import data
def checks():
    v=json.loads((ROOT/'stageCheck.json').read_text())
    guard(v['status']=='pass','scalar verification')
    metrics=json.loads((ROOT/'metrics.json').read_text())
    rows,groups=readpanel()
    catalog=list(csv.DictReader((I/'options.csv').open()))
    keyset={(r['field'],r['target']) for r in catalog}
    guard(len(keyset)==len(catalog)==235,'catalog')
    included={(r['field'],r['key']) for r in rows if r['field'] in ('commodity','economy','market','shipping')}
    guard(len(included)==168 and included<=keyset,'coverage')
    import edge
    guard(set(x for g in edge.OPTIONS.values() for x in g)=={k for f,k in keyset-included} and len(keyset-included)==67,'edge')
    for f,r in metrics.items():
        guard(sum(k.startswith('v') for k in r['scores'])==18,'sensitivity')
        for k,value in v['stageA']['scores'][f].items():
            if k in ('scored','active','available','series','intervals'): guard(value==r[k],'counts')
            else:
                parts=k.split('_')
                chk=r['scores'][parts[0]][parts[-1] if len(parts)>1 else 'loss']
                guard(abs(value-chk)<1e-10*max(1,abs(value)),'score')
    a,b,y,ok,pos=arrays(rows,groups)
    def solve(ys,scale=1,avail=ok):return gate(a*scale,b[None]*scale,ys*scale,avail[None],pos)
    base=solve(y)
    for scale in [0.125,8,256]:
        guard(np.array_equal(base['active'],solve(y,scale)['active']),'scale')
    for j in [6,7,8,11,14,20,30,50,90,135]:
        rp=solve(np.where(pos>=j,y*1.7+.025,y))
        for k in base:guard(np.array_equal(base[k][:,pos<=j],rp[k][:,pos<=j]),'lookahead')
    guard(not solve(y,avail=np.zeros_like(ok))['active'].any(),'missing')
    guard(not gate(a,a[None],a,ok[None],pos)['active'].any(),'zero d')
    guard(np.isfinite(base['tau']).all() and (base['h'][:,pos>=6]>1).all(),'stability')
    with tempfile.TemporaryDirectory() as tmp:
        p=Path(tmp)
        for f in ['sources.lock','protocol.lock']:(p/f).write_bytes((ROOT/f).read_bytes())
        data.ROOT=p
        for f in ['sources.lock','protocol.lock']:
            (p/f).write_bytes((ROOT/f).read_bytes()+b' ')
            try:locks()
            except ValueError:pass
            else:raise RuntimeError('tampering')
            (p/f).write_bytes((ROOT/f).read_bytes())
        data.ROOT=ROOT
    print(json.dumps(dict(status='pass',modelsPerField={f:len(r['scores']) for f,r in metrics.items()},
        options=len(keyset),scored=len(included),boundaryOnly=len(keyset-included),scales=3,futurePerturbations=10,
        lockMutations=2,zeroAndMissing=True,summaryReconciled=True),indent=2))
if __name__=='__main__':checks()
