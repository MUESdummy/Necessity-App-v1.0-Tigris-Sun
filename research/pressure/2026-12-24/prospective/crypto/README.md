# December 27 crypto check

**Pending at the December 24, 2026 protocol review. Research only.** The [original 35 forecasts](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/c2ca7871d24a3051fade8e9215e7e106f1675b4e/examples/research/ent-v2-2026-12-12/forecasts.json) were committed December 12 at 03:34:43 UTC. The [five additional controls](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/b0ce5837a54786d13dd74a430bc5e6c73cc9d044/examples/research/ent-v2-2026-12-12/extra-controls.json) were committed separately at 03:42:11 UTC. Both used a December 12 00:00 UTC reference. The eight original models and five exploratory controls were already fixed. The crypto subset and its stress tests were chosen after historical inspection, during the forecast period. Do not backdate this analysis or count a new forecast.

[The original design](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/ca6cb52a618589ea101ff929a4d1baa19c93d067/docs/ENT_V2_PROTOCOL.md) compares **dynamics** against ent, standard and noChange across all 35 instruments. Preserve that full-panel test and its separate internal event test. The 15 listed markets mature January 6–7 and are excluded only from this crypto report. [frozen.csv](frozen.csv) preserves all 260 crypto price estimates as decimal values. The script checks both source hashes, all 35 identities, 16 Coinbase and four Kraken contracts, and every byte of the derived CSV.

## Offline verification

Use Python 3.12 from this directory in a full checkout. In an isolated copy, add `--inputs /path/to/ent-v2-2026-12-12` to the crypto.py commands, pointing to the two original JSON files. No dependencies or API keys.

```sh
python3 -B crypto.py
python3 -B test_crypto.py -v
```

The seven offline tests use artificial data only. No outcome or current market quote was accessed for this freeze.

## After December 27 at 00:00 UTC

Use the UTC daily bucket beginning December 26 at 00:00 and ending December 27 at 00:00, exclusive. Keep each original USD venue fixed. Use a new directory outside the source tree for every attempt.

```sh
python3 -B crypto.py --collect /path/to/new-capture
python3 -B crypto.py --score /path/to/new-capture/observations.json
```

The optional collector makes direct HTTPS requests after maturity, rejects redirects and checks HTTP status, the server date within five minutes of local retrieval, product URL, timestamps, positive volume, candle consistency and exact close. It retains request logs and returned response bodies up to 2 MB. It discards the final uncommitted Kraken bucket and requires trades. See [Coinbase candles](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles) and [Kraken OHLC](https://docs.kraken.com/api-reference/market-data/get-ohlc-data). No live collection was tested in advance. Retry failed captures promptly in a separate directory. Retain failures and quarantine conflicting valid captures. Never substitute a different market or a later close.

The observation JSON follows the repository scorer's raw-response format using only crypto rows. A missing row reports pending with exit 2 and no aggregate. Invalid contracts, early submissions or duplicate entries fail. Independent collection and checking remain essential. A digest verifies byte identity only. An offline receipt cannot prove who retrieved the data or which product produced a symbol-free Coinbase response. Preserve the original capture and a second independent retrieval before interpreting any result.

## Scoring commitments

For each model and market compute 100 × |prediction − close| / close. Average the 20 errors equally and show each venue separately. Report all pairs with signed differences in percentage points, wins, ties and leave-one-market-out means. Lower loss wins. Exact rational arithmetic determines comparisons before decimal formatting. The exploratory ratioReturn match uses ratio and prior return alone. Compare it with noChange, analog, returnOnly, spotReturn, allReturns and withoutMemory. Retain reversals and losses. Do not use the best-performing row to redefine the original primary test.

All 20 assets share one date block. There is no inference of calibrated probability, independent date replication or promotion from this batch. Archive raw responses, discrepancies, missing records and the resulting report in a separate dated location. This script has no automatic deployment, publication, settlement or Copper eligibility action.
