"""Inspect discrepancies without replacing any original observations."""
from calendar import monthrange
import csv
from pathlib import Path
from fractions import Fraction
from panel import check
from scores import save

def reference(code,annual):
    lines=Path("data/checks",code+".txt").read_text().splitlines()
    check(lines[-1]=="Release Date: 11/30/2026",code)
    expected=["Decade"]+["Year-"+str(i) for i in range(10)] if annual else "Year Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
    check([s.strip() for s in lines[1].split("|")]==expected,code)
    result={}
    for row in lines[2:-1]:
        first,*values=[s.strip() for s in row.split("|")]
        check(len(values)==len(expected)-1,code)
        for i,v in enumerate(values):
            if v:
                period=str(int(first[:4])+i) if annual else f"{first}-{i+1:02}"
                check(period not in result,period)
                result[period]=int(v.replace(",",""))
    return result

def compare():
    results={}
    for name,source,columns in [
        ("oil","crude",{"MCRFPUS2":"production_kb","MCRIMUS2":"imports_kb","MCREXUS2":"exports_kb"}),
        ("gas","gas",{"n9070us2a":"dry_production_mmcf","n9140us2a":"consumption_mmcf","n9100us2a":"imports_mmcf","n9130us2a":"exports_mmcf"})]:
        with open(f"data/{name}/{source}_monthly.csv") as f:
            rows=list(csv.DictReader(f))
        for code,column in columns.items():
            annual=name=="gas"
            ref=reference(code,annual)
            values={r["month"]:int(r[column]) for r in rows if r[column]}
            if annual:
                # Compare complete calendar years only.
                observed={str(y):sum(values[f"{y}-{m:02}"] for m in range(1,13))
                          for y in range(int(min(values)[:4]),2026)}
            else:
                observed={k:Fraction(v,monthrange(int(k[:4]),int(k[5:]))[1]) for k,v in values.items()}
            delta={k:float(v-ref[k]) for k,v in observed.items()}
            tol=0 if annual else .5
            results[code]=dict(n=len(delta),max_absolute=max(map(abs,delta.values())),tolerance=tol,
                                differences={k:v for k,v in delta.items() if abs(v)>tol})
    save("crosscheck.json",results)
    for k,v in results.items():
        print(k,v['n'],v['max_absolute'],len(v['differences']))

if __name__=="__main__":
    compare()
