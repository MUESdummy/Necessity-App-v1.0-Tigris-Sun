"""Secondary source diagnostics. Deliberate splices are invalid forecasts."""
import argparse
from collections import Counter
import csv
from decimal import Decimal
import io
from pathlib import Path
from statistics import median
import sys

from compare import compare, check, sign

HERE = Path(__file__).resolve().parent


def audit(edition, freeze):
    raw = compare(edition, freeze)
    check(raw == (HERE / "historical_comparison.csv").read_bytes(), "Comparison inconsistent")
    records = list(csv.DictReader(io.StringIO(raw.decode())))
    pairs = {(r["geo"], r["indicator"], int(r["year"])): (Decimal(r["wdi_pct"]),
             Decimal(r["alternate_pct"])) for r in records if r["wdi_pct"] and r["alternate_pct"]}
    print("Level pairs", len(pairs), "median absolute gap (pp, six-place inputs)",
          f"{median(abs(x-y) for x,y in pairs.values()):.6f}", file=sys.stderr)
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(("horizon_years", "geo", "indicator", "end_year", "wdi_delta_pp",
                     "other_delta_pp", "wdi_sign", "other_sign", "invalid_wdi_to_other_sign",
                     "invalid_other_to_wdi_sign"))
    for h in (1, 2, 3):
        totals = Counter()
        balance = Counter()
        for (g, i, year), (w1, a1) in sorted(pairs.items()):
            if any((g, i, y) not in pairs for y in range(year-h, year)):
                continue
            w0, a0 = pairs[g, i, year-h]
            # The alternate levels are rounded to 6 decimal places in the archived table.
            check(min(abs(a1-a0), abs(a1-w0), abs(w1-a0)) > Decimal("0.000001"),
                  "A sign may depend on display rounding")
            w, a, mixed, reverse = map(sign, (w1-w0, a1-a0, a1-w0, w1-a0))
            totals["n"] += 1
            totals["same_source_differences"] += (w != a)
            totals["invalid_wdi_to_alt_differences"] += (w != mixed)
            totals["invalid_alt_to_wdi_differences"] += (w != reverse)
            balance[g] += 1
            writer.writerow((h, g, i, year, f"{w1-w0:.6f}", f"{a1-a0:.6f}", w, a, mixed, reverse))
        print(h, dict(totals), dict(balance), file=sys.stderr)
    return out.getvalue().encode("utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("edition", type=Path)
    parser.add_argument("electricity_freeze", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = audit(args.edition, args.electricity_freeze)
    if args.check:
        check(result == (HERE / "stress.csv").read_bytes(), "Stress rows changed")
    else:
        sys.stdout.buffer.write(result)
