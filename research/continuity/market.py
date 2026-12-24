"""Offline reconciliation of the December 2026 price study. No forecast issuance."""
import csv
import hashlib
import io
import json
import math
from collections import Counter, defaultdict
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from fractions import Fraction
from pathlib import Path
from statistics import fmean

STUDY = "examples/research/ent-v2-2026-12-12"
BASE = "public/validation/threshold-comparisons-2026-12-12.json"
CALENDAR = "lib/core/listing-closures.json"
MAPPING = "public/ent-bundle/market-application-v2.json"
INVENTORY = "public/ent-bundle/manifest.json"
FREEZE = "c2ca7871d24a3051fade8e9215e7e106f1675b4e"
PINS = {
    BASE: "a65a14d58b00cab8d78ac8fa8709bd6789a725ab94406bce65c10f3f342c0548",
    CALENDAR: "203d8b2de0ee32fb4dfb86b3566ad7212c88605fc1a7fc6addfbf5ae7cc87826",
    MAPPING: "48beebd89404a0980a777564dde4a4dab4526bd5855a5f19854f5841ebc91421",
    INVENTORY: "79a140ee1be37d561b124ac2eb4a8c431907c45b74d8713d593479ed346129f8",
    STUDY + "/summary.json": "0edc44a19f6dff7587d220de8535393f79211aec32eab4c05a8382cf5ff675d1",
}
MODELS = ("noChange", "standard", "ratio", "hinge", "ent", "placebo", "dynamics", "analog")
# Only the full US closures intersecting this study's listed-market windows.
US = frozenset("2026-02-16 2026-04-03 2026-05-25 2026-06-19 2026-07-03 "
               "2026-09-07 2026-11-26 2026-12-25 2027-01-01".split())


def require(ok, field):
    if not ok:
        raise ValueError(f"Frozen market evidence disagrees on {field}")


def verify_bytes(raw, expected, path):
    require(hashlib.sha256(raw).hexdigest() == expected, path)
    return raw


def index(records, key="symbol"):
    data = {r[key]: r for r in records}
    require(len(data) == len(records), f"unique {key}")
    return data


def joint(estimate, actual, low, high):
    """Use the reported decimals as exact fractions, including both endpoints."""
    try:
        f, y, lo, hi = (Fraction(Decimal(str(v))) for v in (estimate, actual, low, high))
    except (InvalidOperation, OverflowError, ValueError) as exc:
        raise ValueError("Invalid price") from exc
    require(y > 0 and 0 < lo <= f <= hi, "positive price and ordered range")
    return lo <= y <= hi and 100 * abs(f - y) <= 12 * f


def _counts(hits, n):
    require(type(hits) is int and type(n) is int and n > 0 and 0 <= hits <= n, "counts")


def wilson(hits, n):
    """Lower 95% one-sided score limit, as a fraction. Dependence can invalidate coverage."""
    _counts(hits, n)
    if not hits:
        return 0.
    z = 1.6448536269514722
    # Invert the score test, rationalizing the smaller root to avoid cancellation.
    return hits**2 / (n * (hits + z*z/2 + z * math.sqrt(hits * (1 - hits/n) + z*z/4)))


def screen(hits, n, rolling_hits, rolling_count):
    _counts(rolling_hits, rolling_count)
    _counts(hits, n)
    if rolling_count < 200:
        return None, False
    lower = wilson(hits, n)
    return 100 * lower, lower > .70 and 10 * rolling_hits > 7 * rolling_count


def state(tau, threshold):
    require(math.isfinite(tau) and tau > 0 and math.isfinite(threshold) and threshold > 1,
            "financial score and positive cutoff above one")
    return tau / threshold, tau >= threshold


def validate_event(above, attain, cross):
    require(attain in (0, 1) and cross in (0, 1) and cross <= attain and (above or attain == cross),
            "origin side, subsequent attainment and crossing")


def contiguous(old, new):
    require(old["target"] == new["origin"] and Decimal(old["actual"]) == Decimal(new["reference"]),
            "unbroken, disjoint target windows and close continuity")


def _check_period(ref, origin, target, calendar):
    day = timedelta(days=1)
    start, end = map(date.fromisoformat, (origin, target))
    require(start < end, "forward chronology")
    if ref["group"] == "crypto":
        require(end - start == 15 * day, "crypto horizon")
        return
    key = {"IOZ.AX": "XASX", "XIU.TO": "XTSE"}.get(ref["symbol"])
    holidays = calendar["closures"][key] if key else US
    require(calendar["start"] <= origin < target <= calendar["end"] if key
            else "2026-02-01" <= origin < target <= "2027-01-06", "calendar support")

    def open_session(d):
        return d.weekday() < 5 and d.isoformat() not in holidays

    # For listings the cutoff follows the represented local session date by one day.
    require(open_session(start - day) and open_session(end - day), "session dates")
    require(sum(open_session(start + i * day) for i in range((end-start).days)) == 15,
            "listing horizon")


def _lineage(ref, decision, inv, frozen, calendar):
    s = ref["symbol"]
    require(frozen["asOf"] == ref["referenceUTC"] == ref["lastResolutionUTC"],
            s + " reference date")
    require(date(1970, 1, 1) + timedelta(milliseconds=inv["referenceAt"]) ==
            date.fromisoformat(frozen["asOf"]) and inv["referenceAt"] % 86400000 == 0,
            s + " UTC cutoff")
    require(frozen["venue"] == ref["provider"] == inv["historyProvider"], s + " venue")
    require(frozen["currency"] == {"IOZ.AX": "AUD", "XIU.TO": "CAD"}.get(s, "USD"),
            s + " currency")
    require(frozen["unit"] == ("calendar days" if ref["group"] == "crypto" else "trading sessions"),
            s + " calendar unit")
    _check_period(ref, frozen["asOf"], frozen["target"], calendar)
    sources = inv["sources"]
    encoded = json.dumps(sources, separators=(",", ":"), ensure_ascii=False).encode()
    require(frozen["panelHash"] == decision["panelHash"] and
            frozen["inputsHash"] == inv["inputsHash"] == hashlib.sha256(encoded).hexdigest(),
            s + " panel identity")
    require(len(index(sources, "id")) == ref["indicators"] and
            len({src["group"] for src in sources}) == ref["groups"] == inv["groupCount"],
            s + " indicator and family counts")
    require(inv["historicalVintagesVerified"] is False and inv["availability"] == "modeled-lags",
            s + " release assumptions")
    for src in sources:
        require(0 <= src["lagDays"] and
                src["observationAt"] + src["lagDays"] * 86400000 <= inv["referenceAt"],
                s + " modeled availability")
    require(frozen["eligibility"] == "withheld" and set(frozen["prices"]) == set(MODELS) and
            all(0 < x < math.inf for x in frozen["prices"].values()), s + " frozen prices")
    return {
        "symbol": s, "venue": frozen["venue"], "currency": frozen["currency"],
        "as_of": frozen["asOf"], "target": frozen["target"], "unit": frozen["unit"],
        "horizon": 15, "panel_sha256": frozen["panelHash"], "inputs_sha256": inv["inputsHash"],
        "claim": "withheld", "outcome": None, "source": STUDY + "/forecasts.json",
        "freeze_commit": FREEZE,
    }


def _compare(observed, reported, field, tolerance=1e-10):
    require(math.isclose(observed, reported, abs_tol=tolerance, rel_tol=1e-12), field)


def _score(ref, rows, inv, frozen, calendar):
    s = ref["symbol"]
    n = len(rows)
    require(n == ref["cases"] == frozen["priorResolved"] and n > 0, s + " denominators")
    require(rows[0]["origin"] == ref["firstOriginUTC"] and rows[-1]["target"] == frozen["asOf"] and
            float(rows[-1]["actual"]) == frozen["prices"]["noChange"], s + " endpoints")
    kappa, losses, events, cooccurrence = [], [], Counter(), Counter()
    errors, brier_terms = defaultdict(list), defaultdict(list)
    for i, r in enumerate(rows):
        _check_period(ref, r["origin"], r["target"], calendar)
        if i:
            contiguous(rows[i-1], r)
        k, above = state(float(r["tau"]), float(r["threshold"]))
        kappa.append(k)
        require(int(r["above"]) == above and -1 <= float(r["memory"]) <= 1 and
                int(r["residence"]) > 0, s + " threshold state")
        attain, cross = int(r["attain"]), int(r["cross"])
        validate_event(above, attain, cross)
        hit = joint(r["ent"], r["actual"], r["rangeLow"], r["rangeHigh"])
        y, lo, hi, original = map(float, (r["actual"], r["rangeLow"], r["rangeHigh"], r["reference"]))
        require(original > 0 and float(r["noChange"]) == original, s + " unchanged control")
        events.update({"above": int(above), "attain": attain, "cross": cross,
                       "joint_hits": int(hit), "range_hits": int(lo <= y <= hi)})
        label = "at_or_above" if above else "below"
        cooccurrence[label] += 1
        cooccurrence[label + "_and_joint_hit"] += int(hit)
        losses.append((hi - lo + 10 * max(0, lo - y, y - hi)) / original)
        for method in MODELS:
            estimate = float(r[method])
            require(0 < estimate < math.inf, s + " finite prices")
            errors[method].append(100 * abs(estimate - y) / y)
        p = float(r["probability"])
        distinct = int(r["distinct"])
        require(1 <= int(r["disjoint"]) <= distinct and int(r["paths"]) == 10000,
                s + " analog denominators")
        _compare(p * distinct, round(p * distinct), s + " observed path fraction")
        for model, prob in (("conditional", p), ("historical", float(r["baseProbability"])), ("never", 0)):
            require(0 <= prob <= 1, s + " probability support")
            brier_terms[model].append((prob - attain)**2)
    require(events["above"] == ref["aboveOrAtThreshold"] and
            events["joint_hits"] == ref["jointHits"] and
            events["range_hits"] == ref["rangeHits"]["ent"], s + " historical counts")
    mape = {m: fmean(errors[m]) for m in MODELS}
    for m in MODELS:
        _compare(mape[m], frozen["pastErrors"][m], s + " " + m)
        if m in ref["mapePercent"]:
            _compare(mape[m], ref["mapePercent"][m], s + " rounded " + m, 5.1e-9)
    _compare(fmean(losses), ref["intervalLoss"]["ent"], s + " scaled interval loss", 5.1e-9)
    rolling_hits, count = ref["rollingJointHits"], ref["rollingOrigins"]
    lower, eligible = screen(events["joint_hits"], n, rolling_hits, count)
    if lower is None:
        require(ref["historicalLowerPercent"] is None, s + " insufficient starts")
    else:
        _compare(lower, ref["historicalLowerPercent"], s + " rounded Wilson lower", 5.1e-7)
    require(not eligible and ref["decision"] == ("insufficient rolling origins" if count < 200
                                                else "below gate"), s + " historical decision")
    brier = {m: fmean(values) for m, values in brier_terms.items()}
    # Co-occurrence describes the same dated rows. It is not a test of necessity or causation.
    return {
        "symbol": s, "group": ref["group"], "venue": ref["provider"], "cases": n,
        "first_origin": rows[0]["origin"], "last_resolution": rows[-1]["target"],
        "rolling_count": count, "rolling_hits": rolling_hits, "rolling_pct": 100 * rolling_hits / count,
        **events, "joint_pct": 100 * events["joint_hits"] / n,
        "lower95_pct": lower, "eligible": eligible, "decision": ref["decision"],
        "prices": {"mape_pct": mape, "ent_interval_loss": fmean(losses)},
        "kappa_min": min(kappa), "kappa_max": max(kappa), "brier": brier,
        "origin_state_vs_joint": dict(cooccurrence), "mixed_signal_families": inv["mixedGroups"],
        "inputs": [src["id"] for src in inv["sources"]], "historical_vintages_verified": False,
    }


def _date_sensitivity(by_symbol):
    """Delete each start date jointly across markets and retain the original market weights."""
    differences = {}
    for symbol, rows in by_symbol.items():
        differences[symbol] = {
            r["origin"]: (float(r["probability"]) - int(r["attain"]))**2 - int(r["attain"])
            for r in rows
        }
        require(len(differences[symbol]) == len(rows) > 1, symbol + " date deletion support")
    days = sorted({day for series in differences.values() for day in series})
    return {day: fmean(fmean(value for origin, value in series.items() if origin != day)
                       for series in differences.values()) for day in days}


def audit(root: Path) -> dict:
    """Verify committed bytes and compare independent calculations with both published editions."""
    def raw(path, digest):
        return verify_bytes((root / path).read_bytes(), digest, path)

    docs = {path: json.loads(raw(path, digest)) for path, digest in PINS.items()}
    base, summary = docs[BASE], docs[STUDY + "/summary.json"]
    require(docs[MAPPING]["modelInventory"]["sha256"] == PINS[INVENTORY] and
            docs[INVENTORY]["main"]["revision"] == base["entRevision"], "v6 provenance")
    require(set(summary["hashes"]) == {"cases.csv", "forecasts.json", "sources.json"}, "study files")
    pins = {STUDY + "/" + name: h for name, h in summary["hashes"].items()}
    data = {name: raw(name, digest) for name, digest in pins.items()}
    freeze = json.loads(data[STUDY + "/forecasts.json"])
    sources = json.loads(data[STUDY + "/sources.json"])
    require(freeze["protocol"] == "ent-v2-shadow-1" and
            freeze["sourceCapture"] == base["sources"]["combinedCapture"]["sha256"] and
            freeze["transactionCapture"] == sources["direct"]["fingerprint"], "capture identity")
    rows = list(csv.DictReader(io.StringIO(data[STUDY + "/cases.csv"].decode()), strict=True))
    by_symbol = defaultdict(list)
    for row in rows:
        by_symbol[row["symbol"]].append(row)
    refs = index(base["rows"])
    forecasts, decisions = index(freeze["forecasts"]), index(sources["decisions"])
    inventory = index(sources["inventory"], "instrument")
    active = {s for s in refs if refs[s]["status"] == 200}
    require(refs.keys() == decisions.keys() and
            all(refs[s]["status"] == decisions[s]["status"] for s in refs), "catalog decisions")
    require(active == forecasts.keys() == inventory.keys() == by_symbol.keys(), "matched symbols")
    markets, future = [], []
    for s in sorted(active):
        future.append(_lineage(refs[s], decisions[s], inventory[s], forecasts[s], docs[CALENDAR]))
        markets.append(_score(refs[s], by_symbol[s], inventory[s], forecasts[s], docs[CALENDAR]))
    excluded = [{"symbol": s, "status": ref["status"], "reason": ref["decision"]}
                for s, ref in refs.items() if s not in active]
    event_dates = Counter(r["origin"] for r in rows if int(r["attain"]))
    totals = {name: sum(m[name] for m in markets) for name in
              ("cases", "joint_hits", "rolling_count", "rolling_hits", "eligible", "above", "attain", "cross")}
    mape = {k: fmean(m["prices"]["mape_pct"][k] for m in markets) for k in MODELS}
    brier = {k: fmean(m["brier"][k] for m in markets) for k in ("conditional", "historical", "never")}
    for key, value in mape.items():
        _compare(value, summary["meanMarketMape"][key], key)
    for key, value in brier.items():
        _compare(value, summary["brier"][key], key)
    dates = len({r["origin"] for r in rows})
    checked = {"markets": len(markets), "origins": totals["cases"], "dates": dates,
               "productionEligible": totals["eligible"], **{k: totals[k] for k in ("above", "attain", "cross")}}
    require(all(summary[k] == v for k, v in checked.items()), "study totals")
    checks = {"attempted": len(refs), "returned": len(markets),
              "turnoverRefused": sum(e["status"] == 422 for e in excluded),
              "unavailable": sum(e["status"] == 503 for e in excluded),
              "indicatorRows": sum(len(m["inputs"]) for m in markets),
              "windowCount": totals["cases"], "rollingCount": totals["rolling_count"],
              "jointHits": totals["joint_hits"], "copperEligible": totals["eligible"],
              "aboveOrAtThreshold": totals["above"]}
    require(all(base["summary"][k] == v for k, v in checks.items()), "comparison totals")
    return {"markets": markets, "future": future, "summary": {
        **totals, "markets": len(markets), "origin_dates": dates, "excluded": excluded,
        "mean_market_mape_pct": mape, "brier": brier, "attain_by_origin": dict(sorted(event_dates.items())),
        "conditional_minus_never_brier_omitting_origin": _date_sensitivity(by_symbol),
        "release": "withheld", "decision_basis": "historical screen only",
        "rolling_evidence": "published counts only, overlapping windows",
        "historical_vintages_verified": False, "pins": PINS | pins,
        "protocol": freeze["protocol"], "design": freeze["design"], "freeze_commit": FREEZE,
    }}


if __name__ == "__main__":
    print(json.dumps(audit(Path(__file__).resolve().parents[2]), sort_keys=True, allow_nan=False))
