"""Exact sample limits, case identities and reconciliation of all released results."""
from trials import check
from data import *
from fractions import Fraction as F
from decimal import Decimal as D
from itertools import product
def get(f):return json.loads((ROOT/f).read_bytes())
def records(f):
    with (ROOT/f).open() as fp:return list(csv.DictReader(fp))
def validate():
    for f in ('stage','design','stress','calendardesign','analysis'):check(f+'.frozen')
    verify()
    ent=records('ent_index.csv');phil=records('phil_index.csv')
    manifest=read('manifest-2026-12-12')
    pins={x['path']:x for x in manifest['main']['files']}
    guard(len(ent)==len(pins)==64 and len(set(x['id'] for x in phil))==19,'index')
    for x in ent:
        q=pins[x['path']]
        guard(x['sha256']==q['sha256'] and x['git_blob']==q['gitBlob'],'manifest')
    fw=read('forecasts')['forecasts']
    due=Counter(r['target'] for r in fw)
    guard(len(set(r['symbol'] for r in fw))==35 and all('actual' not in r for r in fw)
          and due=={'2026-12-27':20,'2027-01-06':13,'2027-01-07':2},'prospective')
    flags=Counter();symbols=set()
    for x in records('inputs/cases.csv'):
        p,y,l,h=[F(x[k]) for k in ('ent','actual','rangeLow','rangeHigh')]
        observed=l<=y<=h and 100*abs(p-y)<=12*y
        estimate=l<=y<=h and 100*abs(p-y)<=12*p
        flags['both' if observed and estimate else 'observedOnly' if observed else 'estimateOnly' if estimate else 'neither']+=1
        if observed!=estimate:symbols.add(x['symbol'])
    guard(flags==dict(both=379,neither=297,observedOnly=9,estimateOnly=11) and len(symbols)==11,'denominator')
    m=get('metrics.json');c=get('calendar.json');t=get('trials.json')
    pts=records('points.csv')
    public=['commodity','economy','market','shipping']
    result={}
    for field,v in m.items():
        subset=[r for r in pts if r['field']==field]
        tags={r['key'] for r in subset}
        n=Counter(r['key'] for r in subset)
        totals=defaultdict(F);outside=0
        for r in subset:
            a,b,y,p=map(F,[r['A'],r['B'],r['actual'],r['primary']])
            guard(p==(b if r['active']=='1' else a),'estimate')
            w=(100/y if field in ('market','commodity') else F(1))/n[r['key']]/len(n)
            terms=[abs(a-y),abs(b-y),abs(p-y),min(abs(a-y),abs(b-y)),max(0,min(a,b)-y,y-max(a,b))]
            for k,x in zip(['A','B','primary','choice','blend'],terms):totals[k]+=w*x
            outside+=int(terms[-1]>0)
        base=min(totals['A'],totals['B'])
        for k in ['A','B','primary']:guard(abs(float(totals[k])-v['scores'][k]['loss'])<1e-11,'point')
        gains=[1-totals[k]/base for k in ['choice','blend']]
        for j,k in enumerate(['oracleChoice','oracleBlend']):
            guard(abs(float(gains[j])-c[field]['bounds'][k]['maxGain'])<1e-11,'bound')
        if field in public:guard(gains[0]<F(1,5) and not v['decision']['passes'],'criterion')
        result[field]=dict(pointChoiceMax=float(gains[0]),pointMixtureMax=float(gains[1]),outsideSpan=outside,
            series=len(tags),scored=len(subset),origins=len(set(x['origin'] for x in subset)),
            targets=len(set(x['target'] for x in subset)),active=v['active'],altered=sum(F(x['primary'])!=F(x['A']) for x in subset))
    tcheck=get('finalCheck.json')['stress']['scores']
    for f,r in tcheck.items():
        a=t['summary'][f]['all']
        guard([r[k] for k in ('primaryBeatsA','primaryTiesA','primaryWorseThanA')]==[a['vsA'][k] for k in ('wins','ties','losses')],'stress totals')
    edge=get('edge.json')['aggregate']
    guard(edge['passed_runs']==800 and edge['checks']==368000 and not edge['failed_checks'],'edge')
    counts=Counter();var=Counter()
    with (ROOT/'calendar.csv').open() as fp:
        reader=csv.DictReader(fp)
        d=defaultdict(dict)
        for r in reader:d[r['field'],r['run']][r['model']]=r
    guard(len(d)==6400,'runs')
    for (f,run),models in d.items():
        for k,r in models.items():
            if k.startswith('oracle'):continue
            success=all(float(r[s])<=.8*min(float(models[j][s]) for j in ('A','B')) for s in ['loss','interval'])
            success &= float(r['coverage'])>=max(.75,float(models['A']['coverage'])-.02)
            counts[f,k]+=int(success)
            if k.startswith('v'):var[f]+=int(success)
    for (f,k),count in counts.items():
        guard(count==c[f]['summary'][k]['joint20andCoverage'],'summary mismatch')
    return dict(status='pass',archivePins=len(ent),paperRecords=len(phil),prospectiveCutoffs=due,retrospectiveDefinitions=flags,
                weeklyAndOtherEdges=edge,results=result,gridJointSuccess=var,calendarComparisons=sum(len(z) for z in d.values()))
if __name__=='__main__':print(json.dumps(validate(),sort_keys=True,indent=1))
