# Testing additional public observations in the 15-close forecast

`evaluate(panel, signals)` in [candidates.mjs](candidates.mjs) produces an offline, paired comparison. Its output has no permission to qualify a forecast, modify the 70% gate, change a displayed probability or update a live model.

Run `node --test research/forward/candidates.test.mjs` from the repository root on Node 24. The generated test inputs exercise the protocol only. For real evidence, supply the archived `{receipt, rows}` from `gatherCopperPanel` and the `signals` array built by [signals.py](signals.py) from the same or an earlier public snapshot. Preserve both inputs, their hashes, the core source revision, the signal builder revision, the runtime and the issue timestamp with the resulting forecasts. An empty array explicitly requests the three core forecasts only.

## What is compared

| Output key | Inputs and method |
| --- | --- |
| `ent` | Unmodified production core with threshold dynamics |
| `standard` | Ridge regression on exactly the same market and evidence inputs |
| `noChange` | Last close, with intervals from earlier realized returns |
| `add_<id>` | Core plus one standardized archive signal and recomputed ENT state |
| `linear_<id>` | Matched ridge regression with the same added signal |
| `add_all` and `linear_all` | The same two methods with the five non-control signals together, in the fixed order below |

| Signal | Hypothesis | Family | Modeled lag in days | Maximum age after lag in days |
| --- | --- | --- | ---: | ---: |
| `treasury-pressure` | Publicly held debt change across ten reports | fiscal | 3 | 7 |
| `thermal-pressure` | Seven-day mean departure of city high temperatures from prior 28-day means | climate | 10 | 3 |
| `rain-pressure` | Log-transformed seven-day sum of mean city precipitation | climate | 10 | 3 |
| `epa-proposals` | Log-transformed seven-day count of proposed rules | policy | 3 | 3 |
| `policy-funding-cascade` | Joint adverse stress, Treasury pressure at time $t$ compared with policy activity at $t-7$ days | interaction | 3 | 7 |
| `seismic-control` | Log-transformed seven-day count of magnitude 5.5 or greater earthquakes | geophysics | 3 | 3 |

The single-source stress scores are negated z-scores against the previous 84 observations, clipped to $[-3,3]$. With policy and Treasury scores $p,d$, the interaction is $\min(0,\max(p_{t-7},d_t))$. This is a lagged association hypothesis. The two underlying series reappear in the combination, so the interaction is not independent corroboration. The seismic control tests whether a weakly motivated addition also appears to help by chance. It stays separate from the five-signal model.

## Cutoffs and replay

1. Verify the market, model revision, issue date, reference close and maturity on the original calendar. Reject duplicate core domains, missing required lenses, invalid compact rows, stale final readings, crossed price gaps and post-issue captures. The compact layout is `[time, block, close, scale, trend, volume, stress, ...scores]`. All times are Unix milliseconds at the relevant UTC cutoff.
2. Replay the archived panel with `modelFromPanel` using the core's default seed `0x4e454e54`. For any receipt carrying the rolling diagnostic, independently regenerate every core rolling score, count and boundary. The public feed requires this diagnostic. Estimates, intervals, state, three control scores and every disjoint case must also reproduce exactly. A mismatch stops the comparison. The research variants use the same seed explicitly and omit the overlapping diagnostic. Their paired estimates use the separate disjoint sample only.
3. At each row $t$, join the last release with modeled availability $a\le\min(t,\text{capturedAt})$ and $t-a\le\text{maxAgeDays}\cdot86400000$. Reject the whole signal if any required row lacks a fresh value. Reject constant series, unordered or duplicate points, nonfinite values, out-of-band scores and changed registered timing or family metadata. The five-way comparison requires all five declared inputs. There is no backfilling or shortening of the price history.
4. Reconstruct features with `entState` and refit on labels whose target closes have already arrived at each origin. A valid label spans 15 market closes in one continuity block. The core requires at least 120 training labels and the previous 20 disjoint calibration windows. The paired score uses the same 12–36 non-overlapping evaluation windows for every method. Confirm matching reference prices, outcomes, dates, training/calibration cutoffs and unchanged forecasts before comparing errors.
5. Retain every method in `models` with its point and bounds. `variants` records the inputs and current augmented ENT state. `origins` lists the evaluation pairs. `exclusions` records failed inputs. Keep future settlements separate from `history`. A prospective comparison requires an independently time-stamped freeze before the target is observable.

The historical join models delays using a retrieval-time snapshot. Revised source histories, issuance-time coverage and late corrections can bias the replay. The compact panel permits reconstruction of the fit but cannot prove original publication times or independently reconstruct the raw core feeds. Only a separately frozen vintage establishes what was available at an earlier date.

## Threshold dynamics and scoring

The evaluator calls the existing [state](../../lib/core/forecast-evidence.ts) and [fit](../../lib/core/ent-forecast.ts) routines. Let $b$ be the vector of family means including the spot family, $g$ the range-stress score, $x_+=\max(x,0)$ and $\sigma$ the population standard deviation. Then

$$
S=0.2+\operatorname{mean}(b_+)/3,\quad
D=0.2+\operatorname{mean}((-b)_+)/3+\sigma(b)/12+g_+/12,\quad
\tau=S/(D+0.05).
$$

The training-only threshold $c$ is the 95th percentile of 64 simulated 15-close maxima, floored just above one. Each family draws one contiguous historical block per simulation, retaining dependencies inside the family. For $\rho=2^{-1/7}$, memory follows $K_t=\rho K_{t-1}+(1-\rho)\tanh(\tau_t-c)$ and resets across blocks. ENT adds $\log(\tau/c)$, its positive part and memory times trend to the matched ridge inputs. Adding a family changes the null draws as well as the predictor. The matched linear variant helps distinguish the value of the added inputs from the value of threshold dynamics. A threshold crossing carries no calibrated success probability on its own.

For actual close $y$, origin close $r$, estimate $f$ and central 80% bounds $[L,U]$, `history` reports the means of the following losses over identical cases.

$$
\mathrm{AE}=|f-y|,\qquad \mathrm{APE}=100|f-y|/y,\qquad
W=(U-L)/r,\qquad
I=\left[U-L+10\left((L-y)_+ + (y-U)_+\right)\right]/r .
$$

`mae` has price units. `mape` is a percentage. `width` and `intervalLoss` are fractions of the origin close. `rangeHits` counts inclusive interval hits, `toleranceHits` applies the production 12% point tolerance, and `jointHits` requires both on the same case. Width and interval loss expose gains from simply widening the range.

`history[name].paired[benchmark]` subtracts the benchmark from the named method. Negative loss deltas favor the named method, positive joint-hit deltas favor it. MAPE deltas are percentage points. Wins, ties and losses compare case-level absolute percentage errors. Split at $\lfloor n/2\rfloor$ in time order and recompute paired MAPE in both halves. Delete each case in turn from the score, leaving forecasts fixed, and retain the minimum and maximum paired differences. A sign reversal signals sensitivity to the period or a single observation. These are descriptive stability checks.

Do not pool price-unit errors across currencies, count overlapping replays as new evidence, or treat correlated markets as independent trials. Compare only common market cohorts, publish exclusions and retain deteriorations alongside improvements. Many simultaneous comparisons can generate apparent winners. Any change requires separate forward evidence against all controls, source audits and calibration checks under the original eligibility rules.
