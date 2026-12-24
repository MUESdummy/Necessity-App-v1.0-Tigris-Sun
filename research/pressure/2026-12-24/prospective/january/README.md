# J08 | Research forecast

[Protocol](PROTOCOL.md) · [Predictions and controls](predictions.csv) · [Complete roster](roster.csv)

Rebuild from the exact evidence objects. Use a checkout of this registration, CPython 3.12 and Node 24. From the repository root run

```sh
git fetch origin forecast-evidence
pin=b98566b7905caf8947b9a9ab53ec7423db65e187
batch=1798115733011-ff4e9e103103
data=$(mktemp -d)
git show "$pin:runs/$batch/inputs.json.gz" > "$data/inputs.json.gz"
git show "$pin:ledger/$batch.json.gz" > "$data/ledger.json.gz"
study=research/pressure/2026-12-24/prospective/january
python3 -B "$study/freeze.py" "$data"
node "$study/verify.mjs" "$data" .
```

The Python check verifies compressed file hashes, all identities, the full roster and output bytes. The second check independently replays the repository's JavaScript implementation on all 18 instruments for all six neighbor and unconditional estimates, including the fitted boundaries. The other 17 prices per instrument are copied from the hash-pinned ledger.
