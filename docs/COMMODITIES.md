# Monthly commodity benchmarks

The eight price targets use the World Bank's monthly nominal USD commodity series. The data publication identifies the physical benchmark and units. Gold and silver use troy ounces, copper uses metric tons, Brent uses barrels and US natural gas uses MMBtu. The endpoint preserves the source publication date, workbook SHA-256, retrieval timestamp and download URL.

The source panel supplies 300 consecutive monthly observations. The target is always the next full calendar month. The World Bank usually publishes the previous month's benchmark on the [second business day](https://datacatalog.worldbank.org/search/dataset/0038238/commodity-prices-history-and-projections). When the last verified benchmark is one publication behind, its date is displayed and the forecast uses three-month returns throughout the model, its comparisons and its disjoint historical tests. With the previous month's benchmark it uses two-month returns. An older or incomplete panel cannot issue a forecast. Revisions to the underlying price history can influence either replay.

The original model, retained for comparison and previously saved results, finds 12 historical analogs among the most recent 120 origin months whose same-lead outcome was already available at the evaluation cutoff. Distances include the target commodity's standardized price change, momentum, volatility and an ENT-informed support/disruption state built from linked commodity families. It compares this model to the same analog method with the structural features removed and to an unchanged price. The earliest 24 disjoint error observations initialize a rolling interval. Up to 36 subsequent disjoint targets test the model. The fraction of observations within 12% of their frozen point estimate measures a historical hit rate. It does not estimate the probability of the next prediction succeeding.

## Narrow price outlook

Each new commodity result identifies the model as `commodity-ent-threshold-band-v1` for a two-month lead or `commodity-ent-threshold-band-3m-v1` for a three-month lead. The two endpoints are the central estimate plus or minus 4.5% of the last reported benchmark. The width was fixed before evaluation and applied equally to each comparison. For gold, endpoints are rounded outward to whole US dollars per troy ounce. A $370 band today implies a smaller dollar band when gold's starting price was lower. Its reliability comes from replaying that same proportional rule.

The model compares outcomes at the selected lead after 12 similar months chosen from 120 candidate months. An earlier outcome must already have matured by the forecast origin to enter its training sample. Distances include the target price's recent movement and variability, related commodity family movements, and the structural state described below. Similarity in a group of price series can reflect shared exposure as well as transmission between markets. The model gives equal weight in log price to the typical move of the 12 matches at the selected lead and an unchanged benchmark. Its wider predecessor used a different central estimate and a range calculated from its past errors.

### How the structural state affects the forecast

The pinned ENT material proposes a ratio of support to disruption, a critical boundary calibrated against a null process, and a separate measure of persistence with decay. This app translates those concepts into monthly price data. Neither the source manuscripts nor the price data specify a unique set of market indicators, financial coefficients or decay time. The market definitions are testable choices in this release. [ENT source and manuscript audit](ENT_BUNDLE.md) · [Pinned dissemination repository](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/tree/e6d7128b1e8c47c95eeff7fe2a193973ae41b3c7)

Prices are standardized against preceding observations. The target family combines the latest move and three-month momentum. Related prices are averaged within precious metals, industrial metals, energy and grains where measured. When gold's monetary inputs qualify, ten-year US real yield and overnight policy rate changes form one rates family and the trade-weighted dollar forms another. Rising rates and a strengthening dollar are modeled as potential sources of pressure on gold. The target's absolute standardized price surprise measures stress. Volume, trading depth and inventories remain unobserved in the monthly panel.

For family scores $g$ and target surprise $s$, support is $0.2+\mathrm{mean}(\max(g,0))/3$. Disruption is $0.2+\mathrm{mean}(\max(-g,0))/3+\mathrm{sd}(g)/12+s/12$, using population standard deviation. Their ratio is $\tau=\mathrm{support}/(\mathrm{disruption}+0.05)$.

For each historical issue, 64 deterministic simulations sample two consecutive months separately for every family from the 120 eligible training months. Each run records its greatest ratio. The boundary is the 95th percentile of these maxima with a lower bound just above 1. This estimates how strong apparent agreement can be when the timing of different families is broken. It provides no measured real-world false-alarm rate. The target surprise travels with its own family in every simulation.

Starting from zero, monthly memory follows $m_t=a m_{t-1}+(1-a)\tanh(\tau_t-\tau_c)$, with $a=2^{-1/3}$. A missing input restarts this calculation. The three-month half-life is an app choice. The signed log ratio relative to the boundary, its positive part, and memory add a distance term when choosing similar months. The same model is also replayed with this term removed. The result reports the current state and the largest change in the ratio when one family is set to neutral and overlapping target shock is removed. This is a sensitivity calculation. It does not establish a cause.

### Gold inputs available during the issue month

Gold can also use the movement in SPDR Gold Shares (GLD), measured against that fund’s average close in the previous full month. Each historical test uses its own issue month's calendar day, clipped to month end, with a complete UTC-day reporting buffer and the preceding eligible trading session. The previous month's ETF average requires a complete session history. At least 24 earlier disjoint ETF observations in the preceding ten years must be available. The model applies the fund's percentage change to the physical benchmark and gives this estimate equal weight in log price with the monthly model. The ETF quote updates the price estimate and never enters the support/disruption ratio. ETF tracking differences, fees and a sudden reversal can weaken the proxy.

FRED macro observations require 24 preceding complete months to standardize a change and at least 60 usable training analogs. The prediction horizon, input publication lag, ETF eligibility and rounding rules are replayed for earlier forecasts. The GLD percentage change uses the actual physical benchmark reference month as its denominator period. Only historical issues with the information required by the current recipe contribute to the coverage result. Inputs use the checked publication's vintage. Historical revisions and the 2025 change in the gold benchmark can affect the comparison.

The reliability range combines a 95% Wilson interval for historical coverage with the central 95% of 1,000 resamples of six contiguous disjoint forecasts. The published interval uses the outer bounds of both, rounded outward to whole percentage points. The resamples check sensitivity to runs of misses within a year. Sustained changes in market behavior may fall outside this approximation.

### Prospective December 2026 check

Recorded on 28 November 2026, before the target month, using the October World Bank benchmark of $4,105 per troy ounce, October monetary observations and a gold fund close through 25 November. The target is the World Bank's **average gold price for 1–31 December 2026**. The full model estimated **$3,818.44**, with **$3,633–$4,004** as its range. The first published December average can be checked against these frozen endpoints. Future price data and source revisions must never be substituted for the inputs to this reference.

| Method replayed at the same 75 issue dates | Monthly averages inside their bands | Mean absolute percentage error of midpoint |
|---|---:|---:|
| Full monthly model with the ETF update | 57/75 | 2.95% |
| Same inputs, ENT threshold and memory terms removed | 58/75 | 2.95% |
| Monetary observations removed | 54/75 | 3.04% |
| ETF price update removed | 41/75 | 4.61% |
| ETF move alone, applied to the physical benchmark | 64/75 | 2.37% |
| Unchanged prior monthly physical benchmark | 43/75 | 4.57% |
| Original commodity model, same width | 40/75 | 4.99% |

The full model's historical coverage range was **65%–88%**. It covered **5 of the most recent 12** monthly averages. All 75 targets, from June 2014 through October 2026, are disjoint. On the same dates the ETF move alone succeeded in nine months the full model missed, and the full model succeeded in two the ETF missed. Removing ENT increased the number of hits by one, and left this issue's central estimate unchanged. This comparison provides no evidence of an incremental coverage advantage from ENT. Prospective forecasts with the same frozen rules are needed to test future performance.

In nine of the 75 historical cases the observed ratio met or exceeded its own cutoff. Both methods covered seven of those nine outcomes. The sample is too small to establish a reliable difference in this state. Across all 75 issues the ENT terms changed 11 center prices.

The October structural ratio was 0.261 against a simulated boundary of 1.075. Persistence fell from −0.387 to −0.446. Neutralizing the gold-price family and its measured surprise increased the ratio by 0.062. This state is below the calibration boundary. It is not an estimate of the probability that gold will fall.

The underlying snapshots record their provider URLs, raw-publication SHA-256 fingerprints and observation dates. [World Bank October extract](../public/validation/commodity-pink-sheet-2026-10.json) · [FRED monthly monetary series](../public/validation/gold-monthly-macro.json) · [GLD issue-day moves](../public/validation/gold-bridge-2026-11-28.json)

Run `node --test tests/commodity-precision.test.mjs tests/monthly-coherence.test.mjs` to reconstruct the scored gold issues from truncated histories and check the threshold, memory and comparison calculations.

## Running a commodity forecast

`GET /api/commodities` lists the supported benchmarks. Its `rangeReplay` field identifies the dated published-model edition and the share of its historical monthly outcomes inside the issued range. The menu displays that dated comparison. A new forecast recomputes the history for the eligible inputs at issue time. Original catalog `hits` and `count` fields retain the older point-tolerance definition for existing clients. The forecast button sends a same-origin JSON `POST /api/commodities?target=<benchmark>`. One successful selection uses the visitor’s demo allowance across Markets and Global events. A failed source or model check preserves that allowance. Reopening the same saved result uses the frozen publication and forecast. Source identity, history and backtest scores belong to the selected benchmark.

### Reading a saved response

A version 2 receipt starts with `publishedForecast`. The result screen, Previous predictions, and the JSON download use this same issued outlook. Its `period.from` and `period.through` are inclusive calendar dates. The price is a monthly average in the stated unit. The two percentages in `historicalCoverage` describe how often comparable ranges held in earlier tests. The evidence and individually scored months are in `precision`.

For compatibility, the top-level `model`, `estimate`, `lower`, `upper`, and the associated scores and cases still describe the original comparison model. Receipts issued before version 2 retain the data saved at the time. The app reads `precision` on older receipts that include it and the original model on earlier receipts.

## Verify the public extract

On 12 December 2026 we captured the [November benchmark panel](../public/validation/commodity-pink-sheet-2026-11.json) from the World Bank workbook updated on 2 December. Two downloads gave the same SHA-256 digest, `d7a0549513bec7dc4e3d86973f9ff723082cfd045b2c4a3283b6a4088ecc4e14`. Both copies represent one publisher. The November panel covers all eight benchmarks and supports the January 2027 average even during an outage. The app checks the capture timestamp before selecting an edition, so replaying an earlier issue can still use the preserved October extract.

An independent workbook parser matched all 2,400 prices in the extract. Across the 299 months shared with the October extract, one of 2,392 prices changed. The publisher revised October maize from $226.50 to $220.30 per metric ton. The October extract retains its original value. New forecasts using the November panel include the revision.

The service first requests the official workbook and keeps the last verified provider panel across calendar rollovers. It caches successful checks for six hours and looks for a replacement workbook on the official index if the known link fails or its edition lags. It compares the dated copy with the provider response and uses the newest eligible panel. For example, an early December 2026 request can forecast the January 2027 average from October 2026 observations. This uses three-month outcomes for training and scoring, including its own out-of-sample hit rate. The receipt names the reference month. The original two-month model and historical receipts retain their calculations. After a second missing release, an October panel cannot issue a new forecast.

The JSON contains the last 300 monthly rows from the provider workbook, including the target and related series. Month integers use year × 12 plus zero-indexed month. To independently reproduce the extract, download the official workbook from the URL recorded in the JSON, verify the workbook's SHA-256 against its fingerprint and run the following from the repository in Node 24:

```sh
node scripts/archive-commodity-workbook.mjs /path/to/workbook.xlsx '<official workbook URL>'
node --test tests/commodity-model.test.mjs
```

The generated retrieval timestamp is the local download's modification time. The rows and original workbook fingerprint should match if the exact same publication bytes are used. Source revisions can produce a different fingerprint.

To reproduce the original comparison model from the preserved publication:

```js
import { readFileSync } from 'node:fs';
import { forecastCommodity } from './lib/core/commodity-model.ts';
const data = JSON.parse(readFileSync('public/validation/commodity-pink-sheet-2026-10.json','utf8'));
const report = forecastCommodity(data.rows, 'gold', Date.UTC(2026, 10, 28));
console.log(report.referenceMonth, report.targetMonth, report.hits, report.count);
```

For the issued monthly outlook, run the archived-input commodity precision and threshold tests described above.

Sources: [World Bank Commodity Markets](https://www.worldbank.org/en/research/commodity-markets) and the [archived public input extract](../public/validation/commodity-pink-sheet-2026-10.json).

The public forecast comparison follows the historical reliability percentage. A comparable survey would need to cover the same commodity benchmark, unit and full calendar month. For December 2026 gold, the app provides [LBMA’s year-end survey](https://www.lbma.org.uk/articles/gold-price-lbma-snapshot-survey-of-professional-analysts) as separately dated context. The two targets differ, so the receipt leaves the numerical gap unscored.
