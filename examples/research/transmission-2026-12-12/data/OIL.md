# U.S. crude oil net input

The file crude_use.csv contains 393 consecutive calendar months from 1994-01 through 2026-09. The month is the observation month in YYYY-MM format. The input_kbd field is the monthly average daily rate in thousands of barrels of crude oil per day. Values are EIA's reported whole numbers. Refinery intake measures crude processing and can reflect operational constraints as well as demand.

The source is the U.S. Energy Information Administration (EIA). Its historical tables were accessed on 2026-12-12. The monthly tables show a release date of 2026-11-30, with September 2026 the last observation. These are revised historical data as available then. They do not reconstruct what was known in each historical month.

## Monthly rates

- January 1994 through December 2004, 132 months. [EIA U.S. Refinery and Blender Net Input of Crude Oil, MCRRIUS2](https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?f=M&n=PET&s=MCRRIUS2) supplies the earlier observations. The refinery-only table has no observations for this period.
- January 2005 through September 2026, 261 months. [EIA U.S. Refinery Net Input of Crude Oil, M_EPC0_YIY_NUS_2](https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?f=M&n=PET&s=M_EPC0_YIY_NUS_2) supplies these observations. The longer MCRRIUS2 series matches every published refinery-only monthly rate in the overlap. The comparison cannot establish refinery-only equivalence before 2005.

## Validation

Each monthly table was read by calendar year and January to December column. Commas were removed from numeric fields. There were no missing, duplicate, imputed or nonpositive observations. The first and last values were 13,286 and 16,788 thousand barrels per day.

All 393 monthly rates agreed within 0.5 thousand barrels per day with monthly volumes divided by the actual number of calendar days. [EIA refinery and blender volumes, MCRRIUS1](https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?f=M&n=PET&s=MCRRIUS1) and [EIA refinery volumes, MCRRO_NUS_1](https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?f=M&n=PET&s=MCRRO_NUS_1) are both in thousands of barrels and agree throughout their 261 common months.

The file crude_use_annual_check.csv compares annual rates for all 32 complete years from 1994 through 2025. Summing monthly volumes and dividing by calendar days in each year reproduced all 32 [EIA annual refinery and blender rates](https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?f=A&n=PET&s=MCRRIUS2) when rounded to whole thousands of barrels per day. The [EIA refinery-only annual rates](https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?f=A&n=PET&s=M_EPC0_YIY_NUS_2) agreed for all 21 overlapping years. The annual tables displayed releases dated 2026-11-30 and 2026-10-30, respectively. These are consistency checks within one source.

In 2024 the day-weighted mean of published, rounded monthly rates was 16,225.5710, while monthly volumes yielded 16,225.3525, which rounds to EIA's published 16,225. This one-unit difference after rounding is consistent with monthly rounding. No adjustment was made.

SHA-256 for crude_use.csv is 73e65cd43bfdc72c506016b5109ff8859ee83a748880f6f3ae48a9d358709af7.
