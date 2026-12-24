"""Extract first-seen public forecasts and closes. All input is local and immutable."""
import hashlib
import json
import math
import re
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit
from zoneinfo import ZoneInfo

if __package__:
    from .history import REPO, receipts, require
    from .market import BASE, CALENDAR, PINS, screen, verify_bytes
else:
    from history import REPO, receipts, require
    from market import BASE, CALENDAR, PINS, screen, verify_bytes

DAY = 86_400_000
WEATHER = "https://api.open-meteo.com/v1/forecast?"
LOCATIONS = {
    "riyadh": (24.7136, 46.6753, "Asia/Riyadh"), "delhi": (28.61, 77.21, "Asia/Kolkata"),
    "tokyo": (35.68, 139.69, "Asia/Tokyo"), "athens": (37.98, 23.73, "Europe/Athens"),
    "lagos": (6.52, 3.38, "Africa/Lagos"), "cairo": (30.04, 31.24, "Africa/Cairo"),
    "chicago": (41.88, -87.63, "America/Chicago"), "mexico": (19.43, -99.13, "America/Mexico_City"),
    "sydney": (-33.87, 151.21, "Australia/Sydney"), "cape": (-33.92, 18.42, "Africa/Johannesburg"),
    "sao": (-23.55, -46.63, "America/Sao_Paulo"),
    "buenos": (-34.6, -58.38, "America/Argentina/Buenos_Aires"),
}
VENUES = {"L": ("XLON", "USD"), "HK": ("XHKG", "HKD"), "T": ("XTKS", "JPY"),
          "TO": ("XTSE", "CAD"), "AX": ("XASX", "AUD"), "": ("US", "USD")}
CHECKED = {"XLP", "XLV", "IEF", "JPM"}
SHA = re.compile("[a-f0-9]{64}")
COPY_URL = f"https://raw.githubusercontent.com/{REPO}/weather-data/market-nasdaq.json"


def number(x):
    return type(x) in (float, int) and math.isfinite(x)


def sha(value):
    return hashlib.sha256(value.encode()).hexdigest()


def compact(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


def parse(raw):
    def unique(pairs):
        result = dict(pairs)
        require(len(result) == len(pairs), "Duplicate publication key")
        return result

    def invalid(value):
        raise ValueError("Nonfinite publication number")

    return json.loads(raw, object_pairs_hook=unique, parse_constant=invalid)


def instant(text):
    require(re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z", text), "UTC timestamp")
    return datetime.fromisoformat(text)


def forecast(city, record, rejected=None):
    issued, url = record["forecastCheckedAt"], record["forecastUrl"]
    raw, digest = record["forecastRaw"], record["forecastSha256"]
    receipt = record["forecastReceiptSha256"]
    require(len(raw) <= 50_000 and sha(raw) == digest and
            sha(compact([url, issued, digest])) == receipt, "Forecast receipt hash")
    lat, lon, timezone = LOCATIONS[city]
    local = instant(issued).astimezone(ZoneInfo(timezone)).date()
    dates = [(local + timedelta(days=i)).isoformat() for i in range(1, 10)]
    expected = WEATHER + urlencode(dict(latitude=lat, longitude=lon, timezone=timezone,
        daily="temperature_2m_max,precipitation_sum", temperature_unit="celsius", cell_selection="land",
        start_date=dates[0], end_date=dates[-1], models="ecmwf_ifs025,gfs_global"))
    require(url == expected, "Wrong weather query or city")
    data = parse(raw)
    daily, units = data["daily"], data["daily_units"]
    require(data["timezone"] == timezone and abs(lat - data["latitude"]) <= .65 and
            abs(lon - data["longitude"]) <= .65, "Weather grid or time zone")
    require(units["time"] == "iso8601" and daily["time"] == dates, "Forecast dates")
    columns = {}
    for model, label in (("ecmwf_ifs025", "ecmwf"), ("gfs_global", "gfs")):
        for kind, suffix, unit in (("temperature_2m_max", "high_c", "°C"),
                                   ("precipitation_sum", "precip_mm", "mm")):
            key = kind + "_" + model
            values = daily.get(key)
            if values is None and unit == "mm":
                values = [None] * len(dates)
            else:
                require(units[key] == unit and isinstance(values, list) and
                        len(values) == len(dates), "Forecast units or length")
            if unit == "mm":
                # The publisher permits partial rain data. Keep invalid values out of sums.
                for i, value in enumerate(values):
                    require(value is None or number(value), "Precipitation format")
                    if value is None or value < 0:
                        if rejected is not None:
                            rejected.append(dict(id=f"{city}/{issued}/{dates[i]}", field=key, raw=value))
                        values[i] = None
            else:
                require(all(number(x) and -95 <= x <= 65 for x in values), "Temperature")
            columns[label + "_" + suffix] = values
    return [dict(id=f"{city}/{issued}/{target}", city=city, kind="archived_forecast",
                 issued=issued, target=target, lead_days=i+1, receipt_sha256=receipt,
                 **{name: values[i] for name, values in columns.items()}) for i, target in enumerate(dates)]


def envelope(raw):
    # The publisher writes the already compact JSON.stringify(feed) verbatim.
    # Hash its original byte slice, preserving the JavaScript number spellings.
    wrapped = parse(raw)
    first, end = '{"feed":', ',"sha256":"' + wrapped["sha256"] + '"}'
    line = raw.removesuffix("\n")
    require(set(wrapped) == {"feed", "sha256"} and line.startswith(first) and line.endswith(end)
            and sha(line[len(first):-len(end)]) == wrapped["sha256"], "Market envelope hash")
    f = wrapped["feed"]
    require(type(f["schema"]) is int and f["schema"] in (1, 2) and SHA.fullmatch(f["financeCodeHash"]) and
            type(f["checkedAt"]) is int and f["checkedAt"] > 0, "Market schema or timestamp")
    return f, wrapped["sha256"]


def us_holidays(year):
    # Mirror the supported full-day closures in lib/core/us-sessions.ts.
    require(2026 <= year <= 2028, "US calendar needs extension")
    jan = date(year, 1, 1)
    may = date(year, 5, 31)
    friday = {2026: (4, 3), 2027: (3, 26), 2028: (4, 14)}[year]

    def fixed(month, day):
        d = date(year, month, day)
        return d + timedelta(days={5: -1, 6: 1}.get(d.weekday(), 0))

    def nth(month, weekday, week):
        d = date(year, month, 1)
        return d + timedelta(days=(weekday-d.weekday()) % 7 + 7*(week-1))

    return {jan + timedelta(days=int(jan.weekday() == 6)), nth(1, 0, 3), nth(2, 0, 3),
            date(year, *friday), may - timedelta(days=may.weekday()), fixed(6, 19),
            fixed(7, 4), nth(9, 0, 1), nth(11, 3, 4), fixed(12, 25)}


def previous(day, n=1, holidays=None):
    while n:
        day -= timedelta(days=1)
        closed = day in us_holidays(day.year) if holidays is None else day.isoformat() in holidays
        if day.weekday() < 5 and not closed:
            n -= 1
    return day


def nasdaq_url(symbol, last):
    category = "stocks" if symbol == "JPM" else "etf"
    return f"https://api.nasdaq.com/api/quote/{symbol}/historical?" + urlencode(dict(
        assetclass=category, fromdate=previous(last, 11), todate=last+timedelta(days=1), limit=40))


def nasdaq(symbol, item):
    raw = item["body"]
    require(symbol in CHECKED and item["symbol"] == symbol and item["sessions"] == 10 and
            len(raw.encode()) <= 100000 and sha(raw) == item["sha256"], "Nasdaq identity or hash")
    checked = instant(item["capturedAt"])
    last = previous(checked.date())
    through = date.fromisoformat(item["through"])
    require(item["url"] == nasdaq_url(symbol, last) and through in (last, previous(last)) and
            item["from"] == previous(through, 9).isoformat(), "Nasdaq time or URL")
    parsed = parse(raw)
    data = parsed["data"]
    table = data["tradesTable"]
    require(parsed["status"]["rCode"] == 200 and data["symbol"] == symbol and
            table["headers"]["close"] == "Close/Last" and
            10 <= len(table["rows"]) == int(data["totalRecords"]) <= 40, "Nasdaq table")
    days = set()
    for row in table["rows"]:
        require(re.fullmatch(r"\d\d/\d\d/\d{4}", row["date"]) and
                re.fullmatch(r"\$?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?", row["close"]),
                "Malformed Nasdaq date or price")
        d = datetime.strptime(row["date"], "%m/%d/%Y").date()
        price = float(row["close"].removeprefix("$").replace(",", ""))
        require(d not in days and 0 < price < math.inf, "Invalid Nasdaq record")
        days.add(d)
    require((last not in days or through == last) and
            all(previous(through, i) in days for i in range(10)), "Nasdaq coverage")
    return checked


def _utc(ms):
    require(type(ms) is int and ms > 0, "Epoch milliseconds")
    return datetime.fromtimestamp(ms / 1000, UTC)


def _source(ticker, observation, crypto):
    venue, url = observation["venue"], urlsplit(observation["sourceUrl"])
    require(url.scheme == "https" and not url.fragment and len(observation["sourceUrl"]) <= 1500,
            "Market source")
    args = parse_qs(url.query)
    if not crypto:
        require(venue == "Yahoo Finance" and url.netloc == "query1.finance.yahoo.com" and
                url.path == "/v8/finance/chart/" + ticker and
                args == {"interval": ["1d"], "range": ["5y"]}, "Listing identity")
    elif venue == "Coinbase Exchange":
        require(url.netloc == "api.exchange.coinbase.com" and
                url.path == f"/products/{ticker}-USD/candles" and
                args.get("granularity") == ["86400"], "Coinbase identity")
    else:
        base = {"BTC": "XBT", "DOGE": "XDG"}.get(ticker, ticker)
        pairs = {ticker + "USD", base + "USD", "X" + base + "ZUSD", ticker + "/USD"}
        require(venue == "Kraken" and url.netloc == "api.kraken.com" and
                url.path == "/0/public/OHLC" and args.get("interval") == ["1440"] and
                len(args.get("pair", [])) == 1 and args["pair"][0] in pairs, "Kraken identity")


def _bar_date(ticker, when, crypto, calendar):
    day = when.date()
    if crypto:
        return day - timedelta(days=1)
    exchange = VENUES[ticker.partition(".")[2]][0]
    if exchange == "US":
        return previous(day)
    require(calendar["start"] <= day.isoformat() <= calendar["end"], "Listing calendar range")
    return previous(day, holidays=calendar["closures"][exchange])


def _quote(ticker, m, feed, crypto, calendar, copies):
    obs = m["observation"]
    bar = date.fromisoformat(obs["barDate"])
    checked = _utc(obs["checkedAt"])
    require(obs["instrument"] == ticker and obs["barDate"] == bar.isoformat() and
            m["through"] == date.fromisoformat(m["through"]).isoformat() and obs["referenceAt"] % DAY == 0 and
            _utc(obs["referenceAt"]).date() == bar + timedelta(days=1) and
            obs["referenceAt"] <= obs["checkedAt"] <= feed["checkedAt"] and
            bar == _bar_date(ticker, checked, crypto, calendar) and
            date.fromisoformat(m["through"]) <= _utc(obs["referenceAt"]).date(), "Bar timing")
    _source(ticker, obs, crypto)
    for name in ("receiptHash", "financeCodeHash", "tapeHash"):
        require(SHA.fullmatch(m[name]), "Market hash shape")
    require(all(number(obs[k]) for k in ("ratio", "threshold", "referencePrice", "memory")) and
            obs["ratio"] > 0 and obs["referencePrice"] > 0 and
            obs["threshold"] > 1 and abs(obs["memory"]) <= 1, "Market state")
    require(all(type(m[k]) is int for k in ("cases", "hits", "jointHits")) and
            12 <= m["cases"] <= 36 and 0 <= m["jointHits"] <= m["hits"] <= m["cases"],
            "Market counts")
    if feed["schema"] == 2:
        r = m["rollingOrigins"]
        require(m["horizon"] == 15 and r["count"] <= 256 and
                all(number(r[k]) and r[k] >= 0 for k in (
                    "pointErrorPercent", "matchedPointErrorPercent", "noChangePointErrorPercent")) and
                type(r["firstOrigin"]) is int and type(r["lastOrigin"]) is int and
                r["firstOrigin"] % DAY == r["lastOrigin"] % DAY == 0 and
                r["lastOrigin"] - r["firstOrigin"] >= (r["count"]-1) * DAY and
                _utc(r["lastOrigin"] + 15*DAY).date() <= date.fromisoformat(m["through"]),
                "Rolling windows")
        bound, passed = screen(m["jointHits"], m["cases"], r["jointHits"], r["count"])
        score = m["confidenceScore"]
        require(m["copperEligible"] is passed and
                (score is None if bound is None else number(score) and abs(score - bound) < 1e-10),
                "Schema 2 confidence")
    else:
        require("rollingOrigins" not in m and "horizon" not in m and
                m["copperEligible"] is (10*m["jointHits"] >= 7*m["cases"]), "Legacy screen")
    if ticker in CHECKED:
        cross = m["sourceConfirmation"]
        end = date.fromisoformat(cross["through"])
        require(cross["source"] == "Nasdaq" and cross["url"] == nasdaq_url(ticker, bar) and
                cross["sessions"] == 10 and number(cross["maxDifferenceUsd"]) and
                0 <= cross["maxDifferenceUsd"] <= .01 and
                end in (bar, previous(bar)) and cross["from"] == previous(end, 9).isoformat(),
                "Nasdaq confirmation metadata")
        if "publicCopy" in cross:
            copy = cross["publicCopy"]
            captured = instant(copy["capturedAt"])
            key = ticker, copy["capturedAt"], copy["sha256"]
            require(copy["url"] == COPY_URL and
                    copies.get(key) == (cross["url"], cross["from"], cross["through"]) and
                    timedelta() <= checked-captured < timedelta(days=2), "Missing or invalid Nasdaq copy")
    return dict(id=f"{ticker}/{obs['venue']}/{obs['barDate']}", instrument=ticker,
                venue=obs["venue"], barDate=obs["barDate"], price=obs["referencePrice"],
                currency=VENUES[ticker.partition(".")[2]][1], checkedAt=obs["checkedAt"],
                ratio=obs["ratio"], threshold=obs["threshold"], memory=obs["memory"],
                receipt_sha256=m["receiptHash"], tape_sha256=m["tapeHash"],
                source_url=obs["sourceUrl"], schema=feed["schema"])


def _weather(pub, files, now, seen, weather):
    src = parse(files["forecasts.json"])
    require(src["schema"] == 1 and src["forecasts"].keys() <= LOCATIONS.keys(), "Weather schema")
    pub["weather_missing"] = sorted(LOCATIONS.keys() - src["forecasts"].keys())
    for city, record in sorted(src["forecasts"].items()):
        rejected = []
        rows = forecast(city, record, rejected)
        stamp = instant(record["forecastCheckedAt"])
        require(stamp <= now, "Future forecast receipt")
        zone = ZoneInfo(LOCATIONS[city][2])
        week_end = now.astimezone(zone).date() + timedelta(days=7)
        digest = record["forecastReceiptSha256"]
        if now - stamp > timedelta(hours=48) or week_end.isoformat() > rows[-1]["target"]:
            pub["weather_stale"].append(city)
        elif digest in seen:
            pub["weather_retained"].append(city)
        else:
            pub["precipitation_rejected"].extend(rejected)
            pub["weather_new"].append(city)
            weather.extend(row | {"commit": pub["commit"]} for row in rows)
        seen.add(digest)


def _nasdaq(pub, files, now, seen):
    pub["nasdaq_present"] = "market-nasdaq.json" in files
    if not pub["nasdaq_present"]:
        return
    data = parse(files["market-nasdaq.json"])
    require(data["schema"] == 1 and data["quotes"].keys() <= CHECKED, "Nasdaq schema")
    pub["nasdaq_missing"] = sorted(CHECKED - data["quotes"].keys())
    for ticker, item in sorted(data["quotes"].items()):
        captured = nasdaq(ticker, item)
        require(captured <= now, "Future Nasdaq copy")
        key = ticker, item["capturedAt"], item["sha256"]
        if now - captured >= timedelta(hours=48) or previous(now.date()) != previous(captured.date()):
            pub["nasdaq_stale"].append(ticker)
        elif key in seen:
            pub["nasdaq_retained"].append(ticker)
        else:
            pub["nasdaq_new"].append(ticker)
        seen[key] = (item["url"], item["from"], item["through"])


def audit(root: Path):
    """Keep first-seen bars, revisions and publication status separate."""
    def pinned(name):
        return parse(verify_bytes((root / name).read_bytes(), PINS[name], name))

    categories = {r["symbol"]: r["group"] for r in pinned(BASE)["rows"]}
    calendar = pinned(CALENDAR)
    weather, quotes, publications = [], [], []
    envelopes, forecasts, copies, commits = set(), set(), {}, set()
    last, prices = {}, {}
    for entry in receipts(root):
        files = entry["files"]
        # Git records seconds. A millisecond capture can lie anywhere in that second.
        now = instant(entry["time"]).replace(microsecond=999999)
        require(entry["commit"] not in commits, "Repeated publication commit")
        commits.add(entry["commit"])
        pub = {key: entry[key] for key in ("commit", "time", "tree", "parent")}
        pub.update(weather_new=[], weather_retained=[], weather_stale=[], precipitation_rejected=[],
                   nasdaq_new=[], nasdaq_retained=[], nasdaq_stale=[], nasdaq_missing=[],
                   market_schema=None, market_checked_at=None, envelope_sha256=None, reused_envelope=False,
                   measured=0, unavailable=0, carried=0, carried_ids=[], stale=0, stale_ids=[],
                   repeated=0, revisions=[], new_quotes=0, reasons={})
        publications.append(pub)
        _weather(pub, files, now, forecasts, weather)
        _nasdaq(pub, files, now, copies)
        if "market-status.json" not in files:
            continue
        feed, digest = envelope(files["market-status.json"])
        stamp = _utc(feed["checkedAt"])
        require(stamp <= now and feed["markets"].keys() == categories.keys(), "Market time or catalog")
        pub.update(market_schema=feed["schema"], envelope_sha256=digest,
                   reused_envelope=digest in envelopes, market_checked_at=feed["checkedAt"])
        envelopes.add(digest)
        for ticker, status in sorted(feed["markets"].items()):
            m = status.get("lastMeasured")
            if status["status"] == "unavailable":
                reason = status["reason"]
                require(type(reason) is str and reason.strip() and len(reason) <= 240, "Missing reason")
                pub["unavailable"] += 1
                pub["reasons"][ticker] = reason
                if m is not None:
                    require(m == last.get((feed["schema"], ticker)), "Unverified carried measurement")
                    pub["carried"] += 1
                    pub["carried_ids"].append(ticker)
                continue
            require(status["status"] == "measured" and m and m["financeCodeHash"] == feed["financeCodeHash"],
                    "Market status or code identity")
            last[feed["schema"], ticker] = m
            pub["measured"] += 1
            crypto = categories[ticker] == "crypto"
            row = _quote(ticker, m, feed, crypto, calendar, copies)
            key = row["id"]
            if (now - stamp >= timedelta(days=1) or now - _utc(row["checkedAt"]) >= timedelta(days=1)
                    or row["barDate"] != _bar_date(ticker, now, crypto, calendar).isoformat()):
                pub["stale"] += 1
                pub["stale_ids"].append(ticker)
            elif key not in prices:
                prices[key] = row["price"]
                quotes.append(row | {"commit": entry["commit"]})
                pub["new_quotes"] += 1
            elif prices[key] != row["price"]:
                pub["revisions"].append(row | {"prior_price": prices[key]})
                prices[key] = row["price"]
            else:
                pub["repeated"] += 1
    require(publications and len({f["id"] for f in weather}) == len(weather),
            "Missing publication or duplicate forecast identity")
    return {"publications": publications, "weather": weather, "quotes": quotes}
