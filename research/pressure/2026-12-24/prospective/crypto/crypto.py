"""Frozen December 12 prices, two public spot APIs, no order or account operations."""
import argparse
import csv
import hashlib
import http.client
import io
import json
import re
import ssl
import sys
import time
from collections import Counter
from datetime import datetime, timezone, timedelta
from decimal import Decimal, localcontext
from email.utils import parsedate_to_datetime
from fractions import Fraction
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
STUDY = Path("examples/research/ent-v2-2026-12-12")
PINS = {
    "forecasts.json": "e2faf95127fc03bc5296013b7c7e25bebf225c57f4c366b99cc3b1137e2accfb",
    "extra-controls.json": "fcd27784ca33c7b7328df4f5951cc473c0c150f45e4bc2c771baeda54987a7aa",
}
ORIGINAL = "noChange standard ratio hinge ent placebo dynamics analog".split()
EXTRA = "allReturns returnOnly ratioReturn spotReturn withoutMemory".split()
METHODS = ORIGINAL + EXTRA
KEYS = "symbol venue currency asOf target".split()
CB, KR = "Coinbase Exchange", "Kraken"
KRAKEN = set("ADA NEAR SOL XLM".split())
DUE = datetime(2026, 12, 27, tzinfo=timezone.utc)
START = int(DUE.timestamp()) - 86400
LIMIT = 2_000_000


def require(ok, why):
    if not ok:
        raise ValueError(why)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def unique(pairs):
    result = {}
    for k, v in pairs:
        require(k not in result, "duplicate JSON key")
        result[k] = v
    return result


def parse(raw):
    def reject(value):
        raise ValueError("invalid JSON number")
    return json.loads(raw, object_pairs_hook=unique, parse_int=Decimal,
                      parse_float=Decimal, parse_constant=reject)


def positive(x):
    require(isinstance(x, (Decimal, str)) and 0 < len(str(x)) <= 64, "number type")
    require(re.fullmatch(r"(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?", str(x)), "number syntax")
    v = Decimal(x)
    require(v.is_finite() and v > 0 and -80 <= v.adjusted() <= 80, "number bounds")
    return v


def urls(row):
    s = row["symbol"]
    if row["venue"] == CB:
        return [f"https://api.exchange.coinbase.com/products/{s}-USD/candles"
                "?granularity=86400&start=2026-12-26T00:00:00Z&end=2026-12-27T00:00:00Z"]
    require(row["venue"] == KR and s in KRAKEN, "venue or product")
    path = "https://api.kraken.com/0/public/OHLC?pair="
    canonical = "XXLMZUSD" if s == "XLM" else s + "USD"
    return [f"{path}{s}USD&interval=1440", f"{path}{canonical}&interval=1440&since={START}",
            f"{path}{s}%2FUSD&interval=1440"]


def frozen(inputs):
    def load(name, field, names):
        raw = (inputs / name).read_bytes()
        require(sha(raw) == PINS[name], name + " pin")
        doc = parse(raw)
        a = doc[field]
        by = {x["symbol"]: x for x in a}
        require(len(by) == len(a) == 35, "35 distinct symbols")
        for item in a:
            require(set(item["prices"]) == set(names), "model list")
            for value in item["prices"].values():
                require(isinstance(value, Decimal) and positive(value), "forecast price")
        return doc, by

    primary, orig = load("forecasts.json", "forecasts", ORIGINAL)
    extra, control = load("extra-controls.json", "controls", EXTRA)
    require(set(orig) == set(control) and extra["original"] == PINS["forecasts.json"], "identity pin")
    require(primary["protocol"] == "ent-v2-shadow-1" and
            primary["design"] == "ca6cb52a618589ea101ff929a4d1baa19c93d067", "design")
    rows = {}
    for s in sorted(orig):
        f, g = orig[s], control[s]
        require(all(f[k] == g[k] for k in KEYS), "forecast/control mismatch " + s)
        require(f["asOf"] == "2026-12-12" and f["eligibility"] == "withheld", "reference")
        if f["venue"] == "Yahoo Finance":
            require(f["unit"] == "trading sessions" and f["target"] in
                    ("2027-01-06", "2027-01-07"), "listing identity")
            continue
        require(f["venue"] == (KR if s in KRAKEN else CB) and f["unit"] == "calendar days"
                and f["currency"] == "USD" and f["target"] == "2026-12-27", "crypto contract")
        rows[s] = {k: f[k] for k in KEYS + ["panelHash", "inputsHash"]} | f["prices"] | g["prices"]
    require(Counter(r["venue"] for r in rows.values()) == {CB: 16, KR: 4}, "venue counts")
    return rows


def csv_bytes(rows):
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, KEYS + ["panelHash", "inputsHash"] + METHODS, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows.values())
    return stream.getvalue().encode()


def candle(row, raw, retrieved):
    data = parse(raw)
    s = row["symbol"]
    if row["venue"] == CB:
        bars = data
        require(type(bars) is list and 1 <= len(bars) <= 300, "Coinbase format")
        width = 6
    else:
        require(data["error"] == [] and type(data["result"]) is dict, "Kraken error")
        result = data["result"]
        pairs = set(result) - {"last"}
        require(len(pairs) == 1 and pairs <= {s+"USD", s+"/USD", "X"+s+"ZUSD"}, "Kraken pair")
        bars = result[next(iter(pairs))]
        require(type(bars) is list and 2 <= len(bars) <= 720, "Kraken format")
        width = 8
    require(all(type(r) is list and len(r) == width and isinstance(r[0], Decimal) and
                0 < r[0] <= int(retrieved.timestamp()) and r[0] % 86400 == 0 for r in bars), "bar clock")
    require(len({r[0] for r in bars}) == len(bars), "duplicate bucket")
    if row["venue"] == KR:
        require(all(a[0] < b[0] for a, b in zip(bars, bars[1:])), "Kraken ordering")
        bars = bars[:-1]  # the final candle is uncommitted even in a stale response
    matches = [r for r in bars if r[0] == START]
    require(len(matches) == 1, "missing completed candle")
    rowdata = matches[0]
    if width == 6:
        lo, hi, opening, close, volume = map(positive, rowdata[1:])
    else:
        opening, hi, lo, close, _, volume, trades = map(positive, rowdata[1:])
        require(trades == int(trades), "trade count")
    require(lo <= min(opening, close) <= max(opening, close) <= hi and volume > 0, "OHLCV")
    return close


def utcnow():
    return datetime.now(timezone.utc)


def stamp(ts):
    return ts.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def validate(row, obs, now):
    require(now >= DUE, "premature observation")
    require(all(row[k] == obs[k] for k in ("symbol", "currency", "target", "venue")), "contract")
    require(obs["sourceUrl"] in urls(row), "source URL")
    t = obs["retrievedAt"]
    retrieved = datetime.fromisoformat(t)
    require(retrieved.tzinfo == timezone.utc and t.endswith("Z") and DUE <= retrieved <= now, "retrieval")
    require(t in (stamp(retrieved), stamp(retrieved).replace(".000Z", "Z")), "timestamp form")
    raw = obs["raw"].encode("utf8")
    require(0 < len(raw) <= LIMIT and sha(raw) == obs["sourceSha256"], "raw bytes")
    true_close = candle(row, raw, retrieved)
    require(isinstance(obs["close"], Decimal) and true_close == positive(obs["close"]), "close")
    return true_close


def aggregate(rows, observations, now):
    values = {}
    bodies = set()
    for obs in observations:
        s = obs["symbol"]
        require(s in rows and s not in values and obs["sourceSha256"] not in bodies, "duplicate or unmatched")
        close = validate(rows[s], obs, now)
        values[s] = close
        bodies.add(obs["sourceSha256"])
    missing = sorted(set(rows) - set(values))
    out = dict(status="pending" if missing else "descriptive_only", clearance=False,
               sourceHashes=PINS, missing=missing, observed=len(values))
    if missing:
        return out
    # Exact fractions determine every comparison. Only the display uses 12 decimal places.
    def num(x):
        with localcontext() as ctx:
            ctx.prec = 110
            return format(Decimal(x.numerator) / Decimal(x.denominator), ".12f")

    errors = {s: {m: 100 * abs(Fraction(f[m])-Fraction(values[s])) / Fraction(values[s])
                  for m in METHODS} for s, f in rows.items()}

    def summary(symbols):
        means = {m: sum(errors[s][m] for s in symbols) / len(symbols) for m in METHODS}
        return dict(n=len(symbols), mapePercent={m: num(means[m]) for m in METHODS},
                    comparisons={a: {b: dict(
                        differencePP=num(means[a] - means[b]),
                        wins=sum(errors[s][a] < errors[s][b] for s in symbols),
                        ties=sum(errors[s][a] == errors[s][b] for s in symbols))
                        for b in METHODS if a != b} for a in METHODS})

    out["markets"] = {s: dict(venue=rows[s]["venue"], close=str(values[s]),
                              apePercent={m: num(v) for m, v in errors[s].items()}) for s in rows}
    out["groups"] = {g: summary([s for s in rows if g == "all" or rows[s]["venue"] == g])
                     for g in ("all", CB, KR)}
    out["leaveOneOutMAPE"] = {s: summary([t for t in rows if t != s])["mapePercent"] for s in rows}
    return out


def fetch(url):
    # URL originates only from urls() over digest-verified rows.
    addr = urlsplit(url)
    client = http.client.HTTPSConnection(addr.hostname, timeout=20, context=ssl.create_default_context())
    try:
        client.request("GET", addr.path + "?" + addr.query,
                       headers={"Accept": "application/json", "User-Agent": "Necessity-research/1"})
        response = client.getresponse()
        body = response.read(LIMIT+1)
        require(len(body) <= LIMIT, "response too large")
        return response.status, response.getheader("Date"), body
    finally:
        client.close()


def collect(rows, destination):
    require(utcnow() >= DUE, "too early for public exchange requests")
    destination.mkdir(parents=True, exist_ok=False)
    validated = []
    for symbol, row in rows.items():
        for i, url in enumerate(urls(row)):
            attempt = dict(sourceUrl=url, requestedAt=stamp(utcnow()))
            stem = destination / f"{symbol}-{i}"
            try:
                code, server_date, raw = fetch(url)
                retrieved = utcnow()
                attempt.update(status=code, serverDate=server_date, retrievedAt=stamp(retrieved),
                               sourceSha256=sha(raw))
                stem.with_suffix(".body").write_bytes(raw)
                require(code == 200, "non-200 status")
                server = parsedate_to_datetime(server_date or "")
                require(DUE <= server and abs((server-retrieved).total_seconds()) <= 300, "server clock")
                close = candle(row, raw, retrieved)
                receipt = {k: row[k] for k in ("symbol", "currency", "target", "venue")}
                receipt.update(raw=raw.decode("utf8"), sourceUrl=url, retrievedAt=stamp(retrieved),
                               sourceSha256=sha(raw))
                # Preserve the exchange decimal exactly as a JSON number.
                encoded = json.dumps(receipt, ensure_ascii=True)[:-1] + ', "close":' + str(close) + '}'
                validate(row, parse(encoded), retrieved)
                validated.append(encoded)
                attempt["accepted"] = True
            except (ValueError, TypeError, KeyError, OSError, ArithmeticError, http.client.HTTPException) as exc:
                attempt.update(accepted=False, reason=type(exc).__name__ + " " + str(exc)[:200])
            finally:
                stem.with_suffix(".json").write_text(json.dumps(attempt, indent=2)+"\n", encoding="utf8")
            time.sleep(1.1)
            if attempt["accepted"]:
                break
    batch = destination / "observations.json"
    batch.write_text('{"observations":[' + ',\n'.join(validated)+']}\n', encoding="utf8")
    return batch


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inputs", type=Path, help="folder containing the original two JSON files")
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--collect", type=Path, help="new receipt directory, only after maturity")
    modes.add_argument("--score", type=Path, help="observations.json from an independent collector")
    args = parser.parse_args()
    inputs = args.inputs or next((p / STUDY for p in ROOT.parents if (p / STUDY).is_dir()), None)
    require(inputs is not None, "provide --inputs or run from a full checkout")
    rows = frozen(inputs)
    require(csv_bytes(rows) == (ROOT/"frozen.csv").read_bytes(), "snapshot changed")
    source = collect(rows, args.collect) if args.collect else args.score
    if source is None:
        print("MATCH 35 identities, 20 crypto, 260 point estimates, no observations read")
        return
    data = parse(source.read_bytes())
    require(type(data) is dict and type(data.get("observations")) is list, "batch format")
    report = aggregate(rows, data["observations"], utcnow())
    print(json.dumps(report, indent=2, allow_nan=False))
    if report["missing"]:
        sys.exit(2)


if __name__ == "__main__":
    main()
