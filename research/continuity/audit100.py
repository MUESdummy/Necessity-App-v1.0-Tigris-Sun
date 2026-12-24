"""100 edition-wide checks. Each assertion fails independently of Python's -O flag."""
from collections import Counter, defaultdict
import csv
from datetime import date, timedelta
from decimal import Decimal
from fractions import Fraction
import io
from itertools import groupby
import json
import math
from pathlib import Path
import sqlite3
import sys
import tempfile

import catalog
import history
import market
import replay
import upstream
import world
from history import ROOT, require


def score(h, n):
    # Independent inversion of the one-sided score-test inequality.
    if not h:
        return 0.
    lo, hi = 0., h/n
    for _ in range(60):
        p = (lo+hi)/2
        if (h-n*p)**2 > 2.705543454095413*n*p*(1-p):
            lo = p
        else:
            hi = p
    return 100*hi


def rejected(fn):
    try:
        fn()
    except (ValueError, FileNotFoundError, KeyError, sqlite3.IntegrityError):
        return True
    return False


def exact_counts(s, panel):
    """Recompute all fitted threshold states from integers and exact quotients."""
    clock = s["cadence"]
    width, half = {"annual":(3,2), "monthly":(6,3), "weekly":(4,4), "daily":(7,7)}[clock]
    days = [date.fromisoformat(d) for d,_ in panel]
    ticks = [d.year if clock == "annual" else 12*d.year+d.month if clock == "monthly"
             else d.toordinal()//7 if clock == "weekly" else d.toordinal() for d in days]
    numbers = [Decimal(str(x)) for _,x in panel]
    scale = 10 ** max(0, -min(x.as_tuple().exponent for x in numbers))
    levels = [int(x * scale) for x in numbers]
    moves = [0] + [b-a for a,b in zip(levels,levels[1:])]
    cut = len(days)//2
    ratios = {}
    for i in range(width,len(days)):
        variation = sum(abs(m) for m in moves[i-width+1:i+1])
        if ticks[i] - ticks[i-width] != width or not variation:
            continue
        net = levels[i]-levels[i-width]
        ratios[i] = (net, Fraction(11*variation+10*abs(net), 11*variation-10*abs(net)))
    training = sorted(v for i,(_,v) in ratios.items() if i<cut)
    boundary = training[(3*len(training)-1)//4]
    if float(boundary) != s["boundary"] or len(training) != s["training"]:
        return False
    hits = calls = last = persist = above = cross = trials = simple = 0
    old = 0
    score_memory = 0.
    was_high = False
    decay = 2**(-1/half)
    for i in range(cut,len(days)):
        net, value = ratios.get(i, (0,boundary))
        same = old * net > 0
        high = bool(net) and value >= boundary
        cross += int(high and same and not was_high)
        above += int(high)
        score_memory = (score_memory * decay if same else 0.) + (1-decay) * (float(value/boundary)-1)
        signal = high and same and was_high and score_memory > 0
        persist += int(signal)
        old, was_high = net, high
        if net and i+1 < len(days) and ticks[i+1]==ticks[i]+1:
            trials += 1
            simple += int(moves[i+1]*net>0)
            if signal:
                calls += 1
                hits += int(moves[i+1]*net>0)
                last += int(moves[i+1]*moves[i]>0)
    return (hits,calls,last,persist,above,cross,trials,simple) == tuple(s[k] for k in
            ("hits","calls","last_change_hits","persistent","above","crossings","trials","ungated_hits"))


def audit(folder):
    checks = []

    def check(title, passed):
        require(passed, f"{len(checks)+1}: {title}")
        checks.append(title)

    get = lambda n: replay.report(folder, n)
    manifest = replay.check_files(folder)
    pins, summary, refs = get("source_files"), get("summary"), get("prior_files")
    # 1–12. Independent Git, SHA-256 and coverage checks.
    check("Every stored product has a verified uncompressed digest", len(manifest) >= 30)
    check("All pinned sources remain intact", all(catalog.digest((ROOT/p).read_bytes())==v for p,v in pins.items()))
    check("Three pinned Git subtrees", set(refs)==set(history.TREES))
    studies = dict(history.studies(ROOT))
    check("Recovered files match the research inventory", all(set(refs[k])==set(v) for k,v in studies.items()))
    sums = [(k, line.split()[0], line.split()[1].removeprefix("./")) for k,v in studies.items()
            for line in v["SHA256SUMS"].splitlines() if line]
    check("All original checksums rechecked", len(sums)==142 and all(
        refs[k][path]==sha==catalog.digest(studies[k][path].encode()) for k,sha,path in sums))
    check("Research decisions preserve checkpoint order", all([r["id"] for r in a]==list(range(1,len(a)+1))
          for a in get("prior_decisions").values()))
    locks = json.loads((ROOT/catalog.OLD/"sources.lock").read_bytes())
    check("All 19 continuity source pins agree",len(locks)==19 and all(pins[k]==v["sha256"] for k,v in locks.items()))
    check("Byte sizes of old panel files",all((ROOT/k).stat().st_size==v["bytes"] for k,v in locks.items()))
    check("Original Git blob identities",all(history.object_id("blob",(ROOT/k).read_bytes()).hex()==v["git"]
                                            for k,v in locks.items()))
    options = get("options")
    check("235 unique field and target combinations", len({(x["field"],x["target"]) for x in options})==len(options)==235)
    check("Options include a falsifier and control",all(x["proposed_control"] and x["proposed_falsifier"] for x in options))
    methods = get("methods")
    check("Prior controls and evidence limits preserved across ENT, SERI and app",all(
          x["new_claim"]=="withheld" for x in options) and methods==upstream.audit(ROOT)
          and methods["transferable_confidence"] is None and methods["release"]=="withheld")
    # 13–25. Join all normalized data to the catalog.
    cat = get("catalog")
    keys = {(x["id"],x["vintage"]):x for x in cat}
    check("Catalog primary keys",len(cat)==len(keys)==summary["series_vintages"])
    check("Source membership",all(s["source"] in pins for s in cat))
    check("Field depth and named components", all(len(s["path"])>=3 and all(s["path"]) for s in cat))
    check("Unit and geographic scope",all(s["geo"].strip() and s["unit"].strip() for s in cat))
    ids = {r["id"] for r in cat}
    quotes_by_name = Counter(r["instrument"] for r in get("quotes"))
    check("Option series and public quotes resolve", all(
          (o["field"] in {"market","question","sky"} or o["target"]=="custom" or o["observation_series"]) and
          set(o["observation_series"])<=ids and o["public_quote_count"]==(
          quotes_by_name[o["target"]] if o["field"]=="market" else 0) for o in options)
          and sum(o["public_quote_count"] for o in options)==sum(quotes_by_name.values()))
    values = defaultdict(list)
    clocks = Counter()
    for clock in catalog.CADENCES:
        for k, v, d, x in replay.rows(folder,clock):
            values[k,v].append([d,x])
            clocks[clock] += 1
            require(keys[k,v]["cadence"]==clock, "wrong observation shard")
    check("All cadence totals match",dict(clocks)==summary["counts"])
    check("No missing or dangling series",set(values)==set(keys))
    check("Count all rows once per archived series",sum(clocks.values())==summary["rows"]==sum(r["count"] for r in cat))
    check("Every value is finite and numeric",all(type(v) in (int,float) and math.isfinite(v) for a in values.values() for _,v in a))
    check("Strictly increasing periods",all(all(a[0]<b[0] for a,b in zip(p,p[1:])) for p in values.values()))
    check("Period boundaries and availability",all(p[0][0]==keys[k]["first"] and p[-1][0]==keys[k]["last"]<=k[1]
                                                   for k,p in values.items()))
    check("Digest each series across CSV shard boundaries",all(catalog.digest(catalog.normalized(p).encode())==keys[k]["sha256"]
                                                                 for k,p in values.items()))
    check("Annual year end",all(d.endswith("-12-31") for k,p in values.items() if keys[k]["cadence"]=="annual" for d,_ in p))
    # 26–38. Aggregation and missingness.
    check("Month-end accounting",all((date.fromisoformat(d)+timedelta(days=1)).day==1
          for k,p in values.items() if keys[k]["cadence"]=="monthly" for d,_ in p))
    weeks = {k:p for k,p in values.items() if keys[k]["cadence"]=="weekly"}
    check("Weekly coverage and anchor", weeks and all(date.fromisoformat(d).weekday()==6 for p in weeks.values() for d,_ in p))
    check("Daily parents resolved",all((k[5:],v) in values for k,v in weeks))
    totals, means, bins = [], [], []
    for (key,v), panel in values.items():
        if keys[key,v]["cadence"]!="daily":
            continue
        by_week = defaultdict(list)
        for d,x in panel:
            by_week[date.fromisoformat(d).isocalendar()[:2]].append(x)
        eligible = {w for w,a in by_week.items() if len(a)==7}
        out = weeks.get(("week."+key,v),[])
        bins.append(len(out)==len(eligible))
        for day,x in out:
            a = by_week[date.fromisoformat(day).isocalendar()[:2]]
            require(len(a)==7,"incomplete week")
            if key.startswith(("legacy.port.","events.")) or key.endswith(".precipitation_sum"):
                totals.append(math.isclose(x, math.fsum(a),abs_tol=1e-10))
            else:
                means.append(math.isclose(x, math.fsum(a)/7,abs_tol=1e-10))
    check("Completeness of seven-day bins",bins and all(bins))
    check("Flow and count conservation",totals and all(totals))
    check("Independent weekly level means",means and all(means))
    releases = [json.loads((ROOT/k).read_bytes()) for k in pins if "/raw/wdi/" in k and k.endswith("/manifest.json")]
    check("WDI distribution terms",releases and all(m["license"]==world.LICENSE for m in releases))
    check("Annual missing cells retained",all(m["missing"]+m["observed"]==
          len(m["economies"])*len(m["indicators"])*len(m["years"]) for m in releases))
    check("WDI nonempty series count",sum(m["nonemptySeries"] for m in releases)==sum(k.startswith("wdi.") for k,_ in keys))
    check("WDI observed cells match shards",sum(m["observed"] for m in releases)==sum(len(p) for (k,v),p in values.items() if k.startswith("wdi.")))
    check("All first-edition indicators represented",set(world.SELECT)=={k[4:-4] for k,v in keys if k.startswith("wdi.") and v=="2026-12-24"})
    check("Country and aggregate identities",set(world.GEOS)=={keys[k]["geo"] for k in keys if k[0].startswith("wdi.")})
    check("Saudi snapshot coverage",sum(len(p) for (k,v),p in values.items() if k.startswith("wdi.") and k.endswith(".SAU") and v=="2026-12-24")==5728)
    # 39–50. Collisions and archived receipts.
    overlaps, diff, rev = get("overlap"), get("disagreements"), get("event_revisions")
    check("Matched totals",sum(r["matched"] for r in overlaps)==summary["compared"])
    check("All pairs accounted for",len(overlaps)==summary["overlaps"] and all(
        r["exact"]+r["small"]+r["changed"]==r["matched"] for r in overlaps))
    check("Mismatch population and tolerance",len(diff)==summary["changes"]+summary["precision_differences"] and all(
        r["within_tolerance"]==math.isclose(r["left"],r["right"],rel_tol=1e-12,abs_tol=1e-12) for r in diff))
    check("Delta sign and magnitude",all(r["right"]-r["left"]==r["delta"]!=0 for r in diff))
    table = {k:dict(v) for k,v in values.items()}
    check("Both values trace to archived rows",all(table[r["a"],r["a_vintage"]][r["period"]]==r["left"] and
           table[r["b"],r["b_vintage"]][r["period"]]==r["right"] for r in diff))
    current = {k:v for k,v in sorted(keys)}
    check("Event changes and earlier totals",len(rev)==6 and all(x["earlier"]+x["delta"]==x["later"] for x in rev))
    check("Event totals reconstructed on matching dates",all(
          sum(v for d,v in values[r["id"],current[r["id"]]] if r["start"]<=d<=r["end"])==r["later"] for r in rev))
    pubs, forecasts, quotes = get("publications"),get("weather"),get("quotes")
    check("Data branch parent chain",pubs[0]["parent"] is None and all(
          a["commit"]==b["parent"] and a["time"]<b["time"] for a,b in zip(pubs,pubs[1:])))
    check("Publishing endpoint",pubs[-1]["commit"]==summary["through_commit"] and len(pubs)==summary["publications"])
    check("Measured, retained and revised bars separated",all(r["measured"]==r["stale"]+r["new_quotes"]+
          r["repeated"]+len(r["revisions"]) for r in pubs))
    check("No double-counted market bars",len(quotes)==sum(r["new_quotes"] for r in pubs)==len({
        (r["instrument"],r["venue"],r["barDate"]) for r in quotes}))
    check("Published quotes carry positive prices and thresholds",all(r["price"]>0 and r["threshold"]>0 for r in quotes))
    # 51–62. Weather and frozen forward records.
    commits = {x["commit"] for x in pubs}
    check("Forecast and quote commit links",all(x["commit"] in commits for x in forecasts+quotes))
    check("Unique forecast identities",len({x["id"] for x in forecasts})==len(forecasts))
    check("Published horizons complete",all(sorted(g["lead_days"] for g in group)==list(range(1,10))
          for _,group in groupby(forecasts, key=lambda r:(r["city"],r["issued"]))))
    check("Local retrieval to target order",all(r["issued"][:10]<=r["target"] for r in forecasts))
    check("No invalid precipitation used",all(r[m] is None or r[m]>=0 for r in forecasts
                                               for m in ["ecmwf_precip_mm","gfs_precip_mm"]))
    check("Rejected weather cells trace to exceptions",sum(len(p["precipitation_rejected"]) for p in pubs)==
          sum(r[k] is None for r in forecasts for k in ("ecmwf_precip_mm","gfs_precip_mm")))
    check("Reanalysis reference links",all(r["reference_vintage"]==current[r["reference"]] and
          0<=r["distinct_dates"]<=r["n"]<=r["paired_forecasts"] for r in get("weather_comparison")))
    future = get("future")
    check("US CPI original freeze digest",refs["transmission"]["out/first-release.json"]==
          "e7068e9ac5f4d67b2c104f6f007b8f542cb3cac4c79c1fff337762fe1a567173")
    check("US monthly horizon excludes an unobserved outcome",future["us_cpi"]["actual"] is None and
          future["us_cpi"]["origin"]=="2026-11" and future["us_cpi"]["target"]=="2026-12")
    check("Annual CPI preserves absences",len(future["annual_cpi"])==121 and
          {r["key"] for r in future["annual_cpi"] if not r["A"]}=={"GMB","QAT","USA"})
    check("Energy horizon records retain all stress levels",len(future["energy"])==12 and
          {(r["field"],r["threshold"],r["target_month"]) for r in future["energy"]}==
          {(a,b,c) for a in ("gas","oil") for b in ("1","3","5") for c in ("2026-12","2027-01")})
    check("Frozen price outcomes remain blank",all(r["target"]>r["as_of"] and r["claim"]=="withheld"
          and r["outcome"] is None for r in future["prices"]))
    # 63–75. Independent scope, loss and gate arithmetic.
    sm, products = get("market_summary"),get("market_history")
    check("Markets include exclusions",len(products)+len(sm["excluded"])==75)
    check("All eligible research symbols linked",len(products)==len(future["prices"])==35 and
          {x["symbol"] for x in products}=={x["symbol"] for x in future["prices"]})
    cases = list(csv.DictReader((ROOT/market.STUDY/"cases.csv").read_text().splitlines()))
    check("Disjoint and rolling counts separate",len(cases)==sm["cases"]==696 and
          sum(m["rolling_count"] for m in products)==sm["rolling_count"]==7922)
    check("Interval and exact estimate-denominator joint hits",sm["joint_hits"]==sum(
        Decimal(r["rangeLow"])<=Decimal(r["actual"])<=Decimal(r["rangeHigh"]) and
        100*abs(Decimal(r["ent"])-Decimal(r["actual"])) <= 12*Decimal(r["ent"]) for r in cases))
    check("Wilson lower limit via score-test bisection",all(math.isclose(score(m["joint_hits"],m["cases"]),
          m["lower95_pct"],abs_tol=1e-10) if m["rolling_count"]>=200 else m["lower95_pct"] is None for m in products))
    check("Both 70 percent screens and sample minimum",all(m["eligible"]==(m["rolling_count"]>=200 and
          10*m["rolling_hits"]>7*m["rolling_count"] and m["lower95_pct"]>70) for m in products))
    check("Threshold attainment and crossing containment",all(int(r["cross"])<=int(r["attain"]) for r in cases))
    check("Observed threshold state",all(int(r["above"])==(float(r["tau"])>=float(r["threshold"])) for r in cases))
    def average(loss):
        groups = defaultdict(list)
        for x in cases:
            groups[x["symbol"]].append(loss(x))
        return math.fsum(math.fsum(a)/len(a) for a in groups.values())/len(groups)
    check("Every model equal-market MAPE",all(math.isclose(val, average(
          lambda r:100*abs(float(r[k])-float(r["actual"]))/float(r["actual"])),abs_tol=1e-9)
          for k,val in sm["mean_market_mape_pct"].items()))
    check("Conditional attainment Brier loss",math.isclose(sm["brier"]["conditional"],average(
          lambda r:(float(r["probability"])-int(r["attain"]))**2),abs_tol=1e-10))
    check("Always-negative Brier benchmark",math.isclose(sm["brier"]["never"],average(lambda r:int(r["attain"]))))
    check("All issue-date deletions covered",set(sm["conditional_minus_never_brier_omitting_origin"])==
          {r["origin"] for r in cases})
    btc = get("btc_resolution")
    receipt = json.loads((ROOT/"examples/research/btc-2026-12-07/forward-receipt.json").read_bytes())
    check("Single BTC candle absolute errors use observed denominator",btc["target_utc"]==receipt["target_utc"] and
          all(math.isclose(v["absolute_percentage_error"],100*abs(receipt["forecasts"][k]["estimate"]/btc["actual"]-1))
              for k,v in btc["scores"].items()))
    # 76–88. Threshold dynamics and refusal conditions.
    results = get("diagnostics")
    check("All fields evaluated or explicitly excluded",len(results)==len(keys) and
          {(r["id"],r["vintage"]) for r in results}==set(keys))
    check("Diagnostic coverage matches input files",all(r["n"]==keys[r["id"],r["vintage"]]["count"] and
          r["through"]==keys[r["id"],r["vintage"]]["last"] for r in results))
    fitted = [r for r in results if "boundary" in r]
    check("Finite coherence boundary",fitted and all(1<=r["boundary"]<=21 for r in fitted))
    check("Chronological split",all(r["training_end"]==values[r["id"],r["vintage"]][r["n"]//2-1][0] for r in fitted))
    check("Attainment, crossings, memory and all hits replay with rational thresholds",all(
          0<=r["crossings"]<=r["above"] and r["above"]>=r["persistent"]>=r["calls"]>=r["hits"]>=0
          and exact_counts(r, values[r["id"],r["vintage"]]) for r in fitted))
    check("Same-origin comparator denominator",all(0<=r["last_change_hits"]<=r["calls"]<=r["trials"] for r in fitted))
    check("Saturation cannot create positive memory",all(r["calls"]==r["persistent"]==0 for r in fitted if r["boundary"]==21))
    check("Undefined confidence remains null",all(r["confidence_pct"] is None for r in results if not r.get("calls")))
    check("Nonempty Wilson limits independently recomputed",all(math.isclose(r["confidence_pct"],
          score(r["hits"],r["calls"]), abs_tol=1e-10) for r in fitted if r["calls"]))
    check("Strict threshold eligibility arithmetic",all(r["historical_screen"]==(r["calls"]>=200 and
          10*r["hits"]>7*r["calls"] and r["confidence_pct"]>70) for r in fitted))
    check("No historical diagnostic issues a probability",all(r["causal_pct"] is None and
          r["probability_pct"] is None and r["decision"]=="withheld" for r in results))
    check("Decimal tie in Indonesian income shares retained",any(r["id"]=="wdi.SI.DST.FRST.20.IDN" and
          r["vintage"]=="2026-12-24" and (r["boundary"],r["above"],r["crossings"])==(3.4,13,1) for r in fitted))
    fields = get("fields")
    check("Every field summary reconciles",Counter(r["field"] for r in results)==
          {r["field"]:r["series_vintages"] for r in fields} and all(
          f[k] == sum(r.get(k,0) for r in results if r["field"]==f["field"])
          for f in fields for k in ("hits","calls","last_change_hits")))
    # 89–100. Pathway integrity and operational safeguards.
    specs = list(csv.DictReader((ROOT/catalog.BASE/"pathways.csv").read_text().splitlines()))
    paths = get("paths")
    check("No duplicate hypothesis triples",len({(r["driver"],r["bridge"],r["response"]) for r in specs})==len(specs))
    check("Every pathway has a competing explanation",all(r["alternative"] and r["hypothesized_link"] for r in specs))
    check("Complete geographic expansion",len(paths)==len({(r["path"],r["geo"]) for r in paths})==
          sum(len(world.GEOS) if s["driver"] in world.SELECT else 1 for s in specs))
    check("Missing pathways explicitly retained",all((r["status"]=="missing series")==any(
          r[k] not in current for k in ["driver","bridge","response"]) for r in paths))
    check("Cadences never mixed within a path",all(len({keys[r[k],current[r[k]]]["cadence"]
          for k in ("driver","bridge","response")})==1 for r in paths if r["n"]))
    check("Short paths withhold correlations",all(("xz" in r)==(r["n"]>=12) for r in paths))
    check("Finite correlation limits",all(-1<=r[k]<=1 for r in paths for k in
          ("xy","yz","xz","early","late","concurrent","reversed") if r.get(k) is not None))
    check("Controls and instability never confer causality",all(p["causal_pct"] is None and p["release"]=="withheld" for p in paths))
    check("Unverified histories cannot promote",sm["historical_vintages_verified"] is False and
          sm["release"]=="withheld" and summary["new_forecast_claims"]==0)
    with tempfile.TemporaryDirectory() as tmp:
        name = Path(tmp)/"audit.sqlite"
        replay.database(folder,name)
        db = sqlite3.connect(name)
        try:
            db.execute("PRAGMA foreign_keys=ON")
            check("SQLite grouping matches all cadence files",dict(db.execute("SELECT cadence,count(*) FROM observations JOIN series USING(id,vintage) GROUP BY cadence"))==dict(clocks))
            check("Repeat observation keys rejected",rejected(lambda: db.execute("INSERT INTO observations SELECT * FROM observations LIMIT 1")))
            check("SQLite latest view never pools vintages",dict(db.execute("SELECT id,count(*) FROM latest GROUP BY id"))==
                  {s:len(values[s,v]) for s,v in current.items()})
        finally:
            db.close()
    require(len(set(checks))==len(checks)==100, f"check count {len(checks)}")
    return checks


if __name__ == "__main__":
    folder = Path(sys.argv[1]) if len(sys.argv)>1 else replay.EDITION
    for n, name in enumerate(audit(folder),1):
        print(f"{n:03d} PASS {name}")
