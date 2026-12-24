# Necessity research archive · 24 December 2026

A successor can start with this Git checkout, verify the data without contacting a provider, reconstruct a local database and collect a separate candidate edition. The collection tools read public sources. They have no production database connection, secrets, wallet access, outbound email or deployment step.

**First actions** • [Restore and continue collecting](MAINTENANCE.md) • [Threshold dynamics](THRESHOLDS.md) • [Edition totals](editions/2026-12-24/summary.json) • [Results by field](editions/2026-12-24/fields.json) • [Exact review record](REVIEW.json)

## Reproduce before updating

Start at the root of the full repository. The web app's downloadable source package may omit research files. Use Linux, Python 3.12 with SQLite JSON support and system IANA time zones. All core replay tools use the standard library. These commands leave captured data alone.

```sh
python3 -B -m unittest discover -s research/continuity -p 'test*.py'
python3 -B research/continuity/replay.py verify
python3 -B research/continuity/audit100.py
python3 -B research/continuity/replay.py database outputs/necessity-2026-12-24.sqlite
```

`npm run archive:verify` combines the first three checks. No Node packages are needed to run Python directly. The database command requires a new path. The expected replay output is **36 files reproduced, 587977 dated rows**. If the checks disagree, retain the failure and restore the matching Git revision before trying an update. Every edition requires its own code and pinned sources.

### What is inside

[This edition](editions/2026-12-24/) covers **9,436 series, 46 field labels and 317 distinct hierarchical paths**. Calendar labels run from January 1749 for sunspots through 22 December 2026 for the latest dated input. Most histories start much later. Taxonomy paths describe a field, a narrower topic and a measurement, sometimes with additional levels for instrument, location or aggregation. Geography and unit are separate keys. Related labels from different providers are retained for auditability.

| File in the edition | Rows | Interpretation |
| --- | ---: | --- |
| `annual-*.csv.gz` | 342,150 | WDI and earlier country, trade and social releases. December 31 identifies a year. |
| `monthly-*.csv.gz` | 111,842 | Commodities, news-based risk, monetary series, solar activity, prices and physical stocks or flows. |
| `daily-*.csv.gz` | 111,013 | Weather reanalysis, fiscal reports, events, port traffic, stress indicators and selected price histories. Gaps stay absent. |
| `weekly-*.csv.gz` | 13,144 | Monday through Sunday with exactly seven days. Counts, rainfall and passages sum. Other levels use arithmetic means. |
| `session-*.csv.gz` | 9,828 | Venue or reporting sessions with irregular holidays. No calendar-day interpolation. |

These totals include repeated measurements from different publications, weekly summaries of daily data and dependent country aggregates. **587,977 is a storage count.** The number of independent tests depends on the target and evaluation design.

The archive keeps observed or reported values separate from model outputs, previous decisions and method checks. File names below are relative to the [edition folder](editions/2026-12-24/). A gzip file contains UTF-8 JSON or CSV. Read numbered parts in order. A series can cross a file boundary.

| Question | Files and reading rule |
| --- | --- |
| Where did a number come from? | `catalog.json.gz` links each `(id, vintage)` to source, unit, geography, path, dates, point count, digest and caveats. Join the CSV columns `id,vintage,period,value` on both keys. `source_files.json` pins 132 inputs including code, raw captures and earlier studies. |
| How broad is the coverage? | `fields.json` reports sample counts, observed rates, comparable baseline rates and lower-bound ranges. `options.json` maps all 235 public selections to evidence, controls, falsifiers and absences. Of 75 market targets, 36 have historical contexts, six have only public quotes and 33 lack matching dated evidence here. |
| Where do sources collide? | `overlap.json.gz` reports comparable pairs and unmatched periods. `disagreements.json.gz` preserves both values, signed difference and tolerance flag. `event_revisions.json` compares exact older cutoff dates. `publications.json.gz` identifies repeated receipts, price revisions and rejected cells. |
| Which thresholds fired? | `diagnostics.json.gz` gives each series’ training cutoff, state, calls, hits, nominal lower bound or explicit exclusion. `paths.json.gz` joins by one-based row number to [pathways.csv](pathways.csv) for the proposed mechanism and competing explanation. |
| What did the app actually publish? | `weather.json.gz` holds paired model outputs. `weather_comparison.json` compares later gridded estimates with matched targets. `quotes.json.gz` contains first-seen dated bars by venue. [Public feed guide](FEEDS.md) documents the 59 Git publications and gaps. |
| Which hypotheses were frozen? | [future.json](editions/2026-12-24/future.json) records the original 35 market references, one US monthly CPI trial, 121 annual CPI entries including three gaps, and 12 energy scenarios. Prior numeric values are preserved as evidence of the original hypotheses. Exclude them from observations. |
| Which tests resolved? | [BTC outcome](editions/2026-12-24/btc_resolution.json) separately scores one pre-existing receipt from the Coinbase UTC candle. `market_history.json` and `market_summary.json` preserve the earlier 15-period comparison. [Market definitions](MARKET.md) explain the missing inputs and date controls. |
| What did the researchers learn? | `prior_files.json` inventories three earlier studies. `prior_decisions.json.gz` retains their review histories. [methods.json](editions/2026-12-24/methods.json) links ENT, SERI and the public corrections to measured comparisons. [Reconstruction instructions](MAINTENANCE.md) cover the archived originals. |
| Was anything altered? | [manifest.json](editions/2026-12-24/manifest.json) stores byte counts, SHA-256 for stored files and SHA-256 for expanded content. Verify the Git revision independently. An internally consistent manifest cannot authenticate its own origin. |

## Inspect the data locally

The disposable SQLite database contains `series`, `observations`, `evidence` and a `latest` view. `evidence` uses `kind` for the report filename stem, zero-based `seq` for each array element and `payload` for its complete JSON. A top-level object has one row. The extended raw sources remain in Git. `latest` selects a single latest edition per ID. It does not reconstruct what an observer knew at an earlier date.

The following queries run via Python after creating the database. The first reconstructs Saudi cereal yields using only editions captured before the cutoff. The second shows large discrepancies with both source IDs. Sorting by raw absolute delta is useful only inside one unit, so this example filters to a single concept.

```python
import sqlite3

db = sqlite3.connect("file:outputs/necessity-2026-12-24.sqlite?mode=ro", uri=True)
for row in db.execute("""
    SELECT o.period, o.value, s.unit, o.vintage, s.source
    FROM observations o JOIN series s USING(id,vintage)
    WHERE o.id=? AND o.vintage=(
        SELECT max(vintage) FROM series WHERE id=o.id AND vintage<?)
    ORDER BY o.period DESC LIMIT 8
""", ("wdi.AG.YLD.CREL.KG.SAU", "2026-12-25")):
    print(row)
for row in db.execute("""
    WITH revisions AS (
        SELECT payload AS p FROM evidence WHERE kind='disagreements'
        AND json_extract(payload,'$.within_tolerance')=0)
    SELECT json_extract(p,'$.concept'), json_extract(p,'$.period'),
           json_extract(p,'$.a'), json_extract(p,'$.left'),
           json_extract(p,'$.b'), json_extract(p,'$.right')
    FROM revisions WHERE json_extract(p,'$.concept')=(
        SELECT min(json_extract(p,'$.concept')) FROM revisions)
    ORDER BY abs(json_extract(p,'$.delta')) DESC LIMIT 8
"""):
    print(row)
db.close()
```

For first-release research, verify release timestamps separately against the raw record. Some legacy vintage labels identify the archived study or report date. Never infer the earliest publication time from a period label or from the latest revised figures.

## Findings worth carrying forward

- Of 34,263 matched period pairs in 721 comparisons, 4,176 unequal pairs are within the relative or absolute tolerance of $10^{-12}$. Another **1,534** exceed it across 1,456 distinct concept-periods. These comprise 1,377 WDI pairs, 156 close-price pairs and one commodity pair. They may reflect revisions, rounding, rescaling or venue conventions. No automatic averaging or correction was applied.
- Of 6,246 archived weather pairs there were only 399 distinct city-target dates. The comparison excludes 61 invalid precipitation readings and preserves them in the source evidence. ERA5 is model-based. A comparison against it cannot establish independent station accuracy.
- The WDI directional rule lost to the previous change on matched opportunities. The expanded ENT price regression lost to the unchanged close. **No new forecast or causal probability is supported.** Historical results remain visible even when unfavorable.
- In [ENT's Panama reanalysis](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/tree/23027b3b9e70299bd2e6d89dde7e76710660e8bb/Simulationa/evidence-2026-12-19/canal), the ordinary booking adjustment improved mean absolute error by 5.46% versus the four-week mean across 117 weeks. Only 21 had complete bookings. The persistence variant had slightly worse point error and slightly better interval score. This reuses the earlier study. Count it once.
- In the [SERI paired archive](https://github.com/MUESdummy/SERI-ENT-Structural-Ethics/tree/1aa9de8cd4a3754e707f3634dbd11a030a3d9e11/archives/2026-12-19-paired), positive scores accompanied 121 of 123 neutral-right to pressured-wrong reversals in the original comparison and 128 of 130 with the matched comparison. Both use the same 704 opportunities. Across 384 loss rows the two-code score improved average loss by 0.517% but worsened it by 0.117% after omitting SmolLM2 Arabic. The full-vocabulary version worsened average loss. Coherence can accompany errors.
- In two simulated receiver tests the simpler delivery history beat the composite on balanced accuracy. The [website register](https://emergent-necessity.org/Simulationa/results.json) retains the quantum integrity pause. These are limits on interpretation. None supply a prior success rate for a real market, city or patient.

## Integrity and separation

Read [WORLD.md](WORLD.md), [EVENTS.md](EVENTS.md), [FEEDS.md](FEEDS.md) and [MARKET.md](MARKET.md) before reusing a panel. [MAINTENANCE.md](MAINTENANCE.md) specifies update depth, attribution, retention, diagnosis and unresolved evidence. This Git edition contains selected public series, research receipts and source projections. Original providers may have much larger holdings. Unseen historical releases, private data and unavailable market tapes cannot be reconstructed by downloading today's versions.

The 100 named checks in [audit100.py](audit100.py) cover stored evidence, identities, cadences, weekly parentage, source overlap, forecast chronology, arithmetic and SQLite constraints. [review.py](review.py) repeats a clean replay and those checks in eight processes with different time zones and hash seeds, alternating Python optimization. Each cycle also edits one disposable copy, recomputes its file hash and requires a specific semantic check to reject it. The [review record](REVIEW.json) identifies every check, mutation and environment. Repeated software checks establish reproducibility under those conditions. They do not establish predictive validity.
