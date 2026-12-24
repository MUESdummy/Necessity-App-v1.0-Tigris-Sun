"""Build a research edition from public observations, with vintages kept separate."""
from collections import Counter, defaultdict
import calendar
import csv
import datetime as dt
import hashlib
import io
import json
import math
from pathlib import Path

import compare
import events
import feeds
import history
import legacy
import market
import observed
import threshold
import upstream
import world
from history import require

BASE = Path("research/continuity")
ORIGINAL = "528e4bfa5cf33ff31facb52338a1b3f4bcf89269"
FREEZE = "d51103a4e6835cd88d82d209b17f5bb626493c86"
OLD = Path("examples/research/constraints-2026-12-12/continuity")
CADENCES = ("annual", "monthly", "daily", "weekly", "session")
KEYS = set("id path geo unit cadence source vintage points note".split())


def normalized(obj):
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, allow_nan=False, separators=(",", ":"))


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def inputs(root):
    names = [BASE / "pathways.csv", Path("lib/core/listing-closures.json"),
             Path("lib/core/lunar-calendar-2026-2030.json"), Path("lib/server/economic-commodity-history.json"),
             Path("lib/core/copper-confidence.ts"), Path("lib/core/forecast-evidence.ts"),
             Path("lib/core/ent-forecast.ts"), Path("lib/core/forecast-outcome.ts"),
             Path("lib/core/market-monitoring.ts"), Path("lib/server/event-data.ts")]
    for glob in ("lib/server/*publication.json", "public/ent-bundle/*", "public/validation/*",
                 "examples/research/**/*", str(BASE / "*.py"), str(history.RAW / "**/*")):
        names.extend(p.relative_to(root) for p in root.glob(glob) if p.is_file()
                     and not any(k.startswith(".") or k == "__pycache__" for k in p.relative_to(root).parts))
    return {str(p): digest((root / p).read_bytes()) for p in sorted(set(names))}


def validate(row, pins):
    require(row.keys() == KEYS and all(row.values()) and row["source"] in pins, "schema or provenance")
    require(len(row["path"]) >= 3 and all(type(k) is str and k.strip() for k in row["path"]), "taxonomy")
    require(row["cadence"] in CADENCES and not any(x.isspace() for x in row["id"]), "clock or id")
    cap = dt.date.fromisoformat(row["vintage"])
    previous = dt.date.min
    for stamp, value in row["points"]:
        d = dt.date.fromisoformat(stamp)
        require(d.isoformat() == stamp and previous < d <= cap, "period identity or vintage " + row["id"])
        require(type(value) in (float,int) and math.isfinite(value), "bad value")
        if row["cadence"] in ("monthly","annual"):
            require(d.day == calendar.monthrange(d.year, d.month)[1], "period end")
        if row["cadence"] == "annual":
            require(d.month == 12, "annual endpoint")
        if row["cadence"] == "weekly":
            require(d.weekday() == 6, "week end")
        previous = d


def panels(root, pins):
    records = [*legacy.series(root), *observed.series(root), *world.series(root)]
    for f in sorted((root / events.DIR).glob("*.json.gz")):
        records.extend(events.series(root, f.name[:10]))
    require(any(r["id"].startswith("climate.") for r in records), "no climate release")
    for row in records:
        validate(row, pins)
    records.extend([w for row in records if (w := threshold.week(row)) is not None])
    records.sort(key=lambda r:(r["id"], r["vintage"]))
    require(len(records) == len({(r["id"],r["vintage"]) for r in records}), "duplicate vintage")
    return records


def registers(root, case, branch):
    def from_csv(raw):
        return list(csv.DictReader(io.StringIO(raw), strict=True))
    trans = branch["transmission"]
    monthly = json.loads(trans["out/first-release.json"])["pending"]
    require(monthly["actual"] is None and monthly["target"] == "2026-12", "US inflation freeze changed")
    return dict(policy="Historical preregistrations only. All new claims withheld. "
                "Retain denominators, failures and missing forecasts. Never use as observations.",
                prices=case["future"], us_cpi=monthly, annual_cpi=from_csv(trans["out/pending-2027.csv"]),
                energy=from_csv(branch["release"]["out/pending.csv"]), cpi_commit=FREEZE,
                energy_source_tree=history.TREES["release"])


def weather_comparison(rows, index):
    """Contrast archived forecasts against a later model reconstruction only."""
    groups = defaultdict(list)
    for row in rows:
        for measure, field in [("high_c","temperature_2m_max"), ("precip_mm","precipitation_sum")]:
            x, y = (row[m+"_"+measure] for m in ("ecmwf","gfs"))
            if x is None or y is None:
                continue
            key = row["city"], row["lead_days"], measure
            groups[key].append((row["target"], x, y, field))
    output = []
    for (city, horizon, measure), cases in sorted(groups.items()):
        series = index["climate." + city + "." + cases[0][3]]
        ref = dict(series["points"])
        paired = [(abs(x-ref[t]), abs(y-ref[t])) for t,x,y,_ in cases if t in ref]
        n = len(paired)
        output.append(dict(city=city, lead_days=horizon, measure=measure, n=n,
                           paired_forecasts=len(cases), distinct_dates=len({c[0] for c in cases if c[0] in ref}),
                           ecmwf_mae=sum(a for a,b in paired)/n if n else None,
                           gfs_mae=sum(b for a,b in paired)/n if n else None,
                           reference=series["id"], reference_vintage=series["vintage"],
                           mean_model_gap=sum(abs(x-y) for t,x,y,_ in cases)/len(cases)))
    return output


def options(root, index, quotes):
    quote_count = Counter(q["instrument"] for q in quotes)
    public = json.loads((root / "public/validation/public-issuance-2026-12-12.json").read_bytes())
    status = {(r["kind"], r["target"]):r["status"] for r in public["rows"]}
    with (root / OLD / "inputs/options.csv").open() as stream:
        items = list(csv.DictReader(stream))
    require(len(items) == len(status) == len(public["rows"]) == 235, "option roster")
    out = []
    for r in items:
        field, target = r["field"], r["target"]
        require(int(r["public_http"]) == status[field,target], "public replay mismatch")
        keys = {"market":["legacy.market12."+target, "legacy.market02."+target, "legacy.paired02."+target],
                "economy":["legacy.econ.FP.CPI.TOTL.ZG."+target, "wdi.FP.CPI.TOTL.ZG."+target],
                "shipping":["legacy.port."+target, "week.legacy.port."+target],
                "weather":["climate."+target+".temperature_2m_max","climate."+target+".precipitation_sum"],
                "commodity":[f"legacy.{v}."+target for v in ("pink11","pink10","pinkEarly")],
                "events":["events."+target, "week.events."+target],
                "sky":["events.ssn","events.f10.7"] if target=="sunspots" else [],
                "question":[]}[field]
        valid = [k for k in keys if k in index]
        count = quote_count[target] if field=="market" else 0
        out.append(dict(r, observation_series=valid, public_quote_count=count,
                        source_type="historical context" if valid else "public quotes only" if count else
                        "fixed policy or index" if field=="question" else
                        "location at request time" if field=="weather" and target=="custom" else
                        "ephemeris" if target=="moon" else "no matched dated series",
                        new_claim="withheld"))
    return out


def assemble(root):
    pins = inputs(root)
    records = panels(root, pins)
    index = {s["id"]: s for s in records}  # latest separately for each stable ID
    audits = [threshold.diagnostic(s) for s in records]
    paired, differences = compare.collisions(records)
    links = compare.pathways(root, index)
    case, published = market.audit(root), feeds.audit(root)
    branch = dict(history.studies(root))
    branches = {name: {p:digest(v.encode()) for p,v in files.items()} for name, files in branch.items()}
    reports = {
        "methods": upstream.audit(root),
        "source_files": pins, "options":options(root,index,published["quotes"]),
        "catalog": [{**{k:v for k,v in s.items() if k != "points"}, "first":s["points"][0][0],
                     "last":s["points"][-1][0], "count":len(s["points"]),
                     "sha256":digest(normalized(s["points"]).encode())} for s in records],
        "diagnostics": audits, "paths":links, "overlap": paired, "disagreements": differences,
        "event_revisions": events.comparisons(root), "market_history":case["markets"],
        "market_summary":case["summary"], "future":registers(root,case,branch),
        "btc_resolution": observed.btc(root), "prior_files":branches,
        "prior_decisions":{k:json.loads(v["review.json"]) for k,v in branch.items()},
        "weather_comparison":weather_comparison(published["weather"], index), **published
    }
    dates = [(s["points"][0][0],s["points"][-1][0]) for s in records]
    fields = []
    for field in sorted({s["field"] for s in audits}):
        subset = [s for s in audits if s["field"] == field]
        rates = sorted(s["confidence_pct"] for s in subset if s["confidence_pct"] is not None)
        calls = sum(s.get("calls", 0) for s in subset)
        hits = sum(s.get("hits", 0) for s in subset)
        baseline = sum(s.get("last_change_hits", 0) for s in subset)
        fields.append(dict(field=field,series_vintages=len(subset),rows=sum(x["n"] for x in subset),
                           calls=calls,hits=hits,last_change_hits=baseline,
                           descriptive_hit_pct=100*hits/calls if calls else None,
                           same_origin_baseline_pct=100*baseline/calls if calls else None,
                           evaluated=len(rates), saturated=sum(x.get("saturated",False) for x in subset),
                           nominal_lower_min=min(rates, default=None),nominal_lower_max=max(rates,default=None),
                           screens=sum(x.get("historical_screen",False) for x in subset),
                           release="withheld",causal_probability=None))
    reports["fields"] = fields
    reports["summary"] = dict(edition=1, baseline=ORIGINAL, branch=history.PIN,
        publications=len(published["publications"]), through_commit=published["publications"][-1]["commit"],
        start=min(t[0] for t in dates), end=max(t[1] for t in dates), newest_vintage=max(r["vintage"] for r in records),
        fields=len(fields), paths=len({tuple(s["path"]) for s in records}), series=len(index),
        series_vintages=len(records), rows=sum(len(s["points"]) for s in records),
        counts={c:sum(len(s["points"]) for s in records if s["cadence"]==c) for c in CADENCES},
        pathways=Counter(x["status"] for x in links), overlaps=len(paired),
        compared=sum(x["matched"] for x in paired), changes=sum(x["changed"] for x in paired),
        precision_differences=sum(x["small"] for x in paired), tests=Counter(x["reason"] for x in audits),
        with_calls=sum(x["confidence_pct"] is not None for x in audits), new_forecast_claims=0)
    return records, reports
