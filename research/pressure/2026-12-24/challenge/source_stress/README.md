# Crypto | Can the apparent advantage survive different prices and dates?

**The ranking changes with the roster and calendar.** [The analysis plan](DESIGN.md) was committed at [13:00:17 UTC](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/commit/4e5c9178a6ef74821df5227cd74c44f5f3c91326) after the prospective freeze and before downloading full alternate histories. These are historical observations. One small BTC query per alternate venue preceded that addendum. Opposite-exchange coverage, the full calendar sweep and time resampling are supplementary checks. No alternate forecast enters J08.

## One fixed schedule

Use all 18 J08 series for 24 consecutive 15-day periods from December 29, 2025 to December 24, 2026. At each origin use only the prefix of the archived features and only training returns resolved by that origin. The first two feature rows are excluded. [history.csv](history.csv) retains all 432 forecasts and actual prices. Adjacent periods share an endpoint. Several dates and instruments overlap earlier exploratory work. This is a revised snapshot of subsequently measurable assets. It cannot reconstruct what the gateway would have known or which instruments would have qualified in real time.

| Equal-weight mean absolute percentage error | All 18 | Coinbase subset, 15 | Kraken subset, 3 |
|---|---:|---:|---:|
| spotReturn | 12.262% | 11.693% | 15.107% |
| Unchanged close | 12.429% | 11.920% | 14.976% |
| All eligible returns | 12.732% | 11.928% | 16.751% |
| ratioReturn | 12.760% | 11.814% | 17.489% |
| Return only | 12.878% | 12.182% | 16.359% |
| ratioReturn without FRED | 13.005% | 12.080% | 17.629% |
| ratioReturn without external scores | 13.045% | 12.327% | 16.638% |

The primary exploratory method beats an unchanged close on 9 of 18 assets, 10 of 24 dates and 209 of 432 pairs. Its error is **0.331 percentage points higher** overall. Differences between venue subsets also reflect which assets each trades. The earlier 17/20 asset result used a different vintage, sample and calendar. Neither exercise supersedes the other.

[Omissions](omissions.csv) show ZEC is the only single asset whose removal reverses the aggregate comparison, to −0.123 points. ZEC alone has a gap of +8.038 points, with just 5/24 individual wins. Removing any single date leaves the full-panel gap positive, between +0.087 and +0.553. See [asset and date means](by_group.csv). Neither exclusion is a new primary sample.

## Competing prices on exactly matched periods

[All venue comparisons](scores.csv) weight each available asset equally after averaging over its matched dates. A positive number below means ratioReturn lost to repeating the close. Both endpoints must have traded on the comparison book. Label-only substitution keeps the predictions fixed and replaces the measured close. Return translation rescales both forecasts by alternate origin / original origin and uses the alternate end price. The signal and the training history remain on the original venue.

| Comparison route | Matched periods | Original gap | Label-only gap | Translated gap |
|---|---:|---:|---:|---:|
| Kraken for Coinbase and vice versa | 432/432 | +0.331 | +0.333 | +0.335 |
| Bitfinex | 408/432 | +0.332 | +0.342 | +0.332 |
| Bitstamp | 412/432 | +0.214 | +0.215 | +0.233 |

Across the 398 periods on 17 assets with all four venues available, the original gap is +0.182 points. Translated gaps range from +0.185 to +0.192. Removing ZEC reverses all three translated gaps. Prices can move together through arbitrage or common news. This checks measurement fragility, with no increase in independent target dates.

- The 1,305 accepted alternate daily candles support 1,252 matched start/end pairs in 1,296 attempts. They are reused across overlapping comparisons. Bitfinex returned no QNT bars. Bitstamp QNT and ZEC each supplied 14 of 24 periods. No stablecoin, missing bar, conversion or interpolated price was used.
- The largest endpoint difference was ZEC on the UTC day beginning July 11, 2026. Bitstamp closed at USD 445.36 on 4.65631 reported units, compared with USD 508.86 on the original Kraken record, 508.46 on Coinbase and 508.36 on Bitfinex. The 12.48% discrepancy is material. Small reported volume could contribute. No cause is proven and the observation remains included.
- [Book coverage and price gaps](books.csv) and [all pair decisions](paired.csv) retain missing attempts. Market venues are direct collection routes. Common underlying trading activity, USD denomination, the retrieval environment and unverified upstream history preclude claims of full independence.

## Start-date and shared-input tests

The [calendar sweep](offsets.csv) moves the entire 24-period schedule back by each possible 0–14 days. All [270 asset means](offset_assets.csv) are retained. The gap ranges from −0.856 to +0.434 points. The candidate leads on 11 schedules and trails on four, including the specified schedule. The phase-average gap is −0.257 points. These highly overlapping shifts are a post hoc sensitivity check. Selecting the favorable offsets or counting 15 replications would manufacture confidence.

Each current contract has 17 external channels, including 12 distributed through FRED. Removing those 12 changes all 18 current estimates and flips the sign relative to unchanged price for BCH, SOL and SUI. The median absolute forecast change is 229 basis points. The largest is SUI at 1,462 basis points. Removing all external inputs flips nine. Recomputing uses the registered formula and source-family means, with each removed channel absent from the entire history. The shared-crypto check removes the common stablecoin measure and the two BTC proxy series wherever used. These deletions assess dependence on the displayed inputs. They cannot purge influences already reflected in market prices.

[39 deletion scenarios](mask_summary.csv) cover eight individual families, all 28 family pairs, FRED, common crypto feeds and all external inputs. [702 prices](masks.csv) preserve every alternate estimate before maturity. `delta_bp` uses 10,000 × (masked / original − 1). `flip` marks a strict sign reversal. These scenarios can only challenge the frozen forecast.

## Source and reproduction record

- [Bitfinex](https://docs.bitfinex.com/reference/rest-public-candles) USD spot daily candles use the close in field 2, milliseconds and the [exchange pair list](https://api-pub.bitfinex.com/v2/conf/pub:list:pair:exchange). ALGO uses ALG and BCH uses BCHN according to the [ticker map](https://api-pub.bitfinex.com/v2/conf/pub:map:currency:sym) and [labels](https://api-pub.bitfinex.com/v2/conf/pub:map:currency:label). [Bitstamp](https://www.bitstamp.net/api/) uses the named close on a 86,400-second interval. See [requests](requests.csv) and [accepted observations](observations.csv).
- [Kraken](https://docs.kraken.com/api-reference/market-data/get-ohlc-data) uses XBT and XDG aliases where required. The last, uncommitted row is dropped. [Coinbase Exchange](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles) uses split requests for the historical window. See [opposite exchange requests](opposite_requests.csv) and [observations](opposite_observations.csv).
- Retrieval timestamps record local UTC request time. The archive includes the extracted historical rows used, failed requests, body lengths and SHA-256 digests. Full external API payloads outside the selected rows are excluded. The logs cannot prove a publisher's clock, original trade authenticity or historical availability. Price histories may be revised. Provider terms continue to apply.

Use CPython 3.12 and Node 24 from this folder. Supply the two compressed files from the [J08 setup](../../prospective/january/) in the folder named by `data`, and the source checkout as `root`.

```sh
python3 -B rebuild.py "$data"
node verify_history.mjs "$data" "$root"
python3 -B score.py
python3 -B offsets.py "$data"
```

The Python programs compare deterministic output bytes. Node independently recomputes the five base estimates on all prefixes and checks that changing the boundary cannot change their values. A fresh download is optional. Use `python3 -B collect.py NEW_FOLDER` and `python3 -B opposite.py ANOTHER_NEW_FOLDER` with curl installed. They save responses separately. Compare changes by key and retain every revision. Historical API depth, especially Kraken's rolling window, can prevent subsequent recovery. Use the archived CSVs for the exact replay.

### Verification correction

The first historical verifier pinned a retrieved text copy of engine.mjs that omitted one trailing blank line. Testing against the actual Git checkout caught the mismatch. The verifier now checks the exact registration blob `fbda80c0f61246614863bcfb8d40a341651a88d1`. No formula, input, forecast, comparator or result changed. The two files differ only by a final newline. To inspect the expected bytes run `git show 4c1715a6a6ac2a353e0c8677897e55752ec46a40:scripts/ent-v2/engine.mjs | sha256sum`.
