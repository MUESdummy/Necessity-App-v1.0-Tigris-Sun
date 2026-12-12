# Can alternatives cushion a production shortfall?

**Decision record · 12 December 2026 · version 1**

This is a before-scoring specification for a retrospective test and one forward comparison. The monthly price history and some supply inputs have appeared in previous experiments. The choice of two networks reflects data access. The treatment of duration, feasible alternatives and independent restoration follows the [previous recommendation](../transmission-2026-12-12/README.md). No result here changes a live forecast. This study cannot validate the whole of ENT.

## Scope and time

Use both US natural gas and US crude oil for every month t from January 2005 through September 2026. Use earlier data for initialization. Keep records even when outcomes are pending. Use the EIA November 2026 snapshot and the prior pinned stock, refinery and monthly price archives. Divide monthly volumes by actual calendar days. For crude use commercial inventory excluding the strategic reserve, the derived lease-adjusted history up to 2004, then published commercial stocks. For gas use working inventory. Use gas consumption and oil refinery input as separate throughput measures. Compare the US gas price and Brent, acknowledging international exposure. Use consecutive calendar months. Require complete inputs, unique keys and positive production, throughput and prices. No imputation or deletion of outliers.

## Operational hypothesis

An adverse change of a given size should be easier to absorb when a system has previously demonstrated another way to supply that amount. Distinguish room before a disturbance, the actual response, downstream continuity, restoration of the primary pathway and the subsequent price. A pathway inferred from separate historical maxima can be infeasible. The joint rule makes an optimistic prediction which can be contradicted. It does not identify physical capacity.

All flows below are daily averages in MMcf or thousand barrels. Average monthly rates with equal month weights. Define:

- B = mean domestic production in t−3 through t−1. Gap G = positive part of B minus production at t. Pressure p = G/B. Enter at p ≥ 0.03. Repeat at 0.01 and 0.05 as sensitivities. These engineering test values are fixed choices. No claim that they are ENT constants.
- N = imports minus exports. W = previous month-end inventory minus current month-end inventory, divided by days in the current month. W includes changes unrelated to release. For N and W separately let m be the mean for the same calendar month as t in the preceding three years.
- Trade room A = positive part of the maximum N over the prior 12 months minus its m. This permits export reductions. Stock room S = minimum of (i) the positive part of the maximum W over the prior 12 months minus its m and (ii) the positive part of prior inventory above the minimum inventory in the three earlier calendar matches to t−1, divided by days in t. This measures possible incremental relief including reduced injections. A and S use information dated strictly before t. No simultaneous availability is guaranteed.
- For a hit, predict full replacement if A+S ≥ G. Compare against actual incremental net imports plus incremental draw, N(t)−m_N+W(t)−m_W ≥ G. Retain negative offsets. Show the entire contingency table. Predict downstream continuity with the same rule. Define continuity as throughput in t+1 ≥ 95% of its own previous three matching calendar months' mean. Throughput is demand-sensitive. Neither balance identity nor weak demand establishes recovery.
- Separately report restoration of domestic production to ≥98% of the original B for two consecutive months within t+1 to t+3. Record the first confirming month or no confirmation. Both observations must follow t. Censor unfinished windows. Keep the three endpoints distinct. Physical outcomes are descriptive event studies because month t is normally published after t+1.

Group all hit months across both networks into consecutive chains with at most three months between successive hits. Use each network's first hit within each chain as its index date. Count joint chains once. Retain other months and later hits in the audit trail. Contrast first hits with no-hit months in the same network more than three months from any hit in either network. Such controls are descriptive and use hindsight. Report endpoint rates by room status. A directional result requires at least ten completed distinct clusters in each room group per network, positive rate differences for both substitution and continuity, and better classification than either constant rule. Otherwise label it unsupported. Restoration is a diagnostic, not a required consequence of substitution.

## Price forecast under publication delays

Use t+2 as price anchor P and t+4 as target. This allows t+3 for receipt of t data and the anchor. Revised archive values cannot prove past availability. In all models below multiply P by one plus the adjustment. R = G when a hit occurs and zero otherwise.

| Model | Adjustment |
| --- | --- |
| Flat | zero |
| Momentum | P divided by price in t+1 minus one |
| Pressure | R/B |
| Stock only | max(0,R−S)/B |
| Trade only | max(0,R−A)/B |
| Joint | max(0,R−A−S)/B |
| No entry threshold | max(0,G−A−S)/B |
| Reversed | −max(0,R−A−S)/B |

A one-for-one fractional mapping is a deliberately simple test assumption. The reversed sign challenges the direction. Do not select among models or revise the coefficients. Use every resolved origin, the hit subset and the first hits. Primary losses are absolute price error divided by anchor, and the central 80% interval score divided by anchor. For each model use the prior 36 most recent resolved absolute errors in anchor units with target month ≤ current anchor month. Require at least 24. Take rank ceil(0.8(n+1)), symmetric around the point in anchor units with a zero price floor. Score width plus ten times distance outside. Report coverage and mean width. Preserve pending records for August and September 2026. December is in progress. Only the January 2027 target is wholly future. Score January against the first verifiable World Bank Pink Sheet release of that monthly series using full archived precision, preserving the release and collection dates. Leave unresolved if unavailable.

For both losses report results per network, a post-break restriction t ≥ January 2017 (lags entirely after Alaska inclusion), and sensitivity to dropping each shock chain and each calendar year in turn. Use 800 paired calendar year resamplings with replacement and 800 paired circular 12-month block resamplings, common time weights across networks and models. Use Python Random seeds 121201 and 121202, sorted anchor origins by t, truncate to original number of resolved months. Reweight historical losses only. Report counts beating **all** other models on both full losses. A tie is no win. These are stress tests, not additional historical events or calibrated probabilities.

Require the physical criteria and, separately in each network at 3%, lower full losses for the joint rule than every comparison on both metrics, 75–90% coverage, lower point error than flat and pressure on first hits, preservation of both full loss advantages in the post-break and omission checks, and ≥720 strict paired wins in each resampling family to warrant new validation. A null, adverse, tied or insufficient result stays visible. No deployment follows this experiment.

## External check

Hurricane Ida in 2021 is a single illustrative event chosen before panel scoring. BSEE reported offshore shut-ins were already inspected when writing this specification. Use the full report sequence including flagged days, distinguish missing from zero, and report residual shut-in at last observation. Keep the event out of model inputs. Compare timing against national measurements without attributing all changes to the storm. No use of the case to set or validate cutoffs.
