# Public feed replay

The archive follows the public `weather-data` branch from [29 November 2026](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/tree/90f551bd0ac040e5ec7d626903a3813e9abf285f) through [23 December 2026 at 20:53:45 UTC](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/tree/d875b56c87ee18055bacc9227b5531cc423a8571). Counts here describe that 59-commit prefix. The tests select it by commit so later appends retain a fixed baseline.

Run offline from the repository root with Python 3.12 and system IANA time zones.

```sh
python3 -B research/continuity/history.py verify
python3 -B -c 'from pathlib import Path; from research.continuity import feeds; print({k:len(v) for k,v in feeds.audit(Path.cwd()).items()})'
python3 -B -m unittest -v research.continuity.test_feeds
```

[history.py](history.py) reconstructs each public Git tree and verifies the linear chain. [feeds.py](feeds.py) reads the original UTF-8 payloads directly from those trees. It joins three outputs by `commit`. Keep the compressed raw bundles, including revisions, with the derived tables. A digest can detect a byte change against the recorded reference. It cannot establish the accuracy of a provider or prove when a file first became visible.

| Table | Count | Unit |
| --- | ---: | --- |
| `publications` | 59 | One branch commit, with parent, tree, time, coverage, reasons, stale and retained copies, rejected precipitation and price revisions |
| `weather` | 6,246 | A city, retrieval timestamp and local target date, with two model highs in °C and daily precipitation in mm |
| `quotes` | 688 | First fresh measured price for an instrument, venue and bar date, with currency, source URL, state and receipt references |

## Weather and missing values

The [publisher's retrieval logic](../../lib/server/weather-data.ts) binds the SHA-256 of the original body to the request URL and UTC check time. The replay recomputes both hashes, rebuilds the exact query and verifies the grid, time zone, dates, units and high temperatures. All 12 cities are present in each commit. Of 708 city receipts, 14 reuse an earlier receipt and 694 contribute nine target dates each. A copy older than 48 hours or unable to supply the next seven local dates goes to `weather_stale`. A missing city goes to `weather_missing`.

The column `issued` is the archived `forecastCheckedAt` retrieval time. The source does not establish the models' initialization times. `lead_days` counts local calendar days after that check. The 6,246 rows cover only **399 city and target-date pairs**, from 30 November 2026 to 2 January 2027. A repeat retrieval of a model trajectory can be useful for tracking revisions. It cannot establish a new independent result.

There are 61 invalid ECMWF rain amounts, 50 at −0.1 mm and 11 at −0.2 mm. The derived cell is null. The rejected raw value, field and row ID are available under `precipitation_rejected`. For a paired weekly comparison require seven complete dates from each model. Suppress the comparison if any required amount is missing. Keep temperature independently usable.

These are archived model outputs. For a later skill test, freeze the lead and the retrieval selection rule before matching outcomes. Require both the retrieval and documented availability before target-day start in the city's zone. Keep the same place, units and day boundaries for verification. Group dependence by weather event, target date and city. Verify station observations separately from reanalysis and distinguish both from these predictions.

## Market coverage and gaps

The first commit has no market file. The next 58 contain 51 distinct market envelopes. Seven commits on 19–21 December reuse the 18 December 15:25:59 UTC snapshot. All 34 measured rows in each of those seven copies are stale at publication because the required bar has moved or the receipt has expired. This identifies a gap in fresh publications. The archived files alone cannot identify the cause.

The [market publisher](../../scripts/refresh-market-status.mjs) covers 75 instruments per envelope. Its 4,350 statuses reconcile as follows.

| Status | Count | Handling |
| --- | ---: | --- |
| Unavailable | 2,471 | Save the reason. Of these, 219 carry earlier evidence verified against the same schema and instrument. |
| First fresh observation | 688 | Save once. These span 42 instruments and 669 instrument-date pairs from 27 November to 22 December. |
| Same price repeated | 951 | Count only in publication coverage. |
| Stale | 238 | Preserve the source. Exclude it from fresh prices. |
| Revision | 2 | Keep the first price and record the new price and prior value under the later commit. |

Both revisions affect XIU.TO, on 1 and 9 December. The bar key includes the venue. Keep Coinbase and Kraken prices separate even on a shared date. Resolve a revision with the evidence available at the study cutoff. The final commit reports 19 measured and 56 unavailable, with zero new prices.

The market hash covers the compact feed bytes inside the envelope. Replaying that exact slice preserves JavaScript number formatting. The audit checks the [market contract](../../lib/core/market-monitoring.ts), venue and instrument pairing, [session rules](../../lib/core/listing-sessions.ts), source and publication times, state bounds and screen arithmetic. `checkedAt` and `market_checked_at` are UTC epoch milliseconds. Git commit times have second resolution. The audit allows retrieval within the recorded second and tests freshness at the end of that second. A 24-hour-old market record or a bar behind the expected session is excluded. A null market schema indicates a missing file.

The nine schema 1 envelopes use legacy twelve-period results. The 49 schema 2 envelopes use fifteen periods and the [confidence rules](MARKET.md). Keep these denominators separate. Inner tape and receipt hashes in a status row reference missing original inputs. Their format is checked, but this branch cannot reproduce the underlying panels or validate calibration. Threshold ratios and historical eligibility are diagnostics. This process issues no decision or forecast.

The optional [Nasdaq copies](../../lib/server/nasdaq-transport.ts) contain four new and twelve retained symbol receipts. The replay checks the body hash, requested symbol, URL, price formats and [ten consecutive common sessions](../../lib/core/nasdaq-close-check.ts). A claimed public-copy confirmation must match archived evidence. A complete independent comparison of every provider close requires the original primary tape. `nasdaq_present` distinguishes an absent file from a present file with missing symbols.

## Continuing safely

Use `python3 -B research/continuity/history.py refresh` with network access to append new public commits. Rerun the offline checks and regenerate the downstream tables. Investigate gaps, changes in unavailable reasons and revisions before using updates. A branch rewrite, new schema, catalog change, unexpected query or expired calendar requires review. Both calendar implementations currently stop at the end of 2028. Extend them against reviewed exchange schedules and retain the original evidence. Never replace a missing historical vintage with a fresh download.
