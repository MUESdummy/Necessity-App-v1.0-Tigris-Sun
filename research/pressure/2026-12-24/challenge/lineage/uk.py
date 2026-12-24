"""Separate UK accounting stress using DUKES flow charts. Quantities are in TWh."""
import argparse
import csv
from decimal import Decimal as D
import gzip
import hashlib
import io
import json
from pathlib import Path
import sys
from compare import check

HERE = Path(__file__).resolve().parent

# Year, total generation, combined losses, fuel inputs (excluding imports),
# imports, end uses (incl. industry use and exports), reported T&D if separated.
# Each DUKES edition's chapter 5 chart and generation page are linked in README.
DATA = [
    (2022, "325.3", "334.1", "93.6 7.6 120.5 6.5 103.4 28.1 257.8 16.2",
     "15.5", "2.2 82.9 8.4 96.2 84.5 20.8 20.8", ""),
    (2023, "292.7", "292.2", "96.2 8.4 102.2 4.7 98.0 27.6 208.4 10.5",
     "33.3", "2.1 84.1 10.9 92.6 79.4 9.5 18.7", ""),
    (2024, "285.0", "267.1", "97.7 9.7 102.5 6.0 95.7 28.7 178.8 4.9",
     "43.7", "1.9 80.3 14.0 94.4 81.8 10.3 18.5", ""),
    (2025, "293.6", "283.7", "86.4 20.1 5.4 3.7 91.5 4.7 116.8 28.0 192.2",
     "43.9", "1.7 75.0 15.6 96.2 87.0 14.2 19.0", "28.5")
]


def audit(edition, freeze):
    pins = json.loads((freeze / "input-sha256.json").read_text())
    uk = {}
    for name, digest in pins.items():
        if not name.startswith("annual-"):
            continue
        file = edition / name
        check(hashlib.sha256(file.read_bytes()).hexdigest() == digest, name)
        with gzip.open(file, "rt", encoding="utf-8", newline="") as stream:
            for row in csv.DictReader(stream):
                if row["id"] == "wdi.EG.ELC.LOSS.ZS.GBR":
                    uk[int(row["period"][:4])] = row["value"]
    out = io.StringIO()
    w = csv.writer(out, lineterminator="\n")
    w.writerow(("year", "wdi_pct", "generated_twh", "input_residual_twh", "use_residual_twh",
                "td_chart_twh", "input_residual_pct", "use_residual_pct", "chart_pct",
                "chart_rounding_min_pct", "chart_rounding_max_pct"))
    for year, gen, combined, inputs, imports, uses, direct in DATA:
        g = D(gen)
        a = g + D(combined) - sum(map(D, inputs.split()))
        b = g + D(imports) - sum(map(D, uses.split()))
        chart = ["", "", ""]
        if direct:
            check(a == D(direct), "Chart mismatch")
            half = D("0.05")
            chart = [f"{100*n/d:.6f}" for n,d in
                     [(a, g), (a-half, g+half), (a+half, g-half)]]
        w.writerow((year, uk[year], gen, a, b, direct, f"{100*a/g:.6f}", f"{100*b/g:.6f}", *chart))
    return out.getvalue().encode("utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("edition", type=Path)
    parser.add_argument("electricity_freeze", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    data = audit(args.edition, args.electricity_freeze)
    if args.check:
        check(data == (HERE / "uk.csv").read_bytes(), "UK audit changed")
    else:
        sys.stdout.buffer.write(data)
