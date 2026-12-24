"""Exploratory sensitivity to historical date composition. All assets/countries on a date travel together."""
from pathlib import Path
from collections import defaultdict
import csv, io, math, random, sys

HERE=Path(__file__).resolve().parent
def run():
    data=defaultdict(lambda:defaultdict(list))
    for r in csv.DictReader((HERE/'source_stress/history.csv').open()):
        y=float(r['actual'])
        for control in ('noChange','spotReturn'):
            data['crypto',control][r['origin']].append(100*(abs(float(r['ratioReturn'])-y)-abs(float(r[control])-y))/y)
    for r in csv.DictReader((HERE/'rolling/results/cases.csv').open()):
        if not r['proxy'] or not r['direction']:continue
        y=int(r['direction'])
        for control in ('last','two_year'):
            data['electricity',control][r['origin']].append(100*((int(r['proxy'])*y>0)-(int(r[control])*y>0)))
    result=[]
    for (domain,control),d in data.items():
        blocks=[(sum(d[t]),len(d[t])) for t in sorted(d)]
        n=len(blocks)
        if (n,sum(x[1] for x in blocks))!=((24,432) if domain=='crypto' else (13,272)):raise ValueError('coverage')
        def gap(vals):
            return sum(v[0] for v in vals)/sum(v[1] for v in vals)
        for width in (1,2,3,4):
            rng=random.Random(20261224+width)
            vals=[]
            for _ in range(10000):
                draw=[]
                while len(draw)<n:
                    start=rng.randrange(n)
                    draw.extend(blocks[(start+j)%n] for j in range(width))
                vals.append(gap(draw[:n]))
            vals.sort()
            result.append(dict(domain=domain,control=control,dates=n,block_length=width,draws=len(vals),
                       observed_gap_pp=gap(blocks),p025=vals[249],p975=vals[9749]))
    f=io.StringIO(); w=csv.DictWriter(f,result[0],lineterminator='\n');w.writeheader();w.writerows(result)
    return f.getvalue().encode()
if __name__=='__main__':
    body=run()
    if len(sys.argv)>1:
        with Path(sys.argv[1]).open('xb') as fp:fp.write(body)
    elif body!=(HERE/'blocks.csv').read_bytes():raise ValueError('historical date challenge changed')
    print('Checked 16 historical date resampling scenarios')
