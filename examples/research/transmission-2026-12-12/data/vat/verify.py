"""Verify the frozen VAT extension without importing study code or opening outcomes."""
import csv
import hashlib
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent

def rows(path):
    with path.open(encoding="utf8", newline="") as f:
        return list(csv.DictReader(f))

def check(condition, message):
    if not condition:
        raise ValueError(message)

rates = rows(ROOT / "rates.csv")
changes = rows(ROOT / "changes.csv")
timing = rows(ROOT / "timing.csv")
sources = rows(ROOT / "sources.csv")
ids = {r["id"] for r in sources}
keys = "AUT BEL BGR CYP DEU DNK ESP FIN FRA GBR GRC HRV HUN IRL ITA LUX MLT NLD POL PRT ROU SVN SWE".split()
check([r["key"] for r in rates] == keys, "cohort mismatch")
check(len(ids) == len(sources) == 12 and all(s["url"].startswith("https://") for s in sources), "sources")
check(len(changes) == len(timing) == 1, "expected one confirmed event")
e, t = changes[0], timing[0]
check(e == dict(key="ROU", effective="2025-08-01", rate="21", source="RO141"), "event")
check(all(t[k] == e[k] for k in ("key", "effective", "source")) and t["source"] in ids and t["corroboration"] in ids, "event link")
pub, start, confirm, observed = (date.fromisoformat(t[k]) for k in ("official_publication", "effective", "corroboration_date", "first_observed_here"))
check(pub < start < confirm < observed and (start-pub).days == int(t["calendar_days_between"]) == 7, "chronology")
for r in rates:
    k = r["key"]
    first, last = r["rate_2024_12_31"], r["latest_supported_rate"]
    check(r["local_url"].startswith("https://") and r["local_rate"] == last, k + " local")
    changed = k == e["key"]
    check(r["change_search"] == ("confirmed_change" if changed else "none_found"), k + " change status")
    check((first, last) == (t["rate_before"], t["rate_after"]) if changed else first == last, k + " level change")
    check(r["status_2026_12_12"] == ("verified" if k == "GBR" else "unverified"), k + " endpoint")
    for col, value in r.items():
        source = col.split("_")[0]
        if source not in {"TF", "OECD", "EC", "EF", "VS", "CV"}:
            continue
        covered = not ((source == "OECD" and k in {"BGR", "HRV", "CYP", "MLT", "ROU"}) or
                       (source in {"EC", "EF", "CV"} and k == "GBR"))
        expected = first if "_2025_" in col else last
        check(source in ids and value == (expected if covered else ""), k + " " + col)
base = ROOT.parents[2] / "field-constraints-2026-12-12/data/tax"
if base.is_dir():
    for filename, digest in {
        "vat.csv": "5a61c26baa2ec2e8d6bd90e547b9846157f8d6a99b457d4716886cef9a943fef",
        "PROVENANCE.md": "7be11bb219f78427bf1c162afd8fbd3a3f9843f6088273d05f8b4019633cda0d",
    }.items():
        check(hashlib.sha256((base / filename).read_bytes()).hexdigest() == digest, filename + " source hash")
    levels = {r["key"]: r["rate"] for r in sorted(rows(base/"vat.csv"), key=lambda r:r["effective"])}
    check(levels == {r["key"]: r["rate_2024_12_31"] for r in rates}, "opening rates")
    print("Original data hashes and opening rates matched.")
else:
    raise ValueError("Required archived data absent")
print("23 countries, one confirmed change, 22 exact endpoints unverified. Anchor and timing checks passed.")
