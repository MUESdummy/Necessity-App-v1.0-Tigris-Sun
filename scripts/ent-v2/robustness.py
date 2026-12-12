"""Descriptive stress tests on resolved cases. These are not confidence intervals."""
from collections import Counter, defaultdict
from datetime import date, timedelta
from hashlib import sha256
from pathlib import Path
from statistics import fmean
import csv
import json
import sys

path = Path(sys.argv[1])
if sha256(path.read_bytes()).hexdigest() != "3e60a535002f1c27ecf5eeecb8ab44d2d57d32f6362349071e3c083d20d07f87":
    raise ValueError("Wrong case file")
groups = json.loads((Path(__file__).resolve().parents[2] /
                     "public/validation/threshold-comparisons-2026-12-12.json").read_bytes())
group = {row["symbol"]: row["group"] for row in groups["rows"]}
with path.open(newline="") as source:
    records = list(csv.DictReader(source))
months = set()
for row in records:
    start = date.fromisoformat(row["origin"])
    end = date.fromisoformat(row["target"])
    row["months"] = {(start + timedelta(days=i)).isoformat()[:7] for i in range(1, (end-start).days+1)}
    months.update(row["months"])


def analyze(sample):
    by_asset = defaultdict(list)
    for row in sample:
        by_asset[row["symbol"]].append(row)
    def error(rows, key, denominator="actual"):
        return 100 * fmean(abs(float(r[key])-float(r["actual"]))/float(r[denominator]) for r in rows)
    def compare(rows):
        return error(rows, "noChange") - error(rows, "analog")
    def without(month):
        retained = [[r for r in rows if month not in r["months"]] for rows in by_asset.values()]
        if not all(retained):
            raise ValueError("Omission changes the asset set")
        return dict(windows=sum(map(len, retained)), improvement=fmean(map(compare, retained)))
    # Inspect a fixed calendar break after seeing pooled results. Keep the
    # crossing windows separate. Neither part serves as prospective evidence.
    def period(predicate):
        kept = [[r for r in rows if predicate(r)] for rows in by_asset.values()]
        if not all(kept):
            raise ValueError("Period comparison changes the asset set")
        return dict(windows=sum(map(len, kept)), improvement=fmean(map(compare, kept)),
                    unchanged=fmean(error(block, "noChange") for block in kept),
                    analog=fmean(error(block, "analog") for block in kept))
    date_break = "2026-10-01"
    before = period(lambda r: r["target"] < date_break)
    after = period(lambda r: r["origin"] >= date_break)
    # 30 complete volume days ending immediately before the December 12 cutoff.
    # Apply one common cutoff across the panel. Original membership is still fixed.
    before_liquidity = period(lambda r: r["target"] <= "2026-11-12")
    zeros = [r for r in sample if float(r["probability"]) == 0]
    gains = [compare(rows) for rows in by_asset.values()]
    return {
        "markets": len(gains), "windows": len(sample), "wins": sum(g > 0 for g in gains),
        "improvement": fmean(gains),
        "targetsThrough20261112": before_liquidity,
        "zeroAnalogFrequency": {"windows": len(zeros), "attainments": sum(int(r["attain"]) for r in zeros)},
        "attainmentsByOrigin": dict(sorted(Counter(r["origin"] for r in sample if int(r["attain"])).items())),
        "calendarSplit": {"date": date_break, "targetsBefore": before, "originsFrom": after,
                          "straddlingWindowsExcluded": len(sample) - before["windows"] - after["windows"]},
        "referenceNormalizedImprovement": fmean(error(rows, "noChange", "reference") -
                                                error(rows, "analog", "reference") for rows in by_asset.values()),
        "omitOneAssetRange": [(sum(gains)-g)/(len(gains)-1) for g in (max(gains), min(gains))],
        "removeWindowsTouchingMonth": {month: without(month) for month in sorted(months)},
    }


print(json.dumps({
    "scope": "Post hoc sensitivity only. Equal market weights. Positive values favor the full analog over the last close, in percentage points. Omit every outcome window intersecting each UTC calendar month across all markets, including intervening days. The start is excluded. These are dependent checks.",
    "all": analyze(records),
    **{g:analyze([r for r in records if group[r["symbol"]] == g]) for g in sorted(set(group.values()))},
}, indent=2))
