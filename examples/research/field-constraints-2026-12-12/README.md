# Testing measured constraints in Necessity

**Research progress · 12 December 2026 · Historical study**

Can a physical shortage, an unusual funding cost or a tax change narrow the range of plausible outcomes? We tested whether the size and duration of each change improved a forecast beyond the underlying measurement. The strongest lead is the timing of VAT changes. It deserves independent replication. **Keep the live forecast and copper rules unchanged.**

We set the [measurement rules](PROTOCOL.md) in [commit bc15f5b](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/commit/bc15f5b5207ed729b550688e25666d985654ff4a) before scoring the new signals. The [earlier comparison](../constraints-2026-12-12/continuity/README.md) had already exposed these historical outcomes. All tests here are retrospective. The 35 pending forecasts remain sealed against changes. Only their currency labels entered the projection.

## What changed in the forecasts

The test keeps 164 series, 2,811 scored targets and 1,991 interval comparisons. A repeats the last observation. B uses similar historical cases from the prior comparison. Each series has equal weight within its field. Lower error is better. Price errors are mean absolute percentages and inflation errors are mean absolute differences in percentage points.

| Field and horizon | Scored | With measurements | Point changed | A | B | Primary rule |
|---|---:|---:|---:|---:|---:|---:|
| 8 commodities, two months | 1,120 | 280 | 157 | 8.801% | 9.337% | 8.833% |
| 35 markets, 15 sessions or calendar days | 486 | 471 | 246 | 9.689% | 9.017% | 9.992% |
| 121 economies, two years | 1,205 | 230 | 18 | 3.013 | 3.511 | 3.009 |

For an intended 80% interval, a lower score rewards narrow ranges and penalizes misses. Price scores are divided by the reference price. Inflation scores use percentage points. Compare within a row only.

| Field | Intervals | A score | B score | Primary score | Primary coverage | Joint wins in 800 calendar reweightings |
|---|---:|---:|---:|---:|---:|---:|
| Commodities | 1,080 | 0.45128 | 0.47481 | 0.44993 | 81.67% | 194 |
| Markets | 311 | 0.53909 | 0.56719 | 0.56267 | 70.08% | 0 |
| Inflation | 600 | 19.91282 | 20.32930 | 19.93776 | 81.02% | 56 |

A joint win requires lower point and interval losses than both controls. No primary rule achieved that on its full sample. The historical percentages do not estimate a particular user's chance of success. None of the eight variants reached the 20% improvement benchmark on both measures in any reweighting.

## What the measurements tell us

- **Energy.** The [US Energy Information Administration inventories](data/energy/energy_provenance.md) cover Henry Hub gas and provide a regional proxy for Brent. The other six commodity series keep A. Restricting the adjustment to persistent deviations improved both measures over the raw inventory signal. Compared with A, interval loss improved by 0.30% while point error increased by 0.36%. Even on the two covered series, point error rose from 13.563% to 13.690%. Reconcile production, demand, net flows, transport capacity and revisions before extrapolating to other markets.
- **Markets.** The [New York Fed rates and volumes via FRED](data/funding/SOURCES.md) cover 33 USD listings. A single funding series serves many assets. The 246 changed estimates share only 16 origin dates. A five-day median over a fixed threshold already requires at least three readings above it. The duration check repeats that condition exactly. To test persistence independently, measure recovery or continuation on a separate window fixed in advance. The previously recorded ENT market forecast averaged 9.657% point error on this subset. The [app audit](../../../docs/BETA_AUDIT_2026_12_12.md) used a different comparison sample. Neither ranking establishes general superiority.
- **Inflation.** The [standard VAT histories](data/tax/PROVENANCE.md) cover 23 European economies. The small primary point improvement reversed in the last third of each history. Only four changed primary estimates have intervals. The rates describe tax law. Household exposure, pass-through and exempt goods remain unmeasured.

### A lead worth testing on fresh inflation records

Using a VAT change measured **one year earlier** and removing half its estimated contribution reduced point error from **2.008 to 1.963 percentage points** across the 230 covered forecasts. This is a 2.26% relative improvement over A. The adjustment changed 33 forecasts, improved 25 of those against A, and had intervals on only nine of the 33. Applying the persistence threshold raised error to 1.974 points. The timing hypothesis currently has stronger support than the threshold hypothesis.

The [country assignment check](GEOGRAPHY.md) was added after seeing the initial results and [recorded separately](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/commit/67d73aad6f263fc50433dfec01529be1af6138a8) before running it. Holding each economy's CPI and the calendar fixed, using its own schedule produced 1.963 points of error against 1.996 for mismatched schedules. Of 10,000 whole-schedule shuffles, five matched or improved point error and 901 matched or improved interval loss. No shuffle did both. Country policies and macroeconomic shocks are related. These counts are descriptive and cannot establish causation.

**Why the lead stays experimental.** Across the covered panel, interval loss improved only 0.067% versus B. On the latest 92 covered forecasts it rose to 13.467 against B's 12.937, with coverage of 71.74%. Removing the 2021 target year also erased the advantage over B in the full interval comparison. Only five inflation years have intervals. Intervals can change even when the point stays fixed because earlier errors set the width.

**Next experiment.** Collect first-published inflation values, consumption weights, taxable shares and dated standard and reduced-rate changes. Preserve cancellations and revisions. Freeze the timing, sign and half-wedge calculation before opening a fresh cohort. Test A, B, the unfiltered delayed rule and the delayed threshold on identical data. Show whether a gain survives removing a shared shock year and persists outside the original 23 economies. A two-year result cannot validate a 15-day forecast.

## What this tests about Emergent Necessity Theory

The [ENT source snapshot](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/tree/09f96b801ae61922aa3614b0d3f083f04a1d1a6f) and [December sign clarification](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/blob/09f96b801ae61922aa3614b0d3f083f04a1d1a6f/docs/ENT_AI_Proxy_Sign_Convention_2026-12-03.md) motivate keeping the meaning and direction of each measurement explicit. Scarcity is positive for stocks below their seasonal reference. Funding pressure is positive for an above-reference secured spread. The statutory wedge is positive for rising rates. The price response is estimated per instrument. The tax hypothesis assumes temporary effects unwind.

The test asks whether crossing a local scale and remaining beyond it improves prediction of a separately observed outcome. It does not estimate complete structural support or drift, locate an irreversible transition, or establish a universal threshold. A score below the decision cutoff cannot be rescued by counting redundant tests. No ENT axiom was changed.

## Audit and replication

- [Decision log and evidence hashes](review.json) · [Measurement plan](PROTOCOL.md) · [Projection of the historical panel](data/panel.csv) · [Prior input identities](../constraints-2026-12-12/continuity/sources.lock)
- [Complete field results](runs/results.json) · [Each series and model](runs/series.csv) · [Calendar and series omissions](runs/deletions.csv)
- [Country assignments](runs/assignments.csv) · [Permutation comparisons](runs/geography.json) · [Covered and changed cases](runs/exposure.json) · [Integrity manifest](SHA256SUMS)

Use Linux and CPython 3.12. The reproducibility run used Python 3.12.16 and NumPy 2.3.5. The study itself uses the standard library. NumPy powers the separate stress checks. From this directory run the following command.

```sh
bash replay.sh
```

The script checks the sources, rebuilds all six result tables in a temporary directory, compares their bytes and independently verifies the primary forecasts, calendar draws and geographical comparisons. To retain row-level outputs locally, use a new directory.

```sh
python3 -B study.py output --details
python3 -B geography.py output
python3 -B exposure.py output
```

The detailed export contains 31,407 model rows, including controls and variants on shared targets. The study retains six history rows per series. New slopes use all available pairs with targets strictly earlier than the current origin. The median control uses six such outcomes or falls back to A. Each interval is calibrated on previously scored errors resolved strictly before that origin. A and B are preserved as recorded. Changing future responses while holding archived predictors fixed tests timing within this implementation. The source archives may contain later revisions.

The sensitivity test uses each target month or year as a block. Every series shares the block multiplier, then weights are normalized within each series. The 800 sets of positive exponential weights change scoring only. The 162 calendar and 164 series omissions also keep forecasts fixed. The primary rule had zero joint wins across those omissions. Dropping December 2026 leaves 31 market series with intervals. Only series with measurements for a given metric contribute to its denominator.

To verify the input projection, first run the [preceding continuity replay](../constraints-2026-12-12/continuity/replay.sh) with its pinned sources. Then pass its printed working directory to `bash replay.sh /path/to/continuity-output`. Full historical release vintages, live user behavior and future accuracy remain outside this check.
