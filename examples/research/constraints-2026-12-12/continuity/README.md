# Continuity review · 12 December 2026

The research on [Necessity’s frozen v2 comparisons](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/tree/3466678a0852e07ec069a3d4e72010b3c10d86fe/examples/research/ent-v2-2026-12-12) now has a reproducible cross-domain replay. Its results motivated the [Panama booking experiment](../README.md).

## Scope

- We checked the [64 ENT paths](ent_index.csv) against the dated repository inventory and mapped [19 publication records](phil_index.csv). Eighteen full texts were available in the earlier review. One record was abstract-only. Matching file identities preserves provenance. It cannot establish equivalence of all scientific claims.
- The [235-option inventory](inputs/options.csv) includes 168 historical series used here and 67 options checked for evidence handling. The 67 include 40 markets outside the historical comparison and 27 other options without comparable dated outcomes. Four additional indicators bring the replay to 172 series. Source extracts include 4,348 matching inflation values from the same provider. Eight pairs were incomplete.
- Six earlier observations per series were used for initial history. Of 4,679 input rows, 3,647 supported point scoring and 2,959 supported interval scoring. The [first batch](trials.py) applied 800 combinations of missing, stale, delayed or reversed information. The [second batch](calendar_review.py) applied 800 weightings of calendar periods and series. These simulations reuse real observations. They add no future outcomes.
- The first batch also ran [368,000 synthetic checks](edge.md) on the 67 remaining options. Those checks concern how evidence is handled. They do not establish forecast accuracy or live provider availability.

## What the comparison established

A repeats the last value or the 13-week shipping mean. B uses similar historical conditions. A threshold and memory rule uses B only when earlier results support it. Errors are averaged within each series, then across series in the same field.

| Field | Scored cases | Error A | Error B | Filter error | Best possible gain from selecting A or B with hindsight |
| --- | ---: | ---: | ---: | ---: | ---: |
| Markets, percent | 486 | 9.689 | 9.017 | 9.644 | 13.57% |
| Commodities, percent | 1,120 | 8.801 | 9.337 | 8.813 | 12.17% |
| Inflation, percentage points | 1,205 | 3.013 | 3.511 | 3.015 | 17.14% |
| Shipping, weekly passages | 468 | 30.781 | 29.413 | 30.716 | 16.98% |

For every case, the smaller absolute error of A and B is a lower bound on the error of any selector between them. With positive case weights the inequality survives aggregation. The last column compares that ideal error with the better of the two overall errors for that field. The bound applies only to this sample and these estimates. A new input can generate an estimate outside their span.

The [research criterion](protocol.lock) was at least 20% lower point and interval loss against both forecasts in all four fields, with coverage and recent-period checks. The bound explains why improving only the choice between existing estimates could not reach the point target. A simpler four-week shipping mean also reached 27.54 passages of error under this original clock. That became the additional comparator for the new experiment.

## What remains open

No individual percentage is a calibrated probability of success. The 486 market cases include only 34 distinct target dates. Annual inflation covers ten scored origin years. Some series use revised observations, and equal dates across instruments can share shocks. Treat the 1.15–1.32 corridor as a hypothesis. Specify each instrument’s direction of change, units, denominator safeguards and persistence separately. A higher resilience ratio and greater overload pressure have different interpretations.

Across 696 historical cases, changing the denominator of a 12% error allowance altered 20 joint classifications. [The exact comparison](release.json) keeps both definitions visible. It leaves each original study’s scoring rule and [35 prospective records](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/3466678a0852e07ec069a3d4e72010b3c10d86fe/examples/research/ent-v2-2026-12-12/forecasts.json) intact. Those cutoffs are 27 December 2026 and 6–7 January 2027.

## Reproduction

The numerical code and input digests are preserved. This public edition omits the author-label column from the bibliography and updates that file’s digest in the manifest. The numerical results remain identical. See the [initial and source-stress checks](finalCheck.json), [calendar checks](calendarCheck.json), [exact bounds](release.json), [calendar design](replication.lock) and [19 input pins](sources.lock).

Use Linux with an IANA timezone database, Python 3.12.16, NumPy 2.3.5 and pandas 2.2.3. In this folder, run either command below. The first uses an existing checkout of commit 3466678a0852e07ec069a3d4e72010b3c10d86fe. The second retrieves the pinned files from GitHub.

```sh
bash replay.sh /path/to/archived/research-checkout
bash replay.sh
```

The script prints its temporary working directory and leaves all generated tables there. The offline source route was tested. Byte-level verification is strict, including floating-point formatting and line endings. Inspect differences before comparing other platforms. The [independent calendar check](check_calendar.py) reconstructs 523,200 reported scores. Six of the 18 sensitivity settings necessarily repeat the baseline because the maximum sign-flip threshold cannot be exceeded. Those six settings provide no independent confirmations.
