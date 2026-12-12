#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
here="$PWD"
archive="$(realpath "${1:-../../../public/validation/commodity-pink-sheet-2026-11.json}")"
export PYTHONDONTWRITEBYTECODE=1
unset PYTHONOPTIMIZE
sha256sum -c --quiet SHA256SUMS
python3 - <<'PY'
import hashlib,json
from pathlib import Path
rows=json.loads(Path("review.json").read_bytes())
for i,r in enumerate(rows,1):
    if r["id"]!=i:
        raise ValueError("Checkpoint sequence")
    for f,h in r["pins"].items():
        if hashlib.sha256(Path(f).read_bytes()).hexdigest()!=h:
            raise ValueError(f)
print(len(rows),"checkpoint records verified")
PY
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/study" "$tmp/field-constraints-2026-12-12/data" "$tmp/transmission-2026-12-12/data"
cp -r ../field-constraints-2026-12-12/data/energy "$tmp/field-constraints-2026-12-12/data/"
cp ../transmission-2026-12-12/data/crude_use.csv "$tmp/transmission-2026-12-12/data/"
cp -r data ./*.py "$tmp/study/"
cd "$tmp/study"
(cd data/gas && python3 parse_gas.py && sha256sum -c --quiet SHA256SUMS)
(cd data/oil && python3 parse.py && sha256sum -c --quiet SHA256SUMS)
python3 data/ida/extract_ida.py --check data/ida/ida_bsee.csv
python3 panel.py "$archive"
python3 independent.py "$archive"
python3 scores.py
python3 paired_check.py
python3 audit.py "$archive"
python3 controls.py
python3 crosscheck.py
python3 discrepancies.py "$archive"
diff -qr "$here/out" out
echo "All outputs matched byte for byte."
