# Geopolitical questions, trade and economic conditions

The geopolitical desk offers public 15-day economic and diplomatic outlooks and a separate seven-day commercial shipping preview. Public outlooks use no copper. The selector also shows a disabled 90-day settlement question marked “Requires a silver token”.

## Global economic trends and stress

The worker retrieves Brent crude, the US 10-year Treasury yield and the euro exchange rate from FRED, with each original publisher named in the result. Each target is the last available observation in the next 15 complete UTC days. The historical test reproduces the current reporting lag and uses nonoverlapping 15-day target windows. Its simple benchmark carries the latest level forward. The competing rule requires three of four recent 15-day changes to agree in sign, and the magnitude of their median to exceed the 75th percentile of the preceding 20 absolute changes. The previous 32 resolved cases select the rule, and 48 past forecast errors set the prediction range. Each published series requires 200 or more resolved outcomes. Their dates overlap across indicators. Using revised historical data cannot reconstruct all earlier real-time data vintages.

At issue, stale or incomplete series are omitted. A date- and hash-checked stored download can cover a publisher outage for up to seven days, provided its last observation still passes the 14-day limit. Forecasts and validation remain separate from explanations about how oil, currency or borrowing costs might affect households and businesses.

## Public policy outlook

Each question has a dated research edition, source statements, distinct assumptions, a 15-day expiry and an outcome that can be checked. An edition retains its original wording and cutoff when opened again. After expiry it is explicitly archived. OPEC, the Ukrainian presidency and the US Treasury provide live public notices. The desk flags newer dated notices for readers checking whether the original judgment still holds. If an index cannot be reached a dated index snapshot is labeled and expires after seven days. Public opinion is attributed to a specific survey, date and population. These judgments have no validated event probability and never reserve a token.

## Shipping and trade routes

The public desk estimates commercial crossings at the Suez Canal, Panama Canal, Cape of Good Hope and Strait of Malacca. The outcome is the recorded total over the next seven full UTC dates. The primary source is the IMF–Oxford PortWatch dataset derived from vessel broadcasts. A crossing measures a passage. It does not measure the identity of a ship, the cargo’s value or the cause of a change. [Project and data methodology](https://portwatch.imf.org/pages/data-and-methodology)

Each run checks 1,820 consecutive dates for the selected route. It withholds the result if dates, route identifiers or counts are incomplete, or the latest record is over 21 days old. The ordinary forecast carries forward the last 13 weeks’ mean. An experimental alternative tests whether a recent four-week shift exceeds the 75th percentile of absolute deviations in the preceding 48 weeks, with at least three recent weeks on the same side of the earlier median. At each origin the model compares the 13-week mean, the unconditional four-week mean, and the same short mean gated by the shift on the last 26 resolved forecasts. The smallest mean absolute error wins. In ties the long mean, then the unconditional short mean, takes precedence. Signed errors from 52 older forecasts set the range, with 104 earlier weeks used to report coverage and error. All tests preserve the current reporting gap and use only observations available by event date at their origin. Later revisions and interruptions to vessel broadcasts remain risks.

Current World Bank observations for a nearby economy describe trade exposure and consumer prices. The worldwide press index describes attention to geopolitical risk among a specific set of newspapers. Neither enters the traffic equation directly. Route diversion, changes to trade costs and regional price pressure are conditional effects.

When the publisher is unreachable, the worker can recalculate the same model from an archived original PortWatch response. It checks the exact URL, original byte count, SHA-256 checksum, route, dates, and every daily count. The download must be no more than seven days old and its latest observation no more than 14 days before issue. The result labels the dated publication and uses the actual observation lag at the new issue time. Run `node --use-env-proxy scripts/sync-shipping-publication.mjs` to refresh all four source responses together.

The Suez and Cape forecasts also check the other passage’s daily counts when both date ranges match. A separate counterfactual tests whether requiring opposing shifts helps the issued route’s local threshold rule on the same 104 weeks. The issued estimate uses the local series. [Cross-domain methods and dated outcomes](ENT_DOMAIN_METHODS.md)

## Earlier newspaper-coverage model

The earlier desk estimated next full calendar month’s geopolitical news coverage for the worldwide index and 44 country editions. Its analysis is retained below for reproducibility. A newspaper index measures editorial attention. Actual ship crossings are the new public outcome.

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
