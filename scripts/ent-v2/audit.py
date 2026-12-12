"""Independent, offline audit for the fixed 12 Dec 2026 shadow study. Python 3.10+."""
import csv
import hashlib
import json
import math
import re
import sys
from collections import Counter, defaultdict
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path
from statistics import fmean, median

ROOT = Path(__file__).resolve().parents[2]
BASE = ROOT / "public/validation/threshold-comparisons-2026-12-12.json"
PIN = "a65a14d58b00cab8d78ac8fa8709bd6789a725ab94406bce65c10f3f342c0548"
MODELS = "noChange standard ratio hinge ent placebo dynamics analog".split()
FIELDS = ("symbol origin target reference actual " + " ".join(MODELS) +
          " direct threshold tau probability baseProbability attain cross above maxLoss regime "
          "resampled paths distinct disjoint rangeLow rangeHigh memory velocity acceleration residence").split()
H = 15
DAY = timedelta(days=1)
EPOCH = date(1970, 1, 1)
CLOSURES = json.loads((ROOT / "lib/core/listing-closures.json").read_bytes())["closures"]
# All full US closures in the dated equity and US fund test and forward windows only.
US = set("2026-02-16 2026-04-03 2026-05-25 2026-06-19 2026-07-03 2026-09-07 "
         "2026-11-26 2026-12-25 2027-01-01".split())


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def near(a, b, reason, tol=1e-10):
    check(math.isclose(a, b, abs_tol=tol, rel_tol=1e-11), f"{reason}: {a} vs {b}")


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def unique(pairs):
    values = dict(pairs)
    check(len(values) == len(pairs), "duplicate JSON key")
    return values


def number(s):
    n = float(s)
    check(math.isfinite(n), "nonfinite value")
    return n


def load(raw):
    return json.loads(raw, object_pairs_hook=unique, parse_float=number, parse_constant=number)


def date_ms(ms):
    check(type(ms) is int and ms % 86400000 == 0, "expected midnight UTC")
    return (EPOCH + DAY * (ms // 86400000)).isoformat()


def maturity(ref, origin):
    start = date.fromisoformat(origin)
    check(start.isoformat() == origin, "noncanonical date")
    if ref["group"] == "crypto":
        return (start + DAY * H).isoformat()
    venue = {"IOZ.AX": "XASX", "XIU.TO": "XTSE"}.get(ref["symbol"])
    closures = CLOSURES[venue] if venue else US
    d = start - DAY  # Session dates precede verification cutoffs by one UTC day.
    check(d.weekday() < 5 and d.isoformat() not in closures, "invalid session origin")
    n = 0
    while n < H:
        d += DAY
        n += d.weekday() < 5 and d.isoformat() not in closures
    return (d + DAY).isoformat()


def parse(row):
    check(None not in row and None not in row.values(), "ragged CSV row")
    for k in ("attain", "cross", "above"):
        check(row[k] in ("0", "1"), k)
    for k in FIELDS[3:]:
        if k != "regime":
            row[k] = None if k == "direct" and row[k] == "" else number(row[k])
    for k in ["reference", "actual", "tau", "rangeLow", *MODELS]:
        check(row[k] > 0, k)
    check(row["noChange"] == row["reference"] and row["threshold"] > 1, "invalid baseline or cutoff")
    check(row["rangeLow"] <= row["ent"] <= row["rangeHigh"] and row["rangeLow"] < row["rangeHigh"],
          "unordered interval")
    check(row["direct"] is None or row["direct"] > 0, "direct")
    check(row["regime"] in ("wait", "ambiguous", "unwind"), "regime")
    check(0 <= row["maxLoss"] < 1 and -1 <= row["memory"] <= 1, "invalid loss or memory")
    check(row["above"] == (row["tau"] >= row["threshold"]) and row["cross"] <= row["attain"]
          and (row["above"] or row["cross"] == row["attain"]), "attainment consistency")
    for k in ("distinct", "disjoint", "residence"):
        check(row[k].is_integer() and row[k] >= 1, k)
    check(row["paths"] == 10000 and row["distinct"] >= row["disjoint"], "invalid analog counts")
    for k in ("probability", "baseProbability", "resampled"):
        check(0 <= row[k] <= 1, k)
    for k, n in (("probability", "distinct"), ("resampled", "paths")):
        near(row[k] * row[n], round(row[k] * row[n]), k)
    check(abs(row["probability"] - row["resampled"]) < .04, "sampling discrepancy")
    return row


def mape(rows, key):
    return 100 * fmean(abs(r[key] - r["actual"]) / r["actual"] for r in rows)


def covered(r):
    return r["rangeLow"] <= r["actual"] <= r["rangeHigh"]


def joint(r):
    f, y = Decimal(str(r["ent"])), Decimal(str(r["actual"]))
    return covered(r) and abs(f - y) * 100 <= 12 * f


def loss(r):
    lo, hi, y = r["rangeLow"], r["rangeHigh"], r["actual"]
    return (hi - lo + 10 * max(0, lo - y, y - hi)) / r["reference"]


def coherence(blocks, stress):
    avg = sum(blocks) / len(blocks)
    sd = math.sqrt(sum((v - avg)**2 for v in blocks) / len(blocks))
    positive = sum(v for v in blocks if v > 0) / (3 * len(blocks))
    negative = -sum(v for v in blocks if v < 0) / (3 * len(blocks))
    return (.2 + positive) / (.25 + negative + (sd + max(0, stress)) / 12)


def boundary(tape, groups, origin):
    # Independently replay the v6 95th percentile of 64 block-null maxima.
    train = [i for i in range(origin - H + 1) if tape[i][1] == tape[i + H][1]]
    starts = [i for i in range(len(train) - H + 1) if train[i + H - 1] == train[i] + H - 1]
    check(len(train) >= 120 and starts, "insufficient boundary history")
    seed, maxima = 0x4e454e54, []
    for _ in range(64):
        draws = []
        for col in groups:
            seed = (1664525 * seed + 1013904223) % 2**32
            draws.append(train[starts[(seed * len(starts)) // 2**32]])
        maxima.append(max(coherence([col[i + t] for col, i in zip(groups, draws)],
                                    tape[draws[0] + t][6]) for t in range(H)))
    maxima.sort()
    return max(math.nextafter(1., 2.), .15 * maxima[59] + .85 * maxima[60])


def analogs(history, prices, cutoff):
    # Exact empirical frequencies on resolved past paths. Draws add no observations.
    memory, states = 0., []
    decay = 2 ** (-1/7)
    for i, value in enumerate(history):
        memory = decay * memory + (1 - decay) * math.tanh(value - cutoff)
        if i >= 2:
            states.append([value, value - history[i-1], value - 2*history[i-1] + history[i-2],
                           memory, math.log(prices[i] / prices[i-1])])
    train = states[:-H]
    variances = []
    for col in zip(*train):
        center = fmean(col)
        variances.append(fmean((x - center)**2 for x in col))
    distances = [sum((x - y)**2 / v for x, y, v in zip(s, states[-1], variances) if v >= 1e-24)
                 for s in train]
    limit = sorted(distances)[math.ceil(math.sqrt(len(train))) - 1]
    selected = [i + 2 for i, d in enumerate(distances) if d <= limit]
    # Count nonoverlap backwards as an independent check of the forward greedy algorithm.
    end, count = len(history), 0
    for i in reversed(selected):
        if i + H <= end:
            count += 1
            end = i
    hits = {i for i in range(2, len(history) - H) if max(history[i+1:i+H+1]) >= cutoff}
    above = history[-1] >= cutoff
    duration = next((k for k, z in enumerate(reversed(history)) if (z >= cutoff) != above), len(history))
    return dict(memory=memory, velocity=states[-1][1], acceleration=states[-1][2], residence=duration,
                distinct=len(selected), disjoint=count, baseProbability=len(hits)/len(train),
                probability=fmean(i in hits for i in selected),
                analog=prices[-1] * median(prices[i+H]/prices[i] for i in selected))


def verify_panel(path, f, rows):
    raw = path.read_bytes().strip()
    panel = load(raw)
    # The compact rows are the final field. Hash their original bytes to preserve
    # JavaScript's floating-point spelling when replaying in Python.
    check(digest(raw.rsplit(b',"rows":', 1)[-1][:-1]) == f["panelHash"], "panel fingerprint")
    rec, tape = panel["receipt"], panel["rows"]
    check(rec["instrument"] == f["symbol"] and rec["historyProvider"] == f["venue"]
          and date_ms(rec["referenceAt"]) == f["asOf"] and date_ms(rec["maturesAt"]) == f["target"],
          "panel identity")
    groups = defaultdict(list)
    groups["spot"] = [4, 5]
    for col, source in enumerate(rec["sources"], 7):
        groups[source["family"]].append(col)
    grouped = [[fmean(r[j] for j in cols) for r in tape] for cols in groups.values()]
    tau = [coherence(b, r[6]) for b, r in zip(zip(*grouped), tape)]
    prices = [r[2] for r in tape]
    dates = [date_ms(r[0]) for r in tape]
    check(dates == sorted(set(dates)) and dates[-1] == f["asOf"] and min(prices) > 0, "tape chronology")
    check(len(rec["backtest"]["cases"]) == len(rows), "case count")
    for ix, r in enumerate(rows + [None]):
        latest = r is None
        point = f if latest else r
        end = dates.index(f["asOf"] if latest else r["origin"])
        start = next(j for j in range(end+1) if tape[j][1] == tape[end][1])
        cutoff = point["threshold"]
        near(boundary(tape, grouped, end), cutoff, "training-only cutoff")
        near(tau[end], point["tau"], "coherence")
        data = {**f["prices"], **f["event"]} if latest else r
        near(prices[end], data["noChange"], "reference")
        for k, v in analogs(tau[start:end+1], prices[start:end+1], cutoff).items():
            near(data[k], v, k)
        delta = tape[end][6] - tape[end][4]
        game = "unwind" if delta > math.log(7) else "wait" if delta < -math.log(7) else "ambiguous"
        check(game == (f["game"] if latest else r["regime"]), "regime mismatch")
        if latest:
            near(data["ent"], rec["estimate"], "frozen ENT")
            near(data["standard"], rec["comparison"]["standard"]["estimate"], "frozen standard")
            break
        case = rec["backtest"]["cases"][ix]
        check(r["target"] == dates[end + H] == date_ms(case["resolvesAt"])
              and r["origin"] == date_ms(case["at"]) and case["trainingThrough"] <= case["at"]
              and tape[end][1] == tape[end + H][1], "target alignment")
        near(r["actual"], prices[end + H], "actual")
        near(r["threshold"], case["threshold"], "published cutoff")
        for key in ("ent", "standard", "noChange"):
            near(r[key], case[key]["estimate"], key)
        near(r["rangeLow"], case["ent"]["lower"], "range low")
        near(r["rangeHigh"], case["ent"]["upper"], "range high")
        future = range(end + 1, end + H + 1)
        check(r["attain"] == any(tau[i] >= cutoff for i in future)
              and r["cross"] == any(tau[i-1] < cutoff <= tau[i] for i in future), "event mismatch")
        near(r["maxLoss"], max(0, 1 - min(prices[i] for i in future) / prices[end]), "loss")


def compact_hash(data):
    return digest(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode())


def verify_market(ref, f, inv, decision, rows):
    s = ref["symbol"]
    check(f["unit"] == ("calendar days" if ref["group"] == "crypto" else "trading sessions")
          and f["currency"] == {"IOZ.AX":"AUD", "XIU.TO":"CAD"}.get(s, "USD")
          and f["venue"] == ref["provider"] == inv["historyProvider"]
          and f["asOf"] == ref["referenceUTC"] == date_ms(inv["referenceAt"])
          and f["target"] == maturity(ref, f["asOf"]) and f["eligibility"] == "withheld", s)
    check(f["panelHash"] == decision["panelHash"] and re.fullmatch("[0-9a-f]{64}", f["panelHash"])
          and f["inputsHash"] == inv["inputsHash"] == compact_hash(inv["sources"])
          and len(inv["sources"]) == ref["indicators"] and inv["historicalVintagesVerified"] is False,
          "provenance")
    for src in inv["sources"]:
        check(src["observationAt"] + src["lagDays"] * 86400000 <= inv["referenceAt"], "late observation")
    check(len(rows) == ref["cases"] == f["priorResolved"] and rows[0]["origin"] == ref["firstOriginUTC"]
          and rows[-1]["target"] == ref["lastResolutionUTC"] == f["asOf"], "history length")
    for i, row in enumerate(rows):
        check(maturity(ref, row["origin"]) == row["target"], "wrong horizon")
        if i:
            check(rows[i-1]["target"] == row["origin"] and rows[i-1]["actual"] == row["reference"],
                  "overlap or break in frozen cases")
    check(set(f["prices"]) == set(MODELS) == set(f["pastErrors"]) and
          f["prices"]["noChange"] == rows[-1]["actual"], "frozen model set")
    for k in MODELS:
        value = f["prices"][k]
        check(type(value) in (float, int) and math.isfinite(value) and value > 0, "bad forecast")
        result = mape(rows, k)
        near(result, f["pastErrors"][k], s + " " + k)
        if k in ref["mapePercent"]:
            near(result, ref["mapePercent"][k], s + " public " + k, 6e-9)
    near(fmean(map(loss, rows)), ref["intervalLoss"]["ent"], "interval score", 6e-9)
    hits = sum(map(joint, rows))
    check(hits == ref["jointHits"] and sum(map(covered, rows)) == ref["rangeHits"]["ent"]
          and sum(r["above"] for r in rows) == ref["aboveOrAtThreshold"], "hit counts")
    # One-sided 95% Wilson interval, conditional on the original rolling evidence.
    n, z = len(rows), 1.6448536269514722
    lower = 100 * (hits + z*z/2 - z*math.sqrt(hits*(1-hits/n)+z*z/4)) / (n+z*z)
    if ref["rollingOrigins"] >= 200:
        near(lower, ref["historicalLowerPercent"], "Wilson lower bound", 6e-7)
        check(lower <= 70 or 100 * ref["rollingJointHits"] <= 70 * ref["rollingOrigins"], "copper eligibility")
    else:
        check(ref["historicalLowerPercent"] is None, "unexpected copper score")
    direct = sum(r["direct"] is not None for r in rows)
    check(direct == (inv["substitute"] or {}).get("matchedCases", 0)
          and (f["direct"] is not None) == (direct == n), "direct comparison availability")


def compare(expected, actual, name):
    if isinstance(expected, dict):
        check(expected.keys() == actual.keys(), name + " keys")
        for key, value in expected.items():
            compare(value, actual[key], name + "." + key)
    elif isinstance(expected, float):
        near(expected, actual, name)
    else:
        check(expected == actual, name)


def audit(folder, panels=None):
    check(digest(BASE.read_bytes()) == PIN, "frozen baseline changed")
    baseline = load(BASE.read_bytes())
    summary = load((folder / "summary.json").read_bytes())
    files = {k:(folder / k).read_bytes() for k in ("cases.csv", "forecasts.json", "sources.json")}
    hashes = {k:digest(v) for k, v in files.items()}
    check(hashes == summary["hashes"], "result hashes")
    freeze, sources = load(files["forecasts.json"]), load(files["sources.json"])
    check(freeze["protocol"] == "ent-v2-shadow-1" and freeze["design"] == "ca6cb52a618589ea101ff929a4d1baa19c93d067"
          and freeze["sourceCapture"] == baseline["sources"]["combinedCapture"]["sha256"]
          and freeze["transactionCapture"] == sources["direct"]["fingerprint"] ==
          compact_hash(sources["direct"]["records"]) == "d6e15a425b8a895e726d7c1c581c484fccee37e47b61d66255c36f194f402358",
          "frozen design or source digest")
    decisions = sources["decisions"]
    check([(r["symbol"],r["status"]) for r in decisions] == [(r["symbol"],r["status"]) for r in baseline["rows"]],
          "catalog decisions")
    if panels:
        check(decisions == load((panels / "decisions.json").read_bytes()), "panel decisions")
    refs = {r["symbol"]:r for r in baseline["rows"] if r["status"] == 200}
    forecasts = {f["symbol"]:f for f in freeze["forecasts"]}
    inventory = {i["instrument"]:i for i in sources["inventory"]}
    reader = csv.DictReader(files["cases.csv"].decode().splitlines(), strict=True)
    check(reader.fieldnames == FIELDS, "schema mismatch")
    cases = [parse(row) for row in reader]
    groups = defaultdict(list)
    for row in cases:
        groups[row["symbol"]].append(row)
    check(len(freeze["forecasts"]) == len(sources["inventory"]) == len(refs) == 35
          and refs.keys() == forecasts.keys() == inventory.keys() == groups.keys(), "market set")
    for decision in decisions:
        symbol = decision["symbol"]
        if decision["status"] == 200:
            rows, f = groups[symbol], forecasts[symbol]
            verify_market(refs[symbol], f, inventory[symbol], decision, rows)
            if panels:
                verify_panel(panels / (symbol + ".json"), f, rows)

    def equal_weight(fn):
        return fmean(fmean(map(fn, rows)) for rows in groups.values())

    brier = {k:equal_weight(lambda r: ((r[key] if key else 0) - r["attain"])**2)
             for k, key in (("conditional","probability"), ("historical","baseProbability"), ("never",None))}
    errors = {k:fmean(mape(rows, k) for rows in groups.values()) for k in MODELS}
    matched = {s:[r for r in rows if r["direct"] is not None] for s, rows in groups.items()}
    matched = {s:rows for s, rows in matched.items() if rows}
    check(set(matched) == {"AAVE","LINK","QNT","UNI"}, "matched direct sample")
    direct = dict(markets=list(matched), windows=sum(map(len, matched.values())),
                  matchedErrors={k:fmean(mape(rows,k) for rows in matched.values())
                                 for k in ("direct","dynamics","noChange")})
    game = {}
    for label in ("wait", "unwind", "ambiguous"):
        sample = [r["maxLoss"] for r in cases if r["regime"] == label]
        game[label] = dict(count=len(sample), meanLossFromStart=fmean(sample) if sample else None)
    result = dict(markets=len(groups), origins=len(cases), dates=len({r["origin"] for r in cases}),
                  above=int(sum(r["above"] for r in cases)), attain=int(sum(r["attain"] for r in cases)),
                  cross=int(sum(r["cross"] for r in cases)), resamples=int(sum(r["paths"] for r in cases)),
                  maxResamplingDeviation=max(abs(r["probability"]-r["resampled"]) for r in cases),
                  meanMarketMape=errors, brier=brier, game=game, direct=direct, productionEligible=0, hashes=hashes)
    compare(result, summary, "summary")
    return dict(status="pass", verifiedPanels=bool(panels), statusCounts=Counter(d["status"] for d in decisions),
                jointHits=sum(map(joint, cases)), rangeHits=sum(map(covered, cases)),
                meanRelativeWidth=equal_weight(lambda r:(r["rangeHigh"]-r["rangeLow"])/r["reference"]),
                intervalLoss=equal_weight(loss), **result)


if __name__ == "__main__":
    check(__debug__, "Run Python without -O")
    check(len(sys.argv) in (2, 3), "usage: audit.py RESULTS_DIR [PANEL_DIR]")
    print(json.dumps(audit(*map(Path, sys.argv[1:])), indent=2, allow_nan=False))
