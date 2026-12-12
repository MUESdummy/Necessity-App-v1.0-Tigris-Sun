"""Fixed US energy comparison. Inputs are monthly snapshots, not real-time vintages."""
import calendar
import csv
import hashlib
import json
import sys
from fractions import Fraction as Q
from pathlib import Path

F = Path("../field-constraints-2026-12-12/data/energy")
T = Path("../transmission-2026-12-12/data")
MODELS = "flat momentum pressure stock trade joint open reverse".split()
START, END = 2005*12, 2026*12+8
DATES = range(START, END+1)
FIELDS = ("gas","oil")
CUTS = (1,3,5)
ARCHIVE = "db9a6c6e0359ea211a0570631e9fc316be7680e1b441109024154c7c4c3d2cbf"
PINS = {
    F/"crude.csv":"94de888f6609c36be9afaa984664cea8207f5a7ba73584ad7bdd45887379070b",
    F/"crude_history.csv":"3eeb02140d99c84292f3567b3e6dd65df51a59fa8f3778589d84c63b8bd68f85",
    F/"us_gas.csv":"71f1758593a2084586fd6b14ebce4df099448c25192d88ea6c72ce09de5844de",
    T/"crude_use.csv":"73e65cd43bfdc72c506016b5109ff8859ee83a748880f6f3ae48a9d358709af7"
}

def check(test, msg):
    if not test:
        raise ValueError(msg)

def key(i):
    return f"{i//12:04}-{i%12+1:02}"

def days(i):
    return calendar.monthrange(i//12, i%12+1)[1]

def table(path, first, last=END):
    with open(path) as f:
        rows = list(csv.DictReader(f))
    indices = range(first,last+1)
    check([r.pop("month") for r in rows]==[key(i) for i in indices],str(path))
    return dict(zip(indices,rows))

def inputs(archive):
    for f,pin in {**PINS, Path(archive):ARCHIVE}.items():
        check(hashlib.sha256(f.read_bytes()).hexdigest()==pin,"Snapshot mismatch "+str(f))
    prices = json.loads(Path(archive).read_bytes(),parse_float=Q)["rows"]
    check([r["month"] for r in prices]==list(range(24023,24323)),"Price grid")
    full = {name:{r["month"]:Q(r["values"][col]) for r in prices}
            for name,col in zip(FIELDS,["gas","brent"])}
    check(all(p>0 for d in full.values() for p in d.values()),"Prices")
    first = 1994*12
    gas = table("data/gas/gas_monthly.csv",first)
    oil = table("data/oil/crude_monthly.csv",first)
    working = table(F/"us_gas.csv",first)
    recent = table(F/"crude.csv",START)
    old = table(F/"crude_history.csv",first,2015*12+11)
    use = table(T/"crude_use.csv",first)
    series = {name:{} for name in FIELDS}
    for i in range(2001*12,END+1):
        def rate(row,col):
            return Q(row[col])/days(i)
        def entry(row,unit,prod,use,inventory):
            imports = rate(row,"imports_"+unit)
            exports = rate(row,"exports_"+unit)
            check(min(prod,use,inventory)>0 and min(imports,exports)>=0,key(i))
            return dict(prod=prod,use=use,stock=inventory,net=imports-exports)
        series["gas"][i] = entry(gas[i],"mmcf",rate(gas[i],"dry_production_mmcf"),
                                  rate(gas[i],"consumption_mmcf"),Q(working[i]["working_mmcf"]))
        inventory = recent[i]["commercial_kb"] if i>=START else old[i]["derived_commercial_kb"]
        series["oil"][i] = entry(oil[i],"kb",rate(oil[i],"production_kb"),
                                  Q(use[i]["input_kbd"]),Q(inventory))
    return series, full

def mean(xs):
    xs=list(xs)
    return sum(xs,Q(0))/len(xs)

def features(d,t):
    """Includes the current shortfall, but no realized responses from the current month."""
    def draw(i):
        return (d[i-1]["stock"]-d[i]["stock"])/days(i)
    before = range(t-12,t)
    seasons = [t-12*j for j in (1,2,3)]
    B = mean(d[i]["prod"] for i in range(t-3,t))
    G = max(Q(0), B-d[t]["prod"])
    m_N = mean(d[i]["net"] for i in seasons)
    m_W = mean(draw(i) for i in seasons)
    A = max(Q(0), max(d[i]["net"] for i in before)-m_N)
    floor = min(d[i-1]["stock"] for i in seasons)
    S = min(max(Q(0),(d[t-1]["stock"]-floor)/days(t)),
            max(Q(0),max(draw(i) for i in before)-m_W))
    return dict(B=B,G=G,A=A,S=S,m_N=m_N,m_W=m_W,p=G/B,room=int(A+S>=G))

def outcomes(d,t,z):
    N = d[t]["net"]
    W = (d[t-1]["stock"]-d[t]["stock"])/days(t)
    restored = continuity = confirmation = None
    if t+1 in d:
        usual = mean(d[t+1-12*j]["use"] for j in (1,2,3))
        continuity = int(100*d[t+1]["use"]>=95*usual)
    if t+3 in d:
        for j in (2,3):
            if all(100*d[t+k]["prod"]>=98*z["B"] for k in (j-1,j)):
                confirmation=key(t+j)
                break
        restored=int(confirmation is not None)
    return dict(prod=d[t]["prod"],N=N,W=W,throughput=d[t]["use"],
                substitution=int(N-z["m_N"]+W-z["m_W"]>=z["G"]),
                continuity=continuity,restored=restored,confirmation=confirmation)

def predict(z,hit,anchor,prior):
    g,a,s,b=(z[k] for k in ("G","A","S","B"))
    r = g if hit else Q(0)
    def pos(x):
        return max(Q(0),x)/b
    joint = pos(r-a-s)
    adjustments = [0,anchor/prior-1,r/b,pos(r-s),pos(r-a),joint,pos(g-a-s),-joint]
    return {name:anchor*(1+adj) for name,adj in zip(MODELS,adjustments,strict=True)}

def bounds(point,anchor,errors):
    n=len(errors)
    if n<24:
        return None,None
    rank=(4*(n+1)+4)//5
    radius=sorted(errors)[rank-1]*anchor
    return max(0,point-radius),point+radius

def make(d,price,field,cut):
    records=[]
    for t in DATES:
        z=features(d,t)
        hit=int(100*z["G"]>=cut*z["B"])
        anchor=price[t+2]
        points=predict(z,hit,anchor,price[t+1])
        row=dict(field=field,month=key(t),threshold=cut,**z,hit=hit,
                 **outcomes(d,t,z),anchor_month=key(t+2),anchor=anchor,
                 target_month=key(t+4),target=price.get(t+4),**points)
        # The preceding origin targets t+3 and is not yet observable.
        history=records[:-1][-36:]
        check(all(h["target"] is not None and h["target_month"]<=key(t+2) for h in history),"Maturity")
        row["calibration_n"]=len(history)
        for name in MODELS:
            errors=[abs(h["target"]-h[name])/h["anchor"] for h in history]
            row[name+"_lo"],row[name+"_hi"]=bounds(points[name],anchor,errors)
        records.append(row)
    return records

def classify(pair):
    hits=[j for j in range(len(DATES)) if any(rows[j]["hit"] for rows in pair.values())]
    chains=[]
    for j in hits:
        if not chains or j-chains[-1][-1]>3:
            chains.append([])
        chains[-1].append(j)
    for rows in pair.values():
        for i,row in enumerate(rows):
            row.update(chain=None,index_hit=0,quiet=int(all(abs(i-j)>3 for j in hits)))
        for chain in chains:
            for j in range(chain[0],chain[-1]+1):
                rows[j]["chain"]=rows[chain[0]]["month"]
            first=next((j for j in chain if rows[j]["hit"]),None)
            if first is not None:
                rows[first]["index_hit"]=1
    return len(chains)

def write(path,rows):
    with open(path,"w",newline="") as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator="\n")
        w.writeheader()
        for r in rows:
            w.writerow({k:float(v) if isinstance(v,Q) else v for k,v in r.items()})

if __name__=="__main__":
    series,prices=inputs(sys.argv[1])
    allrows=[]
    for cut in CUTS:
        pair={f:make(series[f],prices[f],f,cut) for f in FIELDS}
        n=classify(pair)
        for f,rows in pair.items():
            check(len(rows)==261 and sum(r["target"] is None for r in rows)==2,"Panel length")
            print(cut,f,len(rows),n,"shared chains",sum(r["index_hit"] for r in rows),"index hits")
            allrows.extend(rows)
    Path("out").mkdir(exist_ok=True)
    write("out/trace.csv",allrows)
    write("out/pending.csv",[{k:v for k,v in row.items() if k in
          ("field","month","threshold","anchor_month","anchor","target_month","hit","room")
          or k in MODELS or k.endswith(("_lo","_hi"))}
          for row in allrows if row["target"] is None])
