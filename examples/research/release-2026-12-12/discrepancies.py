"""Post-score location sensitivity. All changes are hypothetical and in memory."""
import json
import sys
from collections import Counter
from fractions import Fraction as Q
from itertools import product
from pathlib import Path

from panel import CUTS, DATES, check, days, features, inputs, key, outcomes, predict
from scores import save

def locations(archive):
    checks=json.loads(Path("out/crosscheck.json").read_bytes())
    adjustments={(s,int(y)):-int(delta) for s,r in checks.items() if s.startswith("n")
                 for y,delta in r["differences"].items() if abs(delta)>6.5}
    check(adjustments=={("n9070us2a",1997):73000, ("n9140us2a",2017):-2782,
                        ("n9140us2a",2020):28320, ("n9100us2a",2016):59},"unexpected large discrepancies")
    data,prices=inputs(archive)
    base=data["gas"]
    price=prices["gas"]
    def compute(d):
        result={}
        for t in DATES:
            z=features(d,t)
            end=outcomes(d,t,z)
            for cut in CUTS:
                hit=int(100*z["G"]>=cut*z["B"])
                result[cut,t]=dict(hit=hit,room=z["room"],substitution=end["substitution"],
                                   continuity=end["continuity"],restored=end["restored"],
                                   **predict(z,hit,price[t+2],price[t+1]))
        return result
    def trial(effects):
        d=base.copy()
        for code,year,m,k in effects:
            t=12*year+m-1
            d[t]=dict(base[t])
            d[t][k]+=Q(adjustments[code,year],days(t))
        return d
    original=compute(base)
    original_features={t:features(base,t) for t in DATES}
    # Trade only affects A and realized substitution. Use only affects continuity.
    # Cache the two disjoint parts and examine the full Cartesian product.
    trade={}
    consumption={}
    for m in range(1,13):
        test=compute(trial([("n9100us2a",2016,m,"net")]))
        trade[m]={(cut,t,k) for (cut,t),row in test.items()
                  for k,value in row.items() if value!=original[cut,t][k]}
        check(all(k!="continuity" for a,b,k in trade[m]),"separation")
    for j,k in product(range(1,13),repeat=2):
        d=trial([("n9140us2a",2017,j,"use"),("n9140us2a",2020,k,"use")])
        diff=set()
        for t in DATES:
            y=outcomes(d,t,original_features[t])["continuity"]
            for cut in CUTS:
                if original[cut,t]["continuity"]!=y:
                    diff.add((cut,t,"continuity"))
        consumption[j,k]=diff
    counts=Counter()
    affected=Counter()
    anychanges=Counter()
    unchanged=0
    for m,j,k in product(range(1,13),repeat=3):
        changes=trade[m]|consumption[j,k]
        unchanged+=int(not changes)
        for cut,t,measure in changes:
            counts[f"{cut} {key(t)} {measure}"]+=1
        affected.update({f"{cut} {measure}" for cut,t,measure in changes})
        anychanges.update({cut for cut,t,measure in changes})
    # Regardless of placement, each year's net change can also be split across
    # months in that same direction. Enclose each affected monthly flow and
    # check extreme continuity margins. This allows more variation than required.
    def change(t):
        return Q(adjustments.get(("n9140us2a",t//12),0),days(t))
    vulnerable=[]
    exposed=[]
    for t in DATES:
        if original[3,t]["hit"] and any((t-j)//12==2016 for j in (*range(13),24,36)):
            exposed.append(key(t))
        if t+1 not in base:
            continue
        u=t+1
        lags=[u-12*j for j in (1,2,3)]
        margin=base[u]["use"]-Q(19,60)*sum(base[j]["use"] for j in lags)
        lo=margin+min(change(u),0)-Q(19,60)*sum(max(change(j),0) for j in lags)
        hi=margin+max(change(u),0)-Q(19,60)*sum(min(change(j),0) for j in lags)
        if lo<0<=hi:
            vulnerable.append(key(t))
    save("locations.json",dict(placements=12**3,unchanged_all=unchanged,
         primary_hits_with_import_exposure=exposed,continuity_boxes_straddling_zero=vulnerable,
         any_change_by_cut=dict(anychanges),placements_by_measure=dict(affected),
         placements_by_date=dict(counts)))
    print("Placement changes",unchanged,affected)

if __name__=="__main__":
    locations(sys.argv[1])
