"""Reconcile monthly 2026-11-30 EIA CSVs. Optionally re-extract from EIA table text."""
import argparse
import csv
import hashlib
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FILES = {
    "us_gas.csv": ("71f1758593a2084586fd6b14ebce4df099448c25192d88ea6c72ce09de5844de",
                   1994, "2026-09", ("n5020us2m", "n5410us2m", "n5510us2m")),
    "us_gas_check.csv": ("89568d73874f5276d0f4d5b01a2f7acc1935059a2b9481dfb66c81dfdf6bf0c4",
                         1994, "2026-09", ("n5030us2m", "n5010us2m")),
    "crude.csv": ("94de888f6609c36be9afaa984664cea8207f5a7ba73584ad7bdd45887379070b",
                  2005, "2026-09", ("MCESTUS1", "MCSSTUS1", "MCRSTUS1")),
    "crude_history.csv": ("3eeb02140d99c84292f3567b3e6dd65df51a59fa8f3778589d84c63b8bd68f85",
                          1994, "2015-12", ("M_EPC0_SAXL_NUS_MBBL", "MCRSLUS1")),
}

def check(passed, message):
    if not passed:
        raise ValueError(message)

def extract(path, first, last):
    content = path.read_text(encoding="utf-8")
    check(re.search(r"(?m)^(?:L\d+:\s*)?Release Date:\s*11/30/2026\s*$", content),
          f"{path}: only the 2026-11-30 release is accepted")
    rows = {}
    for match in re.finditer(r"(?m)^(?:L\d+:)?[ \t\xa0]*(\d{4})[ \t\xa0]*\|(.*)$", content):
        year = int(match[1])
        if year < first or year > int(last[:4]):
            continue
        values = match[2].split("|")
        check(len(values) == 12, f"{path}: expected twelve columns for {year}")
        for month, value in enumerate(values, 1):
            key = f"{year:04d}-{month:02d}"
            if key <= last:
                value = value.replace(",", "").strip()
                check(key not in rows and value.isdigit(), f"{path}: invalid {key}")
                rows[key] = int(value)
    return rows

def verify(name, source_dir=None):
    digest, first, last, series = FILES[name]
    path = ROOT / name
    check(hashlib.sha256(path.read_bytes()).hexdigest() == digest, f"{name}: SHA-256 mismatch")
    months = [f"{y}-{m:02d}" for y in range(first, int(last[:4]) + 1)
              for m in range(1, 13) if f"{y}-{m:02d}" <= last]
    with path.open(encoding="ascii", newline="") as file:
        headers, *rows = csv.reader(file)
    check([r[0] for r in rows] == months, f"{name}: month gap, disorder or duplicate")
    entries = {r[0]: list(map(int, r[1:])) for r in rows}
    check(all(len(v) == len(headers) - 1 and min(v) > 0 for v in entries.values()),
          f"{name}: invalid stocks")
    if source_dir is not None:
        for i, sid in enumerate(series):
            observed = extract(source_dir / (sid + ".txt"), first, last)
            check(observed == {k: v[i] for k, v in entries.items()}, f"{sid}: source mismatch")
    return entries

def main():
    arg = argparse.ArgumentParser(description=__doc__)
    arg.add_argument("--tables", type=Path, help="directory of EIA pipe-delimited text tables")
    opts = arg.parse_args()
    gas, base, oil, earlier = (verify(k, opts.tables) for k in FILES)
    storage_diffs = {k: working - salt - other for k, (working, salt, other) in gas.items()}
    exceptions = {k for k, d in storage_diffs.items() if abs(d) > 1}
    check(exceptions == {f"2009-{m:02d}" for m in range(1, 13)} and
          max(map(abs, storage_diffs.values())) == 107, "gas composition anomalies changed")
    check(all(abs(total - cushion - gas[k][0]) <= 1 for k, (total, cushion) in base.items()),
          "total minus base inconsistent with working gas")
    # Same-origin comparison to the American Mineral Registry's 2026-10-30 vintage.
    for key, mmcf in zip(("2023-12", "2024-03", "2024-10", "2024-12"),
                         (3455667, 2306056, 3938399, 3437519)):
        check(gas[key][0] == mmcf, f"{key}: prior-vintage level mismatch")
    for year, change in enumerate((152738, -130998, -284602, 530286, -18148), 2020):
        check(gas[f"{year}-12"][0] - gas[f"{year-1}-12"][0] == change,
              f"{year}: prior-vintage annual change mismatch")
    check(all(total - spr == commercial for commercial, spr, total in oil.values()),
          "commercial crude does not match total less SPR")
    check(all(gross - leases == net for gross, leases, net in earlier.values()),
          "lease stock reconstruction failed")
    common = oil.keys() & earlier.keys()
    check(len(common) == 132 and all(earlier[k][2] == oil[k][0] for k in common),
          "2005–2015 lease exclusion comparison failed")
    print(f"Gas {len(gas)} observations, all reconcile to total minus base within 1 MMcf.")
    print(f"Salt + non-salt exception count above 1 MMcf = {len(exceptions)}, all in 2009.")
    print(f"Commercial oil {len(oil)} observations, exact. Reconstruction overlap {len(common)}, exact.")
    if opts.tables:
        print("All 10 published columns matched the supplied EIA source tables.")

if __name__ == "__main__":
    main()
