# Crypto market lineage

**Protocol review on 24 December 2026.** Only market data documentation was used in this venue audit. There is no claim of a second price observation, pair availability or completed replication. Follow the frozen forecast contracts for scoring. All checks below are secondary diagnostics.

A listing is a contract for a particular asset, quote, venue, market type and time. A ticker alone is ambiguous. The [seven venue routes](crypto_routes.csv) specify example pairs and close fields using zero-based indexing. Confirm the exact product and trading status against [Coinbase products](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-all-known-trading-pairs) and [Kraken pairs](https://docs.kraken.com/api-reference/market-data/get-tradable-asset-pairs). Preserve aliases, network or redenomination changes, pair metadata, UTC requests and responses, access failures and publication timestamps. Quarantine ambiguities.

## December 27 stress design

1. Use the frozen 20-asset USD roster. Coinbase Exchange supplies 16 closes and Kraken supplies ADA, NEAR, SOL and XLM. The two venue weights are 80% and 20%. Removing Coinbase leaves four different assets. The change in score then conflates venue and asset selection.
2. Collect only the original USD products for primary resolution. For December 27 at 00:00 UTC use the traded close of the day beginning December 26 at 00:00 UTC. Filter for exact start, positive volume and an ended interval. The final live Kraken bar is invalid even when visible. An absent Coinbase bar and a zero-trade Kraken carry-forward both fail. A daily bar from the wrong UTC offset or a 24-hour rolling quote also fails.
3. A separate collector should fetch the same contracts without sharing responses. Store the raw exchanges' responses separately. A matching second pull checks retrieval. It uses the same underlying trades. If possible, reconstruct the last eligible trade from the venue's sequence-ordered trade records. Require full coverage of the end of the interval and verify that the bid, ask and last execution have not been confused. Record gaps, conflicts and revised trades.
4. For every symbol seek direct dollar spot trades from the opposite original venue, Bitstamp and Bitfinex with the same time boundaries. Keep unavailable pairs on the roster. Preserve values and signs separately by venue. For each match report 10,000 × (other close / contract close − 1) in basis points, the signed movement from that venue's own starting close, and whether ordering of the frozen errors changes when the alternative close is used solely for sensitivity. Report matched counts, symbol lists and primary results on the same subset. Do not let missing assets or favorable venues define the winner.
5. Compare SGD and ZAR spot returns in their own currencies only. A USDT observation has stablecoin exposure. A disagreement may reflect quote risk, alignment or liquidity. No FX data or local-quote prices resolve the USD contract. Check an off-by-one-day or UTC+8 daily window only as a deliberately misaligned control. Record the mismatch and never substitute it.

The following dependencies survive different exchange names. Linked market makers can arbitrage several books. Multiple sites can re-distribute one feed. A common dollar shock can move all 20 assets in one day. Neither high correlation nor equal displayed prices establish coordinated intent. Check long exact sequences at full precision, shared missing intervals, revisions and provider documentation before crediting source diversity. Treat unexplained duplication as one information source until traced. Different prices can also be genuine measurements of different markets. One shared target date cannot establish repeatability.

For any additional horizon, shift the interval to its own frozen timestamps and keep its roster and venue definitions separate. No findings here amend the original forecasts or promotion rules.

## Historical conflict audit

The [matched bar ledger](vintages.csv) compares records already stored in the [December 24 edition](../../../../continuity/editions/2026-12-24). The two historical extracts are the December 2 market-origins series and December 12 v2 cases. Bar dates are UTC **start dates**, one day before the corresponding close timestamps. We match by original date and exact decimal price. All differences are measured relative to the earlier extract. The roster is fixed to the December 27 research subset. No target-day quote enters the calculation.

| Comparison | Shared observations | Equal | Unequal | Largest absolute difference |
|---|---:|---:|---:|---|
| Same Coinbase instrument across 15 assets | 270 | 192 | 78 | 41.28 bp, FIL on May 30 |
| Coinbase to Kraken across four assets | 48 | 1 | 47 | 46.42 bp, NEAR on June 14 |
| December 2 market-origins vs paired replay across 19 assets | 5,092 | 5,092 | 0 | 0 bp |

ALGO has no December 2 counterpart. The two December 2 extracts reuse a common set of bars. The script checks all 5,092 duplicates and excludes them from the ledger. The four changes of venue mix vintage and trading-book differences. These are separate from the 78 same-venue discrepancies.

All 78 same-venue discrepancies cluster on seven 2026 dates. On April 15, April 30, May 15, May 30, June 14, June 29 and July 14 there were respectively 10, 10, 13, 13, 12, 9 and 11 differences among 15 assets. FIL was 0.969 and 0.973 USD on May 30 in the two extracts. A display-precision difference alone cannot make those decimal values equal. The extracts do not establish which quote is correct. Possible mechanisms include different candle formation, later corrections and ingestion differences. Attribute no cause until the original requests, responses, bar boundaries and trade tape can be reconciled. Keep both historical versions separate and locked.
