# U.S. crude oil monthly volumes

The three EIA Petroleum & Other Liquids tables are dated November 30, 2026 and were retrieved on December 12, 2026. Each UTF-8 text file preserves the table header, 1994 onward, line numbers and release dates. They are snapshots of the published historical series at that release. EIA may revise older observations. The files do not establish which values were available at earlier dates.

| Source and raw file | CSV field | Unit |
| --- | --- | --- |
| [U.S. field production of crude oil](https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s=MCRFPUS1&f=M) · MCRFPUS1.txt | production_kb | thousand barrels per calendar month |
| [U.S. imports of crude oil](https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s=MCRIMUS1&f=M) · MCRIMUS1.txt | imports_kb | thousand barrels per calendar month |
| [U.S. exports of crude oil](https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s=MCREXUS1&f=M) · MCREXUS1.txt | exports_kb | thousand barrels per calendar month |

Run `python3 parse.py` to rebuild `crude_monthly.csv` from these local files using only the Python standard library. The output contains 393 calendar months from January 1994 through September 2026. Each month is labeled YYYY-MM and identifies the observation period. The parser strips thousands separators and retains zeros. It requires an integer at every in-scope cell and does not impute missing observations. The CSV contains crude oil only. Imports and exports are gross flows. The source units are monthly totals. For a daily rate, divide by the number of calendar days in each month.
