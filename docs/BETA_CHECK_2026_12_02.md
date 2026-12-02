# Market and wallet audit · 2 December 2026, Riyadh

This audit records the earlier 12-period release. The [later beta audit](BETA_CHECK_2026_12_02_WINDOWS.md) covers the 15-period release and its full catalog and wallet checks. The [current financial specification](ENT_MARKET_MODEL.md) describes the 15-period model and revised copper eligibility checks.

## What happened to silver and platinum

On 1 December UTC the previous implementation rejected every commodity because the World Bank workbook's newest measured month was October. The same public source supplied 300 consecutive monthly observations. Its release schedule can leave a short gap at the start of the calendar month.

The forecast now selects the newest qualifying verified workbook or dated copy, shows the observation month, and scores historical forecasts with the same lead as the requested forecast. For example, an October observation can support an estimate for January by using three-month historical comparisons. A second missed monthly release stops issuance. The observation date, units and monthly settlement target stay visible. All eight commodity forecast requests and all eight evidence requests returned dated results in isolated sessions.

Availability and accuracy are separate. Using the October workbook and the three-month lead, the silver interval contained 14 of 49 historical outcomes, platinum 16 of 49, and Brent 8 of 49. A monthly commodity forecast uses the shared quick preview. Copper research requires an eligible exchange-traded instrument with a defined closing price. The desk explains this after preview use.

## All selectable targets

The forecast audit exercised 229 selections. It used public source responses and isolated application sessions. Each issued forecast passed the route's evidence and response checks.

The 229 selections yielded 189 forecasts and 40 liquidity refusals. The [catalog audit](CATALOG_AUDIT_2026_12_02.md) gives the counts for each field, the data-source results and the commands used to reproduce the checks.

The weather ticker previously timed out in six selections. Its recovery now gives the dated model copy and independent weather service time to respond. All 13 selections returned dated readings after the fix. The solar forecast can recover the same International Sunspot Number series through NOAA. A crypto display price can use a verified, timestamped USD trade from Coinbase when necessary. Its venue is identified separately from the agreed settlement venue.

## Spending copper

Each of the 75 financial selections went through the copper quote route. Seven ETFs, two stocks, BTC and DOGE qualified. For each qualifying quote, confirmation reduced an isolated wallet from two regular copper to one and created exactly one research job. Twenty-four other markets missed the joint historical cutoff. Another 40 fell below the exchange turnover minimum. ETH and QNT each met both conditions on 14 of 21 historical closes. The 70% rule requires 15 of 21. The earlier public edition listed 12 qualifying markets. XLP met both conditions on 17 of 23 closes in that edition and 15 of 23 in its later direct check. The stored results do not identify a single input responsible for the difference.

The menu retains all 75 symbols. It reads the current checked publication, and a more recent direct quote supersedes an older suggestion for the same symbol. Wallet refresh gives immediate feedback, preserves the current balance during a request, and identifies a balance change, an unchanged response or a retryable failure. The evidence ticker distinguishes a changed observation, a fresh check with unchanged readings, and a cached check.

## Full timed research

All 11 qualifying markets issued a forecast in isolated wallets. Each completed at least ten minutes of recorded research and passed the source, structure, stress and validation audits. The jobs recorded 70,620 checks across 2800.HK, 2828.HK, AAPL, BTC, DOGE, EIMI.L, GLD, IOZ.AX, JPM, SPY and XLV.

XLV used the full trial token. The other ten used regular copper. The tests checked each wallet after issuance or release, reconciled the issued receipt hashes and confirmed that a forecast could not settle before its target close. Actual December closing outcomes were still in the future.

## Twelve versus fifteen periods

Using the same checksummed public source recordings, the experiment reproduced the production 12-period backtests before refitting the 15-period estimator. Thirty markets supported a paired comparison. Forty were below the liquidity cutoff and five more had insufficient history at 15 periods. The 90 paired forecasts shared nine distinct forecast-origin dates. Markets were weighted equally.

| Measure | 12 periods | 15 periods |
| --- | ---: | ---: |
| Mean absolute percentage error of the point estimate | 5.78% | 7.82% |
| Normalized interval score, lower is better | 0.309 | 0.381 |
| Outcomes satisfying both copper conditions | 72.22% | 68.89% |

The sample provides no support for extending the horizon. The nine shared origin dates limit generalization. The contract remains 12 calendar days for crypto or 12 trading sessions for listings. Monthly commodities keep their monthly targets.

## Accounts and repeatability

An isolated replay exercised 300 signups and 7,852 app requests, including duplicate confirmations, an unavailable source, expired quotes, account deletion and re-sign-in. Independent 400-account sequential, concurrent-wallet and burst-signup tests exercised reversals, idempotency and ledger reconciliation. The browser checks covered sign-in links, deletion confirmation, guest-to-member transition, research cutoffs, copper dialogs and wallet feedback at 320, 375 and 1280 pixels where applicable. Test emails were captured locally.

Run `npm run check` for the offline suite. The source-backed route and quote checker is `scripts/qa/check-catalog-routes.mjs`. The paired-horizon comparison is `scripts/qa/compare-market-horizons.mjs`. Both document their inputs. Previous checks and the historical baseline comparisons are in the [30 November audit](BETA_CHECK_2026_11_30.md).
