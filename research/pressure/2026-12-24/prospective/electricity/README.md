# E27 | Prospective electricity record

[Protocol](PROTOCOL.md) • [Issued directions, controls and all abstentions](forecasts.csv) • [Pinned archive digests](input-sha256.json)

A higher value means a larger share or rate in the specified units. For losses, an increase is an increase in the **share of losses**, not a rise in total generation. One row is one country–indicator target. The frozen comparison is annual 2027 against the archived 2025 level. This is a late-2026 issue, not a claim to have made a forecast in 2025.

| 2027 relative to frozen 2025 | Higher | Lower |
|---|---|---|
| Coal share | — | Australia, France, Norway |
| Gas share | — | Australia, New Zealand |
| Hydropower share | — | United States |
| Nuclear share | South Korea | — |
| Transmission and distribution losses | Canada, Chile, Germany, United Kingdom | Spain |

The ledger contains 308 cells across 44 countries and seven variables. Of 100 with the 2025 endpoint, 53 had a calibration ceiling and 35 did not achieve the required dwell. The other 208 lacked the reference year. Historical scores do not increase confidence in these twelve forecasts.

**Only two calls can distinguish the proxy from the primary benchmark.** The UK losses and Korean nuclear shares are predicted to rise while the last change points down. The other ten predictions agree with the benchmark. All twelve agree with the three-year momentum control by construction. Even twelve hits cannot establish that the threshold improves direction. Every call depends on IEA-compiled series, and removing that lineage leaves no issued outcomes. Any evidence of gain remains exploratory.

## Verify now

Run within this directory in the repository checkout with CPython 3.12 and its standard library.

```sh
python3 -B freeze.py
python3 -B test_electricity.py
```

The first command checks all nine input digests and reconstructs the forecast file byte for byte. Use `--inputs /path/to/2026-12-24` for a detached archive. The second exercises fabricated edge cases in temporary storage. No external request or issued outcome is produced. The forecast SHA-256 is `f4161b383f0371dfbbd6b64c393230b99c6d7833fde100ced23d64e777c4d34d`.

## Resolve later

Use a fresh storage location for each actual release, separate from this commit. No scheduler is installed by this package. On **15 January 2030 UTC** the command below attempts the frozen query for every available reference, including non-issued comparison rows. It refuses to run on any other day. It only contacts the World Bank API. Each attempt stores exact response bytes and metadata. Transient or malformed requests can be retried. Once a valid response is accepted, the collector skips that cell on reruns, even if the target value is missing.

```sh
python3 -B resolve.py capture /path/to/e27-capture
```

A reviewer must confirm definitions and the source release. Beside each accepted capture, supply a separate `review.json` containing the matching `sha256`, the exact frozen `unit`, a `reviewer` identifier, `evidence` describing the provenance check, `first_release` identifying the earliest observed source or “unknown”, and a Boolean `comparable`. Resolve disagreements openly. Keep earliest observations, revised releases and independent comparisons in their own folders. Documents from a common upstream source count once. The code cannot establish the honesty of a reviewer, the authenticity of a computer clock, or the availability of an independent series by itself. Verify release dates against external publication records and preserve immutable evidence of collection.

After the UTC window closes, run the scorer against a read-only copy. Save the printed JSON under a new name, retaining the capture records, unanswered cases and contradictory sources.

```sh
python3 -B resolve.py score /path/to/e27-capture
```

The output separately records primary and revised directions. A partial positive paired difference cannot clear a release. Empty cells, unavailable reviews, unverified coverage and inconsistent observations must stay visible. The capture code and scorer have only been exercised offline on synthetic data. A later provider schema change must be recorded and reviewed before any formal score. Do not alter the forecasts or replace their target.
