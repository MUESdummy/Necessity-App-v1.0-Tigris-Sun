#!/usr/bin/env bash
# Run in a clean checkout on Linux, using CPython 3.12 and NumPy.
set -euo pipefail
cd "$(dirname "$0")"
sha256sum -c --quiet SHA256SUMS
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
if [[ $# == 1 ]]; then
    python3 -B project.py "$1" | cmp - data/panel.csv
fi
python3 -B data/energy/verify_energy.py
python3 -B data/funding/verify_funding.py
python3 -B data/tax/verify.py
python3 -B study.py "$tmp" --details
python3 -B geography.py "$tmp"
python3 -B exposure.py "$tmp"
for table in results.json series.csv deletions.csv assignments.csv geography.json exposure.json; do
    cmp "runs/$table" "$tmp/$table"
done
python3 -B verify_stress.py "$tmp"
python3 -B verify_draws.py "$tmp"
python3 -B verify_geography.py "$tmp"
echo "Reproduction complete. All six published result files matched byte for byte."
