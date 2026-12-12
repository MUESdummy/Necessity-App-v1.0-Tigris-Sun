# Can trade and storage cushion a supply shock?

**Necessity research update · 12 December 2026**

The test found a gap between an alternative that looks available and one that actually delivers. At the primary threshold, past trade and storage rates together appeared large enough to cover four gas shortfalls and three oil shortfalls. Measured offsets covered just one of those four gas cases and one of those three oil cases. These are small, partly overlapping samples.

**Decision. Keep the proposed price adjustment out of the live engine.** Its entire gas advantage came from one forecast where the physical explanation got the direction of replacement wrong. Oil error rose. The data do not establish that a threshold method in general is ineffective.

[Design fixed before scoring](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/commit/aeaafd5fcae476df119627b7f237495abf3c8b37) · [Calculation details](CALCULATION.md) · [Pending comparisons frozen separately](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/commit/b5d6d061d5ff350d87fae0cff5b441df47fd1039) · [Review decisions](review.json) · [All forecasts and measurements](out/trace.csv)

## The question for ENT

The [ENT repository](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/tree/09f96b801ae61922aa3614b0d3f083f04a1d1a6f) distinguishes constraints, resilience over time and the limits of a given representation. The [preceding experiment](../transmission-2026-12-12/README.md) left open how to distinguish a competing signal from recovery. This study tests whether an apparently available alternative is informative when the original supply path comes under pressure. It separates four observations.

1. Before a shortfall, how much additional supply did past trade and storage rates appear to permit?
2. During the shortfall, did higher net imports and additional inventory draw together cover the gap relative to their seasonal norms?
3. In the next month, did gas use or refinery intake reach 95% of its three-year seasonal reference?
4. Did domestic production return to at least 98% of its pre-event average for two consecutive months within the next three?

The [protocol](DESIGN.md) specifies units, lag lengths, formulas, endpoints and loss functions. If baseline daily production is B, the positive shortfall is G and the two estimated daily buffers are A and S, the tested signal is the remaining fraction max(0, G − A − S) / B after entry. The denominator is positive. Changing physical units preserves the signal. A decline of 3% from the preceding three months' mean triggers the primary rule. We retained 1% and 5% as sensitivity checks. All are experimental choices. The forecast assumes a one-for-one fractional price response at a specified delay. ENT supplies no empirical estimate of that elasticity here. Neither these percentages nor this signal measure a universal resilience constant or the probability of a correct prediction.

## Physical evidence

The analysis covers every month from January 2005 through September 2026. We grouped hits at most three months apart across both networks, including successive links in a chain. The 19 hit months across the two networks formed nine episodes. We kept one first hit in each affected network per episode. An episode affecting both networks contributes to each network's table and counts once for the combined event count.

| Network and prior buffer | First hits | Offset covered gap | Throughput maintained | Production restored |
| --- | ---: | ---: | ---: | ---: |
| Gas, appeared sufficient | 4 | 1 | 3 | 2 |
| Gas, appeared insufficient | 1 | 1 | 0 | 1 |
| Oil, appeared sufficient | 3 | 1 | 2 | 2 |
| Oil, appeared insufficient | 5 | 0 | 3 | 4 |

[All hit months](out/events.csv) · [Classification counts](out/physical.json)

Each network needed at least ten completed episodes in each group. Neither reached that minimum. For full replacement the rule classified 1 of 5 gas cases and 6 of 8 oil cases correctly. The better constant answer got 3 and 7 right respectively. For downstream continuity the corresponding figures were 4 versus 3 and 4 versus 5. Throughput can fall with weaker demand or weather. A stable national total can conceal a local interruption. Oil gaps averaged 4.04% with apparently sufficient room and 10.11% without. The same gap enters the test for sufficiency and the test for realized replacement. A direct causal comparison at equal shock size remains unidentified.

**Comparison-month correction.** The initial quiet flag in the trace checks for hits only inside the study period. Near the boundaries, the full three months on either side can be missing. Use the [complete-window counts](out/controls.json) and [selection records](out/controls.csv) for comparisons. Among 196 fully observed centered quiet months, throughput held in 189 in each network. The centered rule also selects on months used to assess recovery. Conditioning only on current and preceding hit status within those same calendar limits gives 214 comparison months. Throughput held in 206 gas and 204 oil months. Production met the two-month condition in 204 gas and 190 oil months. These comparisons describe frequency. Neither identifies the counterfactual without substitution.

## Historical price checks

The signal month is t. The price in t+2 anchors the forecast for t+4, allowing t+3 for publication. The price panel has 259 resolved monthly origins per network. The 234 scored intervals per network each use 24 to 36 earlier errors with outcomes available by the anchor month. The historical archive includes revisions. No historical forecast is presented as issued in real time.

| 3% rule | Mean absolute error as % of anchor | Unchanged price | Interval score | Unchanged interval score | Joint coverage |
| --- | ---: | ---: | ---: | ---: | ---: |
| US gas | 16.6062% | 16.6174% | 0.80303 | 0.80303 | 78.63% |
| Brent | 11.2842% | 11.1457% | 0.63992 | 0.62677 | 79.91% |

Lower loss is better. The interval score penalizes both width and misses. Gas and oil mean interval widths were 53.12% and 35.49% of the anchor. Coverage describes this archive. It cannot certify the next forecast. Brent has international exposure beyond the US supply data.

- **Gas.** The February 2021 signal moved the June prediction from 2.61 to 2.6853 USD per MMBtu. June averaged 3.23. The prior buffer estimate fell short, yet measured incremental offsets of 7,877 MMcf/day exceeded the 6,969 gap. Throughput missed its cutoff. The price adjustment helped once even though its proposed mechanism misclassified the event. All 234 interval losses tied the unchanged forecast within tolerance.
- **Oil.** Seven price estimates moved. Three improved and four worsened. The first-hit error was 12.55% against 11.13% for the unchanged price. Reversing the sign lowered full point error to 11.12% but raised interval loss relative to unchanged. Adopting that sign now would require new evidence.
- **Robustness.** Neither 3% rule beat every control on both metrics in any of 800 paired calendar-year draws or 800 paired 12-month block draws. Nor did either do so after dropping individual years or episodes, or on the post-2016 subset. Calendar-year draws preserve 22 whole sampled groups, including the partial final year, and range from 244 to 264 months. Circular block draws contain 259 months. Every 1% and 5% win count was zero except 7 of 800 gas block draws at 1%. No threshold qualified. This is resampling the same dates. It creates no new independent evidence.

[Eight models and subsets](out/scores.json) · [All changed primary points](out/changed.csv) · [Omissions](out/omissions.csv) · [Resampling](out/resampling.json) · [Decision](out/decision.json)

## What the original measurements miss

**Simultaneous use, explored after scoring.** Take the largest sum observed in a single prior month, retaining adverse offsets and the same limit on additional inventory draw. Compare this with adding the two separate peaks. The single-month amount cannot exceed the sum of the separate nonnegative maxima. The two raw peaks coincided in only one first hit in each network. Requiring a common month reduces apparent sufficiency from four cases to three for gas and from three to one for oil. These quantities are historical envelopes. Neither establishes that a particular route was physically accessible, contracted or deliverable in time. This [diagnostic](out/paired_capacity.csv) did not replace any forecast.

**Hurricane Ida, an illustrative event.** The [BSEE August 29 release](https://www.bsee.gov/newsroom/latest-news/statements-and-releases/press-releases/bsee-monitors-gulf-of-mexico-oil-and-49) estimated 95.65% of expected offshore Gulf oil and 93.75% of gas production shut in. The [final September 23 report](https://www.bsee.gov/newsroom/latest-news/statements-and-releases/press-releases/bsee-hurricane-ida-activity-final-report) still reported 16.18% and 24.27%. Reporting firms fell from 41 to 19. These operator estimates stop before complete recovery. The [28-day calendar](data/ida/ida_bsee.csv) retains 26 reports, two missing dates and flagged source inconsistencies. September national oil output was 3.675% below the preceding three-month mean. The national gas series had no corresponding shortfall. The oil rule confirmed national restoration in November. It cannot date the repair of Gulf facilities.

## Data checks and limitations

- [Gas](data/gas/README.md) and [oil](data/oil/README.md) add seven monthly series from the US Energy Information Administration. The [inventory archive](../field-constraints-2026-12-12/data/energy/energy_provenance.md) and [refinery input](../transmission-2026-12-12/data/OIL.md) supply the remaining physical measures. A qualification to the prior inventory note is important. [EIA’s coverage statement](https://www.eia.gov/dnav/ng/TblDefs/ng_stor_type_tbldef2.asp) excludes Alaska from national storage totals before January 2013. The post-2016 origin check allows the physical seasonal histories to clear this break. Early interval calibration can still contain earlier errors.
- [Gas withdrawal rates](https://www.eia.gov/naturalgas/storage/basics/) depend on pressure and equipment. [Oil storage](https://www.eia.gov/todayinenergy/detail.php?id=67866) requires operating volumes. Changes in inventory can incorporate accounting adjustments. Related balance components share data and are statistically dependent. Monthly net imports can change through either gross flow. The monthly timing cannot demonstrate contractual access, within-month sequencing or uninterrupted service.
- The [seven comparison tables](data/checks) test consistency within EIA. All 1,179 oil monthly volume conversions agreed with published daily rates to rounding. Of 118 annual gas comparisons, four differences exceeded the maximum 6.5 MMcf expected from rounding twelve monthly figures and one annual total to whole units. Monthly sums minus annual figures were −73,000 MMcf for 1997 production, −59 for 2016 imports, +2,782 for 2017 consumption and −28,320 for 2020 consumption. The first predates the inputs to every forecast. These [differences](out/crosscheck.json) remain unexplained.
- A [post-score test](out/locations.json) placed each in-window difference in one month, trying all 12³ placements while leaving the original series untouched. In 1,584 placements nothing changed. In the other 144 only the 1% trade-only price comparison moved on three dates. At 3%, no hit depended on the affected imports, and no downstream continuity classification could change even when each annual difference was split among months in the same direction. This does not cover larger changes with opposite signs that cancel within a year.
- The [price archive](../../../public/validation/commodity-pink-sheet-2026-11.json) ends in November 2026. The [December 2 Pink Sheet](https://thedocs.worldbank.org/en/doc/74e8be41ceb20fa0da750cda2f6b9e4e-0050012026/related/CMO-Pink-Sheet-December-2026.pdf) provides a check on the latest monthly values. The December target is already in progress. The January 2027 primary forecasts and intervals [frozen here](out/pending.csv) equal the unchanged-price comparator in both networks. Scoring them will test the reporting process. They cannot distinguish the joint adjustment from repeating the price.

## Reproduction and next test

Run `bash replay.sh` here from the full research checkout using CPython 3.12 on Linux. The replay checks hashes and rebuilds all tables from the archived inputs in a disposable directory. [Independent calculations](independent.py) compare 64,206 values and blanks. A [separate resampling implementation](paired_check.py) verifies 96 losses and 12 win counts. [Time, scale and group checks](audit.py) remove future physical rows, change units by a factor of 1,000 and independently reconstruct the groups. These checks concern implementation and reproducibility. They do not establish forecasting skill.

The next informative test needs dated regional outage reports, simultaneous deliverable alternatives with known response times, demand measured separately, and observations through restoration. Before opening outcomes, group by outage, match severity and season, and specify when two alternatives rely on the same infrastructure. Retain all eligible events, including those where the forecast stays unchanged. Report how many predictions actually differ from the baseline. A successful price call alone cannot validate the physical explanation.
