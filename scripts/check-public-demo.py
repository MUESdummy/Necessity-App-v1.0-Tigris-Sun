"""Exercise independent anonymous browser sessions against a chosen Necessity deployment.

Each visitor gets one private demo prediction. This check does not create a wallet,
contact an email provider or supply a price. Use simulate-users.mjs for isolated
stress, account and retry checks without creating any live preview rows.
"""
import argparse
from datetime import datetime
import getpass
import http.cookiejar
import json
import math
import time
import urllib.error
import urllib.request
from urllib.parse import urlsplit


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class Visitor:
    def __init__(self, origin, token):
        self.origin = origin
        self.client = urllib.request.build_opener(
            NoRedirect, urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())
        )
        self.client.addheaders = [("User-Agent", "Necessity public beta reachability check")]
        if token:
            self.client.addheaders.append(("OAI-Sites-Authorization", "Bearer " + token))

    def request(self, path, payload=None, expected=200):
        headers = {"Accept": "application/json"}
        body = None
        if payload is not None:
            body = json.dumps(payload).encode()
            headers.update({"Origin": self.origin, "Content-Type": "application/json"})
        req = urllib.request.Request(self.origin + "/api/" + path, data=body, headers=headers)
        try:
            response = self.client.open(req, timeout=65)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            data = json.load(response)
            if response.status != expected:
                raise ValueError(f"{path} returned HTTP {response.status}, expected {expected}.")
            return data


def check(origin, token, path, body, kind):
    visitor = Visitor(origin, token)
    assert visitor.request("demo/preview")["preview"] is None
    visitor.request("demo", expected=401)
    visitor.request("weather?target=missing", {}, 400)
    started = time.monotonic()
    result = visitor.request(path, body)
    duration = time.monotonic() - started
    if kind == "market":
        f = result["forecast"]
        assert f["instrument"] == body["instrument"] and f["lower"] > 0
        assert f["referenceAt"] <= f["issuedAt"] < f["maturesAt"]
        assert all(row["resolvesAt"] <= f["referenceAt"] for row in f["backtest"]["cases"])
    elif kind == "gold":
        assert result["id"] == "gold" and result["targetMonth"] > result["referenceMonth"]
        band = result["precision"]
        published = result["publishedForecast"]
        assert result["receiptVersion"] == 2 and published["unit"] == "USD/troy oz"
        assert all(band[k] == published[k] for k in ("estimate", "lower", "upper", "model"))
        assert published["period"]["from"] == result["targetMonth"] + "-01"
        assert published["historicalCoverage"]["hits"] == band["hits"] and published["historicalCoverage"]["count"] == band["count"]
        assert 0 < band["lower"] <= band["estimate"] <= band["upper"]
        assert round(band["widthPercent"], 4) == 9
        assert abs(band["width"] - 0.09 * result["reference"]) < 2
        cases = band["cases"]
        assert len(cases) == band["count"] and band["hits"] == sum(c["lower"] <= c["actual"] <= c["upper"] for c in cases)
        assert all(c["origin"] < c["target"] <= result["referenceMonth"] for c in cases)
        assert 0 <= band["confidenceLow"] <= 100 * band["hits"] / len(cases) <= band["confidenceHigh"] <= 100
        dynamics = band["entDynamics"]
        assert dynamics["stateMonth"] == result["referenceMonth"] and dynamics["trainingThrough"] < dynamics["stateMonth"]
        assert dynamics["threshold"] > 1 and math.isclose(dynamics["tau"], dynamics["support"] / (dynamics["disruption"] + 0.05))
        carry = 2 ** (-1 / dynamics["halfLifeMonths"])
        memory = carry * dynamics["previousPersistence"] + (1 - carry) * math.tanh(dynamics["tau"] - dynamics["threshold"])
        assert math.isclose(memory, dynamics["persistence"], abs_tol=1e-12)
        assert band["noStructureHits"] == sum(c["noStructureHit"] for c in cases)
        assert band["bridgeDate"] is None or band["bridgeDate"] == result["bridgeEvidence"]["through"]
        assert band["macroReferenceMonth"] is None or band["macroReferenceMonth"] == result["macroEvidence"]["through"]
    elif kind == "weather":
        assert len(result["days"]) == 7 and result["days"][0]["date"] < result["days"][-1]["date"]
        if result.get("kind") == "met":
            assert all(row["low"] <= row["high"] and row["precipitation"] >= 0 for row in result["days"])
        else:
            assert all(isinstance(row["threshold"], (int, float)) for row in result["days"])
    elif kind == "sky":
        assert len(result["phases"]) == 4
    elif kind == "sunspots":
        assert result["kind"] == "sunspots"
        last_month = datetime.strptime(result["latest"], "%B %Y")
        target_month = datetime.strptime(result["target"], "%B %Y")
        assert last_month < target_month
        assert math.isfinite(result["estimate"]) and 0 <= result["lower"] <= result["upper"]
    elif kind == "shipping":
        shipping = result["shipping"]
        assert shipping["route"] == "suez" and shipping["observedEnd"] < shipping["targetStart"]
        assert shipping["lower"] <= shipping["upper"] and shipping["cases"] >= 104
    elif kind == "economy":
        assert result["code"] == body["country"] and result["outlook"] and len(result["sources"]) >= 3
    else:
        assert result["target"] == path.split("target=")[1] and result["observedEnd"] < result["targetStart"]
        assert result["cases"] >= 52 and result["lower"] <= result["upper"]
    assert visitor.request("demo/preview")["preview"]["result"] == result
    assert visitor.request(path, body) == result
    second = visitor.request("commodities?target=" + ("silver" if kind == "gold" else "gold"), {}, 409)
    assert second["code"] == "DEMO_USED"
    print(json.dumps({"field": kind, "verified": True, "seconds": round(duration, 2)}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin")
    parser.add_argument("--service-access", action="store_true")
    args = parser.parse_args()
    site = urlsplit(args.origin)
    if site.scheme != "https" or not site.hostname or site.username or site.password or site.path.strip("/") or site.query or site.fragment:
        parser.error("Use a bare HTTPS deployment origin.")
    if args.service_access and (site.port or not site.hostname.endswith(".chatgpt.site")):
        parser.error("Site credentials require the exact production Sites origin.")
    token = getpass.getpass("Site access (hidden): ") if args.service_access else None
    failures = 0
    for path, body, kind in [
        ("commodities?target=gold", {}, "gold"),
        ("trial/explore", {"instrument": "ETH"}, "market"),
        ("weather?target=sydney", {}, "weather"),
        ("sky?target=moon", {}, "sky"),
        ("events?target=japan-m50", {}, "earthquakes"),
        ("events?target=epa-proposals", {}, "regulatory"),
        ("sky?target=sunspots", {}, "sunspots"),
        ("geopolitics?route=suez", {}, "shipping"),
        ("economic-outlook", {"country": "BRA"}, "economy"),
    ]:
        try:
            check(args.origin.rstrip("/"), token, path, body, kind)
        except (AssertionError, OSError, ValueError, KeyError) as error:
            print(f"{kind} failed: {type(error).__name__} {error}")
            failures += 1
    raise SystemExit(bool(failures))
