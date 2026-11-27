"""Check four public research journeys without creating or spending a wallet credit."""
import argparse
import getpass
import json
import time
import urllib.error
import urllib.request
from urllib.parse import urlsplit


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class Visitor:
    def __init__(self, origin, service_token):
        self.origin = origin.rstrip("/")
        self.client = urllib.request.build_opener(NoRedirect)
        self.durations = []
        if service_token:
            self.client.addheaders = [("OAI-Sites-Authorization", "Bearer " + service_token)]

    def request(self, path, payload=None, expected=200):
        headers = {"Accept": "application/json"}
        body = None
        if payload is not None:
            body = json.dumps(payload).encode()
            headers.update({"Origin": self.origin, "Content-Type": "application/json"})
        request = urllib.request.Request(self.origin + path, data=body, headers=headers)
        started = time.monotonic()
        try:
            response = self.client.open(request, timeout=55)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            data = json.load(response)
            if response.status != expected:
                message = data.get("error") or data.get("title") or "unexpected status"
                raise ValueError(f"{path} HTTP {response.status}: {message}")
            self.durations.append(time.monotonic() - started)
            return data


def check(origin, symbol, group, event, service_token=None, all_fields=False):
    visitor = Visitor(origin, service_token)
    visitor.request("/api/demo", expected=401)
    listing = visitor.request("/api/trial/markets")["markets"]
    assert any(row["symbol"] == symbol and row["group"] == group for row in listing)
    visitor.request("/api/trial/explore", {"instrument": "unlisted"}, expected=400)
    start = time.monotonic()
    result = visitor.request("/api/trial/explore", {"instrument": symbol})["forecast"]
    elapsed = round(time.monotonic() - start, 1)
    assert result["instrument"] == symbol and result["fit"]["protocol"] == "rolling-origin"
    assert 0 < result["lower"] <= result["estimate"] <= result["upper"]
    assert result["referenceAt"] <= result["issuedAt"] < result["maturesAt"]
    assert all(case["resolvesAt"] <= result["referenceAt"] for case in result["backtest"]["cases"])
    assert result["research"]["checks"] and len(result["scenarios"]) >= 4
    paired = result["backtest"]["diagnostics"]
    cases = result["backtest"]["cases"]
    def direction(value, reference):
        return (value > reference) - (value < reference)
    hits = sum(direction(c["ent"]["estimate"], c["reference"]) == direction(c["actual"], c["reference"]) for c in cases)
    assert paired["cases"] == len(cases) and paired["directionHits"] == hits
    for name, key in [("versusStandard", "standard"), ("versusNoChange", "noChange")]:
        summary = paired[name]
        assert sum(summary[k] for k in ("closer", "tied", "farther")) == len(cases)
        gain = result["backtest"][key]["mape"] - result["backtest"]["ent"]["mape"]
        assert abs(summary["meanGainPp"] - gain) < 1e-9
    review = result["evidenceReview"]
    assert review["seriAssessment"] == "unmeasured"
    assert set(review["numericalInputs"]) == {source["id"] for source in result["sources"]}
    assert set(review["contextUnavailable"]) == {check["source"] for check in result["research"]["checks"] if check["status"] == "unavailable"}
    event_result = visitor.request("/api/events?target=" + event)
    assert event_result["target"] == event and event_result["cases"] == 16
    assert event_result["observed"] > 0 and event_result["observedEnd"] < event_result["targetStart"]
    if all_fields:
        # Each pass opens fresh public endpoints. No stored wallet or result is needed.
        selections = {
            "SPY": ("gold", "GLOBAL", "USA", "labor-parity", "morgan-1881s"),
            "ETH": ("silver", "SAU", "BRA", "income-gini", "charizard-8"),
            "AAPL": ("copper", "CHN", "USA", "bottom-fifth", "pokemon-red"),
            "TLT": ("wheat", "USA", "USA", "representation", "gmt-126710"),
        }
        commodity, region, country, metric, collectible = selections[symbol]
        report = visitor.request("/api/commodities?target=" + commodity)
        assert report["id"] == commodity and 0 < report["lower"] <= report["upper"]
        assert 0 <= report["hits"] <= report["count"] and report["count"] >= 12
        assert report["referenceMonth"] < report["targetMonth"] and report["baselineMape"] >= 0
        geopolitical = visitor.request("/api/geopolitics?region=" + region)
        assert geopolitical["region"] == region and geopolitical["latest"] < geopolitical["target"]
        assert geopolitical["cases"] == 36 and 0 <= geopolitical["coverage"] <= 36
        assert geopolitical["flatMae"] >= 0 and len(geopolitical["analogs"]) == 12
        assert len(geopolitical["context"]) == 2
        equality = visitor.request("/api/societal?country=" + country + "&metric=" + metric)
        assert equality["country"] == country and equality["metric"] == metric
        assert equality["latest"]["year"] < equality["targetYear"]
        assert equality["estimate"] is not None and equality["validation"]["unchangedMae"] >= 0
        assert 6 <= len(equality["validation"]["cases"]) <= 20
        sales = visitor.request("/api/collectibles", {"id": collectible, "sales": [], "attested": False})
        assert isinstance(sales["sales"], list) and sales["dates"] >= 1
        assert all(x["origin"] == "archive" and x["usd"] > 0 for x in sales["sales"])
        if symbol == "TLT":
            thin = visitor.request("/api/collectibles", {"id": "daytona-126500", "sales": [], "attested": False})
            assert thin["dates"] < 3 and thin["estimate"] is None
        visitor.request("/api/geopolitics?region=unlisted", expected=400)
        visitor.request("/api/societal?country=unlisted&metric=income-gini", expected=400)
        visitor.request("/api/collectibles", {"id": "unlisted", "sales": []}, expected=400)
        print(json.dumps({"pass": symbol, "commodity": commodity, "commodity_cases": report["count"],
                          "geopolitical": region, "monthly_cases": geopolitical["cases"],
                          "societal": [country, metric], "societal_cases": len(equality["validation"]["cases"]),
                          "collectible": collectible, "sale_dates": sales["dates"],
                          "issued_valuation": sales["estimate"] is not None}), flush=True)
    score = result["backtest"]
    print(json.dumps({
        "market": symbol,
        "elapsed_seconds": elapsed,
        "longest_request_seconds": round(max(visitor.durations), 2),
        "model": result["model"],
        "holdout_cases": score["ent"]["count"],
        "range_hits": score["ent"]["rangeHits"],
        "tolerance_hits": score["ent"]["toleranceHits"],
        "ent_mape": score["ent"]["mape"],
        "no_change_mape": score["noChange"]["mape"],
        "event": event,
        "event_observations": event_result["observed"],
        "source_checks": {s["source"]: s["status"] for s in result["research"]["checks"]},
    }), flush=True)

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin")
    parser.add_argument("--service-access", action="store_true",
                        help="Use authorized Sites service access for gateway checks. This supplies no wallet identity.")
    parser.add_argument("--all-fields", action="store_true", help="Also verify commodities, country indicators, geopolitics and collectibles in each pass.")
    args = parser.parse_args()
    token = None
    if args.service_access:
        site = urlsplit(args.origin)
        if site.scheme != "https" or site.username or site.password or site.port or site.path.strip("/") or site.query or site.fragment or not (site.hostname or "").endswith(".chatgpt.site"):
            parser.error("Service access requires the exact HTTPS origin returned by Sites.")
        token = getpass.getpass("Site service token (hidden): ")
        if not token:
            parser.error("A service token is required.")
    failures = 0
    for journey in [("SPY","etfs","epa-proposals"),("ETH","crypto","world-m55"),
                    ("AAPL","equities","faa-proposals"),("TLT","etfs","japan-m50")]:
        try:
            check(args.origin, *journey, service_token=token, all_fields=args.all_fields)
        except (AssertionError, KeyError, ValueError, OSError) as error:
            print(f"{journey[0]} failed: {type(error).__name__} {error}", flush=True)
            failures += 1
    raise SystemExit(bool(failures))
