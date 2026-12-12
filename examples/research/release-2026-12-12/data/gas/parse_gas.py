#!/usr/bin/env python3
"""Rebuild monthly EIA gas totals from the archived DNAV text tables, offline."""
from pathlib import Path
import csv
import re
import hashlib

HERE = Path(__file__).resolve().parent
SOURCE = {
    "n9070us2m": ("dry_production_mmcf", "U.S. Dry Natural Gas Production", 1997),
    "n9140us2m": ("consumption_mmcf", "U.S. Natural Gas Total Consumption", 2001),
    "n9100us2m": ("imports_mmcf", "U.S. Natural Gas Imports", 1973),
    "n9130us2m": ("exports_mmcf", "U.S. Natural Gas Exports", 1973),
}
HEADER = "Year Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
RELEASE = ["Release Date: 11/30/2026", "Next Release Date: 12/31/2026"]


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def cells(line):
    return [v.strip() for v in line.split("|")]


def read_table(code, title, first):
    path = HERE / "raw" / (code + ".txt")
    lines = path.read_text(encoding="utf-8").splitlines()
    if lines[0] != title + " (Million Cubic Feet)" or cells(lines[1]) != HEADER or lines[-2:] != RELEASE:
        raise ValueError(f"Unexpected title, columns, units or release date in {path}")
    data = {}
    if len(lines[2:-2]) != 2026 - first + 1:
        raise ValueError(f"Wrong number of rows in {path}")
    for expected, row in enumerate(lines[2:-2], first):
        year, *values = cells(row)
        if int(year) != expected or len(values) != 12:
            raise ValueError(f"Unexpected year or number of months in {path}: {row!r}")
        for m, value in enumerate(values, 1):
            key = f"{year}-{m:02d}"
            if key > "2026-09" and value == "":
                continue
            if key > "2026-09" or not re.fullmatch(r"[0-9]{1,3}(?:,[0-9]{3})*", value):
                raise ValueError(f"Unexpected value in {path} for {key}: {value!r}")
            data[key] = int(value.replace(",", ""))
    return data


def write_csv(name, rows):
    with (HERE / name).open("w", encoding="utf-8", newline="") as file:
        csv.writer(file, lineterminator="\n").writerows(rows)


def main():
    series = {}
    manifest = [["column", "series", "url", "units", "start", "end", "months", "page_release_date", "accessed_utc_date", "snapshot", "sha256_snapshot"]]
    for code, (column, title, first) in SOURCE.items():
        data = read_table(code, title, first)
        series[column] = data
        file = f"raw/{code}.txt"
        manifest.append([column, title, f"https://www.eia.gov/dnav/ng/hist/{code}.htm", "million cubic feet per calendar month", min(data), max(data), len(data), "2026-11-30", "2026-12-12", file, sha(HERE / file)])
    months = sorted(set.union(*(set(v) for v in series.values())))
    rows = [["month", *series]]
    for month in months:
        if month >= "1994-01":
            rows.append([month] + [v.get(month, "") for v in series.values()])
    if len(rows) != 394 or sum("" not in row[1:] for row in rows[1:]) != 309:
        raise ValueError("Unexpected number of partial or complete months")
    write_csv("gas_monthly.csv", rows)
    write_csv("gas_sources.csv", manifest)
    print("gas_monthly.csv", sha(HERE / "gas_monthly.csv"))


if __name__ == "__main__":
    main()
