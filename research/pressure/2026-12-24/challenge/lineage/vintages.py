"""Check same-venue conflicts separately from different-book comparisons."""
import argparse
from collections import Counter, defaultdict
import csv
from decimal import Decimal as D
import gzip
import hashlib
import io
import json
from pathlib import Path
import sys

from compare import check, records

HERE = Path(__file__).resolve().parent
PINS = {
    "catalog.json.gz": "9f9952d7ed269ba7bde0ac4f911f4bf83a1017e6e8bfd837dfece570e04f3865",
    "daily-001.csv.gz": "4f661b69caab0676aad50611f1f2ee50553c165a954422c7ffd6d6695726dc5e",
    "daily-002.csv.gz": "183006fc7dd119e261a3e8c712110c0c073ab8e2bfa60396f9055a00b68705ce",
    "daily-003.csv.gz": "6210325bb4b37d2b206107e90991b4d0b51945bd1a333b983c1d96484137da4b"
}
SOURCES = {"market02": "2026-12-02", "paired02": "2026-12-02", "market12": "2026-12-12"}


def audit(edition, crypto):
    roster = {r["symbol"]: r["venue"] for r in records(crypto / "frozen.csv")}
    check(len(roster) == 20, "Wrong crypto roster")
    for name, pin in PINS.items():
        check(hashlib.sha256((edition / name).read_bytes()).hexdigest() == pin, name)
    with gzip.open(edition / "catalog.json.gz", "rt", encoding="utf-8") as stream:
        catalog = {r["id"]: r for r in json.load(stream)}
    ids = {f"legacy.{edition_id}.{symbol}" for edition_id in SOURCES for symbol in roster}
    books = defaultdict(dict)
    for file in sorted(PINS):
        if not file.startswith("daily-"):
            continue
        with gzip.open(edition / file, "rt", encoding="utf-8", newline="") as stream:
            for row in csv.DictReader(stream):
                key, day = row["id"], row["period"]
                if key not in ids:
                    continue
                record = catalog[key]
                _, ed, sym = key.split(".")
                check(record["path"][:2] == ["Markets", "Crypto"] and record["path"][-1] == sym
                      and record["unit"] == "USD" and row["vintage"] == SOURCES[ed] == record["vintage"]
                      and day < SOURCES[ed] and day not in books[key] and D(row["value"]) > 0, key)
                books[key][day] = D(row["value"])
    check(all(len(books[k]) == catalog[k]["count"] for k in ids if k in catalog), "Count mismatch")
    out = io.StringIO()
    w = csv.writer(out, lineterminator="\n")
    w.writerow(("symbol", "bar_start_day_utc", "dec02_venue", "dec12_venue", "dec02_usd",
                "dec12_usd", "change_bp_of_dec02", "category", "exact"))
    totals, changes, deltas = Counter(), Counter(), defaultdict(list)
    for sym, venue in sorted(roster.items()):
        old, duplicate, new = [f"legacy.{name}.{sym}" for name in SOURCES]
        check(new in catalog and catalog[new]["path"][2] == venue, "Venue mismatch")
        if old not in catalog:
            w.writerow((sym, "", "", venue, "", "", "", "no_prior_series", ""))
            continue
        old_venue = catalog[old]["path"][2]
        check(duplicate in catalog and catalog[duplicate]["path"][2] == old_venue,
              "Wrong duplicate identity")
        for day, value in books[duplicate].items():
            totals["reused"] += 1
            check(books[old].get(day) == value, "Changed duplicate")
        category = "same_venue" if old_venue == venue else "venue_change"
        overlap = sorted(books[old].keys() & books[new].keys())
        if not overlap:
            w.writerow((sym, "", old_venue, venue, "", "", "", "no_common_days", ""))
        for day in overlap:
            left, right = books[old][day], books[new][day]
            diff = 10000 * (right-left) / left
            w.writerow((sym, day, old_venue, venue, left, right, f"{diff:.6f}", category,
                        int(left == right)))
            totals[category] += 1
            if left != right:
                changes[category, day] += 1
                deltas[category].append((abs(diff), sym, day))
    print(dict(totals), file=sys.stderr)
    for key, d in deltas.items():
        print(key, "differences", len(d), "largest absolute bp", max(d), file=sys.stderr)
    print(dict(changes), file=sys.stderr)
    return out.getvalue().encode("utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("edition", type=Path)
    parser.add_argument("crypto_freeze", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    data = audit(args.edition, args.crypto_freeze)
    if args.check:
        check(data == (HERE / "vintages.csv").read_bytes(), "Archived matches changed")
    else:
        sys.stdout.buffer.write(data)
