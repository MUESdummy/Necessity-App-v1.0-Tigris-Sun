"""New public captures and older physical measurements. No authenticated sources."""
import calendar
from collections import defaultdict
import csv
from datetime import datetime, timedelta, timezone, date
from decimal import Decimal
import gzip
import hashlib
import io
import json
import math
from pathlib import Path
import runpy
import sys
from urllib.parse import parse_qs, urlsplit, urlencode

from history import RAW, ROOT, fetch, require, save, studies, receipts

UTC = timezone.utc
BTC = "examples/research/btc-2026-12-07"
TREASURY = "https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/debt_to_penny"
CANDLE = ("https://api.exchange.coinbase.com/products/BTC-USD/candles?"
          "start=2026-12-21T00%3A00%3A00Z&end=2026-12-22T00%3A00%3A00Z&granularity=86400")
WEATHER = "https://archive-api.open-meteo.com/v1/archive?"
SPECS = {"temperature_2m_max": ("Heat", "°C"), "precipitation_sum": ("Water", "mm")}
DEBT = {"debt_held_public_amt": "Held by public", "intragov_hold_amt": "Intragovernmental",
        "tot_pub_debt_out_amt": "Total outstanding"}


def sha(data):
    return hashlib.sha256(data.encode()).hexdigest()


def source(url):
    text = fetch(url).decode()
    return {"url": url, "at": datetime.now(UTC).isoformat(), "sha256": sha(text), "raw": text}


def unpack(row):
    require(sha(row["raw"]) == row["sha256"], "source SHA-256")
    return json.loads(row["raw"])


def cities(root):
    initial = next(receipts(root))
    for name, record in sorted(json.loads(initial["files"]["forecasts.json"])["forecasts"].items()):
        query = parse_qs(urlsplit(record["forecastUrl"]).query)
        yield name, {k: query[k][0] for k in ("latitude", "longitude", "timezone")}


def btc(root):
    receipt = json.loads((root / BTC / "forward-receipt.json").read_bytes())
    row = json.loads(gzip.decompress((root / RAW / "btc.json.gz").read_bytes()))
    require(row["url"] == CANDLE, "candle contract")
    result = runpy.run_path(str(root / BTC / "score.py"))["score"](
        receipt, unpack(row), datetime.fromisoformat(row["at"]))
    require(result["status"] == "observed", "immature target")
    return dict(result, checked=row["at"], source=CANDLE, sha256=row["sha256"],
                policy="Single prior research receipt. Actual-denominator convention. No issuance.")


def historical(root):
    tables = dict(studies(root))
    specs = [
        ("field-constraints", "funding/funding", "Finance", "Overnight US money markets",
         [("SOFR", "%"), ("EFFR", "%"), ("SOFRVOL", "USD billions"), ("EFFRVOL", "USD billions")]),
        ("field-constraints", "energy/us_gas", "Energy", "US gas stocks",
         [(k+"_mmcf","million cubic feet") for k in ("working","salt","non_salt")]),
        ("field-constraints", "energy/crude", "Energy", "US oil stocks",
         [(k+"_kb","thousand barrels") for k in ("commercial","spr","total")]),
        ("transmission", "cpi", "Households", "US consumer prices", [
            ("index", "index"), ("headline", "annual %"), ("core", "annual %"), ("energy", "annual %")]),
        ("transmission", "crude_use", "Energy", "US refinery input", [("input_kbd", "thousand barrels/day")]),
        ("transmission", "gas", "Energy", "US underground storage",
         [("injection", "million cubic feet"), ("withdrawal", "million cubic feet")]),
        ("transmission", "vix", "Financial risk", "Equity volatility", [("close", "VIX points")]),
        ("release", "gas/gas_monthly", "Energy", "US natural gas",
         [(x + "_mmcf", "million cubic feet") for x in ["dry_production", "consumption", "imports", "exports"]]),
        ("release", "oil/crude_monthly", "Energy", "US crude oil",
         [(x + "_kb", "thousand barrels") for x in ["production", "exports", "imports"]]),
    ]
    for study, name, domain, sub, fields in specs:
        path = f"data/{name}.csv"
        rows = list(csv.DictReader(io.StringIO(tables[study][path])))
        for field, unit in fields:
            points = []
            for r in rows:
                if r[field] == "":
                    continue
                if "month" in r:
                    y, m = map(int, r["month"].split("-"))
                    day = date(y, m, calendar.monthrange(y, m)[1]).isoformat()
                else:
                    day = r["date"]
                points.append([day, float(r[field])])
            yield dict(id=f"study.{name.split('/')[-1]}.{field}", path=[domain, sub, field],
                       vintage="2026-12-13", source=str(RAW / (study + ".json.gz")), unit=unit,
                       cadence="session" if name in {"vix", "funding/funding"} else "monthly", geo="USA", points=points,
                       note=path + " in the December branch. See archived definitions and publication dates.")


def fiscal_url(today):
    query = dict(fields="record_date," + ",".join(DEBT), sort="record_date",
                 filter=f"record_date:gte:2020-01-01,record_date:lte:{today-timedelta(days=1)}")
    query["page[size]"] = 10000
    return TREASURY + "?" + urlencode(query)


def daily(inputs, vintage, file, locations):
    today = date.fromisoformat(vintage)
    require(inputs.keys() == {"treasury", *locations}, "incomplete capture")
    for name, row in sorted(inputs.items()):
        obj = unpack(row)
        require(row["at"][:10] == vintage, "mixed vintage")
        if name == "treasury":
            require(row["url"] == fiscal_url(today), "treasury URL")
            data = obj["data"]
            require(len(data) == obj["meta"]["total-count"] == obj["meta"]["count"] > 0
                    and obj["meta"]["total-pages"] == 1, "incomplete Treasury page")
            days = [date.fromisoformat(r["record_date"]) for r in data]
            require(days[0] == date(2020,1,2) and 0 < (today-days[-1]).days <= 7
                    and all(0 < (b-a).days <= 7 for a,b in zip(days,days[1:])), "Treasury date gap")
            for r in data:
                a, b, total = [Decimal(r[k]) for k in DEBT]
                require(min(a, b) >= 0 and abs(a+b-total) <= Decimal("0.01"), "Treasury identity")
            for key, label in DEBT.items():
                yield dict(id="fiscal." + key, path=["Public finance", "US federal debt", label],
                           geo="USA", unit="USD", cadence="daily", source=file, vintage=vintage,
                           points=[[r["record_date"], float(r[key])] for r in data],
                           note="Treasury Fiscal Data. Reporting dates only. Raw decimal cents preserved in source.")
        else:
            loc = locations[name]
            params = parse_qs(urlsplit(row["url"]).query)
            require(row["url"].startswith(WEATHER) and params["models"] == ["era5"]
                    and all(params[k] == [v] for k,v in loc.items())
                    and obj["timezone"] == loc["timezone"]
                    and all(abs(float(loc[k]) - obj[k]) < .25 for k in ("latitude", "longitude")),
                    "reanalysis grid")
            data = obj["daily"]
            first = date.fromisoformat(params["start_date"][0])
            last = date.fromisoformat(params["end_date"][0])
            require(first == date(2020,1,1) and last == today - timedelta(days=10)
                    and data["time"] == [(first + timedelta(days=i)).isoformat()
                                     for i in range((last-first).days+1)], "reanalysis dates")
            for key, (variable, unit) in SPECS.items():
                points = [[d, v] for d, v in zip(data["time"], data[key], strict=True) if v is not None]
                require(obj["daily_units"][key] == unit and len(points) == len(data["time"]) and
                        all(type(v) in (int,float) and (-100 <= v <= 70 if unit == "°C" else v >= 0) and math.isfinite(v)
                            for _,v in points), "reanalysis unit or value")
                yield dict(id=f"climate.{name}.{key}", path=["Climate", variable, key],
                           geo=name, unit=unit, cadence="daily", source=file, vintage=vintage, points=points,
                       note="ERA5 via Open-Meteo. Gridded reanalysis, local day " + loc["timezone"] +
                           ". Not a station observation. Nulls excluded.")


def series(root):
    yield from historical(root)
    locations = dict(cities(root))
    for f in sorted((root / RAW / "daily").glob("*.json.gz")):
        yield from daily(json.loads(gzip.decompress(f.read_bytes())), f.name[:10],
                         str(f.relative_to(root)), locations)


def refresh(root):
    today = datetime.now(UTC).date()
    candle = root / RAW / "btc.json.gz"
    if not candle.exists():
        record = source(CANDLE)
        scorer = runpy.run_path(str(root / BTC / "score.py"))["score"]
        scorer(json.loads((root / BTC / "forward-receipt.json").read_bytes()), unpack(record), datetime.now(UTC))
        save(candle, record)
    btc(root)
    locations = dict(cities(root))
    file = RAW / "daily" / (today.isoformat() + ".json.gz")
    if (root / file).exists():
        print("Today's capture exists")
        return
    start = "2020-01-01"
    end = (today - timedelta(days=10)).isoformat()
    data = {"treasury": source(fiscal_url(today))}
    for name, loc in locations.items():
        data[name] = source(WEATHER + urlencode(dict(loc, daily=",".join(SPECS), models="era5",
                                                    start_date=start, end_date=end)))
    rows = list(daily(data, today.isoformat(), str(file), locations))
    require(all(pts["points"] == sorted(pts["points"]) and
                len(set(d for d, _ in pts["points"])) == len(pts["points"]) for pts in rows), "order")
    save(root / file, data)
    print(len(rows), "validated climate and Treasury panels")


if __name__ == "__main__":
    if sys.argv[1:] == ["refresh"]:
        refresh(ROOT)
    elif sys.argv[1:] == ["verify"]:
        print(btc(ROOT)["status"], len(list(series(ROOT))))
    else:
        sys.exit("choose refresh or verify")
