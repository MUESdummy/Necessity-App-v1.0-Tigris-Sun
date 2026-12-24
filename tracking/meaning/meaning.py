#!/usr/bin/env python3
"""Replay a locked reference catalog without network access or production writes.

python3 meaning.py                       Check the frozen catalog and examples only.
python3 meaning.py --root /path/to/repo  Also compare selected working file bytes.
python3 meaning.py --git /path/to/repo   Also replay the original committed blobs.

The embedded digest guards against accidental drift. Use a trusted copy of the
verifier. A change requires a new reviewed record. Never auto-rewrite a baseline.
"""
import argparse
import os
import hashlib
import json
import subprocess
from fractions import Fraction as F
from pathlib import Path



CATALOG = Path(__file__).with_name("meaning.json")
DIGEST = "f60ab819d125f88d8ca61e085a724320db7d65c6501497c0a8f09382ff45e1e8"


def require(condition, message):
    """Fail the check even when Python optimization disables assertions."""
    if not condition:
        raise ValueError(message)


def catalog(raw):
    """Verify the exact bytes, including UTF-8 spelling, before parsing."""
    require(hashlib.sha256(raw).hexdigest() == DIGEST, "catalog bytes changed")
    return json.loads(raw.decode("utf-8"))


def read_sources(record, root=None, git=None):
    """Read only pinned paths. Do not execute code taken from the checked source."""
    require((root is None) != (git is None), "choose one source mode")
    files = {}
    for path, item in record["sources"].items():
        if git is not None:
            ref = record["commit"] + ":" + path
            data = subprocess.check_output(["git", "--no-replace-objects", "-C", str(git),
                                            "cat-file", "blob", ref],
                                           env={"PATH": os.environ["PATH"], "GIT_CONFIG_NOSYSTEM":"1",
                                                "GIT_CONFIG_GLOBAL":os.devnull, "GIT_NO_LAZY_FETCH":"1"})
        else:
            file = root / path
            require(file.resolve().is_relative_to(root.resolve()) and not file.is_symlink(),
                    f"source is redirected: {path}")
            data = file.read_bytes()
        require(hashlib.sha256(data).hexdigest() == item["sha256"], f"changed bytes: {path}")
        files[path] = data.decode("utf-8")
    return files


def eligible(rolling_hits, starts, hits, windows, z):
    """Exact Wilson-lower-bound test via inversion at 0.70, for valid counts."""
    require(0 <= rolling_hits <= starts and 0 <= hits <= windows, "invalid counts")
    # p̂ > 0.70 is needed before squaring the one-sided score statistic.
    gap = 10 * hits - 7 * windows
    return (starts >= 200 and 10 * rolling_hits > 7 * starts and gap > 0
            and gap ** 2 > z ** 2 * 21 * windows)


def joint(estimate, close, low, high):
    """Evaluate the historical event on one observation."""
    return low <= close <= high and 100 * abs(close - estimate) <= 12 * estimate


def v5(estimate, close):
    """Check the regular v5 score boundary only. This cannot settle a receipt."""
    if close is None:
        return "pending"
    require(estimate > 0 and close > 0, "nonpositive price")
    return "met" if 10 * abs(close - estimate) <= 3 * close else "below"


def replay(ref):
    """Check contrasting denominators and strict versus inclusive decisions."""
    z = F(ref["historical_screen"]["z"])
    require(not eligible(199, 199, 100, 100, z) and not eligible(140, 200, 100, 100, z)
            and eligible(141, 200, 100, 100, z), "strict rolling gate")
    require(not eligible(180, 200, 77, 100, z) and eligible(180, 200, 78, 100, z)
            and not eligible(180, 200, 0, 0, z), "Wilson gate")
    require(joint(100, 88, 88, 112) and not joint(100, 113, 88, 114)
            and not joint(100, 111, 88, 110), "historical event")
    require(v5(130, 100) == v5(70, 100) == "met" and v5(131, 100) == "below"
            and v5(100, None) == "pending", "regular v5 scoring")
    m = ref["frozen_market_evidence"]
    require((m["measured"], m["markets"], m["qualified"]) == (35, 75, 0)
            and m["rolling_total"] != m["disjoint_total"], "market evidence")
    c = ref["continuity_edition"]
    require(sum(c["counts"].values()) == c["rows"] == 587977 and c["new_forecast_claims"] == 0,
            "storage totals and forecast status")
    return ["strict rolling gate", "disjoint Wilson gate", "range and tolerance",
            "regular v5 terms", "unfavorable market outcomes", "edition scope"]


def compare(ref, sources):
    """Check edition fields and original policy identifiers."""
    summary = json.loads(sources["research/continuity/editions/2026-12-24/summary.json"])
    for key in ("counts", "rows", "fields", "new_forecast_claims"):
        require(summary[key] == ref["continuity_edition"][key], key)
    require(ref["historical_screen"]["z"] in sources["lib/core/copper-confidence.ts"],
            "Wilson coefficient")
    require("demo-copper-research-v5" in sources["lib/core/demo-policy.ts"]
            and "demo-copper-research-v4" in sources["lib/core/demo-policy.ts"],
            "settlement policy versions")
    market = sources["research/continuity/MARKET.md"]
    require("390 joint hits in 696 disjoint windows" in market and
            "4,757 in 7,922 overlapping rolling starts" in market, "historical samples")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--git", type=Path, help="repository with the recorded commit")
    mode.add_argument("--root", type=Path, help="checkout containing current source files")
    args = parser.parse_args()
    try:
        ref = catalog(CATALOG.read_bytes())
        checks = replay(ref)
        verification = "CATALOG_ONLY"
        count = 0
        if args.root is not None or args.git is not None:
            files = read_sources(ref, args.root, args.git)
            compare(ref, files)
            count = len(files)
            verification = "WORKING_FILES" if args.root is not None else "HISTORICAL_COMMIT"
        print(json.dumps({"project": ref["project"], "reference_commit": ref["commit"],
                          "checked": verification, "source_files_verified": count,
                          "checks_passed": checks, "status": "PASS"}, ensure_ascii=False))
    except (OSError, subprocess.CalledProcessError, ValueError, KeyError, TypeError,
            IndexError, ArithmeticError) as error:
        raise SystemExit(f"REVIEW REQUIRED: {error}") from error


if __name__ == "__main__":
    main()
