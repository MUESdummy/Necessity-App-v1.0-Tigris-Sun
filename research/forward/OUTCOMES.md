# Prospective outcome review

The unit is the **first frozen issue for a market and reference close within one protocol**. The earliest issuance timestamp wins. The lexicographically first receipt digest breaks a tie. Later attempts stay visible as repeats even if the first issue was withdrawn. No account, settlement, balance or mail data enters these calculations.

## Rebuild from a checkpoint

1. Start with the frozen panels, the matching version of the code and calendar, and the complete saved public observation array. Verify the archive against its independent pin. Reconstruct the measured gates and model prices with `panels.mjs`. Separate protocols before resolving or scoring.
2. For offline reproduction call `await score(records, observations, asOf)` with the stored millisecond cutoff and only the frozen inputs and responses available at that cutoff. Pass the resulting `results` array to `review` from `prospective.mjs`. Both steps work offline. An unrecognized source, broken digest, altered price, duplicate receipt, mixed protocol or impossible time fails verification.
3. To advance, call `await resolve(records, previousObservations)`. Save the entire returned observation array with the new snapshot, alongside the prior snapshot, attempted, added, unavailable and deferred counts. Then call `score` with a fresh clock. Never substitute a later query for retained bytes when reconstructing an earlier review. Keep snapshots even after a parser change.
4. Recheck unresolved origins on the next collection. A successfully observed origin becomes due again one and seven days after the first retrieval. If both checks have been missed, one new retrieval covers the current check. Earlier source versions may no longer be recoverable. A failed recheck leaves a prior validated close intact. Different validated closes quarantine the entire origin as revised and retain all values for investigation.

Run the focused offline checks from the repository root.

```sh
node --experimental-strip-types --test research/forward/outcomes.test.mjs research/forward/prospective.test.mjs
```

## Collection rules

Each receipt records the exact source URL, UTF-8 response body, SHA-256 of the body bytes, request start, retrieval time, instrument, venue, currency, maturity, close and original forecast ID. A digest detects changes relative to a trusted checkpoint. It cannot prove when the exchange sent a response or authenticate a rewritten archive. Preserve independent version history and synchronize the collector clock.

The resolver uses the application's own `readClosingPrice` and listing calendars. Crypto uses the completed UTC day ending at the 15-day target. Listed instruments use the fifteenth exchange session, with the application's currency, timezone and split checks. Only the original Coinbase Exchange, Kraken or Yahoo Finance endpoint can supply the close. Unknown, ambiguous, split-affected or still-open target candles cannot create an observed outcome.

Collection uses HTTPS with certificate validation, rejects redirects, and limits JSON bodies to 2,000,000 bytes after transport decompression. Three workers share a 90-second request budget. Each origin has eight seconds including retries. The queue order varies by invocation time and receipt ID to prevent fixed preference for early failures. A failed source leaves the origin unresolved. A deferred request remains due. Older provider data can disappear, so preserve the first successful capture promptly.

## What the scores mean

For an observed positive close Y, point estimate E, published lower and upper endpoints L and U, and the pre-issue unchanged estimate R, compute the following.

| Output | Calculation |
| --- | --- |
| Point error in percent | 100 × abs(E − Y) / Y |
| Range hit | L ≤ Y ≤ U |
| Tolerance hit | abs(E − Y) ≤ 0.12 × E, using the application's exact fraction check |
| Joint hit | Both range and tolerance hit |
| Width in percent | 100 × (U − L) / R |
| Normalized 80% interval loss | 100 × ((U − L) + 10 × max(L − Y, Y − U, 0)) / R |

The interval loss penalizes excessive width and misses. The coefficient is 2 / (1 − 0.8). Because R is positive and fixed before the outcome, scaling preserves the proper interval score for the central 80% interval. Check actual coverage alongside width and loss. Mean absolute percentage error is the protocol's chosen point criterion and can give extra weight to small realized prices. A range hit alone can conceal weak point accuracy.

The historical confidence score is a one-sided Wilson lower bound on a historical joint-hit rate. The gate independently requires at least 200 rolling studies, rolling joint rate strictly above 70% and the bound strictly above 70%. The score alone never grants eligibility. The descriptive bands show mean score and subsequent joint-hit rate for the same resolved issues, including an unscored group with a null mean. An empty band has a null hit rate. No single-event probability, Brier score or independent-trial significance follows from these bands.

For a band with H hits, O observations and M unresolved mature issues, the observed rate is H / O. Sensitivity bounds are H / (O + M) and (H + M) / (O + M). These extremes describe missing outcomes only. M includes revised closes and pre-maturity withdrawals once due. A withdrawal at or after maturity cannot hide a loss. Repeats and future targets stay outside the mature denominator. Missing inputs that prevented issuance belong in the roster audit.

## Review every milestone

- **Freeze** — verify venue, reference, maturity, protocol, input availability and reconstructed model outputs. Retain failures. Never select a later issue using outcome knowledge.
- **Resolve** — reconcile due and deferred work, validate actual bytes, review revisions and compare mature counts to the roster. Preserve missingness by field.
- **Compare** — `score` shows each model's observed cohort. A positive `mapeDelta` means higher error for the candidate. A positive `improvementPctPoints` means lower error. Matched linear controls use the identical signal and common observed rows. Interval losses here use percentage units, 100 times the historical ratio.
- **Review** — `review` restricts each field to cases with all five signals and all four controls. It averages paired differences within each target date, then averages dates. Positive gains favor the challenger for loss reduction and joint-rate increase. Inspect both chronological halves and the separate subset with the seismic control. The first half receives the smaller count for odd date totals. One date cannot supply two halves.
- **Decide** — count disjoint windows using the earliest matched reference for each target date in a field. Even disjoint windows may share regimes or source revisions. Fewer than 24 such windows in any field defers inference. Reaching 24 triggers the further review described in [PROTOCOL.md](PROTOCOL.md). The descriptive module does not implement simultaneous calendar-block intervals or independent confirmation. Its release flag always stays false. No directional result authorizes deployment.

The BTC fixture uses the archived December 7 issue and the December 21 UTC close of 44,995.99 USD. The archived query has different parameter ordering and URL encoding. A direct canonical request reproduced its body digest. The offline test checks parsing and scoring only. The original model's 4.2653% error exceeded unchanged at 3.0992% despite a joint hit. The expanded model's 3.0887% error came with a wider interval. This single historical case remains outside the new prospective cohort.
