# US monthly inventories | 2026-12-12 review

All ten [EIA](https://www.eia.gov/) public history tables used here showed release **2026-11-30** and next release **2026-12-31**. These tables change over time. The archived values and SHA-256s in this directory identify the research snapshot. Each row names the month of the stock observation. It does not indicate when the data were available. There are no interpolated numbers, partial months or weekly substitutions.

## Natural gas

US total underground stocks measured at month-end, in million cubic feet (MMcf). This series covers the United States, including Alaska. January 1994 through September 2026 yields 393 consecutive months. The [EIA survey history](https://www.eia.gov/dnav/ng/TblDefs/NG_DataSources.html) identifies January 1994 as a revision of the EIA-191 form. Prior figures can change as earlier estimates are updated. Inventory levels can involve engineering estimates.

| CSV | Field | Monthly series |
| --- | --- | --- |
| us_gas.csv | working_mmcf | [Working gas](https://www.eia.gov/dnav/ng/hist/n5020us2m.htm) |
| us_gas.csv | salt_mmcf | [Salt formations](https://www.eia.gov/dnav/ng/hist/n5410us2m.htm) |
| us_gas.csv | non_salt_mmcf | [Other formations](https://www.eia.gov/DNAV/NG/hist/n5510us2m.htm) |
| us_gas_check.csv | total_mmcf | [Total gas](https://www.eia.gov/dnav/ng/hist/n5030us2m.htm) |
| us_gas_check.csv | base_mmcf | [Base gas](https://www.eia.gov/dnav/ng/hist/n5010us2m.htm) |

Use published **working_mmcf**. Total minus base matched working within 1 MMcf on all 393 dates. Salt and other formations summed to within 1 MMcf on 381 dates. All twelve larger discrepancies occurred in 2009, up to 107 MMcf. The reason remains unresolved. No reported values were adjusted. The [American Mineral Registry](https://americanmineralregistry.com/research/us-underground-natural-gas-storage-statistics) cites EIA's October 30, 2026 vintage. Its four full-precision levels (December 2023, March, October and December 2024) and five annual changes (December to December 2020–2024) match this snapshot exactly. This tests extraction and selected vintage differences. The same EIA survey underlies both publications.

## Crude oil

US ending stocks measured in thousands of barrels (kb). The national non-SPR balance is a regional physical constraint. It omits global inventory, transport frictions and the spread between US and Brent pricing. The Strategic Petroleum Reserve (SPR) is excluded.

| CSV | Field | Monthly series |
| --- | --- | --- |
| crude.csv | commercial_kb | [Published stocks excluding SPR](https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?f=M&n=PET&s=MCESTUS1) |
| crude.csv | spr_kb | [SPR](https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?f=M&n=PET&s=MCSSTUS1) |
| crude.csv | total_kb | [Total stocks](https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?f=M&n=PET&s=MCRSTUS1) |
| crude_history.csv | non_spr_including_leases_kb | [Discontinued lease-inclusive non-SPR series](https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?f=M&n=PET&s=M_EPC0_SAXL_NUS_MBBL) |
| crude_history.csv | leases_kb | [Lease stocks](https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?f=M&n=PET&s=MCRSLUS1) |
| crude_history.csv | derived_commercial_kb | Lease-inclusive non-SPR stocks less lease stocks |

January 2005 through September 2026 gives 261 consecutive months of directly published observations. Total less SPR equaled commercial stocks exactly throughout. EIA [removed lease stocks](https://www.eia.gov/petroleum/supply/annual/volume1/pdf/psmnotes.pdf#page=11) with the July 2016 report and revised the history back to January 2005. A separate 264-month reconstruction spans January 1994 through December 2015. All 132 overlapping values match exactly. The 132 earlier derived values do not have that direct check. Keep their provenance distinct and do not double count the overlap. This is same-source reconciliation.

## Availability and integrity

September 2026 was the newest monthly period on the November 30 release, a gap of 61 days. At a month-end decision, using observations at least three calendar months old is a conservative lag for this particular schedule. Record the actual release timestamps for any point-in-time test. Lagging this single vintage cannot remove revised-data bias. All historical experiments with these inputs remain retrospective.

Run `python3 verify_energy.py` to validate file hashes, calendars, accounting identities, documented exceptions and cross-vintage observations. To compare each reported observation against table exports, save each series as a UTF-8 text file named after its series code (the gas .htm stem or oil s parameter, followed by .txt). Keep the publication line `Release Date: 11/30/2026` and annual rows in `YYYY | January | ... | December` format with twelve cells, including trailing blanks. The command `python3 verify_energy.py --tables DIRECTORY` checks all ten columns against these inputs and rejects changed release dates. Both checks were run on this snapshot. No forecast scoring or performance claim is included.
