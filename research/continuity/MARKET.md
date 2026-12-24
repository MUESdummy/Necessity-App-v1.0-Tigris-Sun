# Replaying the frozen market study

The 12 December 2026 study retained all 75 decisions. It recorded 35 markets with usable data, 35 below the turnover rule and five with insufficient data. **Zero passed the historical copper screen.** The forward register preserves 35 unvalidated research entries. It makes no recommendation and releases no new forecast.

Run from the repository root with Python 3.12 and its standard library. The first command emits JSON to standard output. The third runs the original study verifier as a separate comparison.

```sh
python3 -B research/continuity/market.py
python3 -B -m unittest -v research.continuity.test_market
python3 -B scripts/ent-v2/audit.py examples/research/ent-v2-2026-12-12
```

`market.audit(root)` returns three objects under distinct keys.

| Key | Content | Use |
| --- | --- | --- |
| `markets` | One row per measured symbol, original venue, input IDs, mixed signal families, threshold diagnostics, hits, score bounds and controls | Compare the same endpoints within a market. A missing confidence score means too few rolling starts. |
| `summary` | Excluded identities and reasons, file digests, dates, sensitivity results and aggregate errors | Reconcile both published reports and inspect how much evidence shares a start date. |
| `future` | Source file, freeze commit, symbol, venue, unit, currency, horizon, cutoff, input and panel hashes | Locate the original frozen estimates. The outcome field stays null in this snapshot. A separate register must carry any verified outcomes. |

The [study design](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/ca6cb52a618589ea101ff929a4d1baa19c93d067/docs/ENT_V2_PROTOCOL.md) preceded candidate scoring. The original baseline already existed. The [published freeze](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/c2ca7871d24a3051fade8e9215e7e106f1675b4e/examples/research/ent-v2-2026-12-12/forecasts.json) has SHA-256 `e2faf95127fc03bc5296013b7c7e25bebf225c57f4c366b99cc3b1137e2accfb`. Preserve exact bytes and line endings. The as-of date marks the market cutoff. The original publication commit provides the freeze record.

## What the evidence can resolve

The audit joins [696 dated cases](../../examples/research/ent-v2-2026-12-12/cases.csv) to the [source inventory](../../examples/research/ent-v2-2026-12-12/sources.json), [market decisions](../../public/validation/threshold-comparisons-2026-12-12.json), forecast freeze and [study totals](../../examples/research/ent-v2-2026-12-12/summary.json). Windows are disjoint inside each symbol and share 54 start dates. Prices, observation lags, original venues, calendar cutoffs, summary values and fingerprints are checked against those files. Rolling evidence in this edition consists of published counts. Substituting the 2 December rolling rows or another issuance capture would mix distinct samples.

Counts and fingerprints cannot reconstruct missing raw panels. The modeled release delays cannot prove the historical data vintage. This replay recalculates the arithmetic from the stored cases and checks logical consistency of the archived event indicators. Recomputing daily scores, the fitted boundary and each subsequent path from raw inputs requires the original captures listed in the [panel replay instructions](../../docs/ENT_V2_AUDIT_2026_12_12.md). Report `verifiedPanels: false` whenever running the original verifier without those panels. New captures belong to a new edition, even if the provider URLs are identical.

## Threshold dynamics and tested outcomes

The [financial proxy](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/528e4bfa5cf33ff31facb52338a1b3f4bcf89269/lib/core/forecast-evidence.ts#L131-L141) averages signals inside families first. For family scores $z_g$, spot stress $s$, positive part $x_+$, and population standard deviation across families,

$$
 S=0.2+\operatorname{mean}_g[(z_g)_+]/3,\quad
 D=0.2+\operatorname{mean}_g[(-z_g)_+]/3+(\operatorname{sd}_g z_g+s_+)/12,
 \quad \tau=S/(D+0.05).
$$

The [v6 boundary](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/528e4bfa5cf33ff31facb52338a1b3f4bcf89269/lib/core/ent-forecast.ts#L56-L76) uses the greater of one plus machine epsilon and the 95th percentile of 64 simulated maxima. Each family contributes a contiguous 15-observation block from eligible training history. Within the origin’s fixed boundary $c>1$, relative position is $\kappa=\tau/c$. The [signed memory](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/528e4bfa5cf33ff31facb52338a1b3f4bcf89269/lib/core/ent-forecast.ts#L123-L126) obeys $K_t=2^{-1/7}K_{t-1}+(1-2^{-1/7})\tanh(\tau_t-c)$. A positive memory can survive a fall below the cutoff.

The [event definitions](../../scripts/ent-v2/transition.mjs) separate four questions.

1. Is $\tau_t\ge c$ at the forecast origin? Two of 696 origins met this condition.
2. Does any of the next 15 observations attain $c$? The archive records 13 attainments.
3. Does any adjacent pair satisfy $\tau_{j-1}<c\le\tau_j$ in that horizon? Thirteen windows recorded upward crossing. Starting above and staying above would produce attainment without a new crossing.
4. How long did the sampled trajectory stay on its current side of this fixed boundary? This is residence in observations. Continuous residence between observations cannot be inferred.

The [upstream ENT review](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/blob/23027b3b9e70299bd2e6d89dde7e76710660e8bb/docs/integrity-2026-12-16/axioms.md#L22-L108) distinguishes K84 prior necessity, instantaneous sufficiency and variation across domains. Section 4.6 repeats the comparator. The market experiment leaves that ambiguity unresolved. The [core definitions](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/blob/23027b3b9e70299bd2e6d89dde7e76710660e8bb/README.md#L131-L169) require explicit calibration and outcome evidence. The [financial interpretation](../../public/ent-bundle/market-application-v2.json) retains the original model provenance. An entropy contrast, a physical threshold or a quantum simulation cannot supply a missing market observation. A proposed causal cascade needs a separately defined outcome, exposure history, identification assumptions, timing evidence and a prespecified failure condition. These data establish no causal percentage.

## Three distinct uses of percentages

* **Historical screen.** Given forecast $f$, interval $[l,u]$ and actual close $y>0$, require both $l\le y\le u$ and $100|f-y|\le12f$ on the same row. The [exact price comparator](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/528e4bfa5cf33ff31facb52338a1b3f4bcf89269/lib/core/forecast-outcome.ts#L79-L89) uses the estimate as tolerance denominator. The [strict rule](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/528e4bfa5cf33ff31facb52338a1b3f4bcf89269/lib/core/copper-confidence.ts#L1-L26) requires at least 200 resolved rolling starts and strictly more than 70% joint hits. The one-sided 95% Wilson lower bound on disjoint joint hits must also exceed 70% before rounding.
* **Price error and settlement.** Mean absolute percentage error averages $100|f-y|/y$. The [current regular settlement policy](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/528e4bfa5cf33ff31facb52338a1b3f4bcf89269/lib/core/demo-policy.ts#L19-L40) applies an inclusive 70% threshold to realized price closeness using the actual close. The archive changes no contract, balance or receipt.
* **Proxy event.** The analog fraction estimates subsequent attainment of the fitted boundary. Its Brier loss is the mean of $(p-a)^2$ against the recorded binary event $a$. Resampling trajectories supplies no new measured starts. Never infer the probability of a future price hit from the confidence bound, event fraction or relative position.

For $x$ joint hits in $n$ disjoint windows and $z=1.6448536269514722$, the lower limit solves $x-nL=z\sqrt{nL(1-L)}$. The code uses the smaller root in rationalized form and returns zero for zero hits. Remaining dependence and revisions can invalidate nominal coverage. The archive has 390 joint hits in 696 disjoint windows. There are 4,757 in 7,922 overlapping rolling starts. Never add the samples or screen on their pooled fractions. AAPL led the available lower bounds at 64.706261% despite 12/14 disjoint and 178/209 rolling successes. Five markets lacked 200 starts.

## Adverse evidence and restart

Each market contributes equally after averaging its own cases. The ENT price error was 10.2225%, compared with 10.2275% for the regression without ENT terms and 9.4459% for unchanged price. The conditional event Brier loss of 0.017061 beat the historical frequency’s 0.019006 and lost to predicting zero at 0.016076. Only five start dates had attainments. The 30 July and 14 August 2026 cohorts accounted for ten of the 13. A post hoc concentration check removed one complete start date at a time across markets. The conditional loss minus the zero baseline stayed positive across all 54 deletions (0.000676–0.002667). These overlapping recalculations are sensitivity diagnostics. They supply no additional independent observations.

To resume, preserve the original register and supply a **separate** outcome file to the [offline scorer](../../scripts/ent-v2/score-forward.mjs). Its pending list returns the original request URLs as cutoffs arrive. Use the same symbol, currency, venue and target, exact unmodified response bytes, digest, retrieval time and unique completed close. A missing or ambiguous observation remains unresolved. The listed cutoffs refer to the UTC midnight following the local session date. The crypto horizon uses calendar days. This edition’s US holiday set covers only its observed and frozen windows. Revalidate calendars before adding another edition.

Keep every attempt and failure, append a separately hashed outcome batch and compare all frozen controls on identical targets. Repeated untouched time blocks, calibration against independent outcomes, point and interval comparisons, false-alarm review and replication are prerequisites to reconsidering a forecasting claim. A historically passing screen alone cannot establish emergence or guarantee any future pass rate.
