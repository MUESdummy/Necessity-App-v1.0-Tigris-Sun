# Necessity: feasibility, token arithmetic and launch decisions

Research date: 28 September 2026. Status: private software prototype, not a launched financial prediction service or token offering.

## Finding

An auditable financial research service is feasible. A validated market-prediction advantage from ENT has not been established by the material inspected. An attractive interface, a news feed, repeated reasoning passes and an Ethereum contract would not establish that advantage. Model validation is a separate research program and is the critical path.

The requested product contains conflicting trial amounts, a mathematically inconsistent expiry schedule, and an unresolved settlement rule. Those cannot safely become irreversible financial code. This version preserves the agreed arithmetic, implements a separate single-credit trial ledger, and keeps all production issuance, purchasing, locking, transfers and expiry disabled. The single trial credit is a reversible prototype convention, not a silent economic decision.

## What the inspected ENT source supports

The user's current GitHub repository is MUESdummy/Emergent-Necessity-Theory-ENT. Its README was read through GitHub (file SHA d74c85b50a207dcf24fd08da1c60dd8af2c72016; repository tree at inspection 0dee4f916dd5f8f594907a816a1fc0a0b847736a). It links to the November 2025 v4.8 manuscript at DOI 10.5281/zenodo.17517075 and describes domain-calibrated coherence, a resilience ratio, persistence and explicit limits on structural claims. The Zenodo manuscript itself could not be retrieved in this session; no claim here depends on having read its full text.

The README's relationship κR(t) = τ(t)/τc is a structural indicator, not a mapping from news into financial outcome probabilities. A market implementation still needs measurable variables, their units, a financial target, a point-in-time dataset, an estimator, thresholds fitted without future leakage, and independent predictive tests. Thresholds quoted for neural, quantum or symbolic systems cannot simply be transplanted into finance. The project is therefore described as **ENT-informed**, not a full validated implementation of ENT.

One proposed operational approach is to declare: target instrument and venue; currency; forecast horizon; domain graph; observable constraints; alternative causal models; possible actions and incentives of key actors; what would falsify the mechanism; and an uncertainty measure. Fit any finance-specific coherence indicator using the training portion only. Compare models with and without that indicator. Retain it only if its incremental value survives out-of-sample tests and stress periods.

## Prediction duration and information timing

An 84-day forecast does not become more accurate merely because it is longer. At issuance, future information has not arrived. Additional domains can add useful signal, but also noise, collinearity, confounding and overfitting. Forecast intervals commonly widen with horizon [2].

Two different experiments must not be mixed:

1. An 84-day forecast fixed today and evaluated at day 84.
2. A continuously updated forecast for the same day-84 target, which at day 83 has only one day left.

The latter can improve as the target approaches. That does not retrospectively improve the original forecast. Lock the original target, reference price, interval, probability, timestamp, model/evidence versions and settlement rule. Live revisions get new immutable versions and a separate score. The user's refund must never depend on a target or interval that the app later moved.

More tokens can buy longer monitoring or more compute. They cannot honestly be marketed as buying assured accuracy. Do not deliberately give copper users weaker safety or data quality. Use the same minimum evidentiary standard across tiers.

Four reviews should be different checks, not four executions of the same prompt with the same blind spot:

| Review | Required evidence before passing |
|---|---|
| Evidence integrity | Provenance, timestamps, permitted use, duplicate/syndication clustering, freshness, at least two genuinely independent origin/incentive groups for contested factual claims |
| Domain-family and combined-model coherence | Domain-specific sanity checks, units, causal paths, contradictions, feedback delays, overlap/double-counting checks, relevance to the precise financial outcome |
| Adversarial stress | Rival explanations, incentives and response scenarios, missing-variable sensitivity, liquidity and regime shifts, ablations and baseline comparisons |
| Calibration and release | Point-in-time walk-forward results by asset class and horizon, Brier/log loss for events, interval coverage plus interval-width penalties for prices, documented release decision |

Do not call a percentage calibrated just because a model supplied it. FinBen is one primary research example showing that financial tasks and forecasting require dedicated evaluation [3]. A later interval benchmark found considerable miscalibration in the models it tested; that is an empirical warning, not proof about every future model [4].

## Live data: what 30 seconds actually means

Thirty-second checks are reasonable for selected liquid market feeds and the user interface. They do not turn monthly economic statistics, private valuations or infrequent corporate disclosures into new information every 30 seconds.

| Domain | Sensible ingestion design | Main limitation |
|---|---|---|
| Crypto prices | Venue WebSocket ingestion; cache snapshots and serve the app every 30 seconds | Venue-specific prices, downtime, outliers, manipulation; cross-venue reference needed for settlement |
| HK equities / KEYMED-B | Licensed quote feed plus issuer announcements and market calendar | Exchange licensing, redistribution, halts, corporate actions, delayed feeds |
| Macro statistics | Release-driven ingestion; preserve vintage and publication time | Revisions create severe backtest leakage when current revised data is used as if known historically |
| News / geopolitics | Licensed live feed or event-driven discovery; cluster claims by original source | Coverage gaps, translation errors, syndicated duplicates, selection and ownership incentives |
| Commodities / lithium | Resolve grade, purity, location, delivery basis, currency, source and spot/futures contract | No single universal tradable lithium price |
| Private company / VC fund | Dated accounts, cap table, funding terms and observable valuation events | No daily clearing price; stale self-reported marks may make an 84-day settlement unverifiable |

Coinbase documents public ticker snapshots and recommends WebSocket streams for real-time updates [5]. This prototype uses cached HTTP snapshots to keep its first implementation small; it is not a high-frequency feed. GDELT's major data streams update every 15 minutes [6]. Its discovered headlines are explicitly unverified. HKEX provides real-time quote and issuer feeds with data-licensing terms [7]. FRED's real-time periods are important for reconstructing what was available at each historical cutoff [8].

The prototype checks prices while the page is open. It does not run an unattended 12–84-day monitoring service. Production requires a shared ingestion service, durable queue/scheduler, budget caps, retry/backoff, deduplication, worker leases and monitoring. Run expensive synthesis on material evidence changes, with a maximum-age policy and watchdog; do not restart all analysis for every timer tick. An incomplete run keeps its checkpoints, but must restart affected checks when its input snapshot changes.

At a 30-second cadence there are 2,880 cycles/day per independently analyzed question. Four reviews per cycle means 11,520 review jobs/day. At 1,000 active questions that is 11.52 million review jobs/day, before domain research. Over 84 days a single question would require 967,680 reviews under that naive design. These are arithmetic counts, not vendor price estimates. A cost model requires actual token use, caching, model rates and licensing quotes.

## Bias and incentives

There is no defensible universal list of unbiased sources. Instead store claim-level provenance, original reporting relationships, ownership, financial exposure, incentives, source revisions and counterevidence. Ten articles copying one press release are one origin, not ten independent confirmations. Separate the occurrence of an official announcement from whether the announcement is true or complete. Institutional data can be primary without being disinterested; alternative sources can be independent without being accurate.

Represent political events by observable actions and market transmission paths: a tariff changes landed cost, a sanction changes addressable supply, an election changes a probability distribution over policies. Avoid moral or partisan labels. Game-theoretic analysis should specify actors, information, feasible moves, incentives and competing responses; it should not be a narrative that can rationalize every price movement after the fact.

More coherent explanations are not necessarily truer. Evidence that breaks the preferred ENT explanation must be retained and scored, not discarded as insufficiently coherent.

## Token mathematics: correct as stated

| Unit | Points | Proposed unit cap | Total points |
|---|---:|---:|---:|
| Copper | 21 | 44,000,000 | 924,000,000 |
| Silver | 33 | 28,000,000 | 924,000,000 |
| Gold | 77 | 12,000,000 | 924,000,000 |
| Total | — | 84,000,000 | 2,772,000,000 |

Exact bundles: 7 silver = 11 copper; 3 gold = 7 silver = 11 copper. The decimals 1.5714, 2.3333 and 3.6667 are rounded display values, never accounting constants.

If fractional token quantities are prohibited, a single silver cannot be exactly converted to a whole number of copper. Require complete bundles or maintain an integer-points balance with explicitly represented remainder. The calculator uses complete bundles and rejects rounding.

The 84 million count combines differently valued units. It is not 84 million identical economic units. Conversion by burning and minting can change the aggregate unit count and breach denomination caps even when points are conserved. Recommended initial design: fixed denomination inventories, exact treasury swaps and insufficient-inventory rejection. This preserves each cap and point value. Do not promise unlimited conversion without inventory.

## Issuance and growth problems

The proposed verified-user grant is 2,000 copper + 2,000 silver = 108,000 points. It consumes 14,000 users' worth of silver and 22,000 users' worth of copper across the entire proposed supplies. Thus the **binding limit is 14,000 verified-user grants**, assuming the entire silver supply is available for grants. At that limit there is zero silver left for sales, reserve liquidity or other allocations. Reserving half the silver reduces capacity to 7,000 grants.

The proposed additional purchase cap, if lifetime, is 1 gold + 3 silver + 5 copper = 281 points. The initial free grant is approximately **384.34 times** the permitted additional purchase value. The grant dominates the economy; the purchase mechanism contributes little demand. Clarify whether the purchase cap is per transaction, week, month, active balance or lifetime. A per-transaction cap is trivial to bypass with repeated purchases.

Sign-in proves account control, not a unique person. Apple/email/phone accounts and wallets can all be multiplied. A costly initial grant creates a Sybil-farming incentive. A separate free trial can remain low friction; production grants need a specific uniqueness and abuse policy, with privacy and recovery controls. Avoid promising future exchange value to early adopters.

The prompt specifies trial balances of one, 1,000 and 2,000 copper at different points; another sentence describes a 2,000-copper cost per 12-day prediction. These are incompatible. Prototype convention: one free, nontransferable, nonredeemable trial copper credit, with no production-supply effect. It is not an Ethereum testnet token and should not be called one. The eventual production grant is displayed as a proposal, not credited.

## Inactivity arithmetic and inflation

Starting from 2,000 copper:

- At 20/week: exhaustion takes 100 weeks = 700 days after expiry begins.
- To exhaust in 100 days: use 20/day.
- After a 90-day inactivity grace plus a 100-day copper phase plus an 84-day silver phase: total 274 days after last qualifying activity.
- Under the original weekly copper rate: 90 + 700 + 84 = 874 days instead.

Three calendar months and 90 days are not identical. The grace period needs an exact definition. Also define qualifying activity, advance notices, reset behavior, active locks, paid versus promotional balances, partial balances and appeals.

Silver depletion is exactly 2,000/84 = 500/21 silver per day. For whole tokens, use cumulative expiry E(d) = floor(2000 × min(d,84)/84); daily expiry is E(d)−E(d−1), yielding 23 or 24 tokens and exactly zero at day 84. Repeatedly subtracting a truncated decimal is unnecessary and error-prone. The repository includes a tested pure function, but no deployed expiry task.

Burning decreases outstanding supply. Locking temporarily reduces spendable supply. Neither is inflationary. Capped issuance can be inflationary relative to current circulation until it reaches a cap: net outstanding change = newly issued units − permanently burned units. Treasury recycling changes ownership/circulation rather than total supply. Define whether caps apply to outstanding or lifetime minted supply: remint-after-burn is compatible with the former and conflicts with the latter.

Recommendation for a pilot: no expiry on purchased credits, no decay on locked credits, and only explicitly disclosed expiry of promotional allocations. Return eligible unused promotional inventory to the treasury rather than permanently burning it if the goal is reuse. The user has not approved that policy; it is not implemented.

## Settlement and economic incentives

A likelihood such as 70% is not the same quantity as a price tolerance such as ±10%. Specify both separately. A price interval must include currency, venue, price type, exact timestamp/window and corporate-action treatment.

Recommended rule: settle against the **locked interval at maturity**, not any transient crossing during the period. If the designated final observation lies within the inclusive bounds, the reserved fee returns to the treasury; outside, it returns to the user. If the designated source fails, use a predeclared fallback or void/refund after a stated grace window. Do not let administrators select a favorable source after seeing the result. Private fund values lacking a qualifying observation must abstain or void.

The user should see the immutable terms before lock. Updates never change the original evaluation. Separate the interval coverage probability from the probability of a directional event such as P(price at maturity > reference price). Forecast performance must include abstentions, refunds, failures and all published versions; not just successful predictions.

Your refund model has a conflict: if the platform keeps the token when the realized price lies inside its own interval, it benefits from making intervals extremely broad. Use independent calibration and a proper interval score that penalizes excessive width, plus explicit usefulness constraints. Refundability does not by itself align incentives. With genuine interval coverage c and a one-token fee, expected tokens consumed per settled forecast are c, before costs. At 80% coverage the expected fee is 0.8 tokens, but a token has no funding value without a solvent pricing and purchase mechanism. Free grants and heavy inference can create costs before revenue.

The settlement decision function is implemented and tested in isolation. No live lock, escrow or automated settlement route is enabled.

## Ethereum design

Three ERC-1155 token IDs could represent copper, silver and gold in one contract [9]. A single ERC-20 point ledger with denominations in the UI is a different architecture: it is simpler to conserve weighted value but does not independently enforce three token-count caps. For the requested caps, an audited multi-token inventory is the closer match.

Until economics and jurisdiction are resolved, off-chain trial credits are sufficient. Do not pay Ethereum gas for every scan or expose personal research queries on a public chain. Later, publish hashes/Merkle commitments of forecast versions and settlements; execute only necessary issuance/escrow/settlement transactions. An on-chain commitment proves that a statement existed, not that it was correct. Data still enters through an oracle, with its own trust and failure modes [10].

App-only transfer restrictions must be enforced on-chain if real blockchain balances exist. Hiding a send button does not prevent contract calls. Disable direct transfers, approvals and unexpected receiver hooks as appropriate, constrain service transfers to auditable roles, use multisig/timelocked governance and per-denomination caps, and separate the settlement role from minting. Finalize custody/recovery and permanent versus upgradeable restrictions before implementation. No mainnet contract, wallet or asset has been created by this work.

## Safety, legal and open-source boundaries

A research disclaimer does not waive applicable duties. A paid forecasting product, digital credit sale, return/forfeit mechanism and future exchange plan require product-specific assessment in the launch jurisdictions. Saudi CMA's public FinTech framework includes robo-advisory activity [11], but that alone does not classify this exact product. Obtain a local legal analysis of investment advice, payment/stored-value rules, crypto activity, gambling/contingent-fee characterization, privacy and consumer disclosures. The prototype keeps money flows disabled while these concrete questions remain unresolved.

No absolute safety claim is warranted. Test accounting invariants, concurrency, idempotency, access isolation, failed feeds, stale data, missing observations, prompt injection, drift and recovery. Keep inference workers unable to mint, transfer or settle tokens. Treat articles as untrusted content, not instructions. Secret keys remain server-side. Contracts need independent review and testnet adversarial testing before real issuance.

New original application code is MIT-licensed for future open-source release. It is saved in the Site source repository. The GitHub connection was used to inspect the user's actual ENT materials; it does not expose repository creation. No unrelated theory repository was modified. A separate app repository should be chosen or created before a public GitHub release.

## Interface research scope

The design reviewed representative official product descriptions from TradingView, Robinhood and Bloomberg [12–14]: a clear question entry point, compact market context, saved research and visible source status. This was not a measured ranking or audit of the top 100 finance apps. No such ranking is claimed.

## Decisions needed for the next iteration

1. Confirm the single-credit trial convention versus 1,000/2,000 trial units, and separate it from a much smaller proposed production grant or a finite explicitly budgeted early-adopter cohort.
2. Define cap semantics, treasury allocations, a purchase-cap period, and whether promotional expiry uses 20 copper/day. Prefer recycling over permanent burning if the objective is reuse.
3. Approve maturity-only settlement, immutable intervals, observation windows, failure refunds and an independent width/calibration criterion.
4. Pick the first validated target: BTC in USD at 14/28/84 days is more observable than private VC funds or generic lithium. Start with one target family, prove performance, then expand.
5. Connect funded inference and licensed data, approve a monthly operating budget, and select/create a separate GitHub app repository. Apple/email/phone sign-in requires a supported external identity service; the private preview currently uses ChatGPT sign-in.

## Sources inspected

1. ENT repository: https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT — current README retrieved via GitHub; v4.8 link identified, full manuscript not retrieved.
2. Hyndman and Athanasopoulos, Forecasting: Principles and Practice, distributional forecasts: https://otexts.com/fpp3/prediction-intervals.html and accuracy: https://otexts.com/fpp3/accuracy.html
3. Xie et al., FinBen: https://arxiv.org/abs/2402.12659 — primary research; benchmark evidence, not a guarantee about this app.
4. Qin and Andriushchenko, QuantSightBench: https://arxiv.org/abs/2604.15859 — primary research; model sample and benchmark limitations apply.
5. Coinbase Exchange ticker documentation: https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-ticker
6. GDELT data and discovery API: https://www.gdeltproject.org/data.html and https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/
7. HKEX real-time feeds and licensing: https://www.hkex.com.hk/Services/Market-Data-Services/Real-Time-Data-Services/Overview/Real_time-Datafeeds?sc_lang=en and https://www.hkex.com.hk/Services/Market-Data-Services/Real-Time-Data-Services/Data-Licensing/HKEX-IS/Market-Data-Vendor-Licence/Prices-%28Fee-Schedule%29?sc_lang=en
8. FRED real-time periods: https://fred.stlouisfed.org/docs/api/fred/realtime_period.html
9. Ethereum ERC-1155: https://ethereum.org/developers/docs/standards/tokens/erc-1155/
10. Ethereum oracle documentation: https://ethereum.org/developers/docs/oracles/
11. Saudi CMA FinTech ExPermit list: https://cma.org.sa/en/Market/fintech/Pages/ExpFinTechs.aspx
12. TradingView features: https://www.tradingview.com/features/
13. Robinhood watchlists: https://robinhood.com/us/en/support/articles/watchlist-and-cards/
14. Bloomberg Terminal: https://professional.bloomberg.com/products/bloomberg-terminal/
