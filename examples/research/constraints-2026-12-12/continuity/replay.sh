#!/usr/bin/env bash
# Run from a Linux checkout. Optional input is the archived research checkout.
set -euo pipefail
if [[ $# -gt 0 ]]; then offline="$(realpath "$1")"; fi
cd "$(dirname "$0")"
src="$PWD"
tmp="$(mktemp -d)"
echo "Rebuilding in $tmp"
mkdir -p "$tmp/inputs"
cp ./*.py ./*.lock ./*.frozen ./edge.md ./ent_index.csv ./phil_index.csv "$tmp"
cp inputs/options.csv "$tmp/inputs"
cd "$tmp"
if [[ $# -gt 0 ]]; then python3 -B data.py fetch "$offline"; else python3 -B data.py fetch; fi
python3 -B data.py
python3 -B inventory.py > context.json
python3 -B experiment.py
python3 -B verify.py --stage-a > stageCheck.json
python3 -B audit.py > audit.json
python3 -B -O audit.py | cmp - audit.json
sha256sum --check --quiet stage.frozen
sha256sum --check --quiet design.frozen
python3 -B trials.py
python3 -B edge.py > edge.json
python3 -B verify.py > finalCheck.json
python3 -B -O verify.py | cmp - finalCheck.json
sha256sum --check --quiet stress.frozen
sha256sum --check --quiet calendardesign.frozen
python3 -B calendar_review.py
python3 -B check_calendar.py > calendarCheck.json
python3 -B -O check_calendar.py | cmp - calendarCheck.json
sha256sum --check --quiet analysis.frozen
python3 -B release.py > release.json
cmp release.json "$src/release.json"
python3 -B -O release.py | cmp - release.json
echo "Verified. Generated tables and all trial results remain in $tmp"
