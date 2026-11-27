# Necessity · ENT financial forecast specification

27 November 2026. The current financial model is `ent-market-regimes-v4`. It evaluates selected US stocks and ETFs over 12 trading sessions and eligible USD crypto pairs over 12 calendar days. The app includes separate count models for policy publications and earthquakes, and a comparable-sales estimator for watches.

## What enters a financial forecast

| Layer | How the app uses it | How a reviewer can check it |
| --- | --- | --- |
| ENT scholarship | Supplies the coherence-ratio and persistence hypotheses. The financial proxies, weights, and fitted boundary are application choices. | Inspect the pinned repository, documentary errata, and per-file hashes in the [ENT source inventory](https://necessity-markets.c9f6jspny4.chatgpt.site/ent-bundle/manifest.json). |
| Observed prices and indicators | Determines the numerical forecast, range, historical scores, and sensitivity scenarios. | Open **Method & evidence** on a result for observation dates, exclusions, model comparisons, and held-out cases. |
| Policy, corporate, and news records | Supplies dated context for interpreting a forecast. | Expand **Company, policy and news research** for links, retrieval status, and empty searches. |
| Forward outcome | The recorded original-source close determines the realized error and copper settlement. | Open the saved wallet receipt after its target date. Missing closing data leave the outcome pending. |

## Reading a market receipt

Each new market receipt carries the SHA-256 fingerprints and pinned links for the K84 and AI Ethical Structurism manuscripts. K84 distinguishes the current state relative to a threshold from persistence over time. The app computes those two quantities separately and evaluates the market adaptation against a regression with the same inputs. The financial threshold is the 75th percentile of training states. Appendix A of Ethical Structurism proposes paired AI probes and next-token probabilities for its contradiction-entropy proxy. The companion Structural Ethics Readiness Index (SERI) defines five AI stress-test measures. A market forecast records neither set of measurements. [SERI framework linked by the pinned ENT wiki](https://github.com/MUESdummy/SERI-ENT-Structural-Ethics/blob/94026dac23143f902b0b96bbf755ff81fac59de8/SERI%E2%80%94%20AI%20Ethics%20Framework%20(ENT).pdf)

Directional accuracy counts exact matches of increase, decrease or unchanged price relative to the same reference close. The receipt separately counts how often the proposed price was closer, tied or farther from each observed close than each benchmark. A positive point-error advantage means the benchmark's mean absolute percentage error exceeded ENT's. A positive interval-loss advantage means ENT's intervals had lower loss. Published news and filings appear as context, with failures recorded. The receipt lists the numerical series used and those excluded.

## Current forecast and copper contract

The public explorer calculates a fresh report for the selected instrument with `POST /api/trial/explore`. Researching a price requires no wallet. An authenticated copper quote runs the same forecasting function, including source checks and validation. Confirmation uses that short-lived, user-bound calculation so the person agrees to the result and terms they actually reviewed. Earlier receipts retain their model version, original sources and settlement rule.

US stocks and ETFs use 720 consecutive trading sessions of verified, symbol-specific USD OHLCV from Yahoo Finance. Equity and ETF estimates target the close of the twelfth subsequent US session. The recorded UTC timestamp is midnight after the relevant US session. Crypto targets twelve calendar days. The persistence half-life is seven observations of the selected market. The US calendar includes scheduled exchange holidays, the January 2025 national day of mourning and a finite supported year range. Corporate splits that prevent a consistent settlement comparison cause abstention. Price targets exclude dividends. A validated series may still contain vendor revisions.

Research requests run concurrently with price collection. Each new price forecast searches the [US Federal Register](https://www.federalregister.gov/developers/documentation/api/v1) for recently published final and proposed rules about its market, and [GDELT](https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/) for relevant international reporting. For individual equities the app also searches the selected issuer's recent 8-K, 10-K and 10-Q filings in [SEC EDGAR](https://www.sec.gov/search-filings/edgar-application-programming-interfaces). Crypto reports also check Coinbase filings, identified as US trading-venue context. Records retain source links, dates and dataset labels. The app distinguishes an empty search from a failed source. A published proposal does not establish passage, and a filing does not establish an undisclosed future business decision. GDELT's date is when its index saw an article. Multiple publishers can repeat one underlying claim. These bounded searches cover selected sources and jurisdictions.

Crypto catalog entries are candidates. Each new run screens the selected USD venue for at least $1 million in median daily traded notional over 30 completed daily candles. Each day's close multiplied by base volume approximates turnover. The median resists a one-day volume spike. This explicit demo threshold measures neither order-book depth nor the cost of executing a large order. Missing, invalid or insufficient volume prevents issuance. Existing receipts keep their original terms.

There is no prospective backtest for weighting search results. Documents accompany the numerical estimates as context. Measured cross-market series enter the fitted models directly. V4 also tests three transmitted shocks: geopolitics through energy and risk, rates through the dollar and risk, and households through risk and rates. Each conditional scenario starts with a one-unit adverse change in its first standardized family. Each subsequent shift uses a one-observation lagged slope of score changes from up to 250 prior pairs, regularized with a variance floor term of 0.025 and clipped to ±1. The model recomputes support, disruption, persistence and price under those shifts. This measures sensitivity to assumed shocks. Shared shocks and endogenous responses limit causal interpretation. The added scenarios and document retrieval do not, on their own, improve the central point forecast.

The server caps external requests, reuses timestamped quantitative inputs within their documented freshness limits, and refits both regressions for every quote. It imposes a 40-second retrieval budget and rejects calculations exceeding 45 seconds at the completion check. Browser transport time and upstream scheduling can add latency. Each report retains the actual sources used and failed checks. Historical tests use present-source vintages with modeled publication lags. Full vintage reconstruction and prospective skill remain open.

For context-source resilience, forecasts also check GOV.UK market-related policy papers, consultations and published responses, and the BBC Business feed for trade, energy and macroeconomic coverage. Listed equity reports check the issuer's public newsroom or corporate blog. Bitcoin and Ethereum also check the corresponding Bitcoin Core or go-ethereum public software releases. These checks provide independent paths when the US filings or international news index is unavailable. They identify reported or announced activity. They do not replace an SEC filing, establish legislative passage, or supply calibrated probabilities for future decisions. Reports disclose each source's availability and checked links; no document search is globally exhaustive.

## Starting point and source review

The September trial resampled a recent window of price returns with a few fixed scenarios. It was fast because it did no external cross-domain evidence collection and had no financial ENT engine. The isolated ratio in `lib/core/analysis.ts` was not an input to the forecast. The new route does not call that forecast procedure.

This adaptation is grounded in [the ENT GitHub snapshot](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/tree/e6d7128b1e8c47c95eeff7fe2a193973ae41b3c7), [the K84 manuscript / dissemination bundle](https://doi.org/10.5281/zenodo.17517075), [the Practical Applicability paper](https://philarchive.org/rec/PAOQVJ) §2–5, and the [October documentary errata](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/blob/e6d7128b1e8c47c95eeff7fe2a193973ae41b3c7/docs/ENT_Documentary_Errata_2026-10-02.md). The source review covers the ratio, domain-specific proxies, threshold, and memory equation; it distinguishes synthetic studies and unverified calibration from observations. None of these establishes a price equation, market threshold, an asset-independent resilience band, or an accuracy guarantee. The persistence equation follows the practical paper's specific ODE formulation rather than treating alternate ENT memory definitions as interchangeable. The model does not instantiate all seven ENT constraints, prove closure of possible trajectories, or run the physics, neural or AI demonstration scripts.

The [Ethical Structurism paper](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/blob/e6d7128b1e8c47c95eeff7fe2a193973ae41b3c7/AI%20Ethical%20Structurism%E2%80%94%20In%20Emergent%20Necessity%20theory.pdf) concerns accountability for AI symbolic behavior. Its mutual-information, contradiction-entropy and persistence criteria and provisional AI threshold do not amount to a validated price law. In this app the accountability commitment is operational: name the measured proxies, expose disagreements and benchmark failures, time-stamp the frozen prediction, and abstain if the required evidence is missing. A passing demo threshold is not proof of ENT or Ethical Structurism.

From [Trail of Bits](https://github.com/trailofbits/skills), the engineering choices are narrow source contracts, explicit negative cases, separable data and numerical code, bounded external input, and a decision record that exposes failed validation. No skills code is copied into the application runtime.

## Historical v3 crypto trial contract

The v3 trial targeted a cryptocurrency/USD pair confirmed active by Kraken. The preferred price source is Kraken; if it cannot provide continuous completed history, the app may select an independently verified Coinbase Exchange product for the entire run. For time `t` at the latest completed UTC daily close, predict the same venue and pair’s USD close at `t + 12 calendar days`. Execution time and reference time are distinct. An unconfirmed product, insufficient continuous history, an extreme price discontinuity, fewer than ten usable evidence domains, or a missing mandatory cross-market input stops the run. A signed-in demo account receives two free, nontransferable copper. Calculation is free. Before confirming, the user sees the historical interval coverage and point tolerance coverage. Both must reach 70% without rounding. The quote expires within ten minutes or at the next UTC day boundary, whichever is earlier. Explicit confirmation locks one copper against that frozen prediction. Missing outcome data leave the credit held, not forfeited. A realized target close within ±12% of the fixed estimate consumes the copper; a miss returns it. No second copper can be charged for the same confirmed quote. V3 required a configured result-email provider to confirm a hold. Current forecasts offer wallet delivery and optional email. Neither copper nor the model is a trade, cryptocurrency or investment product.

The crypto model does not predict a watch reference from crypto prices. The watch view has a separate target, data requirements and method. Crypto backtest scores, price intervals and copper scoring cannot substantiate the value of a particular physical watch.

## Numerical data contracts and observation timing

| Domain | Measurement | Original origin (delivery) | Lag before eligible use, calendar days |
|---|---|---|---:|
| Spot market | Target pair candles: completed price, turnover proxy and range | Kraken spot OHLC, or Coinbase Exchange for the entire tape | 0 after completion |
| Equity demand | SP500 close, 14-day log change | S&P DJI (FRED) | 2 |
| Option-implied volatility | VIXCLS level | Cboe (FRED or Cboe direct) | 2 |
| Rate expectations | DGS2, 14-day difference | Federal Reserve (FRED) | 4 |
| Curve shape | T10Y2Y, 14-day difference | Federal Reserve (FRED) | 4 |
| Dollar strength | DTWEXBGS, 14-day log change | Federal Reserve H.10 (FRED) | 9 |
| Corporate credit | BAMLH0A0HYM2, 14-day difference | ICE Data Indices (FRED) | 4 |
| Energy costs | DCOILWTICO, 14-day log change | EIA (FRED) | 7 |
| Inflation expectations | T5YIE, 14-day difference | St. Louis Fed (FRED) | 4 |
| Secured funding | SOFR, 14-day difference | New York Fed (FRED) | 4 |
| Blockchain settlement | Daily network transactions, 14-day log change | Coin Metrics Community (Blockchain.com fallback for BTC only) | 3 |
| USD-pegged balance | Circulating stablecoin count, 14-day log change | DefiLlama | 3 |
| Public attention | Daily user views of the selected English Wikipedia article, 14-day log change | Wikimedia | 4 |
| Euro-area FX transmission | DEXUSEU, USD per EUR, 14-day log change | Federal Reserve H.10 (FRED) | 9 |
| Japanese FX transmission | DEXJPUS, JPY per USD, 14-day log change | Federal Reserve H.10 (FRED) | 9 |
| US household labor stress | ICSA, weekly initial unemployment insurance claims, 14-day log change | US Department of Labor (FRED) | 7 after week ending Saturday |
| Geopolitical coverage | GPRD, adverse geopolitical news coverage (daily, published weekly) | [Dario Caldara and Matteo Iacoviello](https://www.matteoiacoviello.com/gpr.htm), CC BY | 9 |
| EU household expectations | Monthly [EU27 consumer confidence survey balance](https://ec.europa.eu/eurostat/databrowser/view/ei_bsco_m/default/table?lang=en), seasonally adjusted | European Commission DG ECFIN via Eurostat | 7 after calendar month-end |

ETH uses Ethereum transaction counts and views of the Ethereum article. For other markets, network and article mappings are chosen separately in `lib/core/market-sources.ts`. An unmapped series uses explicitly labeled Bitcoin market context. A mapped series that fails verification is excluded. Network activity and article traffic can rise for many reasons. Stablecoin supply measures circulation, while exchange demand requires separate evidence. Several domains share sources or economic drivers, so related fields are grouped before calculating the ratio.

Use completed, positive-volume UTC candles from a single confirmed USD market. If Kraken declines a pair identifier, bounded requests try its exchange-issued internal key and its symbol/USD notation. The last Kraken bucket is always discarded even on a stale response. If Kraken cannot provide enough uninterrupted history, Coinbase Exchange must confirm the exact online USD product and supply a single-venue history through the same latest UTC day, requested in three 240-day pages. No dates or prices are spliced across venues. An existing receipt can settle only at its recorded venue; no fallback venue is used at settlement. Use up to 720 contiguous completed days, with no interpolation. Timestamp external observations as UTC days and align each origin to the newest eligible observation subject to source-specific lags and max age. No values dated after the origin are used. The historical test uses the panel available at retrieval and the data provider’s current vintage. Values or availability may have differed at the original forecast date, even after applying the lags. Full point-in-time validation would require historical releases or dated snapshots.

V3 requires the five final rows in the table to remain fresh enough and to cover the most recent 612 feature dates; missing any one prevents a joint crypto forecast. These series change either the model inputs or its decision to abstain. The two bilateral exchange rates join the existing dollar family. Labor and survey responses share the household family. The GPR index counts the share of geopolitical coverage in ten newspapers; it has publication and editorial biases and can be revised. It is not a real-time conflict monitor. The survey records EU consumer perceptions, not social behavior worldwide. Neither high FX correlations nor a news spike demonstrates that geopolitics caused a particular price move.

On 27 November 2026 the five upstream series were checked against their actual published formats. At the UTC cutoff the eligibility rules admitted 18 November FX and GPR observations, the 14 November US labor observation, and the October EU survey. The November survey already appeared in the feed; the engine deliberately excluded it. This verifies dated data ingestion rather than predictive accuracy. The backend checks the available sources when requested; its four-hour observation cache is keyed by source and UTC cutoff. The underlying series are not streaming. As-of lags are conservative assumptions, not guarantees of point-in-time vintage reproduction.

## Why these signals are hypotheses

[Liu and Tsyvinski](https://www.nber.org/papers/w24877) found attention and momentum useful in an earlier cryptocurrency sample while finding weak exposure to many conventional macro factors. [A later IMF staff study](https://www.elibrary.imf.org/view/journals/001/2023/163/article-A001-en.xml) reported a stronger equity connection and a monetary-policy channel in a different sample. Neither establishes that a higher VIX, stronger dollar, or larger stablecoin supply has a stable causal effect on a particular asset over the next 12 days. Their disagreement across samples is a reason to fit and test both ordinary and ENT models, not to hard-code cross-domain agreement as a confidence boost.

## Math, comparison and falsification

For daily-aligned inputs, standardize the current measurement against the preceding 84 daily values; for the EU household survey compare against 24 distinct preceding monthly releases, not 84 calendar days of repeated responses. In each case exclude the current value, clip to ±3, and apply a declared sign where a higher value proxies greater disruption. Put related risk, rates, dollar, energy, crypto usage and stablecoin measurements into families. Spot trend and traded notional form a spot support family; the observed high-low range enters the stress term. The fitted conventional model has all the measured inputs separately. The ratio uses family means `z_g`:

```
S = 0.2 + mean(max(z_g, 0) / 3)
D = 0.2 + mean(max(-z_g, 0) / 3) + 0.25*std(z_g)/3 + 0.25*max(spotStress,0)/3
tau = S / (D + 0.05)
tau_c = 75th percentile of tau in fitting origins
kappa = tau / tau_c
K_t = rho*K_(t-1) + (1-rho)*tanh(tau_t - tau_c)
rho = exp(-ln(2)/7)
```

The floors and signs are financial hypotheses. Definition 2 of the Practical Applicability paper requires τc > 1. Section 5 sets it to the (1 − α) quantile of maxima under a specified null or baseline at a chosen false-alarm rate α. The app uses the 75th percentile of ordinary historical states, which can fall below one. This financial adaptation carries no null false-alarm guarantee. For the original daily crypto specification, the memory update solves the paper’s differential equation for a constant driver during that day, with γ = λ and a seven-day half-life. A ratio above the boundary signals a modeled regime, not an inevitable increase. The test asks whether the state adds price or directional persistence information that ordinary measured signals miss.

The point estimate multiplies the reference close by the exponential of the estimated 12-observation log return. Both regressions fit volatility-scaled returns, standardized features, and the same ridge penalty, 0.18. Fit labels are winsorized at ±8 in scaled units and forecasts at ±6; no holdout price or error is clipped. The ENT model adds log kappa, its positive hinge, and `K × normalized trend`. The matched ablation removes only these terms. The zero-change benchmark uses the original close. Each benchmark receives its own historical residual range on the same calibration dates. Numerical sanity checks require finite positive estimates and ordered ranges. The original specification has four sensitivity scenarios. The current implementation can add up to three cross-market transmission paths when the input histories support them.

V2 and later refit both regressions at each historical forecast date and at issuance, starting with at least 120 daily fitting origins. Only 12-day outcomes already known by that close enter the fit. The model re-estimates the 75th-percentile threshold and recalculates persistence at each origin. Each model builds its interval from the 10th and 90th percentiles of its preceding 20–24 nonoverlapping forecast errors, with endpoints extended to include its point estimate. Available history determines the window size. The latest 20–24 nonoverlapping outcomes score the rolling procedure. Each outcome enters later fits and residual windows only once it matures. The interval targets 80% historical coverage. Score with mean absolute percentage error, a reference-price-normalized interval loss with miss penalty 2/0.2, and observed coverage. This follows the distinction between point and distribution evaluation in [Gneiting and Raftery](https://stat.uw.edu/research/tech-reports/strictly-proper-scoring-rules-prediction-and-estimation) and time ordering in [Forecasting: Principles and Practice](https://otexts.com/fpp3/tscv.html). It does not claim adaptive conformal inference or finite-sample IID coverage in correlated markets.

The display score is round(100 × out-of-sample range hits / cases). It gives the fraction of historical closes inside their forecast ranges. It does not estimate the chance of the next forecast being correct. ±12% uses `abs(actual − estimate) ≤ 0.12 × estimate`. A result is flagged as lacking demonstrated advantage unless the ENT model beats both comparators on both point and interval error. Improvement in one short retrospective test is limited evidence. Multiple assets share times and shocks; do not multiply the test-case count by the market count and call that the independent sample size. Repeated inspection of past evaluation periods is not prospective. Compare price accuracy and regime persistence in later untouched data, against omitted-family and shuffled-feature controls, before claiming a repeatable advantage. If ENT does not improve those results, leave its contribution unproven.

## Implementation and audit

- `lib/server/ent-data.ts` fetches fixed HTTPS endpoints. Public observations are size/time bounded and cached; no prompt can change a data source or authority.
- `lib/core/forecast-evidence.ts` applies time controls, transformations, grouping and eligibility. `lib/core/ent-forecast.ts` fits and compares models deterministically.
- `app/api/demo` computes a signed-in, free quote, checks both coverage floors, and confirms an immutable prediction only on explicit agreement. The stored output includes model version, retrieval timestamps, source URLs, hashes, retained cases and range residuals. A hash verifies correspondence to data; it does not certify their truth. Reproducing the full fit requires the original provider snapshot, not just its hash.
- `app/api/trial/history-check` returns retrospective scores and counts for a selected asset. Pre-demo trial issuance is retired and earlier receipts retain their original terms. Data collection uses declared quantitative feeds. It performs no open-web literature search or language-model review during a forecast.
- Data sources: [Kraken active pairs](https://docs.kraken.com/api-reference/market-data/get-tradable-asset-pairs), [daily OHLC](https://docs.kraken.com/api-reference/market-data/get-ohlc-data), [FRED vintage periods](https://fred.stlouisfed.org/docs/api/fred/realtime_period.html), [Coin Metrics Community](https://docs.coinmetrics.io/packages/coin-metrics-community-data), [DefiLlama stablecoins](https://defillama.com/stablecoins), [Wikimedia pageviews](https://wikitech.wikimedia.org/wiki/Analytics/AQS/Pageviews).

### Checking an issued forecast

At expiry, the on-demand outcome check uses the selected pair and original venue recorded in the ENT receipt. It requests the USD daily candle ending at the receipt’s exact UTC maturity, then compares the observed close with the frozen point and range. V1, v2 and v3 daily-close receipts are eligible when their Kraken or Coinbase Exchange source can be verified. A missing candle leaves the outcome unscored. The earlier intraday bootstrap trial has a different target. Legacy trial outcome checks leave the receipt intact and trigger no demo settlement. Confirmed v3 demo copper uses a separate idempotent settlement and notification ledger.

## V3 direct-source verification on 27 November 2026

A fresh ETH/USD data collection from the original providers was passed to the production transformation and forecasting functions. All 18 measurement domains were eligible. Kraken supplied 720 completed daily bars ending at the 27 November UTC cutoff. The model used 628 aligned daily origins, 616 origins with matured fitting targets, and 20 nonoverlapping evaluation cases. Range coverage and ±12% tolerance coverage were each 15/20 (75%). Mean absolute percentage error was 8.70% for the ENT model and 7.77% for the unchanged-price benchmark. The signed-out historical check on the live Site independently returned 18 domains and both 15/20 counts for ETH. Neither test constitutes a hosted account enrollment, proof of email delivery or prospective success. A single cutoff and asset do not establish generalization.

## V1 hosted verification on 17 November 2026

The exchange listed 59 candidate USD pairs. The app completed 55 real guest runs after checking continuity, source eligibility, finite ranges, separate holdout counts, and the copper transition; this release lists those 55 while continuing to check exchange status and fresh data. HBAR, BNT and CELO did not have enough consecutive daily history in the provider response. XRP's history request did not return usable pair data. They are omitted for technical reasons, not because of performance. The launch list does not promise that an external feed will never have a later outage.

V1 fitted coefficients and its threshold once and used a fixed residual calibration block. The three repeated smoke tests recorded 720 completed daily buckets, 628 aligned daily states, 136 fitting origins, 20 calibration cases and 20 evaluation cases each. All 13 measurement domains were accepted. Identical forecast snapshots survived reload and repeat POST. An anonymous request to attach a result to an account was refused; the browser rendered the real Solana result at phone width and offered the optional save prompt after showing the numbers. Browser rendering QA used the hosted Solana receipt in an isolated local preview. A completed signup with a user's identity was not performed.

| Market | Range hits | ±12% hits | ENT mean price error | Without ENT | No change |
|---|---:|---:|---:|---:|---:|
| SOL/USD | 13/20 | 11/20 | 11.59% | 11.42% | 9.09% |
| BTC/USD | 15/20 | 15/20 | 7.72% | 7.11% | 5.79% |
| ETH/USD | 15/20 | 10/20 | 13.79% | 12.84% | 7.26% |

Solana's server-side collection stage measured 3.71 seconds on that run, including access to cached public series. The server did not expose a separate usable computation clock. The elapsed time reflects requests and bounded numerical work; there is no simulated delay or multiple language-model review. All three results disclosed that they did not beat both benchmarks. Working end-to-end calculation is established for the tested markets; reliable improvement, ±12% accuracy and prospective coverage are not established.

## V4 direct cold-cache verification, 27 November 2026

These calls used the production calculation, fresh public source responses and an empty process cache. The tests exercised no real user's wallet. Both used 720 price observations, 628 aligned origins, 20 chronological holdout cases and seven sensitivity scenarios. Times are observed samples.

| Instrument | Collection and fit | External numerical lenses | Range hits | ENT mean absolute percentage error | Unchanged-price error |
|---|---:|---:|---:|---:|---:|
| ETH | 19.1 s | 17 | 15/20 | 8.70% | 7.77% |
| SPY | 11.3 s | 14 | 12/20 | 2.96% | 2.43% |

Both reports retrieved current Federal Register records and reported unavailable international coverage when the GDELT request timed out. A separate NVDA search retrieved four SEC filings. The SPY run fell below the historical range-coverage floor for reserving copper. Both point estimates underperformed the unchanged-price benchmark in those holdouts.
