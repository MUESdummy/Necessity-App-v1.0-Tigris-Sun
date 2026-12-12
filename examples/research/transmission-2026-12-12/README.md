# Does persistent pressure improve a forecast?

**Necessity research update · 12 December 2026**

The clearest result concerns the value of a second measurement. On the two energy series with both inputs, checking the direction of physical activity gave slightly lower error than requiring a threshold crossing and continued pressure as well. The extra memory condition did not earn a place in the live engine. The study leaves the original model, 35 open market forecasts and copper rules intact.

[Design fixed before scoring](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/commit/3f2ea9482750250a76b06d5619a63d22fea46617) · [Forecasts frozen before release](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/commit/d51103a4e6835cd88d82d209b17f5bb626493c86) · [Checkpoint decisions](review.json) · [All comparisons](out/results.json)

## What the test measures

Start with the [prior fixed panel](../field-constraints-2026-12-12/README.md). Measure pressure in four consecutive periods. Ask whether a previous reading exceeded local variation, whether pressure of the same sign remains above half of the current threshold, and whether a separate measurement points the same way. When all apply, use the previously specified lag-one adjustment. When evidence is missing or the conditions do not hold, retain the reference and record the reason in the detailed trace.

The [ENT repository](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/tree/09f96b801ae61922aa3614b0d3f083f04a1d1a6f) describes effective resilience as a time average. We retained two- and four-period averages of response adjustments as controls. The separate entry and exit rule here is an experimental way to test memory. It starts in an inactive state at the older of two observations. After entry, pressure between half and all of the local scale remains active. The same current reading without entry remains inactive. These comparisons cannot establish the physical value of structural support, drift or a universal threshold. An opposing signal can suggest relief, but recovery needs confirmation from an observed return to capacity.

| Domain | Initial measurement | Later measurement | What remains unresolved |
|---|---|---|---|
| Energy | Seasonal gas and commercial oil inventory shortages | Gross gas withdrawals and refinery input relative to five earlier matching months | Shared gas reporters, regional mismatch for Brent, supply and demand causes |
| USD markets | Funding spread adjusted for volumes in an earlier five-day block | Change between consecutive five-day median VIX closes | Many assets share the same dates. VIX measures option-implied volatility. |
| Inflation | Change in the day-weighted statutory VAT rate, one year earlier | Subsequent change in annual mean USD Brent | Shared oil shocks, local currency movements, household exposure and actual pass-through |

The full [design](DESIGN.md) defines every lag, exclusion and comparison. The rolling five-day median and the earlier three-of-five count had duplicated the same evidence. This study uses nonoverlapping measurement blocks for the two readings. Their longer reference windows can overlap.

## Historical results

The data are the same 2,811 known targets across 164 series. All 1,991 comparable intervals use only previously resolved errors. The four controls are the unchanged reference, the prior similar-history estimate, the previous field rule and its unfiltered lag-one adjustment. Lower scores are better. The strongest control can differ between the two metrics. Mean absolute errors are percentages for prices and percentage points for inflation. The interval score penalizes width and misses, normalized by the reference for prices.

| Field | New point error | Best control | New interval loss | Best control | Joint wins per 800 reweightings |
|---|---:|---:|---:|---:|---:|
| Commodities | 8.765% | 8.801% | 0.45025 | 0.44985 | 235 |
| Markets | 10.045% | 9.017% | 0.54436 | 0.53909 | 0 |
| Inflation | 3.009 | 3.004 | 19.89590 | 19.87034 | 9 |

A joint win means beating all four controls on both losses on that weighting. Each target month or year has a common weight across series. These are sensitivity checks on the same observations. No candidate reached 20% lower loss on both metrics in any draw.

### Where a headline result would mislead

- **Commodities.** The rule changed 71 of 1,120 points. Only gas and Brent had both measurements. On 278 supported cases, mean absolute percentage error was 13.466% with the full rule and 13.444% using only the direction check on the lagged adjustment. The corresponding interval scores were 0.70111 and 0.69935. The full rule covered 202 of 270 outcomes, or 74.81%, below the fixed 75% minimum. The 81.11% figure over the full field includes six unchanged commodity series.
- **Markets.** All 40 changes concern 20 cryptoassets and just two target dates. Only 14 improved against the unchanged price. The primary rule beat all four controls on both losses in zero of the 12 calendar omissions. Reversing the adjustment improves the full-sample point error relative to the primary rule but still trails the similar-history control. Changing its sign after inspection would introduce selection bias.
- **Inflation.** All eight changed estimates improved on repeating the previous rate, but six share the 2013 target year. Only one of those eight had an interval at the time. Earlier errors also affect later widths. Removing Greece reverses the small full-panel interval advantage over repeating the rate. On the 230 covered forecasts, the simpler delayed adjustment has lower point error at 1.963 versus 1.989 points and lower interval loss at 12.207 versus 12.341.
- **Hysteresis.** After requiring the second measurement, relaxing the exit threshold made a difference on 11 energy forecasts and zero market or inflation forecasts. An observed similarity between rules on these cases gives little information about the true effect of memory. The combined rule cleared none of the three field decisions.

## Prospective records

### US monthly CPI pilot

The [December forecast](out/first-release.json) targets the first US CPI-U all-items, US city average, unadjusted 12-month percentage change for December 2026. The [November BLS release](https://www.bls.gov/news.release/archives/cpi_12102026.htm) gives the next scheduled publication as 13 January 2027 at 08:30 Eastern, or 16:30 Riyadh. The field `sourcePublished` is the input release date. GitHub recorded the [forecast commit](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/commit/d51103a4e6835cd88d82d209b17f5bb626493c86) on 12 December at 20:03:27 UTC.

| Method | Forecast | Experimental 80% range | Historical mean error in percentage points |
|---|---:|---:|---:|
| Repeat the headline | 3.700% | 3.30–4.10% | 0.247 |
| Hold index level flat | 3.699% | 3.09–4.30% | 0.406 |
| Median monthly change | 3.781% | 3.24–4.33% | 0.278 |
| Energy minus core spread, primary | 3.651% | 3.17–4.14% | 0.279 |
| Threshold and persistence | 3.781% | 3.35–4.21% | 0.275 |

Only 19 common dates support these historical means and 15 have forecast intervals. We retained 35 calendar rows with 34 releases. October 2025 had no release, so [October 2026](https://www.bls.gov/news.release/archives/cpi_11102026.htm) lacked year-over-year comparators. The November spread of 11.0 percentage points is below its 12.2-point threshold. The immediately preceding spread is also unavailable. The gated model falls back to the median. Both the primary and repeat forecasts round to 3.7%. A single release cannot establish superiority.

Score all five unrounded values against the same one-decimal outcome. Preserve the dated BLS archive, release identifier, timestamp, retrieval time and corrections. If the first vintage cannot be established, leave the outcome unresolved. This monthly pilot tests the release process and an energy signal. The VAT hypothesis has its own annual comparison.

### Annual 2027 replication

The [frozen annual table](out/pending-2027.csv) keeps all 121 economies. The [reference vintage](../../../lib/server/economic-publication.json) supplies 118 usable 2025 observations. The Gambia, Qatar and the US have an explicit gap. The standardized VAT instrument covers 23 economies. Only Finland and Luxembourg change under the unfiltered delayed adjustment. Only Finland and Romania change under the current adjustment. An adjustment compares 2025 with 2024 or 2024 with 2023, so one effective date can influence two annual changes.

Use the earliest demonstrable archived [WDI annual inflation](https://data.worldbank.org/indicator/FP.CPI.TOTL.ZG) value for 2027 for each country. Preserve observation year, first publication, collection and revision times. No first publication has yet resolved this cohort. A current API response alone cannot prove which release was first.

## Reproduction and limits

Run `bash replay.sh` here in a complete checkout at this revision on Linux with CPython 3.12 and NumPy. The underlying [Brent archive](../../../public/validation/commodity-pink-sheet-2026-11.json) and [WDI archive](../../../lib/server/economic-publication.json) are pinned. Optional positional paths may point to the identical two archives in that order. The replay builds a disposable copy, checks each input, compares every primary estimate and interval against a second calculation, independently verifies scores and requires all six outputs to match byte for byte. Historical stress weights alter scoring only. Published result summaries use 12 significant digits. The US record preserves unrounded machine values.

- [US gas flows and accounting checks](data/GAS.md), [refinery scope and unit checks](data/OIL.md), [VIX data disagreements](data/VIX.md), [VAT extension](data/vat/PROVENANCE.md) and [dated CPI release links](data/cpi.csv).
- [Each model and series](out/series.csv), [omitted periods and series](out/omissions.csv), [source and leakage checks](out/integrity.json) and [checkpoint log](review.json).
- [Forecast code](paths_model.py), [scoring code](historical.py), [first-release code](prospective.py), [independent forecasts](reference.py), [independent weights](verify_weights.py) and [independent monthly arithmetic](reference_cpi.py).

The historical inputs include revised releases. The release pilot uses archived BLS pages as available at research time. None of these tests establishes first-vintage availability for the full historical panel. The next measurement priority is a time-stamped record of recovery independent of the trigger, such as restored transport capacity after a documented outage. Define entry, recovery, observation horizon and falsifier before outcomes occur. Cluster by distinct event, retain uneventful controls and count one shock once regardless of the number of assets affected.
