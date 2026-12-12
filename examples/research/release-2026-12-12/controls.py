"""Separate full-window controls from the original within-panel quiet flag."""
from panel import CUTS, DATES, FIELDS, key, check, write
from scores import read, save, summary

def controls():
    data=read()
    logs=[]
    totals={}
    for cut in CUTS:
        panel=[r for r in data if int(r["threshold"])==cut]
        hits={r["month"] for r in panel if int(r["hit"])}
        totals[cut]={}
        for f in FIELDS:
            clean=[]
            prior=[]
            sample=[r for r in panel if r["field"]==f]
            for t,r in zip(DATES,sample,strict=True):
                check(key(t)==r["month"],"order")
                if t-3<DATES.start or t+3>=DATES.stop:
                    continue
                selection=all(key(j) not in hits for j in range(t-3,t+4))
                earlier=all(key(j) not in hits for j in range(t-3,t+1))
                check(int(r["quiet"])==int(selection),"centered controls")
                if selection:
                    clean.append(r)
                if earlier:
                    prior.append(r)
                logs.append(dict(field=f,threshold=cut,month=key(t),centered=int(selection),
                                 prior_and_current=int(earlier)))
            tests={}
            for tag,group in (("centered",clean),("prior_and_current",prior)):
                tests[tag]={"n":len(group),"continuity":sum(int(r["continuity"]) for r in group),
                            "restored":sum(int(r["restored"]) for r in group),
                            "prices":summary(group)}
                if cut==3:
                    print(f,tag,len(group),tests[tag]["continuity"],tests[tag]["restored"])
            totals[cut][f]=tests
    save("controls.json",totals)
    write("out/controls.csv",logs)

if __name__=="__main__":
    controls()
