# Historical challenges and future evaluation

[Study decision](../RESULTS.md) · [First registration](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/commit/4c1715a6a6ac2a353e0c8677897e55752ec46a40) · [Historical design addendum](source_stress/DESIGN.md)

| Question | Evidence and instructions |
|---|---|
| Does electricity beat alternative persistence forecasts at a matched horizon? | [Rolling origins](rolling/) |
| Are the alternate electricity statistics comparable? Do archived venue prices repeat? | [Source audit](lineage/) |
| Does changing price books, features, assets or calendar reverse the crypto ranking? | [Return and price comparisons](source_stress/) |
| Can historical ordering depend on a few adjacent periods? | [All 16 date resampling results](blocks.csv) |
| How will the January cohort be scored? | [Ledger verifier and scorer](january_score/) |

## Date dependence

[blocks.py](blocks.py) is a post hoc resampling diagnostic. It resamples consecutive groups of one to four observation dates, with wraparound at the end, keeping every market or country at each sampled date together. Draw until there are 24 crypto origins or 13 electricity origins and trim excess dates. Compute the difference over all retained pairs. Repeat 10,000 times per block width. The table includes the 250th and 9,750th sorted differences. The same seed and date sequence apply to each control within each domain and width.

With two-date groups, the central 95% of resampled crypto errors relative to the unchanged close ranges from −0.55 to +1.22 percentage points. Negative favors the crypto candidate. The electricity hit rate relative to the annual sign ranges from 0.00 to +5.60 points and relative to the two-year trend from −2.96 to +0.76 points. Positive favors electricity. Three- and four-date groups preserve the electricity edge over the annual sign across the central range, while every width spans zero against two-year momentum. Small samples, selection, calendar overlap, changing participation, common sources and historical revisions remain. The ranges describe sensitivity to the observed dates. They are neither prospective confidence bounds nor adjusted significance tests.
