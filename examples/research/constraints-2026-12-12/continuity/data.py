"""Rebuild matched target panels from pinned public data. Python 3.12."""
import csv, io, json, base64, gzip, hashlib, math, sys, urllib.request, datetime
from pathlib import Path
from collections import defaultdict,Counter
import pandas as pd
import numpy as np
ROOT=Path(__file__).resolve().parent
I=ROOT/'inputs'
def guard(ok,msg):
    if not ok: raise ValueError(msg)
def sha(b):return hashlib.sha256(b).hexdigest()
def read(name):return json.loads((I/(name+'.json')).read_bytes())
def locks():
    guard(sha((ROOT/'protocol.lock').read_bytes())=='4ae3311119282604dd15f00fc336d1c1076785ca6178a775d082f97b288498ab','changed protocol')
    guard(sha((ROOT/'sources.lock').read_bytes())=='0aec2bcced1ba26c96bc11ccac0ad40b8407bdc36c8553279d2bc1382b92c327','changed provenance')
    return json.loads((ROOT/'sources.lock').read_bytes())
def verify(local=None,download=False):
    sources=locks()
    for path,meta in sources.items():
        f=I/Path(path).name
        if f.exists():b=f.read_bytes()
        elif local:
            src=Path(local)/path
            b=(src if src.exists() else Path(local)/f.name).read_bytes()
        elif download:
            with urllib.request.urlopen('https://raw.githubusercontent.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/3466678a0852e07ec069a3d4e72010b3c10d86fe/'+path,timeout=60) as s:b=s.read(1000000)
        else:raise ValueError('Run python data.py fetch first')
        guard(len(b)==meta['bytes'] and sha(b)==meta['sha256'] and hashlib.sha1(b'blob %d\0'%len(b)+b).hexdigest()==meta['git'],path)
        if not f.exists():
            f.parent.mkdir(exist_ok=True)
            with f.open('xb') as w:w.write(b)
    guard(sha((I/'options.csv').read_bytes())=='2ff2c27a46d068093ebed75837c83d7e64ee4427cb73ec7ad725ce1dc4770218','options')
def unpack(o,k='data'):
    b=gzip.decompress(base64.b64decode(o[k],validate=True))
    guard(sha(b)==o['sha256'] and len(b)==o.get('originalBytes',o.get('bytes')),'source hash')
    return b
def mon(x):return f'{x//12:04}-{x%12+1:02}'
def ym(x):return 12*int(x[:4])+int(x[5:7])-1
def pct(x,z):
    if not np.isfinite(x) or not np.isfinite(z) or x<=0 or z<=0:return np.nan
    return math.log(x/z)
def writer(f,rows):
    with open(f,'w',newline='') as h:
        w=csv.DictWriter(h,fieldnames=list(rows[0]))
        w.writeheader();w.writerows(rows)
def estimate(history,x,ref,field,pool=False):
    if len(history)<4 or not np.isfinite(x).all():return float(ref),0
    old=np.array([z[0] for z in history])
    delta=np.array([z[1] for z in history])
    if not pool:
        sd=old.std(0)
        use=sd>1e-12
        if not use.any():return float(ref),0
        ds=np.square((old[:,use]-x[use])/sd[use]).mean(1)
        cut=np.sort(ds)[math.ceil(math.sqrt(len(ds)))-1]
        delta=delta[ds<=cut]
    change=float(np.median(delta))
    v=ref*change if field=='commodity' else ref+change
    if field in ('shipping','gpr'):v=max(0,v)
    return float(v),1
def analog(field,key,items):
    histories=[[],[],[]]
    rows=[]
    for t,u,ref,actual,local,peers in items:
        guard(t<u and (not rows or rows[-1]['target']<=t),'overlap')
        guard(math.isfinite(ref) and math.isfinite(actual),'missing')
        pred=[]
        for i,state in enumerate([local+peers,local,[0]]):
            x=np.array(state,dtype=float)
            pred.append(estimate(histories[i],x,ref,field,i==2))
            if np.isfinite(x).all():
                histories[i].append((x,actual/ref if field=='commodity' else actual-ref))
        rows.append(dict(field=field,key=key,origin=t,target=u,A=ref,B=pred[0][0],available=pred[0][1],actual=actual,local=pred[1][0],pool=pred[2][0]))
    return rows
def build():
    verify()
    catalog=read('public-issuance-2026-12-12')['rows']
    keys=lambda k:[r['target'] for r in catalog if r['kind']==k]
    meta={'missingCPI':[]}
    out=[]
    prices=read('commodity-pink-sheet-2026-11')['rows']
    raw={r['month']:r['values'] for r in prices}
    guard(len(raw)==300 and list(raw)==list(range(24023,24323)) and all(set(x)==set(keys('commodity')) and min(x.values())>0 for x in raw.values()),'commodity clocks')
    macro=read('gold-monthly-macro')
    guard(sha(macro['csv'].encode())==macro['sha256'],'rates')
    rates={ym(r[0]):[float(x) if x else np.nan for x in r[1:]] for r in list(csv.reader(io.StringIO(macro['csv'])))[1:]}
    g=pd.read_stata(io.BytesIO(unpack(read('gpr-publication'))))
    risk={int(z.year)*12+int(z.month)-1:float(v) for z,v in zip(g.month,g.GPR,strict=True)}
    unknown=[np.nan]*3
    def rmon(k,t,span):return pct(raw[t][k],raw[t-span][k])
    for k in keys('commodity'):
        rec=[]
        for t in range(24030,24321,2):
            families=[['gold','silver','copper','platinum'],['gas','brent'],['wheat','maize']]
            peers=[float(np.mean([rmon(j,t,2) for j in fam if j!=k])) for fam in families]
            peers+=[x-y for x,y in zip(rates.get(t-1,unknown),rates.get(t-3,unknown))]
            peers+=[risk[t-1]-risk[t-3]]
            rec.append((mon(t),mon(t+2),raw[t][k],raw[t+2][k],[rmon(k,t,2),rmon(k,t,6)],peers))
        out.extend(analog('commodity',k,rec))
    e=read('economic-publication')['indicators']
    cpi,gdp,fx=[e[k]['values'] for k in ['FP.CPI.TOTL.ZG','NY.GDP.MKTP.KD.ZG','PA.NUS.FCRF']]
    vintage=read('wdi-release')['indicators']['FP.CPI.TOTL.ZG']['countries']
    matched=different=gap=0
    old=read('economic-commodity-history')
    farm={i+old['firstMonth']:v for i,v in enumerate(old['months'])}
    farm.update({t:[v['brent'],v['wheat']] for t,v in raw.items()})
    def val(v,k,y):
        a=v[k][y-1960]
        return np.nan if a is None else a
    for k in keys('economy'):
        rec=[]
        for y in range(1990,2026):
            l=val(cpi,k,y)
            r=vintage.get(k,[None]*36)[y-1990]
            if r is None or not np.isfinite(l):gap+=1
            elif abs(l-r)<1e-8:matched+=1
            else:different+=1
        for y in range(1993,2024,2):
            a=val(cpi,k,y);z=val(cpi,k,y+2)
            if not np.isfinite([a,z]).all():
                meta['missingCPI'].append([k,y,y+2]);continue
            prev=(y-1)*12+11
            peers=[val(gdp,k,y),pct(val(fx,k,y),val(fx,k,y-1)),val(cpi,'WLD',y),
                   float(np.mean([risk[prev-j] for j in range(12)]))]
            # Last previous year's December versus December one year before.
            peers+=[pct(farm.get(prev,[np.nan]*2)[j],farm.get(prev-12,[np.nan]*2)[j]) for j in range(2)]
            rec.append((str(y),str(y+2),a,z,[a,a-val(cpi,k,y-2)],peers))
        out.extend(analog('economy',k,rec))
    meta['WDI_overlap']=dict(agreed=matched,different=different,incomplete=gap)
    indicators={}
    for name,k in zip(['brent','yield','fx'],['DCOILBRENTEU','DGS10','DEXUSEU']):
        z=unpack(read('global-stress-publication')['series'][k])
        per=defaultdict(list)
        for row in csv.DictReader(io.StringIO(z.decode())):
            if row[k]:per[ym(row['observation_date'])].append(float(row[k]))
        indicators[name]={i:float(np.mean(v)) for i,v in per.items()}
    indicators['gpr']=risk
    for name,m in indicators.items():
        rec=[]
        for t in range(2010*12+5,2026*12+8,2):
            peers=[v[t-1]-v[t-3] for j,v in indicators.items() if j!=name]
            rec.append((mon(t),mon(t+2),m[t],m[t+2],[m[t],m[t]-m[t-2]],peers))
        out.extend(analog(name,name,rec))
    ships=read('shipping-publication')['routes']
    weekly={};weekdates=[]
    for k in keys('shipping'):
        d=[z['attributes'] for z in json.loads(unpack(ships[k],'gzip'))['features']][::-1]
        dates=[datetime.date.fromisoformat(z['date']) for z in d]
        guard(len(d)==1820 and len({x['portid'] for x in d})==1 and all(type(z['n_total'])==int and z['n_total']>=0 for z in d),'port data')
        guard(all((b-a).days==1 for a,b in zip(dates,dates[1:])),'port clock')
        guard(not weekdates or weekdates==dates[6::7],'ports aligned')
        weekdates=dates[6::7]
        weekly[k]=np.array([z['n_total'] for z in d]).reshape(-1,7).sum(1)
    def load(w,t):return float(w[t-3:t+1].mean()-w[t-12:t+1].mean())
    for k,m in weekly.items():
        rec=[]
        for t in range(13,258,2):
            month=ym(str(weekdates[t]))-1
            peers=[load(v,t) for j,v in weekly.items() if j!=k]+[v[month]-v[month-2] for v in [indicators['brent'],risk]]
            rec.append((str(weekdates[t]),str(weekdates[t+2]),float(m[t-12:t+1].mean()),int(m[t+2]),[load(m,t),int(m[t]-m[t-1])],peers))
        out.extend(analog('shipping',k,rec))
    markets=defaultdict(list)
    for r in csv.DictReader((I/'cases.csv').open()):
        k=r['symbol'];a=float(r['reference']);z=float(r['actual'])
        past=markets[k]
        guard(k in keys('market') and (not past or past[-1]['target']<=r['origin']) and r['target']>r['origin'],'venue clock')
        p=a*float(np.median([v['actual']/v['A'] for v in past])) if past else a
        past.append(dict(field='market',key=k,origin=r['origin'],target=r['target'],A=a,B=float(r['analog']),available=1,actual=z,local=float(r['standard']),pool=p))
    guard(len(markets)==35 and sum(map(len,markets.values()))==696,'markets')
    for v in markets.values():out.extend(v)
    slots=[(r['field'],r['key'],r['origin']) for r in out]
    guard(len(set(slots))==len(slots),'duplicate identity')
    guard(Counter(k for k,v in set((r['field'],r['key']) for r in out))==Counter(market=35,economy=121,commodity=8,shipping=4,brent=1,fx=1,gpr=1,**{'yield':1}),'coverage')
    meta['rows']=Counter(r['field'] for r in out)
    meta['fallbacks']=Counter(r['field'] for r in out if not r['available'])
    return out,meta
if __name__=='__main__':
    if sys.argv[1:2]==['fetch']:
        verify(sys.argv[2] if len(sys.argv)>2 else None,True)
    else:
        out,meta=build()
        writer(ROOT/'panel.csv',out)
        (ROOT/'panel.json').write_text(json.dumps(meta,indent=2)+'\n')
        print(meta)
