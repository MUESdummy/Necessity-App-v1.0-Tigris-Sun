# U.S. underground natural gas flows

The [EIA all-operator monthly table](https://www.eia.gov/dnav/ng/ng_stor_sum_dcu_nus_m.htm) issued November 30, 2026 was the latest monthly release available on December 12, 2026. The next release was scheduled for December 31. The file `gas.csv` contains all 393 months from January 1994 through September 2026. Each month is a reporting period. September data appeared 61 days after month-end. Earlier historical values can reflect later revisions. This release alone cannot reconstruct information available on a past decision date.

## Measures and interpretation

| Column | Meaning and source |
| --- | --- |
| month | Calendar month in YYYY-MM format |
| injection | [N5050US2M](https://www.eia.gov/dnav/ng/hist/n5050us2m.htm), gross volume entering underground storage during the month, in million cubic feet (MMcf) |
| withdrawal | [N5060US2M](https://www.eia.gov/dnav/ng/hist/n5060us2m.htm), gross volume removed from underground storage during the month, in MMcf |

Both quantities are positive in every month. They are separate reported fields. Neither was derived by splitting stock changes into positive and negative parts. [EIA's survey description](https://www.eia.gov/dnav/ng/TblDefs/NG_DataSources.html) describes metering of actual flows, possible estimates and revisions, and engineering evaluations of inventory. The [inventory reference date](https://www.eia.gov/naturalgas/storagecapacity/methodology.php) is the last day of the reporting month.

Withdrawals measure removals, and injections measure replenishment. These national aggregates cannot establish unmet demand, local shortages, reservoir pressure, or a causal recovery mechanism. Both flows may occur across operators or on different days of one month. They share the same survey and physical balance as inventory. Their difference nearly reproduces the change in working stocks. At a fixed net flow, a gross quantity such as total throughput can add information about two-way activity. It remains exposed to common reporting, seasonality and operator decisions.

[EIA's definitions](https://www.eia.gov/dnav/ng/TblDefs/ng_stor_sum_tbldef2.asp) say U.S. totals excluded Alaska before January 2013. EIA also flags inclusion of liquefied natural gas in net withdrawals through 2006. The two delivered national gross series are labeled underground throughout. The historical net series matches gross subtraction within 1 MMcf in all 156 pre-2007 months. That arithmetic cannot establish consistent coverage. The verifier separates periods around both boundaries.

## Reconciliation

The [working stock history](https://www.eia.gov/dnav/ng/hist/n5020us2m.htm) matched all 393 dated working_mmcf values in the supplied us_gas.csv. December 1993 working stock of 2,321,780 MMcf supplies the opening balance for January 1994. The [total](https://www.eia.gov/dnav/ng/hist/n5030us2m.htm) less [base](https://www.eia.gov/dnav/ng/hist/n5010us2m.htm) matches working gas within 1 MMcf in all 393 months.

Let F equal injection minus withdrawal. Residuals below use the change from prior month-end to current month-end minus F. All quantities are MMcf.

| Stock | Months | Median absolute residual | Mean absolute residual | Largest residual by magnitude |
| --- | ---: | ---: | ---: | --- |
| Working, January 1994 onward | 393 | 2,750 | 5,431.27 | +60,036 in March 1996 |
| Working, February 1994 onward | 392 | 2,738 | 5,406.06 | +60,036 in March 1996 |
| Total, January 1994 onward | 393 | 1,630 | 4,845.51 | −84,507 in July 1995 |

The change in working stocks and F have identical signs in all 393 months and a contemporaneous Pearson correlation of 0.999707. This measures accounting dependence. EIA notes that base gas changes and migration can affect the balance. Changes in base gas also distinguish the working and total residuals. Individual discrepancies remain unattributed.

- The sum of monthly flows matched each published annual [injection](https://www.eia.gov/dnav/ng/hist/n5050us2a.htm) and [withdrawal](https://www.eia.gov/dnav/ng/hist/n5060us2a.htm) total within 2 MMcf over all 32 complete years.
- [Published net withdrawals](https://www.eia.gov/dnav/ng/hist/n5070us2m.htm) matched withdrawal minus injection within 1 MMcf for 392 months. In March 2009, the national gross numbers give 294,397 − 201,681 = 92,716 MMcf. Published net was 92,806 MMcf.
- [Salt and nonsalt formations](https://www.eia.gov/dnav/ng/ng_stor_type_s1_m.htm) summed to the national gross figures within 1 MMcf in 383 months for injections and 390 months for withdrawals. Larger differences occurred in 2002 and March 2009. In March 2009 the component sums exceeded national injections by 7 and withdrawals by 97 MMcf. Their difference matches published net exactly. The verifier lists every exception. No national figure was replaced.

These checks use related EIA series. They test extraction and consistency within the release. They cannot establish independent confirmation by a second reporting system.

## Offline reproduction

The source directory contains 12 text extracts from the EIA histories, each with its own URL, issue date and numeric rows. Whitespace is normalized and navigation removed. Monthly columns run from January to December, with blank cells retained for unreleased months. The annual tables have ten columns beginning with the decade year. SHA-256 digests cover the normalized extracts. The script checks the digest manifest, dates, row structure, values, identities, anomalies and byte-for-byte agreement of gas.csv with a fresh extraction. All commands use Python 3.10 or newer and only the standard library.

```sh
python3 verify_flow.py
python3 verify_flow.py --write
python3 verify_flow.py --stocks /path/to/us_gas.csv
```

The first command validates without writing. The second recreates gas.csv. The optional third command checks the supplied stock file against the archived working series. The SHA-256 digest of gas.csv is `1967411c414d150d6a79277728b217088abb34fb0fb1e4a9f4bd8ffbd291a55a`.
