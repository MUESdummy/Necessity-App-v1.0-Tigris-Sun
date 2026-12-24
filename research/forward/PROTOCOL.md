# Public forecast trial 1 · review rules

**Purpose.** Determine whether dated observations from the continuity archive improve
15-session listed forecasts or 15-day crypto forecasts relative to the current public
engine. No research variant can authorize copper, change a user's percentage or release
a prediction. A separate reviewed change is required for deployment. The first study
is exploratory. Two real replay smoke tests (BTC and QQQ) were inspected before
finalizing these review rules. None of the prospective outcomes were available.

## What counts

1. Keep the full scheduled market roster, refusals, exclusions and failed refreshes.
   Inputs are the numeric panel and dated evidence used by the public market refresh.
   Reproduce the core output, historical origins, benchmarks and eligibility before
   accepting a replay. Reject a partial roster or a historical fixture as new evidence.
2. Fix the five directional tests and one negative control in [SIGNALS.md](SIGNALS.md).
   Test each alone and all five together. Preserve the same origin and maturity
   in each paired comparison. No filling missing inputs from the future, searching
   multiple lags for a winner, retuning on misses or treating a cascade as causal.
   A change to transforms, sources, model or clock starts a separate cohort.
3. Retrospective checks use retrieval-vintage data. Revisions, common factors and
   market selection can bias them. Report equal-market mean absolute percentage
   error (MAPE), mean interval score, range and joint performance, by field and
   across fields. Positive candidate-minus-control error means deterioration.
   Show sensitivity to deleting a window and to using only later windows.
   Preserve disagreement on threshold side and point forecast direction.
4. Freeze the public comparison and all alternatives before maturity. Resolve the
   first issue per instrument and reference close, including misses. Use only the
   declared venue and target. Retain failures, disputed revisions and withdrawals.
   Review confidence bands against the observed joint event, plus missing-outcome
   bounds. A historical Wilson lower bound is not a probability forecast. Never
   rebrand a range hit as a joint hit, or a relative improvement as accuracy.
5. The **primary prospective contrast** is all five versus unchanged, matched
   regression with the same signals, original regression and original ENT on
   identical rows. Loss is absolute error divided by actual close. Require lower
   error and no worse normalized 80% interval score and joint rate against every
   control. Inspect two time halves and each field separately. Compare the placebo.
   Individual signals are exploratory. Require separate confirmation for a new
   selection. Preserve failures in the ledger whatever the outcome.
6. Do not decide from thousands of correlated rows. First review after at least
   24 nonoverlapping target periods per field for the unchanged protocol. Group by
   target date, average within date, then average dates. Use a fixed-length
   calendar block resampling analysis accounting for overlapping horizons and
   common shocks, with simultaneous 95% bounds over the four contrasts, fields
   and outcomes. Repeat with longer blocks and stress unresolved cases. Until a
   separately reviewed confirmation can exclude deterioration, leave production
   unchanged. No automated promotions. This minimum is a review trigger, not
   proof of power. Sparse, revised or contradictory evidence may remain undecidable.
7. Independently require the existing strict eligibility check for each proposed
   forecast. At least 200 rolling checks, rolling joint rate **above** 70% and
   the one-sided 95% Wilson lower bound from disjoint windows **above** 70%.
   Equality fails. Short samples, missing evidence and rounded percentages never
   qualify. This historical filter cannot guarantee future performance.

Any change in collateral economic, data licensing or privacy assumptions requires
review before extending the public roster. The data path has no account bindings.
Only numerical panels, their public provenance and outcome evidence belong here.
