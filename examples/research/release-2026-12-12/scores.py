"""Paired losses, conditional event outcomes, deletions and common calendar draws."""
import csv
import hashlib
import json
from collections import Counter
from math import fsum
from pathlib import Path
from random import Random
from panel import check, FIELDS, CUTS, MODELS, write

OUT=Path("out")
EPS=1e-12

def save(name,obj):
    (OUT/name).write_text(json.dumps(obj,indent=2,sort_keys=True,allow_nan=False)+"\n")

def read():
    with (OUT/"trace.csv").open() as f:
        return list(csv.DictReader(f))

def mean(a):
    return fsum(a)/len(a) if a else None

def loss(r,m):
    P,Y=float(r["anchor"]),float(r["target"])
    ae=abs(Y-float(r[m]))/P
    if not r[m+"_lo"]:
        return (ae,None,None,None)
    lo,hi=float(r[m+"_lo"]),float(r[m+"_hi"])
    check(0<=lo<=float(r[m])<=hi,"interval order")
    return ae,(hi-lo+10*max(0,lo-Y,Y-hi))/P,int(lo<=Y<=hi),(hi-lo)/P

def summary(rows):
    result={}
    for m in MODELS:
        raw=[loss(r,m) for r in rows]
        intervals=[v for v in raw if v[1] is not None]
        result[m]=dict(n=len(raw),mae=mean([v[0] for v in raw]),interval_n=len(intervals),
                       interval=mean([v[1] for v in intervals]),coverage=mean([v[2] for v in intervals]),
                       width=mean([v[3] for v in intervals]),
                       changed=sum(r[m]!=r["flat"] for r in rows),
                       changed_intervals=sum((r[m+"_lo"],r[m+"_hi"])!=(r["flat_lo"],r["flat_hi"]) for r in rows))
    return result

def beat(report,metrics=("mae","interval"),others=None):
    return all(report[m][k] is not None and report["joint"][k]+EPS<report[m][k]
               for k in metrics for m in (others or MODELS) if m!="joint")

def endpoints(rows):
    report={}
    for response in ("substitution","continuity","restored"):
        sample=[r for r in rows if r["index_hit"]=="1" and r[response]!=""]
        cells=Counter((r["room"],r[response]) for r in sample)
        n1=sum(r["room"]=="1" for r in sample)
        n0=len(sample)-n1
        p1=cells["1","1"]/n1 if n1 else None
        p0=cells["0","1"]/n0 if n0 else None
        correct=cells["1","1"]+cells["0","0"]
        best_constant=max(sum(v for (x,y),v in cells.items() if y==b) for b in "01")
        report[response]=dict(n=len(sample),room_n=n1,no_room_n=n0,room_yes=cells["1","1"],
                              no_room_yes=cells["0","1"],room_no=cells["1","0"],no_room_no=cells["0","0"],
                              rate_room=p1,rate_no_room=p0,difference=p1-p0 if n1*n0 else None,
                              correct=correct,best_constant=best_constant,
                              qualifies=(min(n1,n0)>=10 and p1>p0 and correct>best_constant) if response!="restored" else None)
    report["qualifies"]=all(report[k]["qualifies"] for k in ("substitution","continuity"))
    # Replacement of an unobserved shortfall has no natural meaning on quiet dates.
    for col in ("continuity","restored"):
        quiet=[int(r[col]) for r in rows if r["quiet"]=="1" and r[col]!=""]
        report["quiet_"+col]={"n":len(quiet),"yes":sum(quiet),"rate":mean(quiet)}
    return report

def draws(t):
    n=len(t)
    years=sorted(set(i[:4] for i in t))
    rng=Random(121201)
    count=[]
    for _ in range(800):
        counts=Counter(years[rng.randrange(len(years))] for _ in years)
        count.append([counts[i[:4]] for i in t])
    rng=Random(121202)
    circular=[]
    for _ in range(800):
        idx=[]
        while len(idx)<n:
            start=rng.randrange(n)
            idx.extend((start+j)%n for j in range(12))
        counts=Counter(idx[:n])
        circular.append([counts[i] for i in range(n)])
    return dict(years=count,blocks=circular)

def trials(rows,weights):
    # Work with paired differences. All eight rules use the same resolution calendar.
    losses={m:[loss(r,m)[:2] for r in rows] for m in MODELS}
    pairs=[]
    for k in (0,1):
        measured=[int(v[k] is not None) for v in losses["joint"]]
        for m in MODELS:
            if m=="joint":
                continue
            check(measured==[int(v[k] is not None) for v in losses[m]],"unequal support")
            diffs=[(i,x[k]-y[k]) for i,(x,y) in enumerate(zip(losses[m],losses["joint"]))
                   if measured[i] and x[k]!=y[k]]
            pairs.append((k,diffs))
    pairs.sort(key=lambda pair:len(pair[1]))
    def win(w):
        size=(sum(w),sum(v for v,z in zip(w,measured) if z))
        return min(size)>0 and all(fsum(w[i]*d for i,d in diffs)>EPS*size[k] for k,diffs in pairs)
    return {name:sum(win(w) for w in family) for name,family in weights.items()}

def omit(rows,field,cut):
    records=[]
    for group in ("year","chain"):
        def label(r):
            return r["month"][:4] if group=="year" else r["chain"]
        for s in sorted(set(label(r) for r in rows)-{""}):
            scores=summary([r for r in rows if label(r)!=s])
            record=dict(field=field,threshold=cut,group=group,omit=s,win=int(beat(scores)))
            for m in MODELS:
                for k in ("mae","interval"):
                    record[m+"_"+k]=scores[m][k]
            records.append(record)
    return records

def main():
    rows=read()
    def selection(field,cut):
        return [r for r in rows if r["field"]==field and int(r["threshold"])==cut]
    dates=[r["month"] for r in selection("gas",3) if r["target"]]
    weights=draws(dates)
    for k,w in weights.items():
        print(k,hashlib.sha256(b"".join(map(bytes,w))).hexdigest())
    scores,physical,wins,decisions,omissions={},{},{},{},[]
    for field in FIELDS:
        scores[field],physical[field],wins[field],decisions[field]={},{},{},{}
        for cut in CUTS:
            cohort=selection(field,cut)
            resolved=[r for r in cohort if r["target"]]
            check([r["month"] for r in resolved]==dates and len(dates)==259,"Resolution calendar")
            sets=dict(full=resolved,hits=[r for r in resolved if r["hit"]=="1"],
                      first=[r for r in resolved if r["index_hit"]=="1"],
                      post=[r for r in resolved if r["month"]>="2017-01"],
                      quiet=[r for r in resolved if r["quiet"]=="1"])
            sc=scores[field][cut]={k:summary(v) for k,v in sets.items()}
            ph=physical[field][cut]=endpoints(cohort)
            sim=wins[field][cut]=trials(resolved,weights)
            om=omit(resolved,field,cut)
            omissions.extend(om)
            tests=dict(physical=ph["qualifies"],full=beat(sc["full"]),
                       coverage=0.75<=sc["full"]["joint"]["coverage"]<=0.90,
                       first=beat(sc["first"],("mae",),("flat","pressure")),
                       post=beat(sc["post"]),omissions=all(r["win"] for r in om),
                       resampling=min(sim.values())>=720)
            decisions[field][cut]=dict(tests=tests,eligible=all(tests.values()))
    save("scores.json",scores)
    save("physical.json",physical)
    save("resampling.json",wins)
    save("decision.json",dict(by_field=decisions,
                               advance=all(decisions[f][3]["eligible"] for f in FIELDS)))
    write(OUT/"omissions.csv",omissions)
    write(OUT/"events.csv",[{k:r[k] for k in ("field","month","threshold","chain","index_hit","p",
                 "G","A","S","N","m_N","W","m_W","room","substitution","continuity","restored","confirmation")}
               for r in rows if r["hit"]=="1"])

if __name__=="__main__":
    main()
