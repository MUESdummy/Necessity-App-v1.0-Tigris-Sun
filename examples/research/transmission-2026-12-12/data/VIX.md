# Cboe VIX daily close

The input is the [Cboe Volatility Index, FRED series VIXCLS](https://fred.stlouisfed.org/series/VIXCLS) from the [FRED observation table](https://fred.stlouisfed.org/data/VIXCLS), retrieved 2026-12-12. The table reported a 2026-12-11 08:37 CST update. The observations are daily closing index points, unadjusted for seasonality. The [Cboe historical data page](https://www.cboe.com/tradable_products/vix/vix_historical_data) was available, but its downloadable CSV was inaccessible through this retrieval route. No third-party figures were substituted for FRED.

The requested interval runs from 2024-11-22 through 2026-11-27 inclusive. The FRED table contained all 526 weekdays. Of those, 520 reported numeric observations. FRED explicitly marked 2024-12-25, 2025-01-01, 2025-04-18, 2025-12-25, 2026-01-01 and 2026-04-03 missing. These rows are omitted without interpolation or forward filling. The file retains observations on some US equity-market holidays, including 2026-11-26. A comparison with a financing series must account for different calendars, actual release times and the distinction between observation date and publication date.

## Cross-checks and revisions

- The [BotHub FiRe VIX history](https://fire.bothub.chat/en/ticker/indices/vix/history?p=5y) had 507 overlapping dates. The close matched on 505. On 2026-02-06 FRED reported 17.76 and BotHub reported 20.37. On 2026-11-27 FRED reported 23.76 and BotHub reported 23.81. BotHub omitted 13 quoted days in this window.
- [StockDoz](https://stockdoz.com/vix/history/) matched the latest FRED data on all 241 observations checked, including both dates above. [ChartExchange](https://chartexchange.com/symbol/index-vix/historical) agrees with FRED for 2026-02-06 but shows 16.94 on 2026-07-09 against 15.84 in FRED, BotHub and StockDoz.
- [ChartExchange](https://chartexchange.com/symbol/index-vix/historical), [Yahoo Finance](https://finance.yahoo.com/quote/%5EVIX/history/) and a search snapshot of [FRED](https://fred.stlouisfed.org/graph/?graph_id=1261060) dated 2026-12-01 showed 23.81 on 2026-11-27. The live FRED graph rolls forward. The earlier graph snapshot is not a permanent vintage record. The change to 23.76 may reflect a revision. The reason could not be verified.
- These comparisons check transcription and differences among distributors. The original index is calculated by Cboe and sources may use the same feed. This is a latest-vintage historical extraction. A strict as-of analysis requires contemporaneous data and should test the 23.81 alternative on the final date. No observation after 2026-11-27 appears in the CSV.

The SHA-256 checksum for vix.csv is f4c9f84caf65f118d6b51398d7ba9254caa925f84e655ae849df1a15ec406f26.
