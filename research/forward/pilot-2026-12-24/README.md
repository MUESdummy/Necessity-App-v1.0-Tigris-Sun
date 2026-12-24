# 24 December 2026 · first public replay

**Decision — retain the original engine and withhold the experimental changes.**
This is a retrieval-vintage comparison using local public-provider requests.
The same day's scheduled capture can have different provider coverage. This
pilot is **excluded** from prospective evidence so that there is no second
chance to select a forecast after seeing a later issue. The scheduled ledger
is the forward record. It is too early to measure its accuracy.

## Hosted replication and source sensitivity

The [first hosted run](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/tree/b98566b7905caf8947b9a9ab53ec7423db65e187/runs/1798115733011-ff4e9e103103)
used the identical signals and the [public market feed](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/72599e88f74caa9d40fc4cf813c74e11e560ba09/market-status.json)
from the website's data producer. It measured 32 of 75 markets, compared
17 methods over 644 historical cases with 50 distinct date pairs, and
registered 32 pending public forecasts. None passed the strict copper gate.
The first targets mature on 8 January 2027. The table contains historical results.

| Hosted method | MAPE | In range | Joint | Width | Interval loss |
| --- | ---: | ---: | ---: | ---: | ---: |
| Last close | 8.44% | 69.94% | 62.78% | 23.94% | 48.21 |
| Original regression | 9.52% | 71.96% | 60.43% | 32.03% | 54.37 |
| Original ENT | 9.56% | 71.80% | 60.87% | 31.97% | 54.29 |
| ENT plus five inputs | 9.64% | 75.09% | 63.15% | 34.87% | 56.18 |
| Regression plus five inputs | 9.59% | 75.38% | 63.52% | 34.76% | 56.01 |

**Coverage changed the apparent value of new information.** The hosted run
measured SPY and TLT and excluded ICP on turnover. SUI, QNT and ZEC used
Kraken with 12 disjoint cases each in place of Coinbase's 28 each. All 17
trial outputs reproduced exactly for the 27 identical numeric panels. In
this subset, combined MAPE improved by 0.0323 percentage points against
original ENT but lost by 1.2517 points to the last close. Its interval loss
also rose. On the full hosted set, combined MAPE worsened in each of the
three fields. Rain reduced hosted MAPE by 0.0620 points but increased
local MAPE by 0.0090. Selecting an edition after seeing errors could change
the conclusion. Keep both. These are sensitivity checks on overlapping data.

To regenerate [the comparison](comparison.json), verify the pilot and use the
data worktree from the [operating guide](../README.md). In a detached data
worktree at commit `b98566b7905caf8947b9a9ab53ec7423db65e187` run the
following commands **from the source tree**.

```sh
npm run forward:verify -- ../necessity-data 1798115733011-ff4e9e103103
node research/forward/pilot-2026-12-24/compare.mjs ../necessity-data 1798115733011-ff4e9e103103
```

## Local pilot results

Each market gets equal weight. Lower MAPE and lower interval loss are better.
Width and interval loss are normalized to the price at each forecast origin and
shown here in percentage units. The joint event requires coverage **and** a
point estimate within 12% of the realized close.

| Method | MAPE | In range | Joint | Width | Interval loss |
| --- | ---: | ---: | ---: | ---: | ---: |
| Last close | 9.02% | 70.39% | 62.30% | 25.24% | 48.75 |
| Original regression | 10.53% | 73.43% | 59.19% | 33.95% | 55.71 |
| Original ENT | 10.58% | 73.04% | 58.92% | 34.02% | 55.72 |
| ENT plus five inputs | 10.81% | 75.09% | 60.46% | 37.07% | 58.64 |
| Regression plus five inputs | 10.78% | 75.39% | 60.23% | 36.98% | 58.55 |

The five-input version improved the joint rate by 1.54 percentage points
against original ENT, with intervals wider by 3.05 points. It lost to the
last close on point error, joint hits and interval loss. An increased hit rate
in isolation would have favored a worse model.

| Added to original ENT | MAPE | Change in MAPE, percentage points | Joint |
| --- | ---: | ---: | ---: |
| Treasury | 10.6386% | +0.0629 | 58.27% |
| Thermal stress | 10.6785% | +0.1028 | 58.96% |
| Precipitation | 10.5847% | +0.0090 | 59.03% |
| EPA proposals | 10.5625% | −0.0133 | 59.72% |
| Policy and funding interaction | 10.6275% | +0.0518 | 59.31% |
| Seismic control | 10.7042% | +0.1285 | 59.88% |
| All five, excluding control | 10.8061% | +0.2304 | 60.46% |

EPA proposals alone had the smallest error among these additions. Even that
small apparent gain reversed in the later halves of the windows (+0.0369
points), and its interval loss worsened. A negative control also raised the
joint rate. No tested single addition beat the last close across the sample.
Do not infer causation from prices moving with these indicators.

## Stability checks

- The full local roster contained 75 options. Of 44 unavailable, 36 failed the
  liquidity check, six had too little price history and two lacked a validated
  public score after retry. No outcomes were filled in for unavailable markets.
- All six inputs could be aligned to every measured panel. Across 31 measured
  markets there are 692 historical cases, only 50 distinct origin and target
  pairs and 45 target dates. At most 28 of these historical time windows can be
  chosen without overlap across the full set. This is not 692 independent trials.
- The combined MAPE rose by 0.3226 points in 19 cryptocurrencies, 0.0073 in
  eight ETFs and 0.2386 in four equities. The overall increase persisted when
  pooled by case (11.99% to 12.26%) and weighted equally across fields
  (8.17% to 8.36%). No-change had 10.28% and 6.87% respectively.
- Combined versus original ENT reduced error for 14 of 31 markets. Seven
  improved in both halves, six survived deletion of every individual window,
  and just four beat the last close on average. Among the final estimates, 11
  reversed point direction relative to the last close. None switched sides
  of the fitted emergence threshold.
- Seven markets exceeded 70% on rolling joint frequency. The highest
  disjoint one-sided confidence bound was 64.7063%. **Zero markets passed**
  the unchanged strict rule. The reported group averages cannot qualify a market.

## Reproduce

From the full repository on Node 24 and Python 3.12 run

```sh
node research/forward/pilot-2026-12-24/verify.mjs
```

The [review](review.json) contains the full 17-method comparisons by field,
the input and code identifiers, and the local capture time. The verifier
checks all file hashes, reconstructs the six histories from the pinned archive,
rejoins the market panels and recomputes both the disjoint and rolling core
checks, all alternatives and all aggregate historical results. Each entry of
`trials.json.gz` corresponds to one measured symbol in feed order. The numbered
panel shards contain the original projected receipts and model inputs. Use the
[protocol](../PROTOCOL.md) and [full operating guide](../README.md) for the
prospective study and its promotion conditions.
