"""Read-only audit of historical measurement differences. Never resolves a forecast."""
import argparse
from collections import Counter
import csv
from decimal import Decimal
import gzip
import hashlib
import io
import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
D = Decimal


def records(path):
    with path.open(encoding="utf-8", newline="") as file:
        return list(csv.DictReader(file))


def check(condition, message):
    if not condition:
        raise ValueError(message)


def sign(n):
    return (n > 0) - (n < 0)


def compare(edition, freeze):
    roster = records(freeze / "forecasts.csv")
    routes = records(HERE / "electricity_routes.csv")
    countries = {row["geo"] for row in roster}
    check(len(routes) == len(countries) == 44 and
          {r["iso3"] for r in routes} == countries, "Source coverage")
    issued = {(r["geo"], r["indicator"], 2025): D(r["reference_2025"])
              for r in roster if r["status"] == "issued"}
    check(len(issued) == 12, "Wrong forecast edition")
    lookup, alt = {}, {}
    for r in records(HERE / "historical_inputs.csv"):
        key = r["geo"], r["indicator"], int(r["year"])
        check(key[2] <= 2025 and key not in alt, f"Period conflict {key}")
        lookup[f"wdi.{key[1]}.{key[0]}"] = key[:2]
        if not r["part"] and not r["total"]:
            alt[key] = None
            continue
        n, m = D(r["part"]) + D(r["extra_part"]), D(r["total"]) - D(r["subtract"])
        check(m > 0 and 0 <= n <= m, f"Invalid inputs {key}")
        alt[key] = 100 * n / m
    check(issued.keys() <= alt.keys(), "Missing source disposition")
    wdi = {}
    pins = json.loads((freeze / "input-sha256.json").read_text())
    for name, digest in pins.items():
        if not name.startswith("annual-"):
            continue
        file = edition / name
        check(hashlib.sha256(file.read_bytes()).hexdigest() == digest, name)
        with gzip.open(file, "rt", encoding="utf-8", newline="") as stream:
            for row in csv.DictReader(stream):
                if row["id"] not in lookup:
                    continue
                key = (*lookup[row["id"]], int(row["period"][:4]))
                check(key not in wdi and key[2] <= 2025 and row["vintage"] == "2026-12-24",
                      f"Unexpected source edition {key}")
                wdi[key] = D(row["value"])
    check(all(wdi[k] == val for k, val in issued.items()), "Forecast anchor mismatch")
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(("geo", "indicator", "year", "issued_anchor", "wdi_pct", "alternate_pct",
                     "alternate_minus_wdi_pp", "wdi_yoy_direction", "alternate_yoy_direction",
                     "sign_check"))
    counts = Counter()
    for key, a in sorted(alt.items()):
        x = wdi.get(key)
        before = (*key[:2], key[2] - 1)
        dx = dy = diff = ""
        if a is None:
            label = "scope_unresolved"
        elif x is None:
            label = "missing_wdi"
        else:
            diff = f"{a - x:.6f}"
            if alt.get(before) is not None and before in wdi:
                dx, dy = sign(x - wdi[before]), sign(a - alt[before])
                label = "agree" if dx == dy else "differ"
            else:
                label = "levels_only"
        counts[label] += 1
        writer.writerow((*key, int(key in issued), x, "" if a is None else f"{a:.6f}",
                         diff, dx, dy, label))
    print(dict(counts), file=sys.stderr)
    return out.getvalue().encode("utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("edition", type=Path)
    parser.add_argument("electricity_freeze", type=Path)
    parser.add_argument("--check", action="store_true", help="Compare with archived output")
    args = parser.parse_args()
    result = compare(args.edition, args.electricity_freeze)
    if args.check:
        check(result == (HERE / "historical_comparison.csv").read_bytes(), "Output changed")
    else:
        sys.stdout.buffer.write(result)
