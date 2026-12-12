# Field constraints • research plan • 12 December 2026

The existing baseline results are known. This historical design is fixed before computing outcomes for the new signals. It is exploratory. Keep every option and preserve the existing market forecasts. No charged prediction or live application change.

## Identical targets, independent measurements

Use the continuity panel from Necessity commit fe12f22bf502f1cfb9ad24509dec073762a6e709, SHA-256 891118e5a1cae95bc38504ebe7078b15d9f0dd299f322f6917a2d170422c88a3. Keep each instrument's first six rows for history and all later observations for testing. Record the remaining 1,120 commodity, 486 market and 1,205 inflation points. Exclude no new series. Other previously studied fields remain outside this experiment.

A repeats the reference. B is the prior similar-history forecast from the same panel. Also compare the recorded market ENT estimate and a six-result historical median change. Report input coverage, estimation readiness, changes and ties. If support is missing, return A and record the gap. Score every series equally inside its own field. Show complete-signal subsets separately. No transfer of US inventory to precious metals or dollar money-market conditions to foreign-currency listings.

## Different hypotheses by field

1. **Physical storage.** Henry Hub and Brent at t+2 months. For each available storage month through t−3 use x = log(median of the five previous same-month levels / current stock). Gas uses EIA US working gas. US commercial crude excluding strategic and lease stocks is an adjacent proxy for Brent. Use the verified pre-2005 subtraction if all overlapping levels agree. Compare scarcity with a scale equal to the median absolute log deviation of those five levels from their median. The current month and at least two of the last three must have above-scale pressure in the same direction for persistence. Test t−5, and a second replay omitting derived oil history.
2. **Financing conditions.** Apply to all USD quotes with their frozen 15-day or 15-session targets. From matched positive-volume SOFR and EFFR dates strictly before the origin discard the last complete date for release timing, then use the latest five matched observations against the previous 60. Keep the secured-minus-unsecured rate spread in basis points. Center at the median of the 60. Scale by the larger of one basis point and their median absolute deviation. Divide each of the five centered spreads by the geometric mean of its two volumes relative to their respective prior medians. Use the median adjusted spread as x. Require at least three days above scale in the same direction. Test dropping six dates instead of one, and separately omit the volume adjustment. Funding stress is a proxy shared across markets. The sign of its association with each instrument is estimated separately.
3. **Tax wedge.** Annual CPI percentage change at y+2. Use day-weighted standard VAT rates for the origin year and its predecessor in covered European economies. Compute x = 100 × [(100 + mean rate this year)/(100 + mean rate last year) − 1]. Test removal of half the current tax contribution from persistence as a temporary base effect. The alternative is A − 0.5x in percentage points. Compare full removal and a one-year older input separately. The scale is the median absolute annual tax wedge over up to five preceding years, with at least three available. Persistence requires a nonzero current wedge above this scale and a matching direction of year-on-year tax differences on at least half the calendar days. Match leap day to 28 February when necessary. Do not import future tax changes. The reference assumes access to the origin-year CPI and enacted rates. An annual replay cannot validate a monthly or 15-day horizon.

## Common comparison

Inventory and funding are in different units. Within each instrument fit a zero-intercept slope from x to the subsequent log price change using strictly earlier resolved rows (target before current origin). Use at least six complete pairs. Multiply the ordinary slope by n/(n+6) for fixed shrinkage. Predict A × exp(slope × x). If the sum of squared signals is zero use A. No fitted tax slope. Models use only their own earlier responses. A slower data clock also applies to past signals in that variant.

Compare the following on fixed rows. The primary candidate is the persistent rule. Also keep each intermediate step, including the opposite-direction check even if it wins.

- Raw adjustment, without a threshold.
- Magnitude only. Require |x| strictly greater than the domain scale.
- Persistent. Require magnitude and the field-specific duration test.
- Reverse the raw adjustment in log space for prices or in percentage points for CPI.
- Lagged evidence and field-specific alternatives as above, each with and without persistence.

These are operational tests of constraint strength relative to local variability and duration. They do not identify ENT's theoretical coherence ratio, prove a universal threshold or yield calibrated probabilities. No change to core axioms or threshold constants.

## Evaluation and stop rules

Use absolute percentage error relative to the observed price, and absolute error in percentage points for CPI. After four earlier scored errors are strictly resolved, take the ordered absolute residual at rank ceil[0.8(n+1)]. Use log residuals and multiplicative bounds for prices, additive errors otherwise. Score width plus ten times the distance outside, normalized by A for prices. Count empirical coverage. Repeat scoring on the last third of each series (rounded up), common supported dates, and by shared target calendar month or year. Treat the last third as a time sensitivity on known data.

A promising signal needs lower point and interval loss than both A and B, at least 75% coverage with at most a two-point drop versus A, and no loss reversal in the latest third. A threshold claim additionally requires improvement over the same raw inputs. Retain the earlier 20% large-gain benchmark on both losses, adverse lag checks and removal of each shared target period. Reweight whole calendar blocks with 800 positive random weight sets using fixed seed ENT-2026-12-12-fields. These are sensitivity tests on existing cases. They cannot generate new observations. No search for a favorable clock or winner. Even a pass requires first-release replication.

Run integrity, time, leakage, source and verification checks before accepting any result. Preserve all deviations, corrections, null results and limitations in the review record.
