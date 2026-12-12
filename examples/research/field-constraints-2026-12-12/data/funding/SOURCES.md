# U.S. overnight funding data

Extracted 12 December 2026 from the daily archives. Series credit for every column is Federal Reserve Bank of New York, retrieved via FRED, Federal Reserve Bank of St. Louis. Each linked identifier leads to the series description and its table.

| Series | Name | Units |
| --- | --- | --- |
| [SOFR](https://fred.stlouisfed.org/series/SOFR) | Secured Overnight Financing Rate | Percent |
| [EFFR](https://fred.stlouisfed.org/series/EFFR) | Effective Federal Funds Rate | Percent |
| [SOFRVOL](https://fred.stlouisfed.org/series/SOFRVOL) | Secured Overnight Financing Volume | USD billions |
| [EFFRVOL](https://fred.stlouisfed.org/series/EFFRVOL) | Effective Federal Funds Volume | USD billions |
| [SOFR1](https://fred.stlouisfed.org/series/SOFR1), [SOFR99](https://fred.stlouisfed.org/series/SOFR99) | Secured Overnight Financing Rate, 1st and 99th percentiles | Percent |
| [EFFR1](https://fred.stlouisfed.org/series/EFFR1), [EFFR99](https://fred.stlouisfed.org/series/EFFR99) | Effective Federal Funds Rate, 1st and 99th percentiles | Percent |
| [SOFRINDEX](https://fred.stlouisfed.org/series/SOFRINDEX) | SOFR Index | 2 April 2018 = 1 |

The numerical tables came from `https://fred.stlouisfed.org/data/{SERIES}` for each uppercase identifier. Extraction retained dates and published numeric values from 3 June 2024 to 27 November 2026 inclusive. Blank fields retain source dots. An additional SOFR Index reading for 30 November 2026 checks compounding on the final date. Only the first four series form the funding panel. The percentiles and index are audit data. The audit checks are linked to the same publisher and measure internal consistency.

## Availability and limits

The [New York Fed rate methodology and release calendar](https://www.newyorkfed.org/markets/reference-rates/additional-information-about-reference-rates) distinguish trade date from publication date. SOFR and EFFR normally appear around 8 and 9 a.m. Eastern respectively on a following business day. Same-day revisions are possible at about 2.30 p.m. Eastern. The markets have different holiday calendars. For date-only forecast origins, use a value date only after at least one subsequent paired business day has ended before that origin. This conservative rule leaves all observations from the origin day out and discards the most recent prior matched date. Across 54 origin dates from 18 October 2025 to 27 November 2026, this leaves at least 343 paired observations per origin. Most recent retained observations lag by 2 days for 38 origins, 3 days for 6, 4 days for 8 and 5 days for 2.

The [SOFR calculation change](https://www.newyorkfed.org/markets/opolicy/operating_policy_241126) effective for trades on 22 November 2024 altered how the New York Fed treats some repo transactions. Restricting lookbacks to value dates on or after that date retains 501 pairs and at least 224 available observations before each origin. Earlier data remain in the extract to make this sensitivity check possible.

These extracts use historical values available in December 2026. Exact vintage and first-publication availability have not been established at each origin. A timestamped prospective archive would be needed to test those assumptions. Pair rates on the same value date and convert their difference to basis points by multiplying by 100. SOFR tracks collateralized overnight borrowing against Treasuries, while EFFR reflects unsecured federal funds. A spread can reflect market structure, collateral, calendar and policy effects. Interpreting it as a causal stress threshold requires separate evidence.

## Checks

Run `python3 verify_funding.py` next to the extracts. Add `--cases path/to/cases.csv` for the optional origin coverage audit.

The 650 weekdays include 620 pairs, 27 days with neither rate and three EFFR-only days (18 April 2025, 3 April 2026 and 3 July 2026). All published volumes are positive. Each reported rate is bounded by its published percentiles. No missing observations have been imputed.

For adjacent published SOFR Index readings, the expected next index is the earlier index times `1 + SOFR × elapsed calendar days / 36000`, using percent units and actual/360. Allowing half a unit of rounding in each eight-place index endpoint reconciles 620 of 620 intervals. Maximum absolute implied rate difference is 0.027346 basis points. The index is derived from SOFR, so agreement checks date and unit alignment only. Verification also compares file hashes and ordered weekday coverage.
