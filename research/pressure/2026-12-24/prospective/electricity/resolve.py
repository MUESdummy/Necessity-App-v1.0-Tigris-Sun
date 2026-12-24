"""E27 read-only source capture and offline research scoring. Never issues a product."""
import argparse
import csv
import hashlib
import json
import time
from collections import defaultdict
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path
from statistics import mean
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, build_opener

HERE = Path(__file__).resolve().parent
LEDGER = "f4161b383f0371dfbbd6b64c393230b99c6d7833fde100ced23d64e777c4d34d"
CAPTURE_DAY = date(2030, 1, 15)
METHODS = ("proxy", "last", "two_year", "three_year", "reverse_last",
           "training_majority", "no_change")


def check(condition, message):
    if not condition:
        raise ValueError(message)


def dig(data):
    return hashlib.sha256(data).hexdigest()


def ledger():
    path = HERE / "forecasts.csv"
    check(dig(path.read_bytes()) == LEDGER, "Frozen forecast mismatch")
    with path.open(encoding="utf8", newline="") as f:
        return {r["geo"] + "." + r["indicator"]: r for r in csv.DictReader(f)}


def request_url(r):
    return ("https://api.worldbank.org/v2/country/" + r["geo"]
            + "/indicator/" + r["indicator"] + "?date=2025:2027&source=2&format=json&per_page=100")


def now():
    return datetime.now(timezone.utc)


def save(path, obj):
    with path.open("x", encoding="utf8") as f:
        json.dump(obj, f, allow_nan=False, sort_keys=True, indent=2)
        f.write("\n")


def parse(raw, r):
    meta, rows = json.loads(raw, parse_float=Decimal, parse_int=Decimal)
    check(str(meta["sourceid"]) == "2" and int(meta["pages"]) == 1
          and int(meta["total"]) == len(rows) and int(meta["page"]) == 1, "Pagination/source")
    updated = date.fromisoformat(meta["lastupdated"])
    check(updated <= CAPTURE_DAY, "Post-window publication")
    values = {}
    for x in rows:
        check(x["countryiso3code"] == r["geo"] and x["indicator"]["id"] == r["indicator"],
              "Identity mismatch")
        year = x["date"]
        check(year in {"2025", "2026", "2027"} and year not in values, "Duplicate or invalid year")
        v = x["value"]
        check(v is None or (isinstance(v, Decimal) and v.is_finite()), "Non-numeric value")
        values[year] = v
    check(set(values) == {"2025", "2026", "2027"}, "Unexpected series shape")
    return updated.isoformat(), values


class Direct(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def capture(folder):
    check(now().date() == CAPTURE_DAY, "Capture only on 2030-01-15 UTC")
    folder.mkdir(parents=True, exist_ok=True)
    client = build_opener(Direct)
    for key, r in ledger().items():
        if r["status"] == "missing_2025":
            continue
        d = folder / key
        d.mkdir(exist_ok=True)
        if (d / "accepted.json").exists():
            continue
        for attempt in range(1, 4):
            clock = now()
            check(clock.date() == CAPTURE_DAY, "Capture window closed")
            request = request_url(r)
            stem = clock.strftime("%H%M%S%f")
            entry = {"requested": clock.isoformat(), "url": request, "key": key}
            raw = b""
            ok = False
            try:
                with client.open(request, timeout=30) as response:
                    raw = response.read()
                    entry["http"] = response.status
                    check(response.status == 200 and response.geturl() == request, "Transport")
                    entry["updated"], _ = parse(raw, r)
                    ok = True
            except HTTPError as exc:
                entry["http"] = exc.code
                raw = exc.read()
            except (ValueError, KeyError, TypeError, URLError, OSError) as exc:
                entry["error"] = str(exc)
            entry["retrieved"] = now().isoformat()
            ok = ok and datetime.fromisoformat(entry["retrieved"]).date() == CAPTURE_DAY
            entry.update(raw=stem+".bin", sha256=dig(raw), accepted=ok)
            with (d / entry["raw"]).open("xb") as f:
                f.write(raw)
            save(d / (stem + ".json"), entry)
            if ok:
                save(d / "accepted.json", entry)
                break
            time.sleep(attempt)
        time.sleep(0.5)


def outcome(folder, key, r):
    d = folder/key
    attempts = sorted(d.glob("[0-9]*.json"))
    valid = [(p, json.loads(p.read_text())) for p in attempts]
    accepted = [(p, q) for p, q in valid if q["accepted"]]
    if not accepted:
        return dict(status="unresolved")
    first, entry = accepted[0]
    check(len(accepted) == 1 and json.loads((d/"accepted.json").read_text()) == entry,
          "Repeated or inconsistent capture")
    check(entry["key"] == key and entry["url"] == request_url(r)
          and entry["http"] == 200 and entry["raw"] == first.stem+".bin", "Capture identity")
    start, end = [datetime.fromisoformat(entry[k]) for k in ("requested", "retrieved")]
    check(all(t.tzinfo == timezone.utc and t.date() == CAPTURE_DAY for t in [start, end])
          and start <= end, "Invalid time")
    raw = (d / entry["raw"]).read_bytes()
    check(dig(raw) == entry["sha256"], "Capture digest")
    updated, values = parse(raw, r)
    check(updated == entry["updated"], "Release mismatch")
    if values["2027"] is None:
        return dict(status="missing_2027")
    review_path = d/"review.json"
    if not review_path.exists():
        return dict(status="review_required")
    record = json.loads(review_path.read_text())
    check(record["sha256"] == entry["sha256"] and record["unit"] == r["unit"]
          and all(str(record[k]).strip() for k in ["reviewer", "evidence", "first_release"]),
          "Incomplete review")
    if record["comparable"] is not True:
        return dict(status="quarantined")
    v = values["2027"]
    base = Decimal(r["reference_2025"])
    revised = values["2025"]
    return dict(status="observed", value_2027=str(v), direction=int(v > base)-int(v < base),
                revised_2025=None if revised is None else str(revised),
                revised_direction=None if revised is None else int(v > revised)-int(v < revised))


def metrics(rows, field="direction"):
    rows = [r for r in rows if r.get(field) is not None]
    if not rows:
        return {"n": 0, "comparison": "unresolved"}
    hit = lambda r, method: int(int(r[method])*r[field] > 0)
    diffs = defaultdict(list)
    for r in rows:
        diffs[r["geo"]].append(hit(r, "proxy")-hit(r, "last"))
    d = [x for group in diffs.values() for x in group]
    return dict(n=len(rows), countries=len(diffs), paired_wins=d.count(1), paired_losses=d.count(-1),
                proxy_minus_last=mean(d), country_balanced=mean(mean(x) for x in diffs.values()),
                positive_primary_difference=mean(d) > 0,
                hits={k: sum(hit(r, k) for r in rows) for k in METHODS},
                exact_matches={k: sum(int(r[k]) == r[field] for r in rows) for k in METHODS})


def selectivity(rows):
    result = {}
    for label, issued in [("issued", True), ("other", False)]:
        use = [r for r in rows if (r["status"] == "issued") == issued and
               r["three_year"] in ("1", "-1") and int(r["training_n"] or 0) >= 8]
        done = [r for r in use if "direction" in r]
        result[label] = dict(eligible=len(use), resolved=len(done),
                             hits=sum(int(r["three_year"])*r["direction"] > 0 for r in done))
    return result


def score(folder):
    check(now().date() > CAPTURE_DAY, "Final scoring only after the capture day")
    rows = []
    for key, r in ledger().items():
        if r["status"] == "missing_2025":
            continue
        result = outcome(folder, key, r)
        rows.append(dict(r, observation=result.pop("status"), **result))
    calls = [r for r in rows if r["status"] == "issued"]
    exclusions = {}
    for col in ["geo", "indicator"]:
        for label in sorted({r[col] for r in calls}):
            exclusions[label] = metrics([r for r in calls if r[col] != label])
    exclusions["coal_and_gas"] = metrics([r for r in calls if r["measure"] not in ("coal","natural_gas")])
    exclusions["IEA"] = metrics([r for r in calls if r["measure"] == "access"])
    return dict(release="WITHHOLD", ledger_sha256=LEDGER, primary=metrics(calls), issued=len(calls),
                revised=metrics(calls, "revised_direction"), omissions=exclusions,
                selection=selectivity(rows), by_indicator={i: selectivity([r for r in rows
                if r["indicator"] == i]) for i in sorted({r["indicator"] for r in ledger().values()})},
                rows=rows)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("action", choices=["capture", "score"])
    cli.add_argument("folder", type=Path)
    args = cli.parse_args()
    if args.action == "capture":
        capture(args.folder)
    else:
        print(json.dumps(score(args.folder), indent=2, sort_keys=True, allow_nan=False))
