# U.S. monthly natural gas quantities

This extract covers 393 calendar months from January 1994 through September 2026. The 309 months beginning January 2001 have values in all four columns. Imports and exports are separate gross U.S. totals. Dry production starts in January 1997 and total consumption in January 2001 in these EIA history tables. Blank cells mean the source series has no history for that month. The panel leaves them missing. No estimates or substitute series were added.

Each value is a volume in **million cubic feet (MMcf) for the entire calendar month**. The month field uses YYYY-MM and identifies the observation month. Divide MMcf by 1,000 to obtain billion cubic feet (Bcf). A daily average also requires division by the actual number of days in the month, including leap days.

## Timing and revision limits

All four DNAV pages identify November 30, 2026 as the release date. The [EIA Natural Gas Monthly report](https://www.eia.gov/naturalgas/monthly/) confirms that this release covered September 2026 and listed December 31, 2026 as the next release. The [EIA publication schedule](https://www.eia.gov/reports/upcoming.php) gives the last business day of each month as the regular release day.

These are historical values as shown in one release. They may incorporate revisions. A given observation month does not establish its publication date. The schedule and the current month’s release date do not verify every past release date or recover the values known at the time.

## Files and reproduction

- `gas_sources.csv` records the four page URLs, series definitions, full spans, access date, page release date and SHA-256 values.
- `raw/*.txt` are UTF-8 extracts of the EIA DNAV tables as rendered on December 12, 2026 UTC. They retain the series titles, month headers, all annual rows of monthly values and release lines. Navigation, blank separators, search annotations and line numbers were removed. The hashes cover the archived text extracts.
- `python3 parse_gas.py` checks titles, units, dates, year continuity, column order, monthly field formats and missing months. It rebuilds `gas_monthly.csv` and `gas_sources.csv` offline using the Python standard library.
- Run `sha256sum -c SHA256SUMS` from this directory to verify the frozen inputs, parser, metadata and output. The live EIA pages are updated periodically.
