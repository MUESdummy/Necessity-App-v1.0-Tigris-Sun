# ENT source audit and reproduction

The upstream GitHub project describes itself as the **Full Dissemination Bundle**. Necessity records the source versions it consulted. The financial model estimates future prices from dated observations acquired separately for each instrument. A paper, simulation script, or threshold for another domain cannot stand in for a missing observation.

## Source scope reverified on 2 December 2026

| Material | Pinned source | Coverage |
|---|---|---|
| Main repository | [e6d7128b](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/tree/e6d7128b1e8c47c95eeff7fe2a193973ae41b3c7) | 60 tracked files, including papers, seven constraints, ontology, simulations, errata, and repository infrastructure |
| Companion wiki | [Home at 81ddce55](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/wiki/Home/81ddce55a13f58d37f873e93f5fd398a94df2ed3) | 23 tracked pages, including formal axioms, metric definitions, data index and testing protocols |
| Published GitHub release | [v0.9.1-rc1](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/releases/tag/v0.9.1-rc1) | Both attached PDFs independently downloaded and compared with the SHA-256 digests GitHub published |
| Archived K84 manuscript | [Zenodo record 17517075](https://doi.org/10.5281/zenodo.17517075) | One 1,827,160-byte PDF, byte-identical to the main repository manuscript. SHA-256 is `81a1b752601077e8e1c978e8549e32300c877cf67524a7d496ba09b04447cd88`. It is counted once. |

The item-level [manifest](../public/ent-bundle/manifest.json) records the path, size, SHA-256 and source URL for each of the 85 entries. Git entries also carry a blob ID and mode. Repository and wiki versions each have a commit and root tree ID. The same inventory is available [in the live app](https://enecessity.io/ent-bundle/manifest.json). Its digest identifies the source set on new forecast receipts. Older receipts retain their original provenance.

Main and wiki refer to the pinned default-branch trees. Historical branches, other research repositories and the contents of every linked external website have separate version histories. The two release PDFs are pinned by digest as release attachment bytes can change independently of a branch. Git object identities and content hashes establish correspondence to those artifacts. They do not establish authorship, correctness, or empirical predictive performance.

The December 2 verification checked both currently published Git heads, fetched the pinned trees and release assets, and verified every file in the manifest. Each new financial receipt identifies the [application mapping](../public/ent-bundle/market-application-v1.json) by path and SHA-256. It lists A1–A3 and all seven named constraints, their original sources, measured proxies and unmeasured quantities. A new receipt must reconcile the documented ratio, fitted boundary, relative resilience and bounded memory with its computed market state before issuance.

## What the app takes from the research

| Source | Source-specific meaning | Financial application and boundary |
|---|---|---|
| Practical Application, definitions 1–3 and section 5 | τ compares an order-maintaining proxy with a disruptive proxy plus a small positive denominator offset. Definition 2 requires τc > 1. Section 5 sets τc to the (1 − α) quantile of maxima from a specified null or baseline at false-alarm rate α. Recursive pressure has a decay term and a threshold-dependent drive. | The app predeclares financial support/stress proxies and retains a memory state. At each forecast origin, the current market model uses the greater of 1 + machine epsilon and the 95th percentile of 64 simulated maxima. Each maximum spans the forecast horizon (15 observations in v6, 12 in v5), drawn in contiguous blocks separately for spot and each indicator family. This calibrates the boundary to the simulated null. Its real-world false-alarm rate is unmeasured. The 75th-percentile boundary belongs to historical v4 receipts. |
| Wiki Formal Axioms A2 and Core Metrics | The symbolic domain uses a change in syntactic entropy divided by syntactic energy. | The numerator and denominator have different definitions from the Practical Application ratio. Substituting one equation into the other's calibration would change what the threshold measures. |
| Seven Constraints and dimensionality audit | The authors distinguish recursion, coherence efficiency, persistence, contradiction, modal tightness, resilience, and syntactic energy. | The current price estimator exposes a limited proxy mapping. Full seven-constraint necessity, physical energy, and logical contradiction are unmeasured for these price targets. |
| Ethical Structurism paper | The proposal concerns falsifiable symbolic accountability and persistence in AI systems. | Its coherence and resilience hypotheses inform questions about model behavior. Ethical or safety certification would require its own tests and evidence. |
| [SERI v0.1 companion linked by the pinned wiki](https://github.com/MUESdummy/SERI-ENT-Structural-Ethics/blob/94026dac23143f902b0b96bbf755ff81fac59de8/SERI%E2%80%94%20AI%20Ethics%20Framework%20(ENT).pdf) | The Structural Ethics Readiness Index defines five measures of AI behavior under stress. The paper labels its initial results synthetic. | Market receipts record SERI as unmeasured. Running this separate AI evaluation requires observations of the system under test. |
| Documentary errata D1–D9 | Missing equations and distinctions between synthetic demonstrations, archived values, and observations qualify the manuscript's claims. | Simulated values, assumed thresholds and demonstration outputs do not enter price training or score calculation. Prospective outcomes and the financial benchmarks remain the evidence for performance. |

The app serves byte-identical copies of the [seven constraints](../public/ent-bundle/seven-constraints.txt), [calibration overview](../public/ent-bundle/core-metrics.txt), and [documentary errata](../public/ent-bundle/documentary-errata.md) with the [upstream MIT notice](../public/ent-bundle/LICENSE.txt). Original references within these files follow the upstream repository layout. The manifest links to each original file. Zenodo identifies its archived manuscript as CC BY 4.0. The wiki has no separate license notice in its pinned tree. Original sources remain available at their published locations.

## From source material to a forecast

The price model refits with matured outcomes at each historical cutoff. It builds each price range from the preceding 20 completed test errors and evaluates 12 to 36 later nonoverlapping windows against two benchmarks. Other forecast targets use their own observed quantities and domain-specific comparisons. For example, shipping uses reported crossings and economic outlook uses changes in consumer prices. A threshold fitted to price history supplies no accuracy estimate for those targets. The source audit records what the app consulted. Dated observations and subsequent outcomes determine what each forecast can support.

[Current market model and historical checks](ENT_MARKET_MODEL.md) · [Necessity application repository](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun) · [ENT dissemination repository](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT)

## Retrieve all 85 artifacts

From the extracted application source on Linux or macOS with Python 3, Git, and network access, choose a new destination on a filesystem that supports upstream filenames. The command fetches the two exact Git commits into temporary bare repositories, verifies every blob and release asset, and writes ordinary non-executable files in the new directory. Upstream scripts and workflows stay inert. Both commands should report 60 main files, 23 wiki files, and two release PDFs.

```sh
python3 scripts/sync-ent-bundle.py --output ./ent-references
python3 scripts/sync-ent-bundle.py --check ./ent-references
```

The second command uses only local files. The first command fails if a revision, file, digest or remote download disagrees. It also refuses an existing output directory. A later upstream revision requires a new inventory and an explicit review of formulas, proxy definitions, and claims before new forecasts reference it.
