#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
here="$PWD"
parent="$(cd ../field-constraints-2026-12-12 && pwd -L)"
pink="$(realpath "${1:-../../../public/validation/commodity-pink-sheet-2026-11.json}")"
wdi="$(realpath "${2:-../../../lib/server/economic-publication.json}")"
export PYTHONDONTWRITEBYTECODE=1
unset PYTHONOPTIMIZE
sha256sum -c --quiet SHA256SUMS
(cd "$parent" && sha256sum -c --quiet SHA256SUMS)
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/$(basename "$here")"
cp -r "$parent/." "$tmp/field-constraints-2026-12-12"
cp -r "$here/"*.py "$here/data" "$tmp/$(basename "$here")/"
cd "$tmp/$(basename "$here")"
python3 data/verify_flow.py --stocks ../field-constraints-2026-12-12/data/energy/us_gas.csv > "$tmp/gas.log"
python3 data/vat/verify.py
python3 reference.py --out "$tmp/reference.csv" > "$tmp/reference.log"
python3 historical.py "$tmp/reference.csv" "$tmp/trace.csv"
python3 verify_weights.py out "$tmp/trace.csv" > "$tmp/weight-audit.json"
python3 reference_cpi.py "$tmp/decimal.json" > "$tmp/cpi.log"
python3 prospective.py "$tmp/decimal.json"
for f in "$here"/out/*; do cmp "$f" "out/$(basename "$f")"; done
cd "$here"
python3 audit.py "$pink" "$wdi"
echo "All result files matched byte for byte."
