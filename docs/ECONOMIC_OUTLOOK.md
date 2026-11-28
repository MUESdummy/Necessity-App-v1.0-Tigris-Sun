# Annual cost-of-living outlook

The estimated outcome is the change in a country’s average consumer price index in the next full calendar year compared with its average in the preceding year. A basket marked 100 is an illustration in local currency. A household with different purchases will experience a different change.

## Observations

The World Development Indicators API supplies annual observations from 1960 onward, subject to availability. The series are national and worldwide [consumer inflation](https://data.worldbank.org/indicator/FP.CPI.TOTL.ZG), national [real GDP growth](https://data.worldbank.org/indicator/NY.GDP.MKTP.KD.ZG) and the [official exchange rate against the dollar](https://data.worldbank.org/indicator/PA.NUS.FCRF). The CPI and currency series share IMF source reporting. National accounts are compiled from official national statistics, OECD files and World Bank estimates. Worldwide CPI is a cross-country aggregate and can include the selected country. These series have related publication and measurement choices.

Requests check the selected records with the publisher. The fallback retains the date and SHA-256 of each official release response and expires 90 days after download. Flagged values and missing records are excluded. A current forecast requires recent, dated CPI, GDP and world price observations as well as enough resolved tests. The selection menu reports each eligible economy's dated historical results. An unlisted country may have incomplete records or too few comparable outcomes. Refresh the snapshot and menu from the repository root:

```sh
python3 scripts/sync-economic-outlook.py
node --experimental-strip-types scripts/build-economic-menu.mjs
```

## Forecast and replay

For an issue year *Y*, predict the annual CPI change for *Y+1*. The last published annual CPI record sets the horizon, normally two calendar years from the reference observation. The latest published local CPI cannot be silently dropped to match an older GDP release.

At each eligible year the features are the change in domestic inflation, real GDP growth, change in world inflation and, where available, 100 times the log change in the number of domestic currency units per dollar. Scale each feature against its own preceding five observations using the median and 1.4826 times the median absolute deviation. A 0.5-point floor applies to rate signals and a one-percent floor to currency. Limit the resulting scores to the range from −3 to 3. This reduces the leverage of outliers and can understate exceptional changes.

The structural candidate applies the app’s family-balanced ENT proxy to local price momentum, world price pressure, domestic production and eligible currency observations. Its support/disruption ratio is an economic operationalization of [the ENT research](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT). The high-pressure threshold is the upper quartile of the earlier comparison states known at each origin. It has no universal economic calibration.

Compare three candidate forecasts:

1. Carry forward the latest inflation rate.
2. Add the median future change of the five earlier years most similar in domestic prices and their momentum.
3. Add the median future change of the five earlier years most similar in domestic and external signals, including the support/disruption ratio and the side of its threshold.

Eligible comparisons resolve by the forecast origin. The last twelve resolved forecast errors, when available, select the candidate with the lowest absolute error. The carry-forward baseline is used while fewer than six comparisons have resolved or in a tie with that baseline. Currency enters the structural candidate only when its historical record was sufficient at that particular origin.

The outcome range uses the sorted absolute errors of at most fifteen prior resolved calls. With *n* errors, its half-width is the error at rank *ceil(0.8 × (n+1))*, counted from one. The observed result checks only earlier ranges that existed before their targets. Reported test windows are spaced at least one forecast horizon apart. The nominal target is 80% coverage. The actual hit rate may be much lower.

The public result shows the actual hits and test count, uncertainty in 20-point increments and a warning above 25 percentage points of uncertainty. A separate warning compares success in the earlier and later halves of the replay. The annual historical series are the latest revised release. Publication lags, policy changes and data revisions limit comparison to truly contemporaneous forecasts. Named transmission mechanisms are hypotheses until independently measured.

## Public forecast comparison

New receipts record the panel mean, its survey vintage and source, the ENT structural estimate for the same country and calendar year, and the signed difference in percentage points. If a simpler model won the historical comparison, the receipt gives the selected outlook and its difference separately. Earlier saved comparisons retain their original meaning as issued-model comparisons. The target is the change in the annual average headline consumer price index. December-to-December changes, core inflation and official targets answer different questions.

The [Department of Finance Canada survey](https://www.canada.ca/en/department-finance/services/publications/private-sector-survey.html) publishes private-sector means for Canada and the United States. The app checks the current release index and matches named table columns. Dated comparisons also cover Switzerland (KOF), Spain (Funcas) and South Africa (BER). Each receipt links directly to the edition used. The South African panel includes business, trade union and analyst expectations and uses the corrected report. Archived surveys expire 180 days after their publication. Other countries or years can return a forecast with an explicit notice that the app lacks a comparable public panel average. Reopening a result uses the comparison saved at issuance.
