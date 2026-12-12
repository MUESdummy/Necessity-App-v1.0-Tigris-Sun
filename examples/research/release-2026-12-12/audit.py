"""Integrity checks and an exploratory audit of simultaneous observations."""
from pathlib import Path
from fractions import Fraction as Q
from collections import defaultdict
import csv
import json
import sys
from math import ceil
import hashlib

from panel import (DATES, CUTS, FIELDS, MODELS, check, inputs, key, days, features,
                   predict, bounds, write)
from scores import read, save, loss, EPS

def simultaneous(d,t,z):
    # Both net responses must come from the same prior month. Keep adverse offsets.
    # Apply the original stock cap to positive incremental draw only.
    room_stock=max(Q(0),(d[t-1]["stock"]-min(d[t-1-j]["stock"] for j in (12,24,36)))/days(t))
    earlier=range(t-12,t)
    trade={i:d[i]["net"]-z["m_N"] for i in earlier}
    draw={i:(d[i-1]["stock"]-d[i]["stock"])/days(i)-z["m_W"] for i in earlier}
    together={i:trade[i]+min(draw[i],room_stock) for i in earlier}
    cap=max(0,max(together.values()))
    check(cap<=z["A"]+z["S"],"operational upper bound")
    coincident=bool({i for i in earlier if trade[i]==max(trade.values())}
                    & {i for i in earlier if draw[i]==max(draw.values())})
    return dict(trade_peak=key(max(trade,key=trade.get)),draw_peak=key(max(draw,key=draw.get)),
                coincident_peaks=int(coincident),separate=z["A"]+z["S"],together=cap,
                joint_month=key(max(together,key=together.get)),together_covers=int(cap>=z["G"]))

def audit(archive):
    data,price=inputs(archive)
    trace=read()
    check(len(trace)==len(DATES)*len(CUTS)*len(FIELDS),"length")
    bykey={(r["field"],r["month"],int(r["threshold"])):r for r in trace}
    check(len(bykey)==len(trace),"uniqueness")
    diagnostic=[]
    checks=defaultdict(int)
    for f,d in data.items():
        for t in DATES:
            z=features(d,t)
            # Recompute with zero access to all future dates and only current production.
            truncated={i:v for i,v in d.items() if i<t}
            truncated[t]={"prod":d[t]["prod"]}
            check(features(truncated,t)==z,"response leaked into capacity")
            checks["truncated"]+=1
            # Positive unit changes preserve eligibility and every price.
            scaled={i:{k:v*1000 for k,v in row.items()} for i,row in truncated.items() if t-i<=37}
            zz=features(scaled,t)
            check(zz["p"]==z["p"] and zz["room"]==z["room"],"units")
            joint=simultaneous(d,t,z)
            for cut in CUTS:
                r=bykey[(f,key(t),cut)]
                hit=int(zz["p"]*100>=cut)
                check(hit==int(r["hit"]),"entry")
                values=predict(zz,hit,price[f][t+2],price[f][t+1])
                check(all(float(v)==float(r[m]) for m,v in values.items()),"scale changed prices")
                checks["unit_invariance"]+=1
                check(int(r["calibration_n"])==min(36,max(0,t-DATES.start-1)),"history")
                check(bool(r["target"])==(t+4 in price[f]),"calendar")
                if hit:
                    diagnostic.append(dict(field=f,month=key(t),threshold=cut,index_hit=r["index_hit"],
                                      gap=z["G"],room=z["room"],**joint))
    for cut in CUTS:
        active={t for t in DATES if any(bykey[f,key(t),cut]["hit"]=="1" for f in FIELDS)}
        starts=sorted(t for t in active if all(t-j not in active for j in (1,2,3)))
        for f in FIELDS:
            for t in DATES:
                r=bykey[f,key(t),cut]
                quiet=not any(t+j in active for j in range(-3,4))
                check(int(r["quiet"])==int(quiet),"quiet")
                window=[i for i in active if i<=t and (i==t or any(i<t<=j<=i+3 for j in active))]
                chain=max((s for s in starts if s<=t),default=None) if window else None
                check(r["chain"]==(key(chain) if chain else ""),"cluster")
                is_index=r["hit"]=="1" and all(bykey[f,key(i),cut]["hit"]=="0" for i in range(chain,t))
                check(int(r["index_hit"])==int(is_index),"index")
                checks["chain_checks"]+=1
    # Strict calendar rank, including the finite-sample ceiling, with distinct errors.
    for n in range(37):
        lo,hi=bounds(100,1,list(range(1,n+1)))
        check((lo,hi)==((None,None) if n<24 else (100-ceil(.8*(n+1)),
                                                 100+ceil(.8*(n+1)))),"rank")
    with open("data/ida/ida_bsee.csv") as stream:
        ida=list(csv.DictReader(stream))
    check(len(ida)==28 and sum(r["reported"]=="1" for r in ida)==26,"outage dates")
    changes=[]
    for r in trace:
        if r["threshold"]!="3" or not r["target"]:
            continue
        delta=loss(r,"flat")[0]-loss(r,"joint")[0]
        if r["joint"]!=r["flat"]:
            changes.append({k:r[k] for k in ("field","month","anchor_month","target_month","flat","joint","target")}
                           | dict(improvement=delta))
        if r["field"]=="gas" and r["flat_lo"]:
            check(abs(loss(r,"flat")[1]-loss(r,"joint")[1])<EPS,"gas loss tie")
    for f in FIELDS:
        jan=bykey[(f,"2026-09",3)]
        check(all(jan["joint"+e]==jan["flat"+e] for e in ("","_lo","_hi")),"January equivalence")
    write("out/paired_capacity.csv",diagnostic)
    write("out/changed.csv",changes)
    checks["trace_sha256"]=hashlib.sha256(Path("out/trace.csv").read_bytes()).hexdigest()
    save("integrity.json",dict(checks))
    print(dict(checks))
    for f in FIELDS:
        idx=[r for r in diagnostic if r["threshold"]==3 and r["index_hit"]=="1" and r["field"]==f]
        print(f,len(idx),"first hits",sum(r["coincident_peaks"] for r in idx),"coincident peaks",
              sum(r["room"] for r in idx),"sum covers",sum(r["together_covers"] for r in idx),"paired covers")

if __name__=="__main__":
    audit(sys.argv[1])
