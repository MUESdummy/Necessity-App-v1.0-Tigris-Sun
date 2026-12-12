# eNecessity beta audit · 12 December 2026

**Release decision: controlled research testing only.** The system can produce several kinds of forecast, reject weak evidence and expose the comparison. The checked data do not support claims of general predictive superiority, reliable unattended processing at volume, or empirical proof of all ENT axioms. The 15-period contract remains in force. No threshold was selected after seeing the results.

## What a user can verify

Open [Markets](https://enecessity.io/?field=markets), choose a stock, fund or cryptocurrency and select **Compare historical forecasts**. The free check uses the selected market, requires no sign-in and does not consume a preview or reserve copper. Look under **Which sources counted?** for accepted and omitted external indicators and under **How stable was the ENT threshold reading?** for sensitivity. An unavailable source or a measured turnover refusal can prevent even a comparison.

For a new price forecast, choose the date window explicitly. The free comparison, the quick preview and a token reservation are three different actions. A new quote uses a fresh cutoff and rechecks the selected venue. A signed-in user can run public outlooks for other subjects without spending copper. [Method](https://enecessity.io/?view=method) explains what each model measures.

## What happened across the catalog

The tests ran real route handlers with isolated storage and recorded public responses. Catalog coverage and service availability are different quantities. A successful data tile establishes access to a reading alone. The application can still reject a prediction if it lacks an uninterrupted history, required evidence or sufficient turnover.

| Exercise | Observed outcome |
| --- | --- |
| [All 235 public choices](../public/validation/public-issuance-2026-12-12.json) | 191 responses succeeded on the first attempt. Sunspots recovered on retry. Of 192 returned results, 32 were markets and 160 were other choices. 38 crypto markets were below turnover and five listings lacked usable history. Two replays reproduced the same option outcomes. |
| Public evidence tiles | All 229 routes with tickers returned a reading in the completed replay. Dated fallbacks counted as evidence. The six geopolitical questions use their own endpoints. |
| [Independent market comparison](../public/validation/threshold-comparisons-2026-12-12.json) | Across 75 options, 35 had a usable comparison, 35 were below turnover, five were unavailable. All 75 repeated decisions agreed. No instrument qualified for copper. |
| Exchanges | The separate captures selected different venues for 23 crypto symbols. For DOT, FIL and ICP, incomplete Coinbase pages led to a shorter Kraken series in the public issuance test. Each was below the turnover floor on Kraken and above it on Coinbase. Keep results from each capture separate. |
| Missing listings | The Dec 11 close was absent in the supplied histories of 2800.HK, 2828.HK, CSPX.L and EIMI.L. For 1306.T, the uninterrupted segments after price discontinuities yielded 536 usable states against 615 required. No price was interpolated or replaced with a current trade. |
| Public policy | Two general questions use the same three indicators. Four dated judgments retain their original issue and closing dates. The US notices were reachable. OPEC and Ukraine notice checks failed. These gaps appear beside the judgments. |

## Accuracy and the threshold hypothesis

For the separate market comparison, each scored market has equal weight. The error for an observation is the absolute difference between the forecast and the verified close, divided by that close. The score is averaged within each market before taking the mean across markets. All three methods face the same resolved windows within each instrument.

| Model | Mean absolute percentage error | Lowest error among three |
| --- | ---: | ---: |
| Repeat the last close | 9.4459% | 25 of 35 |
| Same inputs without ENT terms | 10.2275% | 4 of 35 |
| ENT market extension | 10.2225% | 6 of 35 |

The ENT advantage over the same inputs without the structural terms was about 0.005 percentage points. No significance or equivalence conclusion follows. ENT beat an unchanged price on 10 markets. XIU.TO alone improved both error and interval loss against both comparison methods on the separate windows. In the 32-market issuance capture only two markets improved on unchanged price across overlapping rolling starts.

The comparison includes 7,922 overlapping starts and 696 separate windows within markets. Markets can move together. **Only two of the 696 windows began at or above their origin-specific threshold**, one for DOT and one for LINK. The data cannot establish performance in that state. A high estimated boundary can make threshold events extremely rare. The structural features still vary below it. Moving the boundary until many cases qualify would contaminate this evaluation.

For copper, 390 of the 696 separate windows met both historical price tests. The pooled figure cannot authorize a single reservation. Each market needs at least 200 rolling starts, over 70% joint hits on them, and a one-sided nominal 95% Wilson lower bound strictly over 70% on its disjoint windows. Five measured markets had too few starts. AAPL had the highest available lower bound at 64.7063%, despite 12 joint hits in 14 separate windows. This is historical evidence under an imperfect independence assumption. It cannot establish a 70% chance of the next forecast being correct.

The historical tolerance divides by the estimate. The benchmark percentage error and current regular-token settlement divide by the observed price. Settlement uses a separate contract at or above a 70% realized price score. A trial stays spent after an issued forecast is verified, including a miss. [Wallet rules](DEMO_OPERATIONS.md) describe the distinct policies and early release.

## Twenty-four review passes

The UI regression suite renders all ten branches and all four navigation views once at each of the 24 UTC hours on the audit date. It checks the 235 target identifiers in every pass and varies absent, expired and current market screens. That gives 336 workspace renders plus 24 focused component scenarios. These are automated sweeps. Browser journeys and independent backend checks supplement them. No usability interviews were conducted.

| Pass | Area | Verified result or limitation |
| ---: | --- | --- |
| 1 | Entry and navigation | Both categories, ten branches, settings, history and a direct Method link. No option was removed. |
| 2 | Responsive interaction | Browser fixtures cover 320, 375 and 1280 px. Distinct React keys prevent duplicate date selectors when switching assets. |
| 3 | Theme and identity | Dark, system and light controls, guest versus verified actions and wallet identity. |
| 4 | Email sign-in | Isolated cross-browser confirmation, account switching, expiry and replay. No real mail sent by these tests. |
| 5 | Account closure | Verified confirmation, cancellation, revocation and shared-network accounts. No production deletion. |
| 6 | Preview and trial | Guest preview limits, member public access, separate trial funding and grant conservation. |
| 7 | Consent and wallet | Refresh coalesces with a due-close check, rejects stale responses and distinguishes balance updates from a pending price. |
| 8 | Date and eligibility | Explicit 15-day or 15-session window, expiry, both historical gates and a zero-spend refusal. |
| 9 | Research workflow | Frozen evidence, panel fingerprints, neutralization, refits and four review stages. A real-time BTC rehearsal stopped at the gate. Full paid completion with contemporary data remains unverified. |
| 10 | Settlement and delivery | Exact-close and refund tests, notification consent, timing and failure paths. No end-to-end inbox or high-volume unattended guarantee. |
| 11 | Account load | 400 synthetic accounts on one network, 16,084 requests. A separate 400-wallet run made 4,960 requests with up to 650 simultaneous handlers. No external messages. |
| 12 | Data freshness | 229 evidence tiles, cached versus unchanged readings, timeout, retry and hidden-tab behavior. |
| 13 | Market tape | Active USD product, venue-specific turnover, listing continuity and source links. Coinbase links now point to the measured close. |
| 14 | ENT provenance | 89 current upstream artifacts and the 85-entry financial edition checked separately, including the December sign correction. |
| 15 | Arithmetic | Checked 4,225 upstream arithmetic cases, analytic constant-input thresholds and 252 memory steps. |
| 16 | Timing | Replayed Dec 2 historical origins, cutoff alignment, disjoint holdouts and matched horizons. Input revisions remain a limitation. |
| 17 | Structural sensitivity | Checked 550 indicator records, 250 single-family interventions and 785 pairs. Sensitivity checks do not increase independent outcome counts. |
| 18 | Benchmarks | Matched ENT, structure-removed and unchanged-price baselines. Checks covered 35 measured instruments with no eligibility exception. |
| 19 | Commodities | Eight monthly outlooks. Verified 2,400 November workbook prices. Reopened all eight in a simulated outage. Gold alone beat unchanged-price percentage error. Precision band hits were 247/600 versus 254/600 unchanged. |
| 20 | Inflation | 121 economies. Only 25 issued rules and 28 structural-only rules beat unchanged absolute error. Historical samples were 6–11 cases. Five economies had matching survey comparisons. |
| 21 | Weather | Thirteen choices including Riyadh and custom coordinates returned two-model assessments. Six ticker choices used recent published weather records. |
| 22 | Astronomy and counts | Lunar times are an ephemeris lookup. Sunspots required a retry. One of six earthquake and rulemaking series beat its count benchmark on absolute error. |
| 23 | Trade and policy | Three of four shipping routes beat the reference rate on mean absolute error. Six geopolitical questions returned content with the notice limits above. |
| 24 | Cross-check and release | Repeated public decisions, forecast records, account invariants, expiry, source disclosure and the archive summaries. No personal data were read to produce the reports. |

## Interpretation and next test

[ENT source review](ENT_BUNDLE.md) records the correction, exact upstream hashes and the distinction between first attainment, residence and persistence. [The financial specification](ENT_MARKET_MODEL.md) identifies the equations. Recursion, contradiction entropy and syntactic energy remain unmeasured in financial data. Other domains implement different empirical tests or reference lookups. An astronomical date and a policy judgment cannot validate an ENT price model.

Sources are selected by target definition, date, lineage and reproducibility. The [GPR index](https://www.matteoiacoviello.com/gpr.htm) measures coverage in selected newspapers. Its movement is not independent corroboration of a policy decision. [FRED real-time periods](https://fred.stlouisfed.org/docs/api/fred/realtime_period.html) matter because the value available today can differ from the release known on a historical date. Current replays use dated lags but can contain revisions. [Rolling-origin validation](https://robjhyndman.com/hyndsight/tscvexample/) controls training and resolution order. It cannot recreate missing historical releases.

For a stronger test, freeze each venue, publication vintage, input family, missing-data rule, threshold, horizon and comparator before the next outcome. Record refusals as well as forecasts. Score prospective point and interval performance by domain and regime, with blocks by date across markets. Include an independent test period, decide sensitivity rules before observation, and keep a model only where it adds repeatable value. The BTC example frozen on 7 December has its closing boundary on 22 December UTC. It is still pending at this review.

## Final verification

Run from the repository root with the locked dependencies installed and Node 24.

```sh
npm run check
node scripts/qa/check-public-issuance.mjs
node scripts/qa/check-market-origins.mjs verify public/validation/market-accuracy-2026-12-02.json
node scripts/qa/check-market-intervals.mjs verify public/validation/market-accuracy-2026-11-29-expanded.json
node scripts/qa/check-400-accounts.mjs
node scripts/qa/check-400-concurrent.mjs
npm run build
```

The offline public-issuance command verifies catalog and aggregate consistency. To repeat the network exercise with isolated storage, run `node --use-env-proxy scripts/qa/check-public-issuance.mjs --collect NEW_RECORDING_DIRECTORY > report.json`. A persistent unavailable result produces a nonzero exit even though the report is written. The historical summary test recomputes eligibility, totals and rankings from the dated rows. Original provider responses are separate from the summaries.

The final release gate also requires successful browser and model jobs on the exact GitHub revision. Tests use isolated accounts and fixtures. A passing build does not remove the five listing gaps, the two failed notice checks, the lack of qualifying copper markets or the unattended capacity limit. Keep testing supervised.
