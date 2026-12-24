# Six public inputs for a 15-period forecast comparison

The study asks whether a forecast improves when it receives each proposed input and when it receives all five directional inputs together. The sixth input is a negative control. The signal builder reads no target prices or future returns. The transformations and signs are hypotheses, fixed before prospective scoring. The [review rules](PROTOCOL.md) cover benchmarks and promotion. A negative score represents hypothesized market pressure. Its magnitude has no probability interpretation and cannot satisfy the 70% release requirement.

## Reproduce a freeze

Run from the repository root with Python 3.11 or later. The output path must be new. The first command checks a fixed edition and reproduces the original signals without network access.

```sh
python3 -B research/forward/signals.py outputs/signals-2026-12-24.json --as-of 2026-12-24T02:00:00Z
python3 -B -m unittest -v research.forward.test_signals
```

The checked output SHA-256 is `10c40f45bbfd78e7ea8138d5361a6f481b4671199d45b882b8d26d81b8139408`. The independent test reads the three daily CSV shards, checks 67,149 source values over 27 series, recomputes the six transforms in observation-date space and matches 12,245 scores to absolute tolerance 1e-10. It also drops a year from each input to check that later rows cannot change earlier scores **within a fixed vintage**. This checks implementation agreement. Forecast quality requires separate outcome evidence.

For a full update run [the continuity collector](../continuity/MAINTENANCE.md), then run `signals.py` with a new output name. By default the builder selects the most recent completed dated edition under `outputs/continuity/` whose required inputs had arrived by the UTC cutoff, or the pinned baseline if none qualifies. It verifies the dated source hashes and the normalized panels against that edition’s catalog. A newer malformed eligible edition raises an error. A later capture remains ineligible. Inspect `edition.vintage` before using a default build.

For a scheduled freeze without a complete world-data rebuild, refresh both raw panels and require the current UTC date. Stop on any error.

```sh
set -e
python3 -B research/continuity/observed.py refresh
python3 -B research/continuity/events.py refresh
python3 -B research/forward/signals.py outputs/today-signals.json --daily
```

Archive both files named in `edition.files`, the generated JSON, source revision, environment, UTC cutoff, issue receipt and any failures together. For an offline reconstruction, unpack the two captures below an archive root preserving `research/continuity/raw/daily/` and `research/continuity/raw/events/`. For example, with the December 24 pair under `outputs/restore/` run

```sh
python3 -B research/forward/signals.py outputs/replayed-2026-12-24.json --daily --archive outputs/restore --as-of 2026-12-24T02:00:00Z
```

The reference edition and geography contract remain in the main checkout. External replay requires the exact requested UTC date. No previous pair substitutes for a missing or late capture. The baseline manifest is pinned in code. Later direct captures have `manifestSha256` set to null. Their adapters verify source identities, dates, grids, units, Treasury arithmetic, response or projection hashes, event counts and coverage. USGS and Federal Register raw response hashes record provenance but only their retained projections can be recomputed offline. Compare the two archived file hashes and rebuilt output to the original freeze. Self-consistent files alone cannot prove when the data were available or authenticate the publisher.

## Time and revision rules

Each point is a pair of modeled availability in Unix milliseconds and signed score. Use midnight UTC on the labeled observation date plus the fixed lag. These are assumed delays because the archives lack independently timestamped first releases for every historical value. Reanalysis days follow local calendars. A Federal Register date refers to publication, an earthquake date to origin UTC and a Treasury date to the reporting day. A weekend without a Treasury report supplies no new change.

Each signal also has `capturedAt`, the latest actual input acquisition rounded **up** to milliseconds. Emit points only through that cutoff. The consumer requires capture at or before the actual forecast issue, even if the last reference close is earlier. At each panel row use only the latest modeled release through that row, within the maximum age measured from modeled availability. A single unavailable, stale or invalid aligned row excludes that candidate. Full vintage histories may contain revisions after historical reference dates. Historical replay cannot establish what an analyst knew at those dates. Only forecasts frozen before the outcome qualify for prospective scoring.

The source table records count, bounds, unit, capture time, normalized digest, and additions, removals and changed values compared with the original December 24 edition by identical date. Keep earlier vintages even when a revision appears better. Check revisions between successive archived pairs separately. The event collector can reuse older years. Its full refresh option rechecks those years for delayed corrections.

## Formulas and clocks

For each raw scalar feature x, use the **84 preceding reported values**, excluding the current value. Set the score to (prior mean − x) / prior population standard deviation, clipped to [−3, 3]. An exactly constant history supplies no new standardized observation. The same bounded age test applies to any earlier score. Calendar windows include the current day unless explicitly lagged. No missing measurements are replaced with zeros. A zero count is defined only inside a checked complete event catalog.

| ID | Quantity before sign and scaling | Lag in days | Maximum age in days | Scores on December 24 edition |
|---|---|---:|---:|---:|
| treasury-pressure | US federal debt held by the public divided by its value ten reports earlier, minus one | 3 | 7 | 1,656 |
| thermal-pressure | Seven-day mean of the equal-city average absolute departure of each daily high from its own preceding 28-day mean in °C | 10 | 3 | 2,422 |
| rain-pressure | Natural log of one plus the seven-day sum of equal-city average daily precipitation in mm | 10 | 3 | 2,450 |
| epa-proposals | Natural log of one plus the seven-day count of US EPA proposed rules | 3 | 3 | 2,129 |
| policy-funding-cascade | Conjunction of two already signed and scaled scores, defined below | 3 on both inputs | 7 | 1,459 |
| seismic-control | Natural log of one plus the seven-day worldwide count of USGS earthquakes of magnitude at least 5.5 | 3 | 3 | 2,129 |

At modeled Treasury time t take the **exact** EPA score seven calendar days earlier. The cascade is the smaller of the two positive stress magnitudes with its sign reversed. In signed scores this is `min(0, max(EPA[t − 7 days], Treasury[t]))`. Require both inputs, without interpolation or a second standardization. Of 1,459 initial reporting dates, 344 had simultaneous negative stress scores after the offset. This interaction tests whether unusually intensive proposals followed by public borrowing pressure help predict market behavior. It cannot establish policy caused borrowing or either caused price movements.

All six series overlap from March 4, 2021 through December 24, 2026 on their modeled clocks. The largest initial gap was four days for Treasury and the cascade, one day for each other signal. The final required source arrived by 01:29:15.603 UTC on December 24. The initially archived PortWatch panel ended November 22. Extending it across the gap would misrepresent current shipping.

## Rival explanations to review

- Treasury changes can reflect calendar effects, issuance timing and cash management. Proposed rules can cluster around administrative deadlines and may never take effect. The cascade reuses those two inputs as an interaction family. It can overweight common variation.
- The 12 fixed city grids are an unweighted convenience sample. The two weather scores share ERA5 via Open-Meteo and a model family. Both can reflect seasons, geography and shared reanalysis errors. The five directional scores do not provide five independent confirmations.
- Even a global seismic count can contain economically consequential events. Unexpected placebo gains warrant checking alignment, dependence, chance selection and calendar structure. A weak placebo cannot validate a mechanism.
- Report losses and exclusions on identical origins. Check individual sources against the combined model and its matched linear benchmark. Changing any lag, sign, roster or geographic weighting begins a separate experiment.
