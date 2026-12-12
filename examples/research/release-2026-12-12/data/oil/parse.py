"""Rebuild monthly U.S. crude oil volumes from the saved EIA text snapshots."""
import csv
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SERIES = {
    "MCRFPUS1": "production_kb",
    "MCRIMUS1": "imports_kb",
    "MCREXUS1": "exports_kb",
}
MONTHS = [
    f"{year}-{month:02}"
    for year in range(1994, 2027)
    for month in range(1, 10 if year == 2026 else 13)
]


def read_series(code):
    raw = (ROOT / (code + ".txt")).read_text(encoding="utf-8")
    values = {}
    for row in raw.splitlines():
        match = re.match(r"^L\d+:\s*(\d{4})\s*\|(.*)$", row)
        if match and 1994 <= int(match[1]) <= 2026:
            for index, cell in enumerate(match[2].split("|"), 1):
                key = f"{match[1]}-{index:02}"
                if key <= MONTHS[-1]:
                    if key in values or index > 12:
                        raise ValueError(f"{code} unexpected column or duplicate {key}")
                    values[key] = int(cell.strip().replace(",", ""))
    return [values[key] for key in MONTHS]


if __name__ == "__main__":
    series = [read_series(code) for code in SERIES]
    with (ROOT / "crude_monthly.csv").open("w", encoding="utf-8", newline="") as out:
        writer = csv.writer(out, lineterminator="\n")
        writer.writerow(["month", *SERIES.values()])
        writer.writerows(zip(MONTHS, *series))
