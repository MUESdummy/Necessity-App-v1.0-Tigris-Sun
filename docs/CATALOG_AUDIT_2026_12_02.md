# Catalog audit for 2 December 2026 (Riyadh)

We exercised the application’s forecast, evidence and regular-copper routes against public provider responses captured on 1 December UTC. Every account, sign-in email, balance and reservation existed only inside the test environment. The forecast test verified dated receipts and domain-specific calculations. The evidence test required a timestamp, value, observation period, source and HTTPS attribution. A separate copper test opened a fresh two-copper wallet for every financial symbol and attempted each reservation the historical rule allowed.

| Field | Selections checked | Forecasts issued | Below turnover minimum | Regular copper reservations |
| --- | ---: | ---: | ---: | ---: |
| Exchange-traded funds | 16 | 16 | 0 | 7 |
| Stocks | 4 | 4 | 0 | 2 |
| Cryptocurrencies | 55 | 15 | 40 | 2 |
| Monthly commodities | 8 | 8 | 0 | Outside the regular copper market catalog |
| Weather | 13 | 13 | 0 | Outside the regular copper market catalog |
| Earthquakes and federal rules | 6 | 6 | 0 | Outside the regular copper market catalog |
| Shipping routes | 4 | 4 | 0 | Outside the regular copper market catalog |
| Country economic outlooks | 121 | 121 | 0 | Outside the regular copper market catalog |
| Moon and Sun | 2 | 2 | 0 | Outside the regular copper market catalog |
| **Total** | **229** | **189** | **40** | **11** |

Weather covered all 12 named places and one example of a custom land location. The screen accepts additional coordinates. The eight monthly commodities all failed source retrieval in the initial forecast sweep. In the corrected sweep every commodity returned a forecast, including platinum and silver. The evidence panel returned October 2026 World Bank monthly benchmarks. Source checks can succeed even when the publisher has no newer observation.

## What the ticker returned

In one fresh signed-in sweep, all 229 evidence routes returned dated readings. It contacted 256 distinct public URLs. Six weather tickers initially failed while waiting for the source. On the corrected sweep, all 13 weather selections supplied daily highs from both the ECMWF IFS and NOAA GFS models.

Of 75 financial tickers, 71 returned a latest trade or reported price. BTC, ETH, SOL and 2828.HK showed dated research with an explicit notice that their live price was unavailable. An earlier independent capture had a latest price for all 75. Under the initial timeout, both GitHub transports for the market research edition failed to finish. Independently timed GETs returned the same 29,025-byte edition in 3.731 seconds (raw) and 7.051 seconds (API), both beyond the earlier 2.5-second budget.

A fresh check under the revised provider timeouts recovered all four prices. Kraken reported BTC at 21:38:05 UTC, ETH at 21:37:56 and SOL at 21:38:04 on 1 December. Yahoo reported 2828.HK at 08:08:16 UTC that day. Each ticker also returned its 30 November measured close and its 1 December public research reading. The signed-in application obtained the edition from GitHub raw with HTTP 200. One final integrated run used the captured public observations from the catalog sweep and those four rechecks. All 229 tickers returned observations and all 75 financial tickers included a latest quoted price or trade.

A displayed source-check time is the time of the request. Each observation has its own period, such as a trade timestamp, a monthly commodity benchmark or an annual economic reading.

## Which markets could spend copper?

Seven funds qualified (2828.HK, EIMI.L, IOZ.AX, GLD, SPY, XLV and 2800.HK), along with AAPL, JPM, BTC and DOGE. Each confirmation created one research job for the quoted symbol and cutoff and moved its wallet from two available to one available and one held. All 64 other quotes preserved the original balance. Of those, 24 missed the historical cutoff and 40 fell below the minimum median daily turnover of USD 1 million. On this capture both ETH and QNT had 14 joint hits in 21 historical cases. The 70% rule requires at least 15 hits in 21. BTC and DOGE each had 15.

A reservation starts a research job. The December target closes were still in the future during this audit. These counts establish which routes executed and which markets qualified on the captured data. Prediction accuracy requires verified observations after each target closes.

## Source availability and isolated user journeys

The forecast and 300-user run observed 716 distinct public URL recordings. The transport recorded 517 successes and 199 unavailable responses or timed-out attempts, including 124 World Bank API URLs, 73 GDELT queries, one Canadian government URL and one Wikimedia URL. Dated publisher releases and permitted fallbacks supplied inputs for the forecasts that issued. A later fresh shipping run obtained both World Bank context readings for each of the four routes, alongside live IMF PortWatch observations (8 of 8 context readings). The earlier unavailability counts describe attempts in that capture.

The 300 accounts verified their emailed links using an intercepted test mailbox. Across 7,852 application requests, the scenarios included 32 confirmed reservations, 32 repeated confirmations, 11 double-spend blocks, 100 account exports and 50 account deletions. The successful user replay used the recorded sources with zero attempts to fetch outside that recording. A preceding attempt had five rejected requests for recordings it did not contain. No customer mail or balances were used.

## Repeating the route checks

Use Node 24.5 or later. Choose an empty capture directory to check current providers. An existing capture reuses checksummed files when the application requests the same public URL. These commands contact public providers from a local application runtime and run its real handlers against an in-memory database.

```sh
node --use-env-proxy scripts/simulate-users.mjs /tmp/necessity-catalog --all-options
node --use-env-proxy scripts/qa/check-catalog-routes.mjs ticker /tmp/necessity-catalog-ticker
node --use-env-proxy scripts/qa/check-catalog-routes.mjs copper /tmp/necessity-catalog-copper
```

The ticker and copper commands also accept a final catalog group, field or specific selection, such as `weather` or `market/ETH`. They emit one result per selection and exit with a failure if a route breaks or a selection lacks source evidence. The forecast runner separately reports withheld selections and source errors.
