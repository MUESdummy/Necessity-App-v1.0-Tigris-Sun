# Replaying public event and solar observations

From the repository root, `python3 -B research/continuity/events.py verify` reads every saved capture offline and lists the latest series. For a specific vintage, iterate `events.series(root, "2026-12-24")` with a repository-root `Path`. Retain each older file and select one vintage per replay. Overlapping files contain revisions and repeat observations.

To collect again on a new UTC date run `python3 -B research/continuity/events.py refresh`. Use Python 3.12, curl and a filesystem supporting hard links. The collector recomputes annual windows through UTC day D−3, leaving two whole days for publication after day end. This is a buffer, not proof of completeness. It rechecks the current year, older calendar segments ending within the preceding 90 days and the complete solar series, and keeps the original acquisition time on unchanged older segments. Use `refresh --full` for the first capture of a new month or after a catalog revision. A repeated run on the same day verifies the existing capture. On network, schema, or coverage failure the previous vintage remains available. Investigate before retrying. A new capture is linked into place only after all panels pass checks. No API credentials or account infrastructure are used.

Each `raw/events/YYYY-MM-DD.json.gz` is a compact projection of the downloaded public responses. It retains request URLs, UTC retrieval times, full response SHA-256 values and SHA-256 values of the retained rows (compact ASCII JSON). Check the file against the trusted Git revision before replay. Offline checking verifies the projected rows and consistency of the receipts. It cannot authenticate discarded response bytes. Re-fetching the same URLs may give a different hash even if only a generation time changes. Compare IDs, dates and quantities before classifying changes.

| Catalog | Retained fields in each row | Count or measurement rule |
| --- | --- | --- |
| [USGS ComCat](https://earthquake.usgs.gov/fdsnws/event/1/) | event ID, UTC epoch milliseconds, magnitude, longitude, latitude | Earthquakes ≥5 worldwide since 24 November 2020. Match each annual response length against the service's separate count endpoint and reject saturation. Magnitude and locations may be revised. |
| [Federal Register](https://www.federalregister.gov/developers/documentation/api/v1) | document number, publication date | Each agency is queried separately for PRORULE. Validate agency membership and Proposed Rule type before projection. Require every document within a single page, with the reported count. Publication date is a US catalog label. A document can be shared by agencies. |
| [NOAA SWPC](https://services.swpc.noaa.gov/json/solar-cycle/observed-solar-cycle-indices.json) | month, international sunspot number, 10.7 cm radio flux | Monthly unsmoothed SSN (SILSO redistribution), and positive monthly flux in solar flux units. Skip the current month. Omit unavailable flux marked −1. Require continuous source months beginning in January 1749 and no more than one missing recently completed month. |

Daily counts follow [Necessity's catalog definitions](../../lib/server/event-data.ts). Count global earthquakes at magnitude ≥5.5. At ≥5.0, use inclusive latitude and longitude ranges of 29–46 and 129–146 for the Japan box, −56 to −17 and −77 to −66 for Chile, and −12 to 7 and 94–142 for Indonesia. Geographic boxes include water and can overlap the global target. They do not define national exposure. A zero means no matching record inside a verified response. Never extend zeros outside covered intervals. Agency counts refer to publication, without inference about adoption. These retrospective records support calendar-matched investigation, not a current forecast or a causal probability.

Compare a replay to the exact dates in [the earlier app audit](../../public/validation/event-accuracy.json), retaining both vintages. Do not equate the count of underlying earthquakes, proposal notices or daily rows with independent weekly tests. Event clusters, seasonal submission schedules and publication backfills can couple observations over many weeks.

## Matched-period check

`events.comparisons(root, "2026-12-24")` sums only the dates used by the earlier audit, 24 November 2020 through 1 December 2026 inclusive. The 24 December 2026 archive covers **20 additional days**, excluded from this comparison.

| Target | 2 December audit | 24 December replay | Difference |
| --- | ---: | ---: | ---: |
| World M≥5.5 | 2,866 | 2,864 | −2 |
| Japan box M≥5 | 532 | 531 | −1 |
| Chile box M≥5 | 302 | 302 | 0 |
| Indonesia box M≥5 | 1,400 | 1,401 | +1 |
| EPA proposed rules | 1,729 | 1,729 | 0 |
| FAA proposed rules | 2,935 | 2,935 | 0 |

On 24 December four additional USGS `count` queries used this fixed interval, identical magnitudes and the exact three boxes above. All four agreed with the new local calculation. See [the global query](https://earthquake.usgs.gov/fdsnws/event/1/count?eventtype=earthquake&starttime=2020-11-24T00%3A00%3A00.000Z&endtime=2026-12-01T23%3A59%3A59.999Z&minmagnitude=5.5). For the three regional checks substitute 5.0 and set minlatitude, maxlatitude, minlongitude and maxlongitude. This checks filtering using the same provider. The older audit contains totals and source URLs but lacks the original event lists. The differences cannot be attributed to particular revised events, and equal totals do not guarantee the same individual records.
