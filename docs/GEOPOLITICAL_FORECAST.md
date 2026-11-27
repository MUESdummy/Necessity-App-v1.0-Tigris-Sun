# Geopolitical newspaper coverage

This desk estimates next full calendar month’s geopolitical news coverage for the worldwide index and 44 country editions. It answers a question an observer can score when that monthly value is published. An armed conflict, its likelihood, a price move and a policymaker’s intentions are different outcomes.

Dario Caldara and Matteo Iacoviello measure coverage using searches of newspaper archives. Their global recent-series index averages 100 for 1985–2019. Each country series is the share of articles meeting the risk criteria and mentioning the country or one of its major cities. The newspaper sample and the scope of its coverage affect the measurement. The authors document revisions and provide historical vintages. [Publisher, data and attribution](https://www.matteoiacoviello.com/gpr_country.htm) · [Original monthly release](https://www.matteoiacoviello.com/gpr_files/data_gpr_export.dta)

## Forecast and validation

The target, global threats and global acts series each produce a monthly feature, calculated as the difference between the log of one plus the observation and the log of one plus the median of the preceding 12 observations. Each feature is scaled by its median absolute deviation within that origin’s eligible analog pool, with a floor of 0.001. The 12 nearest of 120 eligible past months provide a median change over the same lead. Applying the change to the latest observation yields the estimate. Country shares are bounded between 0 and 100. The worldwide index is nonnegative.

A forecast made in November from the published October reading targets December. The target period is wholly in the future. A live monthly series may lag by one additional month around a release date. All historical analogs have already resolved at their respective origin. Each range uses the signed errors from 36 earlier resolved origins. The accuracy shown in the menu counts actual outcomes falling inside the range over 36 held-out monthly targets. The output compares point error on the same dates to the unchanged-value forecast and to an estimate using local coverage alone. Month-to-month errors may be dependent. Revised history differs from a prospective evaluation on original vintages.

The regional trade and inflation observations in the result come from separate World Bank series. They explain possible channels and give the reader something to investigate. They do not enter the fitted numerical input vector. The ENT-inspired persistence and removal-of-a-link checks do not measure every published ENT axiom.

## Verifying the publication

The route requests the authors’ workbook export in Stata format for each research run. It validates field names and types, dates, continuity, units and value ranges. If the upstream request fails, the release can serve the same archive edition packaged with the app. The archive must contain the immediately preceding completed month and be no more than 40 days old. The app displays the retrieval date and whether it used its verified archived copy. The optional trade or inflation context is left unavailable if its source cannot be verified.

Run the following from the repository root to refresh the archive and the per-edition historical scores from one publisher response.

```sh
node --experimental-strip-types scripts/check-geopolitics.mjs
node --experimental-strip-types --test tests/geopolitics.test.mjs
```

The packaged original has its exact byte length and SHA-256 recorded in the source. Archive material is attributed to Caldara and Iacoviello and distributed under the publisher’s linked Creative Commons Attribution license.
