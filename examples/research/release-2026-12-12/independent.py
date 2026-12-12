"""Offline cross-check of the December 2026 trace against the frozen design.

Usage: python independent.py PATH_TO_PRICE_ARCHIVE.json
No dependency on the forecast generator. Exact rational arithmetic is used
until comparison with the numeric fields serialized by the other program.
"""

import calendar
import csv
import json
import sys
from fractions import Fraction as Q
from pathlib import Path

BASE = Path(__file__).resolve().parent
ENERGY = BASE.parent / "field-constraints-2026-12-12/data/energy"
USE = BASE.parent / "transmission-2026-12-12/data/crude_use.csv"
START, END = 2005 * 12, 2026 * 12 + 8
MODELS = ("flat", "momentum", "pressure", "stock", "trade", "joint", "open", "reverse")


def stamp(t):
    return f"{t // 12:04}-{t % 12 + 1:02}"


def days(t):
    return calendar.monthrange(t // 12, t % 12 + 1)[1]


def records(path, keys):
    table = {}
    with path.open(newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        if not reader.fieldnames or len(set(reader.fieldnames)) != len(reader.fieldnames):
            raise ValueError(f"Missing or duplicate header in {path.name}")
        for row in reader:
            key = tuple(row[col] for col in keys)
            if key in table or None in row or None in row.values():
                raise ValueError(f"Duplicate key or malformed row {key} in {path.name}")
            table[key] = row
    return table


def prices(path):
    result = {"gas": {}, "oil": {}}
    with path.open(encoding="utf-8") as f:
        archive = json.load(f, parse_float=Q)
    for entry in archive["rows"]:
        t = entry["month"]
        for field, name in (("gas", "gas"), ("oil", "brent")):
            series = result[field]
            if t in series:
                raise ValueError(f"Duplicate price at {stamp(t)}")
            if START + 1 <= t <= END + 2:
                series[t] = Q(entry["values"][name])
                if series[t] <= 0:
                    raise ValueError(f"Invalid {field} price at {stamp(t)}")
    for field, series in result.items():
        if set(series) != set(range(START + 1, END + 3)):
            raise ValueError(f"Missing {field} price")
    return result


def inputs(field):
    gas = field == "gas"
    data = BASE / ("data/gas/gas_monthly.csv" if gas else "data/oil/crude_monthly.csv")
    flow = records(data, ["month"])
    stock = records(ENERGY / ("us_gas.csv" if gas else "crude.csv"), ["month"])
    if not gas:
        early = records(ENERGY / "crude_history.csv", ["month"])
        refinery = records(USE, ["month"])
    production, trade, use, draw = {}, {}, {}, {}
    inv = {}
    for t in range(START - 37, END + 1):
        k = (stamp(t),)
        if gas:
            inv[t] = Q(stock[k]["working_mmcf"])
        elif t >= START:
            inv[t] = Q(stock[k]["commercial_kb"])
        else:
            inv[t] = Q(early[k]["non_spr_including_leases_kb"]) - Q(early[k]["leases_kb"])
            if inv[t] != Q(early[k]["derived_commercial_kb"]):
                raise ValueError(f"Lease adjustment mismatch at {stamp(t)}")
        if t == START - 37:
            continue
        r = flow[k]
        d = days(t)
        production[t] = Q(r["dry_production_mmcf" if gas else "production_kb"]) / d
        unit = "mmcf" if gas else "kb"
        trade[t] = (Q(r["imports_" + unit]) - Q(r["exports_" + unit])) / d
        draw[t] = (inv[t-1] - inv[t]) / d
        use[t] = Q(r["consumption_mmcf"]) / d if gas else Q(refinery[k]["input_kbd"])
        if min(use[t], production[t]) <= 0:
            raise ValueError(f"Invalid {field} daily volume at {stamp(t)}")
    return production, trade, inv, draw, use


def matched(x, t):
    return (x[t-12] + x[t-24] + x[t-36]) / 3


def physical(data, t):
    prod, net, inv, draw, use = data
    baseline = (prod[t-1] + prod[t-2] + prod[t-3]) / 3
    gap = max(0, baseline - prod[t])
    mn, mw = matched(net, t), matched(draw, t)
    a = max([0] + [net[j] - mn for j in range(t-12, t)])
    s = max([0] + [draw[j] - mw for j in range(t-12, t)])
    available = inv[t-1] - min(inv[t-13], inv[t-25], inv[t-37])
    s = min(s, max(0, available) / Q(days(t)))
    substitute = net[t] + draw[t] >= gap + mn + mw
    continuity = restored = confirmation = None
    if t < END:
        continuity = 100 * use[t+1] >= 95 * matched(use, t+1)
    if t + 3 <= END:
        confirmation = next((stamp(j) for j in (t+2, t+3)
                             if 100 * min(prod[j-1], prod[j]) >= 98 * baseline), None)
        restored = confirmation is not None
    return dict(B=baseline, G=gap, A=a, S=s, N=net[t], W=draw[t], m_N=mn, m_W=mw,
                throughput=use[t], substitution=substitute, continuity=continuity,
                restored=restored, confirmation=confirmation, room=a+s >= gap)


def predictions(data, px, threshold):
    history = {}
    for t in range(START, END + 1):
        row = physical(data, t)
        b, g, a, s = (row[k] for k in ("B", "G", "A", "S"))
        hit = 100 * g >= threshold * b
        r = g if hit else 0
        unresolved = max(0, r - a - s)
        p = px[t+2]
        row.update(hit=hit, anchor=p, target=px.get(t+4), flat=p, momentum=p*p / px[t+1],
                   pressure=p*(b+r)/b, stock=p*(b+max(0, r-s))/b,
                   trade=p*(b+max(0, r-a))/b, joint=p*(b+unresolved)/b,
                   open=p*(b+max(0, g-a-s))/b, reverse=p*(b-unresolved)/b)
        # Eligible origins j satisfy j+4 <= t+2, hence j <= t-2.
        calibration = range(max(START, t-37), t-1)
        for model in MODELS:
            lo = hi = None
            if len(calibration) >= 24:
                errors = sorted(abs(history[j][model] - px[j+4])/px[j+2] for j in calibration)
                rank = (4 * (len(errors)+1) + 4) // 5
                width = errors[rank-1] * p
                lo, hi = max(0, row[model] - width), row[model] + width
            row[model + "_lo"] = lo
            row[model + "_hi"] = hi
        history[t] = row
        yield stamp(t), row


def agrees(raw, expected):
    if expected is None:
        return raw == ""
    if isinstance(expected, str):
        return raw == expected
    if isinstance(expected, bool):
        return raw == str(int(expected))
    # Allow floating-point roundoff but reject missing values and nonfinite numbers.
    try:
        diff = abs(Q(raw) - expected)
    except (ValueError, ZeroDivisionError):
        return False
    return diff <= max(Q(1, 10**9), abs(expected) / 10**11)


def check(price_file):
    series = prices(price_file)
    actual = records(BASE / "out/trace.csv", ["field", "month", "threshold"])
    rows = cells = bad = 0
    for field in ("gas", "oil"):
        data = inputs(field)
        for threshold in (1, 3, 5):
            for month, row in predictions(data, series[field], threshold):
                key = field, month, str(threshold)
                if key not in actual:
                    raise ValueError(f"Missing trace row {key}")
                raw = actual.pop(key)
                rows += 1
                for col, x in row.items():
                    cells += 1
                    if not agrees(raw[col], x):
                        bad += 1
                        if bad <= 12:
                            print(key, col, "expected", x, "found", repr(raw[col]), file=sys.stderr)
    if bad or actual:
        raise ValueError(f"{bad} mismatched values and {len(actual)} extra rows")
    print(f"PASS | {rows} distinct keys | {cells} checked cells including blanks | "
          "physical measures, endpoints, prices, points and intervals")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python independent.py PATH_TO_PRICE_ARCHIVE.json")
    check(Path(sys.argv[1]))
