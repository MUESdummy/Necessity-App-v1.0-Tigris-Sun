# J08 outcome replay for testers

[Registration and exact predictions](../../prospective/january/PROTOCOL.md) were published in [4c1715a](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/commit/4c1715a6a6ac2a353e0c8677897e55752ec46a40). This later scorer cannot change them. The target is the daily USD close ending 8 January 2027 at 00:00 UTC. A single date cannot establish replication.

## Offline checks

Use Python 3.12+, Git and Node 24 from a full trusted repository checkout. The synthetic tests need only Python, the original CSV and protocol, and [the 39 pre-outcome masks](../source_stress/masks.csv). They do not consume real outcome prices.

```sh
d=research/pressure/2026-12-24/challenge/january_score
python3 -B "$d/test_j08.py" -v
```

The [initial replay](initial_snapshot.json) uses the independently restored first public batch at `b98566b7905caf8947b9a9ab53ec7423db65e187`. It reports all 18 contracts pending, zero completed date blocks and no release. The later review of that same batch cannot establish accuracy. The full pipeline on a future, matured batch is still untested.

## Replay a witnessed snapshot

Refresh the trusted repository's main and forecast-evidence histories first. Record the full forecast-evidence commit independently from the published run and compare it with the remote branch. Use a fresh destination for each snapshot. Set `TIP` to that 40-character commit. Run the public trial's full verifier with the matching reviewed source revision and its documented dependencies before accepting any snapshot. Halt on disagreement or any verification error.

```sh
set -eu
: "${TIP:?Set TIP to the independently witnessed evidence commit}"
d=research/pressure/2026-12-24/challenge/january_score
evidence=$(mktemp -d)
git worktree add --detach "$evidence" "$TIP"
# Verify the displayed source commit in the trusted main history before running it.
revision=$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["revision"])' "$evidence/latest.json")
printf '%s\n' "$revision" | grep -Eq '^[a-f0-9]{40}$'
git merge-base --is-ancestor "$revision" origin/main
reviewed=$(mktemp -d)
git worktree add --detach "$reviewed" "$revision"
(cd "$reviewed" && node research/forward/run.mjs verify "$evidence")
git worktree remove "$reviewed"
python3 -B "$d/j08.py" . "$TIP" --masks "$d/../source_stress/masks.csv" > "j08-$TIP.json"
git worktree remove "$evidence"
```

Keep the JSON, verification log, run and collector failure logs, source revision and independent witness alongside each snapshot. Repeat after the scheduled day-one and day-seven revision checks. Compare all later evidence even if an earlier snapshot looked favorable.

The scorer checks commit ancestry, the original ledger block, chained block hashes, summary tip, protocol and prediction file hashes, 18 receipt identities and all hosted point forecasts. It executes the published [outcome parser](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/907e824a21bbc74f79a1c502d3d90889ace7602a/research/forward/outcomes.mjs) from the pinned source commit offline. This checks raw response digests, exact URL, venue, currency, instrument, clock and close. A receipt hash alone cannot establish honest collection or independent market reporting. Review collection provenance separately. An untrusted local checkout, a stale snapshot or a compromised publisher can invalidate the analysis.

Only 18 observed contracts unlock descriptive scoring. A pending, unavailable, repeated, withdrawn or revised contract blocks the panel. Changed parser versions require review. Compare all 23 methods on identical outcomes. Negative candidate-minus-comparator gaps favor ratioReturn. Exact decimal fractions determine strict signs before display rounding. The 28 point checks cover eight controls, two venue subsets and all 18 single omissions. Additional diagnostics include double omissions, within-venue exclusions, all 39 masks against noChange, common ±1% and ±5% price shocks and the worst per-asset gap within each band, including prediction breakpoints. A point advantage alone cannot authorize a robust lead. Both release and robust-lead flags remain false.

## Optional independent cross-checks

Append `--secondary verified-alternates.csv` to replay already reviewed secondary USD closes. Use the following header.

```csv
symbol,venue,currency,target_utc,receipt,sourceSha256,close
```

Copy the frozen symbol, receipt and target exactly. Use USD and only the other original exchange (Coinbase Exchange or Kraken), Bitstamp or Bitfinex. Independently verify and archive the direct pair, original response bytes, digest, trade volume, OHLC consistency, request and retrieval timestamps, bar ending exactly at the target and any conflicting versions before supplying the CSV. The optional importer checks metadata and records the file hash. It cannot authenticate the underlying secondary bytes. Preserve failures and omit missing or disputed rows. Each venue reports gaps on the same matched symbols and identifies missing counterparts. Never use these values for primary settlement. Treat a source-dependent reversal as adverse evidence even if the 28 point checks succeed.
