# Restart and maintenance procedure

A reproducible handoff requires the input vintage, the procedure that used it, the alternatives that failed, and evidence about what became available later. Keep the original and the next collection separate. The [first edition](editions/2026-12-24/) is the recovery point.

## 1. Restore the last known good edition

Use the commit containing the edition. Keep that revision under version control and an independent backup with the commit ID and externally recorded manifest SHA-256. A Git branch can move. The first edition's manifest digest is `73341fae88cf1c82bda354e0d0e78149a79068439f5dd9d5a23ca62bf8b524a8`. Check free space and use a Linux filesystem that supports hard links, atomic rename and file locking. Run from repository root.

```sh
sha256sum research/continuity/editions/2026-12-24/manifest.json
python3 -B research/continuity/replay.py verify
python3 -B research/continuity/audit100.py
python3 -B research/continuity/review.py --jobs 2
```

The verifier checks the roster and stored bytes, copies only pinned inputs into a clean temporary directory, then compares every regenerated file's uncompressed digest. Gzip containers may differ across zlib versions. The audit constructs a disposable database and checks its foreign keys, counts, duplicate protection and latest-edition view. Review writes to standard output unless `--save` points to a new file. Use `--jobs 1` on a smaller machine. The first edition used Python 3.12.16 and SQLite 3.55.0. Preserve the interpreter, time zone database and dependency versions when replicating.

### Recover earlier research

[Three original study directories](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/tree/3bd52238bc71c07248ca0deae3999d29a979ecfd/examples/research) survive in `raw/{field-constraints,transmission,release}.json.gz`. The extractor checks Git tree identities for 145 files. All 142 entries in their checksum lists are checked separately. Preserve the sibling directory layout. The original scripts need Bash and GNU utilities. Use a separate Python 3.12 environment with NumPy 2.3.5 and pandas 2.2.3 for these older analyses. Review archived code before executing it. The standard replay already verifies the archived inputs and inventories.

```sh
mkdir -p outputs
python3 -B research/continuity/history.py extract outputs/recovered
pink="$PWD/public/validation/commodity-pink-sheet-2026-11.json"
econ="$PWD/lib/server/economic-publication.json"
bash outputs/recovered/field-constraints-2026-12-12/replay.sh
bash outputs/recovered/transmission-2026-12-12/replay.sh "$pink" "$econ"
bash outputs/recovered/release-2026-12-12/replay.sh "$pink"
bash examples/research/constraints-2026-12-12/continuity/replay.sh .
```

The fourth script uses its 19 locked source files locally. The earlier 3,647 scored comparisons and 1,600 scenarios have different meanings. Stress simulations are excluded from the measured series. Read the archived protocols, deletion tests, counterexamples and `review.json` files before changing a mechanism. The [older option inventory](../../examples/research/constraints-2026-12-12/continuity/inputs/options.csv) contains proposed ways to disprove each forecast.

## 2. Start a new collection

Use a writable research checkout. Network access and curl are needed only for acquisition or upstream comparisons. No service token is required. Confirm redistribution and usage terms, including the provider's service tier for the intended use. Check the UTC clock before starting.

```sh
python3 -B research/continuity/replay.py collect
```

This command performs one due pass. Run it daily from the same checkout, for example at 06:30 UTC, with the working directory set to repository root. It does not install or change a scheduler. A local job should retain exit status, start and finish times, source coverage and any stderr. Fail visibly on nonzero status. Use a second operator or independent monitor to detect a missed run. The old snapshot continues to work without a network.

| Source | Refresh and depth | What can still go wrong |
| --- | --- | --- |
| [Public feed](FEEDS.md) | Daily. Walk back from `weather-data` to the last stored commit, fetch all intervening releases, check parent order and Git trees. Baseline starts 29 November 2026. | Branch rewrite, schema change, repeated stale quotes or lost publication. An absent issuance cannot be recreated from today's forecast. Refresh trading calendars before 2029. |
| [USGS, Federal Register and NOAA](EVENTS.md) | Daily through UTC date minus three days for events since 24 November 2020. Reopen recent annual segments within 90 days, request full history on first monthly collection and recheck solar history. | Late deletions, geography changes and incomplete pages. Count zeros only inside verified source coverage. Record the original capture time on reused segments. |
| [Open-Meteo](https://open-meteo.com/en/docs/historical-weather-api) | Daily full reanalysis from 1 January 2020 through date minus ten days. Twelve fixed locations and original time zones. Require every high temperature and precipitation total. | Gridded ERA5 differs from station observations. ERA5-Land returned no usable Riyadh precipitation during intake and was rejected. Keep this research choice separate from production weather. |
| [US Treasury Fiscal Data](https://fiscaldata.treasury.gov/datasets/debt-to-the-penny/debt-to-the-penny) | Daily reporting dates from 2 January 2020 through yesterday where available. Check page completeness, recent coverage, gaps and public plus intragovernmental holdings against total to one cent. | Raw decimal strings preserve cents. Normalized float values are for analysis. Review holidays, definition breaks and the 10,000-row page limit before the next expansion. |
| [World Bank WDI](WORLD.md) | Check the current downloadable CSV every 28 days. Compare ZIP digest, retain editions with changed bytes, preserve 172 selected indicators, original missingness and footnotes since 1960. | Retrieval date and observation date differ. The 16 December release supplied 278,938 values, 231,902 missing cells and 15,647 notes. Check the full ZIP independently when available. |
| [ENT, SERI and public website](editions/2026-12-24/methods.json) | Run `python3 -B research/continuity/upstream.py check` weekly and before adopting a new edition. Compares both repository heads and website result bytes. | A change stops this check. Review changed assumptions, licenses, definitions, correction status and comparators. Archive the new materials with new pins, leaving the previous edition intact. |
| Legacy studies, calendars, commodities, shipping, news risk, funding, CPI, energy, exchange histories | Frozen baselines. Review the source release calendar weekly, on each target date and after a published correction. Update only in an isolated checkout with a dated adapter. | Earlier historical panels or original release vintages may be unavailable. The collector does not refresh every legacy provider or settle future hypotheses. |

For the last row start from [the existing scripts](../../scripts/) and [legacy.py](legacy.py). The WDI release, shipping, economic publication, commodity workbook and gold scripts write application data. Keep their output separate until review. Preserve the provider URL, exact query, release time, retrieval time, declared time zone, unit, license, denominator, pagination, expected count and digest alongside any new extract. Raw source packages with redistribution restrictions belong in authorized storage with a verified locator. If acquisition is impossible, preserve the gap and reason.

### A missed run or interrupted download

The lock and per-source checkpoint live in `outputs/continuity/`. Successful captures persist under `research/continuity/raw/`. A failed job can leave valid captures for other sources. Rerun after resolving the failure. Each checkpoint binds the source's complete file list and digests. Restore missing or altered historical bytes from backup. Deleting a checkpoint cannot recover a missing vintage. An existing same-day capture is reused. If the day's candidate differs from the current source roster, build a new named candidate.

If weeks were missed, walk every available public commit and refetch currently available provider history. Record the unavailable interval separately for every source that lacks interim editions. Never backdate a current acquisition. Delayed or revised values must carry their genuine availability. Distinguish the last date attempted, last successful retrieval, source release, and last observed period.

## 3. Review, preserve and hand off

After a successful collection the local candidate lives under the UTC date of the run. For the same UTC day use the following commands. For a later review select the previously recorded date explicitly.

```sh
candidate="outputs/continuity/$(date -u +%F)"
python3 -B research/continuity/replay.py verify --edition "$candidate"
python3 -B research/continuity/audit100.py "$candidate"
python3 -B research/continuity/review.py "$candidate" --jobs 2
python3 -B research/continuity/replay.py database "$candidate.sqlite" --edition "$candidate"
```

1. Compare `source_files.json`, provider metadata, latest periods, repeated feeds, coverage by geography, and all conflicts against the prior accepted edition. Resolve eligibility using contemporaneous evidence. Keep prior and revised values. Flag missing sources, future timestamps, changed survey and venue definitions, impossible units and unexplained loss of coverage.
2. Inspect `disagreements` and `overlap`. Cross-adapter comparisons use the latest edition of each adapter. Same-source comparisons use consecutive vintages. Use the earlier edition to reproduce earlier pairings. Check changes in the signals and the decision, even for small numerical differences near a threshold.
3. For a frozen hypothesis preserve its original ID, retrieval cutoff, target, venue, units, formula and prediction. Add an independently sourced outcome in a separate dated file, or leave it unresolved. Score every eligible target against the original comparison set and retain failures, nonpublications and missing outcomes. Use the original scripts and release definitions. Never fill an earlier receipt with a later estimate. See the [BTC example](editions/2026-12-24/btc_resolution.json) and [mathematical limits](THRESHOLDS.md).
4. Keep the dated candidate, matching raw inputs, code, environment, complete review output and decision record together. The `outputs` directory is ignored by Git. For a reviewed new edition run `python3 -B research/continuity/replay.py build` with a **new** destination under `research/continuity/editions/`, verify it, compare expanded digests and save a new review alongside it. Keep earlier commits addressable. No command promotes an edition to a live model.
5. Back up the accepted revision and raw inputs to independent storage and keep one offline copy. Test a clean restore monthly. Full daily snapshots repeat about 94,000 panel rows at initial coverage. Rebuild memory and disk needs grow with the number of vintages. Monitor free space, runtime, API limits and restore duration. Keep immutable quarterly partitions in backed-up storage before changing the active set. The current builder materializes the archive in memory. For long deployments implement partitioned reads with prior-vintage links and compare them to a full replay before retiring any active copy. Never silently prune captures to make a job pass.

## Source and reuse notes

- [Open-Meteo](https://open-meteo.com/) supplies historical weather under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Source data include [Copernicus Climate Change Service ERA5](https://doi.org/10.24381/cds.adbb2d47), distributed via Open-Meteo. The local-day selections, aggregations and comparisons are transformations by this project. Neither the European Commission nor ECMWF is responsible for their use.
- [Coinbase Exchange BTC-USD daily candles](https://api.exchange.coinbase.com/products/BTC-USD/candles?start=2026-12-21T00%3A00%3A00Z&end=2026-12-22T00%3A00%3A00Z&granularity=86400) supply one UTC close for the original research receipt. One outcome cannot establish a success probability.
- `raw/methods-2026-12-24.json.gz` contains exact selected ENT and SERI file contents, including both license texts and their original Git blob identities in the corresponding methods report. The website entry is a field projection and whole-response digest. Other public sources retain their own terms, citations and caveats. Check [World Bank attribution](WORLD.md) and [event provenance](EVENTS.md) before reusing extracts. No source endorses these diagnostics.
