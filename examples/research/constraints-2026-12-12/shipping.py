"""Replay announced booking changes against archived PortWatch passages. Offline only."""
import base64
import gzip
import hashlib
import json
import sys
from datetime import date, timedelta
from fractions import Fraction as F
from pathlib import Path
from statistics import median

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parents[2] / "lib/server/shipping-publication.json"
ROUTES = {"panama": "chokepoint2", "suez": "chokepoint1",
          "cape": "chokepoint7", "malacca": "chokepoint5"}
METHODS = ("mean13", "mean4", "slots", "persistent")
DAY = timedelta(days=1)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def pinned(path, expected):
    data = path.read_bytes()
    require(hashlib.sha256(data).hexdigest() == expected, "Input changed: " + path.name)
    return json.loads(data)


def notices():
    data = pinned(HERE / "notices.json", "aa9bef346359062efcf8d3a700634bddcdc6b1ade77332c61a6d136be47d738c")
    rules = []
    seen = set()
    for item in data["notices"]:
        issued = date.fromisoformat(item["published"])
        require(item["id"] not in seen and item["source"].startswith("https://pancanal.com/"), "Notice identity")
        seen.add(item["id"])
        for entry in item["changes"]:
            start, end = (date.fromisoformat(entry[k]) for k in ("start", "end"))
            count = entry["daily"]
            require(issued < start <= end and (not rules or issued >= rules[-1][0]), "Notice timing")
            require(count is None or (type(count) is int and count > 0), "Invalid slot count")
            rules.append((issued, start, end, count))
    return rules


def schedule(rules, origin):
    book = {}
    for issued, start, end, count in rules:
        if issued >= origin:
            break
        for i in range((end - start).days + 1):
            book[start + i * DAY] = count
    return book


def traffic():
    data = pinned(SOURCE, "276c51c2e0bc897516d6fb5eb3466cd15548188fd266ce88c6c0dada6ca8b3c3")
    out = {}
    for key, port in ROUTES.items():
        item = data["routes"][key]
        raw = gzip.decompress(base64.b64decode(item["gzip"], validate=True))
        require(hashlib.sha256(raw).hexdigest() == item["sha256"], "Source payload")
        days = {}
        for event in json.loads(raw)["features"]:
            row = event["attributes"]
            day = date.fromisoformat(row["date"])
            n = row["n_total"]
            require(row["portid"] == port and day not in days and type(n) is int and n >= 0, "Daily observation")
            days[day] = n
        require(len(days) == 1820 and min(days) == date(2021, 11, 29) and max(days) == date(2026, 11, 22),
                "Missing or unexpected days")
        out[key] = days
    return out


def predict(weeks, history, target):
    """A capacity proxy with an optional persistence and magnitude requirement."""
    require((len(weeks), len(history), len(target)) == (4, 28, 7), "Window dimensions")
    rate = F(sum(weeks), 4)
    if None in history or None in target:
        return rate, rate
    require(min(history + target) > 0, "Invalid announced schedule")
    baseline = F(sum(history), 28)
    adjusted = rate * F(sum(target), 7) / baseline
    shift = adjusted - rate
    aligned = sum((s - baseline) * shift > 0 for s in target)
    spread = median(abs(w - rate) for w in weeks)
    return adjusted, adjusted if aligned >= 4 and abs(shift) > spread else rate


def interval(point, past, actual):
    if len(past) < 4:
        return None
    rank = (4 * (len(past) + 1) + 4) // 5
    radius = sorted(past)[rank - 1]
    lo, hi = max(0, point - radius), point + radius
    return (hi - lo + 10 * max(0, lo - actual, actual - hi), int(lo <= actual <= hi))


def replay(days, lag, notice_lag, rules, apply_schedule):
    rows = []
    for i in range(117):
        end = date(2022, 6, 12) + 14 * i * DAY
        origin = end - 14 * DAY
        cutoff = origin - lag * DAY
        # The preceding target ends at the current reference and may still be unpublished.
        resolved = [row for row in rows if row["end"] <= cutoff]
        weekly = [sum(days[cutoff - (7 * w + d) * DAY] for d in range(7)) for w in range(13)]
        book = schedule(rules, origin - notice_lag * DAY) if apply_schedule else {}
        history = [book.get(cutoff - d * DAY) for d in range(28)]
        target = [book.get(end - d * DAY) for d in range(7)]
        covered = None not in history + target
        recent = F(sum(weekly[:4]), 4)
        scaled, gated = predict(weekly[:4], history, target)
        estimates = dict(zip(METHODS, (F(sum(weekly), 13), recent, scaled, gated)))
        actual = sum(days[end - d * DAY] for d in range(7))
        errors = {k: abs(v - actual) for k, v in estimates.items()}
        scores = {k: interval(v, [row["errors"][k] for row in resolved], actual)
                  for k, v in estimates.items()}
        rows.append(dict(end=end, origin=origin, cutoff=cutoff, covered=covered,
                         estimates=estimates, errors=errors, actual=actual, scores=scores,
                         ratio=F(4 * sum(target), sum(history)) if covered else None))
    return rows


def number(x):
    return round(float(x), 6)


def mean(xs):
    return number(F(sum(xs), len(xs)))


def summary(rows):
    report = {"weeks": len(rows), "intervals": sum(r["scores"]["mean4"] is not None for r in rows)}
    for k in METHODS:
        differences = [r["errors"]["mean4"] - r["errors"][k] for r in rows]
        ranges = [r["scores"][k] for r in rows if r["scores"][k] is not None]
        report[k] = dict(mae=mean([r["errors"][k] for r in rows]),
                         intervalScore=mean([x[0] for x in ranges]),
                         coverage=mean([x[1] for x in ranges]))
        if k in ("slots", "persistent"):
            changed = [r for r in rows if r["estimates"][k] != r["estimates"]["mean4"]]
            report[k].update(changed=len(changed), wins=sum(d > 0 for d in differences),
                             losses=sum(d < 0 for d in differences),
                             smallestMeanGainDroppingOne=number((sum(differences) - max(differences)) / (len(rows) - 1)))
    return report


def results():
    rules, routes = notices(), traffic()
    output = {}
    for name, lag, late in [("primary", 7, 0), ("noTrafficLag", 0, 0), ("delayedNotices", 7, 7)]:
        panama = replay(routes["panama"], lag, late, rules, True)
        matched = [r for r in panama if r["covered"]]
        changed = [r for r in matched if r["estimates"]["slots"] != r["estimates"]["mean4"]]
        pool = panama.copy()
        transfers = {}
        for key, days in routes.items():
            if key == "panama":
                continue
            pool.extend(replay(days, lag, late, rules, False))
            placebo = replay(days, lag, late, rules, True)
            transfers[key] = summary([r for r in placebo if r["covered"]])
        receipts = [
            [r["origin"].isoformat(), r["cutoff"].isoformat(), r["end"].isoformat(),
             r["actual"], str(r["ratio"]), *[number(r["estimates"][k]) for k in METHODS]]
            for r in matched
        ]
        output[name] = dict(trafficLagDays=lag, noticeLagDays=late,
                            allRoutes=summary(pool), panama=summary(panama),
                            covered=summary(matched), changed=summary(changed),
                            falseTransfers=transfers,
                            columns=["reference", "dataThrough", "targetEnd", "observed", "slotRatio", *METHODS],
                            coveredRows=receipts)
    return output


def verify():
    require(results() == json.loads((HERE / "results.json").read_bytes()), "Replay differs from published results")


if __name__ == "__main__":
    if sys.argv[1:] == ["--verify"]:
        verify()
        print("All three schedules, four routes, control scores and dated rows match.")
    elif not sys.argv[1:]:
        print(json.dumps(results(), indent=2, allow_nan=False))
    else:
        raise SystemExit("Expected no arguments or --verify")
