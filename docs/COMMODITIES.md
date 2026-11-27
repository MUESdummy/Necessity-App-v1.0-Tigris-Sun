# Monthly commodity benchmarks

The eight price targets use the World Bank's monthly nominal USD commodity series. The data publication identifies the physical benchmark and units. Gold and silver use troy ounces, copper uses metric tons, Brent uses barrels and US natural gas uses MMBtu. The endpoint preserves the source publication date, workbook SHA-256, retrieval timestamp and download URL.

Forecasts require 300 consecutive monthly observations from the source panel; the numerical routine needs at least 275. The last observed month must immediately precede the calendar month of the request. The target lies two rows beyond that observation so it covers the next full calendar month. Revisions, reporting lags and changes in benchmark definitions can influence the backtest.

The model finds 12 historical analogs among the most recent 120 origin months whose two-month outcome was already available at the evaluation cutoff. Distances include the target commodity's standardized price change, momentum, volatility and an ENT-informed support/disruption state built from linked commodity families. It compares this model to the same analog method with the structural features removed and to an unchanged price. The earliest 24 disjoint error observations initialize a rolling interval. The next 36 disjoint targets test the model. The fraction of observations within 12% of their frozen point estimate measures a historical hit rate. It does not estimate the probability of the next prediction succeeding.

## Running a commodity forecast

`GET /api/commodities` lists the supported benchmarks. The forecast button sends a same-origin JSON `POST /api/commodities?target=<benchmark>`. One successful selection uses the visitor’s demo allowance across Markets and Global events. A failed source or model check preserves that allowance. Reopening the same saved result uses the frozen publication and forecast. Source identity, history and backtest scores belong to the selected benchmark.

## Verify the public extract

The service first tries its cached provider path, which refreshes the live workbook every six hours. A replacement workbook can be discovered on the official World Bank commodity markets index. If that path fails, an included archive can serve the same prior-month publication. A November 2026 request can use the archived October 2026 prices after the archive's retrieval date. The archive becomes ineligible in December. The UI identifies the data path and links the extract.

The JSON contains the last 300 monthly rows from the provider workbook, including the target and related series. Month integers use year × 12 plus zero-indexed month. To independently reproduce the extract, download the official workbook from the URL recorded in the JSON, verify the workbook's SHA-256 against its fingerprint and run the following from the repository in Node 24:

```sh
node scripts/archive-commodity-workbook.mjs /path/to/workbook.xlsx '<official workbook URL>'
node --test tests/commodity-model.test.mjs
```

The generated retrieval timestamp is the local download's modification time. The rows and original workbook fingerprint should match if the exact same publication bytes are used. Source revisions can produce a different fingerprint.

To reproduce a historical demo result from the preserved publication:

```js
import { readFileSync } from 'node:fs';
import { forecastCommodity } from './lib/core/commodity-model.ts';
const data = JSON.parse(readFileSync('public/validation/commodity-pink-sheet-2026-10.json','utf8'));
const report = forecastCommodity(data.rows, 'gold', Date.UTC(2026, 10, 28));
console.log(report.referenceMonth, report.targetMonth, report.hits, report.count);
```

Sources: [World Bank Commodity Markets](https://www.worldbank.org/en/research/commodity-markets) and the [archived public input extract](../public/validation/commodity-pink-sheet-2026-10.json).
