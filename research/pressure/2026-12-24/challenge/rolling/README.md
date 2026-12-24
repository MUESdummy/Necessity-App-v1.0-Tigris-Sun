# Electricity | Rolling two-year challenge

**Retrospective, after the [E27 registration](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/commit/4c1715a6a6ac2a353e0c8677897e55752ec46a40).** The proxy beat repeating the latest annual direction. Simple two-year momentum beat the proxy. This exercise leaves the original primary benchmark, controls, abstentions and future outcomes unchanged. No historical score counts toward the 2027 pilot.

| Method on the same dates | Strict hits / 272 | Accuracy | Hits in 37 proxy vs last-sign disagreements |
|---|---:|---:|---:|
| Two-year momentum | 168 | 61.76% | 24 |
| E27 proxy | 165 | 60.66% | 22 |
| Three-year momentum | 165 | 60.66% | 22 |
| Last annual sign | 157 | 57.72% | 14 |
| Reversed last sign | 112 | 41.18% | 21 |
| Training majority | 100 | 36.76% | 14 |
| No change | 0 | 0.00% | 0 |

A strict hit requires the predicted and observed signs to multiply to a positive value. A no-change prediction cannot score under this rule. The [control table](results/controls.csv) also reports exact sign matches, where the no-change rule correctly identifies two ties. The proxy and the primary benchmark differ in 37 resolved rows. Only the proxy succeeds on 22, only the benchmark on 14 and both miss one. Against the two-year control there are only two proxy-only hits and five control-only hits. The proxy and three-year direction coincide by construction whenever the proxy issues.

## Coverage and adverse checks

All 44 countries and seven indicators were evaluated at each of 24 origin years from 2000 to 2023, inclusive. Among 7,392 candidates, 284 issued. Of these, 272 resolve on 40 countries and 13 origins from 2011 to 2023. The 12 missing endpoints all come from 2023 and remain in the [full ledger](results/cases.csv). The proxy, the annual sign and two-year momentum agree on each unresolved call, so filling those endpoints could change individual hit rates but cannot change the differences in strict hit counts between those three methods.

- The proxy gained 2.94 percentage points against the latest annual sign. Giving each of 40 scored countries equal weight reduces that advantage to 0.54 points. The two-year control led the proxy by 1.10 points with equal cell weights.
- The same ordering persisted after each single exclusion across 44 countries, seven measures and 24 origins. Four countries and 11 origin years have zero resolved calls. Removing these is a no-op. The exclusions reuse evidence.
- Removing coal and gas together leaves 90 proxy hits against 86 last-sign hits over 156 calls. Removing all six IEA-linked measures leaves only six access outcomes, with three proxy and two last-sign hits. This sample cannot establish independence from IEA data.
- Keeping every second origin yields a positive proxy advantage over the annual sign in both offsets. Keeping every third yields +6.74, −2.35 and +4.08 percentage points for offsets 0, 1 and 2 relative to 2000. In offset 1, the proxy wins 53 of 85 versus 55 of 85 for the annual sign. Three-year spacing separates target intervals, while training observations and common events remain shared.
- Three-year direction scored 165/272 (60.66%) when the gate issued versus 1,361/2,456 (55.42%) on other eligible rows. The 5.25-point difference uses unrounded rates. The other group requires eight training ratios and nonzero three-year direction, including ceiling abstentions. Its case mix differs across time, countries and indicators. Selection gaps are negative for access, losses, gas and consumption, positive for coal, hydro and nuclear. This comparison cannot identify a causal effect of the threshold.

[Full subgroup and exclusion tables](results/panels.csv) • [Summary, abstention counts and ranges](results/summary.json)

## Reproduction and limits

Run from this directory inside the complete repository using CPython 3.12 and its standard library.

```sh
python3 -B replay.py
```

Use `--inputs /path/to/2026-12-24` to specify the frozen input directory. The script imports the [registered functions](../../prospective/electricity/) after checking their digests. It verifies the pinned data and forecast ledger, then recreates the four files in memory and demands exact byte agreement. Use `--export /path/to/new-directory` only for a fresh comparison copy.

At each historical origin t, pass only observations through t to the unchanged state function. It calibrates on the first half of each expanding history. The controls take the same history, with all years shifted equally to place t at the registered function's 2025 endpoint, preserving date gaps. The code separately confirms each momentum direction against the original years. Outcomes compare the original decimal values at t+2 and t. An absent reference forces abstention. Neither later years nor missing outcomes enter the fit. The script verifies agreement between issued signs and three-year direction, matched denominators and paired differences.

All historical values come from a single December 2026 archive that may contain revisions, retrospective imputation or delayed publications. The input cutoff limits observation years only. Historical release availability cannot be established from that vintage. Consecutive two-year outcomes share changes. Repeated countries, production denominators, producer families, time shocks and data previously used for discovery constrain inference. The omission and spacing checks are exploratory diagnostics. Neither a calibrated probability nor causal attribution follows.
