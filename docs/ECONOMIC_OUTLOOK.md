# Annual cost-of-living outlook

The target is the change in a country’s **annual average headline consumer price index** in the next full calendar year, relative to the preceding year. A basket costing 100 in the comparison year illustrates the change. The calculation covers 121 economies in the November 2026 edition.

## Saudi Arabia in the November 2026 edition

The central estimate for 2027 is **1.39%**. Its unrounded interval spans **−1.0802% to +3.8661%**. A 100-riyal basket in 2026 therefore has a central estimate of 101.39 riyals in 2027. The app rounds the displayed endpoints outward to 98.9 and 103.9 riyals. Both a fall and a rise in prices fit this range.

Domestic annual inflation was 2.04% in 2025. Saudi headline CPI was 1.7% higher in October 2026 than in October 2025, with housing, water, electricity, gas and other fuels up 3.5%. The latter figures provide dated household context. Their monthly year-over-year definition differs from the annual average target. This snapshot enters the context display from its verification time to mid-December. [DataSaudi, General Authority for Statistics data](https://datasaudi.sa/en)

The selected rule used similar years in Saudi price history. It had the lowest mean absolute error in the twelve most recent resolved comparisons, 1.10 percentage points. That comparison chooses a rule. A separate walk-forward score measures how the selection rule itself performed when it chose a method using only earlier outcomes. Across eleven spaced targets from 2005 to 2025, nine fell in range. The adaptive rule and repeating the previous inflation rate each missed by 1.782 points on average. On these eleven historical issue dates the selection rule issued the carry-forward point. It selected domestic analogues for the current issue.

Eleven earlier spaced targets, every other year from 2005 to 2025, had the same complete set of inputs as the November 2026 issue. These are paired comparisons on those eleven outcomes.

| Method | Mean absolute error, percentage points | November 2026 estimate for 2027 |
|---|---:|---:|
| Repeat prior inflation | 1.78 | 2.04% |
| Domestic inflation analogues | 1.87 | 1.39% |
| Core economic signals on the matched pool | 2.05 | 0.64% |
| All measured signals on that pool | 1.85 | 1.28% |
| All signals plus ENT calibration and memory on that pool | 1.88 | 1.28% |

The wider set reduced the error relative to the core signals in this comparison. Adding ENT terms raised the error relative to the same measured signals. Neither the small sample nor the common release vintage establishes a durable advantage.

## What entered the calculation

| Measurement | Provider and unit | Use and limitation |
|---|---|---|
| Domestic and worldwide consumer inflation | WDI, percentage change in annual average CPI | Local inflation momentum and world inflation momentum. Country CPI and the world aggregate can share observations. [WDI consumer prices](https://data.worldbank.org/indicator/FP.CPI.TOTL.ZG) |
| Domestic real GDP growth | WDI, percentage change | A demand-pressure proxy. Faster output can also reflect increased supply. [WDI real GDP growth](https://data.worldbank.org/indicator/NY.GDP.MKTP.KD.ZG) |
| Official FX | WDI, local units per US dollar | Annual depreciation can raise import costs. The Saudi riyal’s bilateral dollar peg leaves little variation in this series. [WDI official exchange rate](https://data.worldbank.org/indicator/PA.NUS.FCRF) |
| Dollar funding conditions | Federal Reserve Board H.15 via FRED, percent | Changes in the effective federal funds rate. Higher rates are assigned a dampening sign. The US rate is a proxy for external funding conditions. [FEDFUNDS](https://fred.stlouisfed.org/series/FEDFUNDS) |
| International energy and grain costs | World Bank Pink Sheet, Brent in USD/barrel and US hard red winter wheat in USD/tonne | World benchmarks provide a possible import-cost channel. Retail taxes, subsidies, contracts, sector weights and the wheat series’ 2020 grade change complicate the interpretation. [World Bank Commodity Markets](https://www.worldbank.org/en/research/commodity-markets) |
| Geopolitical newspaper coverage | Caldara and Iacoviello, country-specific share of articles or worldwide index points | Country-specific series where the release covers the economy, worldwide otherwise. Used for similarity only. News coverage has no assumed sign for domestic inflation. Newspaper selection, language, coverage changes and retrospective textual reconstruction affect measurement. [GPR methodology](https://www.matteoiacoviello.com/gpr.htm) |
| Saudi headline and housing CPI for October 2026 | GASTAT via DataSaudi, year-over-year percentages | Context alongside the annual forecast. One monthly observation has no matched-vintage annual replay here. [DataSaudi](https://datasaudi.sa/en) |

The WDI CPI and exchange series share IMF reporting. National accounts combine national statistics, OECD files and World Bank estimates. WDI and the Pink Sheet share a distributor. Commodity prices, currency and news can respond to the same event. Source count overstates independent evidence. Separate Saudi pass-through research also finds that caps, subsidies and local spending weights can weaken the transmission of global prices to Saudi CPI. [Saudi Arabia Article IV, Annex II](https://www.imf.org/-/media/files/publications/cr/2022/english/1sauea2022001.pdf)

Each run fetches the selected WDI series concurrently. A dated WDI fallback expires 90 days after download. Flagged observations are omitted. External series reuse a checked release when it contains the eligible completed month. Otherwise the server requests the publisher’s data with a bounded deadline. An external series must have a qualifying publication, a usable month no more than two months behind issuance and sufficient comparable history. Receipts carry provider, unit, URL, fingerprint, check date and observed month. WDI bulk fingerprints identify the archived bulk response. The Pink Sheet workbook contains 802 monthly rows. A compact 502-month two-column extract precedes the existing last 300 rows, with both pieces bound to the same original workbook SHA-256. Independently documented Brent spot history starts in May 1987, so earlier values in the workbook’s oil column are excluded. The permitted wheat observations start in 1960. [US Energy Information Administration Brent series](https://www.eia.gov/dnav/pet/hist/RBRTEm.htm) The GPR binary and FRED CSV archive hashes are checked against their bytes during loading.

## Date alignment and replay

For an issue year Y, the target is Y+1. The most recent published local CPI observation sets the reference year and must align with GDP and world CPI. When the reference year is 2025 and the issue is November 2026, the target is 2027, two years from the last full annual CPI. January-to-October 2026 rate, Brent, wheat and news means are available to the wider candidates. Each historical issue uses January through the same cutoff month in its corresponding issue year. Entire windows with a missing constituent month are dropped. Before the 15th of a month, an extra month is allowed for publication.

At each historical origin the model compares the target only to cases whose future inflation was already observable by the reference year. Five preceding observations determine each feature’s median and median absolute deviation. Scores use 1.4826 times the median absolute deviation, with floors of 0.5 points for rate indicators, 1% for currency and 5% for commodity and news changes. Scores are clipped at ±3. The news change uses a 0.01 offset to handle zero coverage. WDI outcomes and historical source panels are later revisions. Original vintages and exact publication lags at every historical issue are unavailable. The walk-forward check avoids future target values and future calendar months, while revisions and retrospective series construction remain possible sources of look-ahead.

Optional channels join in fixed order, currency, the US rate, Brent, wheat and geopolitical coverage. Every addition needs a current observation and at least eight common matured analogues. All measured-signal comparisons share their eligible analogue pool. The domestic-only comparator can use the larger history of annual domestic prices once required WDI coverage exists. The model takes the median change in inflation among the five closest earlier years. Direction, normalization, weights, count of neighbours and memory half-life are application choices.

Eligible issued rules are repeat-last, domestic-only, all measured signals, and those same signals plus ENT. Up to twelve recent resolved mean absolute errors select the rule, with the simpler rule favored for a tie. At least six resolved calls are required to move away from repeat-last. The core signal row is an experimental control on the identical candidate pool. It isolates the addition of the external channels. The subsequent ENT row isolates the addition of threshold and memory terms to the full signals. Historical intervals use up to fifteen previously resolved selection-rule errors and the rank ceil(0.8 × (n + 1)). At least eight errors are needed to issue a range. Reported target years are spaced by a forecast horizon. Serial dependence, data revisions and small samples limit interpretation.

## ENT source audit and economic mapping

The 29 November 2026 review checked the upstream README, seven-constraint document, documentary errata, and the exact Practical Applicability PDF from GitHub commit `e6d7128b1e8c47c95eeff7fe2a193973ae41b3c7`. The PDF’s Git blob is `1a7b198dce5b64d3a1af8bc4ccd31c9521422d5d`. The downloaded PDF’s SHA-256 is `b11e2d0fd80582e93a69255d9c6cae61b6c40d3bb0a24dffcd53a2b654e1659c`. The broader companion inventory is documented separately. [Practical Applicability, definitions 1–3 and section 5](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/blob/e6d7128b1e8c47c95eeff7fe2a193973ae41b3c7/ENT%20Practical%20Application.%20.pdf) · [Documentary errata](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/blob/e6d7128b1e8c47c95eeff7fe2a193973ae41b3c7/docs/ENT_Documentary_Errata_2026-10-02.md) · [Bundle inventory](ENT_BUNDLE.md)

The paper defines a positive-denominator ratio, a calibrated cutoff above one, and recursive pressure driven by the difference between the ratio and the cutoff. It gives domain-specific examples in neuroscience, AI and engineering. Consumer-price calibration is a separate empirical question. The seven-constraint construction and the symbolic energy/entropy formulations concern distinct mathematical objects. The CPI estimator measures a limited projection using observed inflation-related proxies.

For the directional standardized signals z, the economic numerator is 0.2 + mean(max(z,0))/3. The disruption term is 0.2 + mean(max(−z,0))/3 + 0.25 × sd(z)/3 + 0.25 × |domestic momentum|/3. The ratio divides the numerator by disruption + 0.05. Positive values favor an upward-pressure interpretation. A headline count only affects historical similarity. For Saudi Arabia, the resulting ratio was 1.164, below its cutoff of 1.187, and the persistence score was −0.376. These are unitless diagnostics, not inflation percentages.

The local cutoff uses the 95th percentile of the maxima of 64 deterministic resamples of the country’s matured history, floored just above one. Each directional family draws its own two-adjacent-year block independently, retaining within-family ordering and breaking simultaneous alignment. A single-year draw is used if no adjacent pair exists. This calibrates a simulation, and its realized false-positive rate in an economy is unknown. The recursive score retains a fraction 2^(−1/2) of the previous annual state and adds the complementary fraction times tanh(ratio − cutoff). This is the annual step for the paper’s constant-input ODE with a two-year half-life and equal decay and gain coefficients. Gaps reset memory. The ratio, side of the cutoff and memory affect neighbour selection. An inflation direction is inferred from the subsequent CPI changes for the matched histories.

## Comparison across all selectable economies

The November 2026 replay produced the following counts. Lower mean absolute error is better. Each country counts once. Economies share common shocks, targets and data revisions.

| Comparison | Lower error | Equal within 10⁻¹⁰ points | Higher error | Economies |
|---|---:|---:|---:|---:|
| Adaptive issued rule versus repeating the last rate, all spaced tests | 25 | 31 | 65 | 121 |
| All signals versus core economic signals, identical current-input histories | 68 | 1 | 48 | 117 |
| ENT terms versus the same signals without ENT, identical histories | 57 | 19 | 41 | 117 |

Of 117 matched economies, 91 had eleven matched targets, 25 had five to ten, and one had a single target. Four lacked a matched held-out target. A country-level win on a handful of outcomes is weak evidence. The forecasts share world data and overlapping target years. The simple carry-forward rule deserves particular weight given its overall showing. This is a revised-data replay of the current implementation. Prospective forecasts and an untouched evaluation period are needed to establish any improvement in actual use.

The API includes the measured server interval when its clock advances. An edge worker can finish a calculation between clock updates, in which case the receipt leaves its duration unspecified. The histories contain tens of annual observations, the computations are bounded, and checked publications can be reused. A short response time is consistent with running these operations. No extra wait is added.

## Reproduce or update

```sh
node scripts/build-economic-menu.mjs --audit
node scripts/extend-economic-pink-history.mjs /path/to/CMO-Historical-Data-Monthly.xlsx --check
node --test tests/economic-outlook.test.mjs tests/public-consensus.test.mjs
python3 scripts/sync-economic-outlook.py
node scripts/build-economic-menu.mjs
```

The audit command reads the checked-in edition without rewriting it. The synchronization command downloads a fresh WDI release. Refresh the external publication archives through the respective commodity, geopolitical and monetary data workflows before building a new menu. Runtime reports can use later verified releases and can differ from the menu’s dated sample.

## Public forecast comparison

The saved comparison includes the published survey mean, vintage, structural estimate and issued estimate for the same annual-average headline CPI target. Canadian Department of Finance releases cover Canada and the United States. Dated comparisons also cover Switzerland (KOF), Spain (Funcas), and South Africa (BER). Each receipt links to its edition. Other economies can have no verified matching panel average. A monthly outturn, year-end rate, official policy target or single institutional projection cannot supply a comparable survey mean. [Canadian survey](https://www.canada.ca/en/department-finance/services/publications/private-sector-survey.html)
