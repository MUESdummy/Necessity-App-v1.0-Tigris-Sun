> Archived September 2026 design. The following text records the behavior and proposals for that revision. The current beta is documented in [Market model](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/main/docs/ENT_MARKET_MODEL.md) and [Demo operations](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/main/docs/DEMO_OPERATIONS.md).

# Necessity — public-use requirements and phase-one implementation

Revision: 2026-09-29. App-specific work; the ENT theory repository is unchanged.

## Product contract

Preserve the existing blue eN identity, question-first screen, five tabs, copper/silver/gold symbols, trial signup and Mecca timestamps. A guest can examine live research before signing up. Signed-in users can save questions, research receipts, preferences and exports. Phase 2 accelerates a **separately labelled synthetic trial clock only after the user finishes phase-one testing**. It has not been activated.

Financial forecasts remain the primary target. Scientific and world-event fields stay available for research; neither financial accuracy formulas nor token settlement automatically applies to those outcomes. Ambiguous assets, private valuations with no observable maturity price, conflicting horizons, stale data and missing evidence withhold the forecast. The current text intake uses explicit patterns, not full semantic understanding.

Copper: 12 days, full original-credit return strictly below 50% realized price closeness. Silver: 28 days / below 75%. Gold: 84 days / below 88%. Equality returns the token to the reserve. These are distinct from the goal of >95% empirical forecast-band coverage. No purchases, Ethereum tokens, escrow or real financial settlement operate in this demo. Trial credit remains isolated from production supply.

## ENT and Structurism

Structurism is the app's governing methodological commitment; treating it as a scientific law established in every domain would exceed the reviewed evidence. K84 itself presents its axioms as falsifiable hypotheses. Every release must survive explicit counterevidence; agreement with the foundation is not sufficient evidence of truth.

The four axioms become operational questions: what structure must persist; how its coherence is measured; whether recursive contradiction predicts reorganisation; and whether a separately calibrated domain threshold predicts a measurable transition. This mapping is an application proposal, not a modification of the papers. Retain alternative hypotheses and permit a documented foundational mismatch to block or revise a model version.

Pinned theory code: 0dee4f916dd5f8f594907a816a1fc0a0b847736a. K84 archive: https://zenodo.org/records/17517075 . Practical ratio: https://philarchive.org/rec/PAOQVJ . Maintain a corpus register with version, source hash, equations, units, stated scope, empirical evidence, missing artifacts and implementation coverage for each paper. Full-corpus implementation is not claimed by this release.

Application formalism: tau = S / (D + epsilon), S,D >= 0, epsilon > 0. Define the units and positive measurement mapping in advance; a signed z-score is not automatically a valid proxy. Fit threshold tau_c on training data. Kappa = tau / tau_c is relative to threshold, not probability or independent evidence. Scaling S by a and D by b also requires epsilon scaled by b and threshold by a/b. Finite, positive, consistent numerical inputs are enforced. Uncalibrated financial S,D,tau_c remain null. The repository’s other coherence formulations remain versioned separately.

Four mandatory layers, following each family checkpoint:

1. **Evidence and mathematics:** defined target, units, point-in-time availability, source rights, missingness, uncertainty, independent corroboration, numerically valid ENT proxies.
2. **Cross-domain coherence:** documented causal exposure graph; lags, feedback, confounders, incentives, opposing evidence, duplicate information and scope. Agreement among copied sources is not corroboration.
3. **Falsification and stress:** attempt to refute; compare simple baseline, conventional features, ENT additions, shuffled/ablated ENT; perturb sources, thresholds and model assumptions. Document game-theory players, information, feasible actions, payoffs and alternative equilibria. Do not invent payoff estimates.
4. **Calibration and release:** purged rolling out-of-time evaluation, horizon overlap embargo, asset/regime strata, dependence-aware uncertainty, proper scores, leakage review, selective coverage and abstention rate. Only a signed, versioned approved calibration artifact can authorize release.

Four repeated LLM calls do not establish independence. Model-generated reasoning is an auditable draft of evidence-linked claims, never an authority to change gates, execute tools or move tokens. News and documents are untrusted input. Political assessments concern verifiable events and causal exposures, not partisan recommendations. Bias checks retain uncertainty and provenance rather than claim perfect neutrality.

## Accuracy and resolution contract

Declare target, venue, units, price definition, corporate actions, issue time, horizon, maturity calendar, oracle sources, maximum quote age, allowed resolution window, tie-break, outage deadline, exact score and refund cutoff **before** a user confirms. Proposal for 24/7 crypto: nearest eligible quote within +/-15 minutes of the fixed maturity, with the earlier quote winning a tie. This still needs independent oracle agreement and an outage refund rule. Exchange-traded instruments require exchange calendars; don't silently move maturity to a favorable price.

Performance target: A lies in [0.88 F, 1.12 F] in >95% of eligible unseen cases, for issued estimate F and actual A. A high hit rate obtained by issuing only a few easy forecasts must disclose its abstention rate. Report a dependence-aware lower confidence bound and effective sample size, not a guessed universal minimum. Never clip a wider calibrated interval to +/-12%. Wider uncertainty requires abstention or a separately approved product specification.

For strictly positive prices, realized price closeness = 100 * max(0, 1 - abs(F-A)/F). Metric forecast_relative_price_closeness_v2 uses the forecast as denominator, aligning the gold 88% cutoff with A in [0.88 F, 1.12 F]. Silver allows ±25% and copper ±50%, inclusive. Historical relative_price_closeness_v1 records retain their original actual-price denominator. Never rescore an existing record under changed terms. Scoring uses integer-scaled input decimals and exact fractions, including scores below 50%. Display up to 24 fractional places, mark remaining digits with an ellipsis and include the exact rational percentage in the ledger and export. No score is available before a verified outcome. Scores are not investment returns or success probabilities.

The demo implements 4–8 conditional scenarios with 2,048 paths per scenario. Seven-day blocks of complete historical daily log returns preserve limited short-run dependence. Scenario assumptions are explicit: recent regime, zero drift, higher volatility, downside shock, upside shock, reversed drift, fragile liquidity, calmer market. Common random numbers support sensitivity comparisons, not independent votes. The central 95% simulated range is conditional on those assumptions; it is not an empirically validated prediction interval. Current annual/context feeds do not drive fitted scenario parameters. No ENT-added value or calibration is claimed.

## Data coverage and outside services

| Need | Current implementation | Production requirement |
|---|---|---|
| Crypto quotes and daily history | Coinbase Exchange, shared cache; completed buckets only | Independent second venue, market depth/funding/open interest, outage rules, licensed use review |
| Stocks/ETFs, gold, oil | Existing Twelve Data adapter; needs credential/entitlements | Corporate actions, exchange calendars, benchmark definitions, licensed redistribution |
| News and geopolitical events | GDELT instrument discovery, 15-minute cache | Licensed full text, multilingual claim extraction, source ownership, syndication/near-duplicate clusters, corroboration and conflict register |
| Macro | ECB daily FX; World Bank annual inflation | FRED/ALFRED vintages, central banks, BIS, IMF, local statistical offices, revision and release calendars; APIs/rights reviewed individually |
| Micro and industry | Coverage gap is explicit | Regulatory filings (e.g. SEC/HKEX), company facts, earnings, debt, capacity, inventory, industry data and defensible valuation model |
| Consumers | World Bank annual household-consumption growth | Country and cohort detail, higher-frequency retail/labour/income data, privacy-respecting demand sources |
| Geography | USGS hazard context | Verified asset locations, trade routes, weather, grid and supply-chain exposures. Hazard count alone is not a financial signal |
| Technology | World Bank annual internet adoption | Adoption costs, substitution, patents/product releases, infrastructure, energy and target-specific exposures |
| Reasoning | Not connected | OpenAI Developers API setup or versioned open-weight inference service; structured claims with cited evidence, tool isolation and numerical validators |
| Identity | ChatGPT sign-in for this tester deployment | Confirm supported public Apple/email/phone identity path; provider MFA, recovery and abuse controls |
| Email | Resend adapter; sending domain/account required | Verified domain, consent, outbox, delivery webhooks, retries/idempotency and outcome scheduler |
| Wallet & oracle | No live wallet/network connection | Signature-verified wallet binding, chain ID, contract audit, independent outcome oracle and challenge process |
| Storage/compute | Worker + D1 caches/private snapshots | Object storage for permitted raw snapshots, queues, separate workers, cost budgets, metrics, backups and restore testing |

These are runtime services, not interchangeable with the research connectors available inside ChatGPT. Connecting a ChatGPT plugin alone does not provision the hosted app’s credentials, licensing or background compute. Suggested plugins: OpenAI Developers and Resend. No paid subscription, private key, wallet transaction or API spending was initiated.

## Scheduling and compute design

A 30-second heartbeat checks for changed inputs; it does not make annual releases real-time. Share source snapshots and jobs by asset/region rather than duplicating every feed per user. Daily history refreshes hourly, ECB hourly, annual indicators daily, discovery every 15 minutes, quote cache every 30 seconds. Source observation time remains separate from retrieval time. In this demo polling pauses when the tab is hidden and stops after closure; unattended monitoring is not active.

Production flow: collectors -> durable event queue -> point-in-time object store -> independently bounded family workers -> dependency graph -> scenario/falsification workers -> calibration gate -> immutable forecast receipt -> monitoring/oracle -> settlement and notification outbox. Failed family work retries with backoff; deadlines do not manufacture a result. Workers can fan out simultaneously within explicit per-job CPU, memory, token, data and cost limits. New inputs invalidate only dependent work. Idempotency, leases and dead-letter queues prevent duplicate work; source and model versions support replay.

Capacity example, **not measured usage or a purchased budget**: 100 shared targets x 6 families x 1 expensive refresh per 15 minutes = 2,400 family jobs/hour. Four critic stages per refreshed target add 1,600 review jobs/hour if all run; event-triggering and cached stable work reduce this. At 8,000 processed tokens/job, 4,000 jobs/hour implies 32 million processed tokens/hour before simulation and storage. Multiply by contracted per-token rates for budget. At 84 days, 8 x 2,048 paths require 1,376,256 return steps per run; this small bootstrap is not the cost of a full structural model. Benchmark production jobs before assigning GPU type or concurrency. No throughput promise is made without a load test.

Off-chain numerical CPU workers should remain first-class even with decentralized GPU hosting. Akash is a candidate for independent container/GPU workers (https://akash.network/docs/learn/core-concepts/gpu-deployments/); compare confidentiality, egress rights, outage recovery, deterministic math and latency against a conventional provider. A marketplace using blockchain to arrange compute does not prove correct inference. Open source does not depend on blockchain. Publish code, mathematical contracts, licensed-data references, seeds, model versions, evaluation results and reproducibility instructions.

## Ledger, tokens and deletion

The demo stores user-owned evidence runs with content hashes and preceding-receipt links. An exported hash detects modification to its snapshot; it does not certify external truth or a timestamp, nor prevent an administrator from rewriting the database. It is explicitly off-chain. No wallet address is fabricated.

The separate future settlement table has no account foreign key, email, name, location or raw question. It is excluded from account deletion. No API can insert a fake settled outcome. Before activation, the trusted settlement service must bind an immutable commitment, verified wallet, Ethereum chain ID, token and amount, issue/maturity/resolution timestamps, exact score fraction, refund/reserve disposition, transaction hash and finality status. A hash of easily guessed private content is not anonymization: avoid private text or use appropriately salted commitments stored privately.

Ethereum records are permanent and public by design; deletion removes private data and the app’s account linkage, not prior on-chain history. Addresses are pseudonymous, not guaranteed anonymous. Do not put API keys, login identifiers, email, location or personal text on-chain. In-app custodial-wallet deletion must not claim to destroy an external self-custody Ethereum wallet. The present trial wallet contains no private key or funds. Define lost-key/recovery/custody rules and confirmation terms before real tokens are enabled.

The economy remains capped inventory by denomination: 44M copper x 21 points; 28M silver x 33; 12M gold x 77; each pile is 924M points, total 2.772B. Capped release from reserves is not unlimited inflation; burning decreases outstanding supply. Unlimited 2,000-silver new-user grants exhaust the proposed silver cap after 14,000 users. Grants and inactivity expiry require a separately approved sustainable allocation policy before production. The single isolated trial is unaffected.

## Release gates before public financial use

- Independently reproduced ENT proxy definitions, data lineage and corpus coverage map.
- Prospectively measured finance calibration and disclosed limitations; adversarial evaluation and model-change governance.
- Licensed sources, public identity/privacy/retention policies, economic/legal product review, audited contract/oracle if tokens are real.
- Tenant isolation, prompt-injection and SSRF controls, secret separation, rate/cost limits, backups, incident handling and successful restore/load tests.
- Actual email and authentication flows verified with connected providers; email/MFA cannot be advertised merely because a toggle exists.
- Independent security and financial-method review. Four internal passes are a documented development process, not external certification.

Phase-one tester flow: open Predict, select a field and 12/28/84 days, try an explicit Bitcoin or Ethereum price question, inspect evidence/gates/scenarios, verify/download the receipt, then sign up for isolated copper and test persistence, settings and exports. Full token locking stays blocked until genuine release eligibility exists. Do not advance the clock in this phase.
