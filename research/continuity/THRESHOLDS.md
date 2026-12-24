# Measuring a threshold and testing what follows

The operational question for a field is whether a signal measured before an event predicts an independently observable outcome better than a simpler rule. Coherence, crossing, persistence, prediction and cause each need their own test. A large ratio alone answers none of the last three questions.

Use [methods.json](editions/2026-12-24/methods.json) for versioned evidence, [fields.json](editions/2026-12-24/fields.json) for descriptive field comparisons, [diagnostics.json.gz](editions/2026-12-24/diagnostics.json.gz) for series-level denominators and [MARKET.md](MARKET.md) for the existing financial model. All measurements here can be wrong. The archive exposes specific failure conditions and evidence needed to change the conclusion.

## What transfers from ENT

[ENT, commit 23027b3](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/tree/23027b3b9e70299bd2e6d89dde7e76710660e8bb) distinguishes a prior crossing, current position and continued maintenance. For a **positive** local boundary $b$, $\kappa_t=\tau_t/b$ locates the observation. Equality is the boundary. A score above one does not certify an outcome. With a signed or zero cutoff, compare $s_t-b$ directly and document which side predicts what. An average of scores measures smoothing. Testing hysteresis requires evidence that the response depends on prior direction or state at the same input.

[The corrections](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/blob/23027b3b9e70299bd2e6d89dde7e76710660e8bb/docs/ENT_Public_Corrections_2026-12-13.md) and the [website results register](https://emergent-necessity.org/Simulationa/results.json) place quantum validation on hold. Exclude it from calibration, cross-domain corroboration and performance claims. K84's propositions remain hypotheses. The seven proposed constraints are questions to test. The number seven and specific thresholds from other experiments have no automatic empirical standing here.

| Proposed constraint | What to measure or challenge |
| --- | --- |
| Recursion rate | Count fresh updates and genuine opportunities per elapsed time. Separate repeated receipts and changing source cadence. |
| Coherence efficiency | Compare net movement to total movement. Test against a simpler trend of the same length. |
| Persistence time | Track consecutive observations and elapsed duration, including resets. Use an independent future endpoint. |
| Contradiction | Keep both values for a disagreement. Test whether a decision changes under the alternate vintage. A revision count alone is not an entropy measure. |
| Modal tightness | Show the conditional outcome distribution, absolute error and coverage at a predeclared width. A narrow but wrong interval fails. |
| Resilience | Remove one source, geography, event cluster or regime at a time. Compare nearby thresholds and reverse lags. Check whether the direction survives. |
| Syntactic energy | Only report costs measured in the relevant units. Price volatility, token costs, people and joules cannot substitute for one another. Leave unmeasured quantities unknown. |

## Replicable exploratory measurement

[threshold.py](threshold.py) implements a new **directional persistence diagnostic** for regular series. This proxy was chosen for a retrospective comparison. It is separate from the frozen financial specification and has no prospective validation. Work within one series, source edition, unit and local clock. First differences use successive calendar periods only. A window containing a missing period contributes no value.

For $w$ consecutive changes, define

$$
\Delta x_i=x_i-x_{i-1},\quad L_t=\sum_{i=t-w+1}^{t}|\Delta x_i|,\quad D_t=x_t-x_{t-w},\quad d_t=\operatorname{sgn}D_t.
$$

With $L_t=0$ abstain. Otherwise $q_t=|D_t|/L_t\in[0,1]$ by the triangle inequality. The regularized odds transform

$$
\tau_t=\frac{11L_t+10|D_t|}{11L_t-10|D_t|}=\frac{11+10q_t}{11-10q_t}
$$

has a positive denominator and range $[1,21]$. The coefficients are fixed conventions that keep the denominator away from zero. The derivative $220/(11-10q)^2$ is positive. This transform changes the scale and the memory weights, and adds no rank information beyond $q$. Translation and positive rescaling leave it invariant. Reversing the sign of a series flips its direction. Fully monotone runs of any size have the same value 21. Small movements can therefore look maximally orderly. Require a field-specific magnitude or exposure test before using this as evidence of practical importance.

| Clock | Changes per window | Memory half-life in periods | Minimum training ratios |
| --- | ---: | ---: | ---: |
| Annual | 3 | 2 | 8 |
| Monthly | 6 | 3 | 18 |
| Weekly | 4 | 4 | 26 |
| Daily | 7 | 7 | 60 |

For $n$ ordered points, the first $\lfloor n/2\rfloor$ points supply the calibration set. Sort its $m$ valid ratios. Set $b$ to rank $\lceil3m/4\rceil$, counting from one. Keep it fixed throughout that edition's later portion. Do not fit session data on a calendar-day clock. Windows at the split may use earlier observations. A later release can revise training values or move the split, so preserve this edition when testing its original settings.

A nonzero direction with $\kappa_t\ge1$ attains the boundary. A crossing requires the same nonzero direction on both sides and $\kappa_{t-1}<1\le\kappa_t$. A new direction can start a run without a crossing. Dwell $r_t$ counts consecutive attainments in the same direction. For half-life $h$, put $a=2^{-1/h}$ and use

$$
m_t=a\,\mathbf{1}\{d_t=d_{t-1}\ne0\}\,m_{t-1}+(1-a)(\kappa_t-1).
$$

Start the evaluation segment with zero memory. Reset on gaps and flat windows. A direction reversal discards earlier memory. The diagnostic fires when $r_t\ge2$ and $m_t>0$. A calibration boundary of 21 forces every increment to be nonpositive. No positive memory is possible. This happened in 4,454 series in the first edition, including 3,783 of 5,176 fitted WDI series. They provide no score for this test. Lowering the cutoff after seeing the outcome would invalidate a confirmatory test.

Record a call only if the next consecutive period is observed. A hit means $d_t\Delta x_{t+1}>0$. A tie is a miss. The baseline uses $\Delta x_t\Delta x_{t+1}>0$ **at those same origins**. The separate ungated count uses every eligible nonzero direction. Neither predicts magnitude. Calculations use the decimal representation of normalized values at 65 digits of working precision. The independent audit recomputes boundaries and counts from scaled integers and rational quotients. Exponential memory is floating point. Source strings remain authoritative where a source supplies greater precision.

### Result and limits of 70%

The annual WDI subset yielded 56,426 attainments, 9,164 crossings, 5,199 persistent states and 4,958 calls with an available next period. Directional hits were 2,509/4,958 (50.61%) versus 2,551/4,958 (51.45%) for the last change. The aggregate is descriptive. Countries, shared years, related indicators and repeated windows are dependent. No improvement was established.

For $k$ hits among $n>0$ trials, $\hat p=k/n$ and $z=1.6448536269514722$, the one-sided nominal 95% Wilson lower limit is

$$
B=\frac{\hat p+z^2/(2n)-z\sqrt{\hat p(1-\hat p)/n+z^2/(4n^2)}}{1+z^2/n}.
$$

`confidence_pct` stores $100B$. It is a model-dependent lower bound for the historical hit fraction. It is neither a probability for the next event nor a posterior probability for ENT. For zero calls the value is null. Within each field, report the range of these nominal bounds, the number scored, the number saturated and same-origin comparator counts. Do not interpret the highest bound as the field's confidence. A field with no justified independent effective sample has no certified percentage.

- The exploratory screen requires at least 200 calls, $10k>7n$ and $100B>70$, before rounding. Zero series passed. Even a pass leaves release withheld.
- The existing 15-period market screen uses at least 200 rolling starts, a joint rolling hit rate strictly over 70% and a one-sided lower bound strictly over 70% on the **separate disjoint cases**. A hit requires both inclusion in the closed interval and price error at most 12% of the estimate. Conventional MAPE divides by actual price. The two denominators answer different questions.
- Of the 75 markets examined on 12 December, 35 had measurable cases and zero passed. The 696 disjoint cases had 390 joint hits. Mean market MAPE was 10.2225% for the expanded ENT regression versus 9.4459% for repeating the close. The analog comparison scored 9.1470% in the same study. Model selection on those cases cannot establish future superiority.

## Cascade tests and rival explanations

[pathways.csv](pathways.csv) specifies 53 driver, bridge and response triples with alternatives. [compare.py](compare.py) uses latest available vintages per ID for retrospective description. For each path, take consecutive first differences and match $(\Delta A_t,\Delta B_{t+1},\Delta C_{t+2})$. Also require $\Delta C_t$ and $\Delta A_{t+2}$ for controls on the identical origins. There is no forward fill or calendar interpolation. In country panels compare like geography. In mixed paths read the geographic notes for every component.

With at least 12 matched origins compute Pearson $r$ for both edges, the endpoints, the two chronological endpoint halves, reverse time ordering of the variables and the simultaneous relationship. A constant vector makes a correlation undefined. Compare results stored to eight decimal places. The first applicable warning is missing support, a short sample, undefined correlation, a direction change between halves, reverse association at least as large, or inconsistent signs across the three links. Other paths stay descriptive. The two negative controls check administrative calendars and accidental cross-domain alignment. Their status is never an automatic approval.

Of 1,857 path and geography combinations, 163 lacked a series, 464 were short, 68 degenerate, 585 unstable, 219 at least as strong in reverse and 121 inconsistent in sign. The remaining 237 are hypotheses. Correlation, even with lag order, cannot exclude a common shock, mechanical accounting identity, publication lag, selection or seasonality. No path receives a causal percentage.

## How to test the next field

| Domain family | Outcome and comparator | Important exclusion or falsifier |
| --- | --- | --- |
| Prices and funding | Venue-specific close or spread at a fixed session horizon versus unchanged close and lagged spread | Exclude stale or wrong-venue quotes. Check calendar closures, split adjustments and liquidity filters. |
| Freight and infrastructure | Complete-week passages versus four-week mean and a plain capacity adjustment | Treat a missing booking notice as unknown. Compare the same coverage set and test calendar shifts. |
| Weather and water | Local-day extrema or cumulative precipitation versus climatology and each model alone | Require independent station verification for station claims. Cluster storms across nearby cities. |
| Earthquakes, proposals and solar indices | Exposure-adjusted counts or next completed index versus seasonal and overdispersed count models | Respect magnitude and region definitions, aftershocks, agency calendars and catalog revisions. |
| Inflation, energy and trade | First-release change versus seasonal naïve, unchanged and lagged supply or stock models | Test quantity identities and publication delays. A revised table cannot establish first-release accuracy. |
| Health, poverty, demography, education and institutions | Changes over actual survey or observation intervals versus last measured level and matched regional trend | Separate imputed years and methodology breaks. Hold out entire countries and survey waves. |
| Land, agriculture, biodiversity and industry | Yield, stocks or output per exposure unit versus seasonal, climate and input-only baselines | Verify denominator changes, land boundaries, weather and reporting coverage before attribution. |
| AI and communication | Independently scored next answer or delivery versus prior correctness or delivery | Reductions in uncertainty can accompany errors. Rerun after omitting each model and language. |

For every app option consult its proposed control and falsifier in [options.json](editions/2026-12-24/options.json). Before collecting outcomes freeze the source cutoff, exact target, direction, horizon, comparison set, threshold search space, cost of errors, abstention rule and missing-outcome policy. Record every origin, including exclusions. Use a later untouched evaluation block with at least a horizon's separation from overlapping training labels. Require nonoverlapping or appropriately clustered evidence and report both coverage and loss. For time-dependent trials use block or event-cluster resampling with a justified block length and sensitivity analysis. For multiple proposed improvements predeclare a family and multiplicity correction such as Holm. Keep failed comparisons in that family.

For causal language define the intervention and counterfactual, temporal precedence, confounders, measurement process, negative controls and identifying assumptions. Test placebo timings and pretrends. Without evidence supporting identification, report association only. These are requirements for future research. This edition supplies no prospective calibration, causal identification or multiplicity-adjusted discovery.
