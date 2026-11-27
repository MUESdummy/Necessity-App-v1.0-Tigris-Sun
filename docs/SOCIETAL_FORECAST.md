# Country equality forecasts

> Archived beta feature. The current Global events desk offers the [cost-of-living outlook](ECONOMIC_OUTLOOK.md). The former societal forecast endpoint returns HTTP 410.

The earlier Societal desk offered separate social and economic questions for 217 countries and economies in the World Bank country catalog. Availability varies by indicator. Each option checks its own country history. It used public data and required no wallet or personal information.

| Indicator | Quantity being forecast | Original series |
| --- | --- | --- |
| Labor-force participation parity | Absolute distance of the female-to-male participation ratio from 100%, in percentage points | [ILO modeled estimates](https://data.worldbank.org/indicator/SL.TLF.CACT.FM.ZS) |
| Parliamentary representation | Absolute distance of women’s seat share in the single or lower house from 50%, in percentage points | [Inter-Parliamentary Union](https://data.worldbank.org/indicator/SG.GEN.PARL.ZS) |
| Income or consumption inequality | Distance from a Gini index of zero, in Gini points on a 0–100 scale | [Poverty and Inequality Platform](https://data.worldbank.org/indicator/SI.POV.GINI) |
| Income share of the lowest fifth | Shortfall of the bottom fifth’s income or consumption share from 20%, in percentage points | [Poverty and Inequality Platform](https://data.worldbank.org/indicator/SI.DST.FRST.20) |

A narrower gap means greater equality on the selected dimension. The relative percent change is 100 times the change in the gap divided by the starting gap. A gap shrinking from 10 to 8 percentage points changes by −2 percentage points, or −20% of the starting gap. Relative change is undefined when the starting gap is zero. These indicators cannot measure equality across all aspects of a society.

## Forecast calculation

The app requests World Development Indicators (source 2) for the selected country and indicator, from 1990 through the last completed calendar year. It verifies identity, dates, completeness and value bounds, and skips null or flagged observations. It sets the target to the next calendar year, disclosing the actual lead from the latest published observation. It abstains beyond a four-year lead.

The model annualizes up to five recent observed gap changes. It requires at least three transitions, each spanning at most three years, in a history of at most twelve years. Recent transitions carry greater weight, with a two-calendar-year half-life. Let the annualized changes be Δ, with weights w. The weighted mean change is ΣwΔ / Σw. Its consistency factor is |ΣwΔ| / Σw|Δ|, or zero for a constant series. The model extrapolates the mean change times the consistency factor over the lead and bounds the gap by its definition. Contradictory changes reduce the projected movement. This is an experimental operationalization of persistence. The rule and weights are modeling choices subject to empirical tests.

Each past estimate uses only observations through its origin year and is scored against an actual value at exactly the same lead. The screen gives the most recent 20 eligible cases, requiring at least six. It reports the fraction within one unit, correct direction including ties, mean absolute error, and the errors for unchanged-gap and unadjusted-trend forecasts. Individual errors are inspectable. Rolling windows may overlap. Retrospective histories use the current source revision and cannot reconstruct what was published at each historical origin.

The app also requests a dated, separate country observation in parallel. Labor-force parity uses real GDP-per-capita growth, representation uses the labor-force participation ratio, and distributional measures use consumer-price inflation. Source failure is displayed. Companion observations inform interpretation and have zero weight in the equation and backtests. The main request has a 32-second deadline, the companion request 15 seconds, and the user-facing forecast a 45-second deadline.

## Reproduction

Select a country and indicator, or request `GET /api/societal?country=USA&metric=income-gini`. The returned source URL opens the matching World Bank rows. The four metric keys are `labor-parity`, `representation`, `income-gini` and `bottom-fifth`. The optional `view=history` skips companion collection for the option menu. To reproduce parser, projection and temporal validation checks locally, run `node --test tests/societal.test.mjs`.

On 27 November 2026 the US Gini series from the 11 November WDI release ended in 2024 at 41.8. The 2027 gap forecast was 41.955. On the last 20 three-year checks, 14 landed within one Gini point. The model missed by 1.007 Gini points on average, compared with 0.770 holding the value unchanged. Brazil’s Gini series gave 8/20 tolerance hits and South Africa’s last observation in 2022 was too old to issue a 2027 forecast. These are retrospective checks of the named data vintage.

### When the live service is unavailable

A failed or invalid live request can use the dated [saved WDI release](../public/validation/wdi-release.json). The generator downloads a CSV bulk archive and the separately served source-2 JSON for each of the six indicators. It requires the same release date, country, indicator, year and numeric value in both. Blank values remain null. Flagged values are excluded. These are two delivery formats of the same World Bank release. Their agreement verifies transfer and parsing; it cannot validate an underlying survey independently.

The November 2026 copy covers 217 economies and 36 completed years for each of six series. All 46,872 cells matched across the two formats. Each series records both source URLs and the SHA-256 digests of the original downloads. The release date is 11 November, the download date is 27 November, and the copy expires at 00:00 UTC on 26 December 2026. A copy is eligible from its download day until 45 days after the source release. Downloading an older release again cannot extend that window. A fresh valid live series takes precedence even when it has no usable observations. The same recency, exact-horizon checks and abstention rules apply.

With the live endpoint unavailable, the 27 November check returned 468 forecasts and 400 explained abstentions across 868 country/indicator choices. The source notice identifies the saved release, download date, expiry and bulk file. During its valid window, the live request has a 14-second deadline before switching to the copy. Outside that window, the regular live-request deadlines apply and unavailable sources produce no estimate. To refresh from the official sources, run `python scripts/sync-wdi-release.py` and re-run the societal tests. A re-download cannot extend an old release’s validity.
