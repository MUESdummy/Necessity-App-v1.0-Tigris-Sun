> Archived September 2026 proposal for paid tokens. Current free demo copper uses the versioned terms shown in the wallet. [Current copper rules](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/main/docs/DEMO_OPERATIONS.md)

# Necessity tokenomics — proposal v2.1

29 September 2026, Mecca time. Scoring updated to the forecast-relative v2 metric. A reviewable economic design incorporating the requested horizons, refund thresholds and four-digit transaction PIN. This is not a finding of compliance, predictive accuracy, investment value or worldwide novelty. Paid issuance and settlement remain disabled.

## Recommended mechanism

Use capped, nontransferable research-service credits with an outcome-dependent service charge. A user commits a credit to an immutable forecast. If the forecast meets its declared score threshold at maturity, the credit moves to the operating reserve. If it misses, the original credit returns in full. There is no extra token payout, interest, jackpot, cash redemption or reimbursement of trading losses.

The user is buying a forecasting service with a conditional credit return. Economic substance, marketing and actual operation still require jurisdiction-specific review. Calling it a service or utility token is not a legal exemption. This design differs from the examples below; worldwide novelty has not been established by a prior-art search.

## 1. Tier boundaries

| Tier | Horizon | Price-score threshold | Full return | Reserve receives token |
|---|---:|---:|---|---|
| Copper | 12 days | 50% | Score strictly below 50% | Score at least 50% |
| Silver | 28 days | 75% | Score strictly below 75% | Score at least 75% |
| Gold | 84 days | 88% | Score strictly below 88% | Score at least 88% |

A missing or invalid final observation also returns the credit after the pre-agreed timeout. A suggested timeout is 48 hours after scheduled resolution, with market calendars and corporate actions specified before commitment. Do not change the timeout or source after seeing the result. Targets without reliably observable outcomes are ineligible for paid locking.

Gold is a longer service with a stricter return guarantee. It is not evidence that longer predictions are more accurate. Say “88% minimum price-closeness threshold for charging,” not “88% probability of success.” All tiers use the same evidence and release standards.

## 2. Define accuracy before spending anything

For a locked strictly positive point forecast F and strictly positive realized benchmark A:

**Price-closeness score = 100 × max(0, 1 − |F − A| / F).**

This is a service scoring convention, not a sufficient measure of forecast skill. The benchmark must specify instrument, currency, units, venue, observation window, corporate-action treatment, revision policy and precision. Zero, negative, missing or noncomparable observations cannot use this formula; void/refund under the locked terms, or exclude those targets beforehand.

| Forecast F | Final A | Score | Copper | Silver | Gold |
|---:|---:|---:|---|---|---|
| 100 | 100 | 100% | Reserve | Reserve | Reserve |
| 100 | 112 | 88% | Reserve | Reserve | Reserve |
| 100 | 112.01 | 87.99% | Reserve | Reserve | Full return |
| 100 | 125 | 75% | Reserve | Reserve | Full return |
| 100 | 125.01 | 74.99% | Reserve | Full return | Full return |
| 100 | 150 | 50% | Reserve | Full return | Full return |
| 100 | 150.01 | Below 50% | Full return | Full return | Full return |

For F=100, gold sends the token to reserve when A is in 88–112, silver in 75–125, and copper in 50–150. Boundaries are inclusive. Outside the band, the original token returns in full. These bands are scoring cutoffs, not calibrated prediction intervals.

The copper threshold remains permissive. Passing it does not establish predictive skill; compare against an unchanged-price baseline and disclose error by asset, horizon and regime before enabling charges.

Metric `forecast_relative_price_closeness_v2` divides by F. Historical `relative_price_closeness_v1` records retain their A denominator; locked terms must never change retroactively. Current policy: `proposed-returns-forecast-base-v2`.

Exact matches display 100%. All numeric scores, including below 50%, are displayed with up to 24 fractional digits; recurring expansions show an ellipsis and preserve an exact rational percentage. Settlement uses same-scale integers, never rounded display values. Unresolved predictions show “Awaiting outcome,” never 0%.

For binary events or scientific targets, this price formula is unsuitable. Do not invent fractional “accuracy” for one binary outcome. Develop target-specific resolution contracts and proper probabilistic evaluation before token commitments. Initially accept these fields only as research questions.

## 3. Keep supply arithmetic; change distribution

| Denomination | Maximum units | Points per unit | Maximum points |
|---|---:|---:|---:|
| Copper | 44,000,000 | 21 | 924,000,000 |
| Silver | 28,000,000 | 33 | 924,000,000 |
| Gold | 12,000,000 | 77 | 924,000,000 |
| Total | 84,000,000 | — | 2,772,000,000 |

Exact inventory swaps: **11 copper ↔ 7 silver; 7 silver ↔ 3 gold; 11 copper ↔ 3 gold.** Never use rounded decimal rates for transfers. There is no implied fiat value or guaranteed exchange-market price.

Initially keep production inventory in a disclosed treasury ledger and distribute existing units. A future Ethereum ERC-1155 implementation can represent three denominations, restrict transfers to approved internal accounts and enforce per-type lifetime mint caps. Freeze mint authority after final issuance; document administrative powers and obtain independent review. Keep questions, emails and location off-chain. Batch audit commitments can be considered if their benefit justifies the cost.

Conversions exchange existing treasury inventory, preserving total issued units per denomination and points. Refuse or queue conversions if the destination inventory is unavailable. Do not burn 11 copper and mint 7 silver beyond its cap. Equal total points do not guarantee conversion liquidity.

Track treasury available, user available and user locked. For each denomination:

**Treasury + user available + user locked + permanently retired = total issued ≤ cap.**

Refunds move escrow back to the original owner and denomination. A successful service moves escrow to treasury. Neither creates new units. Keep 100% of locked credits in escrow; never lend, spend, sell or count them as available reserve. Token backing does not fund future computation or cash obligations.

## 4. Inflation, recycling and inactivity

Permanent burns are deflationary. Releasing reserved tokens increases circulating supply while total supply stays capped. Reusing service-charge credits increases circulation/velocity, not total supply. Perpetual positive net issuance is impossible under a hard cap without eventually reaching it.

Use **capped inventory with controlled circulation**, without an inflation promise or inactivity confiscation. Do not automatically burn purchased balances. Keep paid credits available under disclosed terms and applicable consumer obligations. Unclaimed promotional offers may expire before grant, with clear dates. Isolated trial credit may have separate, prospective trial terms. Do not move a promised balance merely to manufacture demand.

Illustrative initial release ceiling, subject to demand and compute capacity: authorize at most 1% of each cap for distribution—440,000 copper, 280,000 silver and 120,000 gold, totaling 840,000 units. Hold the rest in reserve. Additional monthly authorization must be limited by demonstrable demand, funded service capacity, remaining inventory and a published ceiling. No automatic release simply because a month passed. Authorization is not an airdrop: balances change only through an actual purchase or grant.

Publish issued, reserved, available, locked, consumed and refunded units by denomination. Report releases relative to previous circulating supply as well as the cap: a small cap percentage can represent large circulating dilution. Release ceilings are governance choices, not proof of economic health.

The original inactivity arithmetic also conflicts: 2,000 copper at 20/week lasts 100 weeks, approximately 700 days, not 100 days. Burning 2,000 silver over 84 days averages 23.8095238/day but whole units require a deterministic 23/24 schedule. These burn schedules are not recommended or active.

## 5. Signup and early adopters

Original grant: 2,000 copper + 2,000 silver = **108,000 points per user**.

- Copper capacity: 44,000,000 / 2,000 = 22,000 users.
- Silver capacity: 28,000,000 / 2,000 = **14,000 users**, before any silver is sold or reserved.
- After 14,000 grants: all silver and 28 million copper are distributed; 16 million copper and all gold remain in treasury.

Replace this windfall with **one isolated trial copper**, once per eligible account, funding its computation from a marketing budget. It has no cash value, cannot convert to production tokens, cannot transfer and never enters the 84 million supply. Email sign-in does not prove unique personhood; anti-abuse and rate limits remain necessary.

Offer early adopters a founder badge and explicitly budgeted nontransferable service discounts. Any future production promotion draws existing inventory from a finite promotional budget. Do not promise appreciation, ownership, yield or exchange listing. A trial return must not create unlimited automated inference retries: allow one active trial and apply fair-use limits to new requests without removing the refunded balance.

## 6. Purchase limits compatible with conversion

Paid purchases open only after a genuinely resolved trial and production gates are met. Timer completion or a saved question is not resolution. Let the user see the product result before buying.

The original “1 gold, 3 silver, 5 copper” lacks a time basis and conflicts with exact bundles requiring 7 silver or 11 copper.

Recommended interpretation: **active commitment limits of 1 gold, 3 silver and 5 copper**, plus an initial total available-and-locked wallet ceiling of **281 points** (=77 + 99 +105). This permits holding 11 copper or 7 silver for conversion and prevents evasion through many small purchase orders. At most nine simultaneous commitments are possible if balances permit. Trial credit is separate. These are proposed beta limits, not deployed policy.

Fiat pricing must respect point ratios if immediate fee-free conversion exists. A common price per point prevents buying a cheaper denomination and converting to a more expensive one. Disclose any conversion fee before use. Refunds restore the original denomination; statutory cash refunds, payment chargebacks and cancellation rights require separate terms and records.

## 7. The real cost of refund-funded retries

A returned token obligates another attempt even without minting an extra unit. Fund data, computation, support, payment fees, disputes and retries independently of new-user deposits.

Let c be fully allocated cost per attempt and p the chance an eligible attempt meets its charging threshold. Assuming independent attempts with constant p, expected attempts before one credit is spent = 1/p; expected cost per consumed credit = c/p.

For target gross margin m and per-purchase cost f:

**Illustrative minimum price ≥ c / [p × (1 − m)] + f / (1 − m).**

This planning approximation changes with correlated failures, asset mix, overhead and abandonment. Stress-test cohort obligations directly. If p cannot be estimated out of sample, do not sell the guarantee.

| Illustrative p | Expected attempts | Cost multiplier |
|---:|---:|---:|
| 0.90 | 1.1111 | 1.1111 × c |
| 0.75 | 1.3333 | 1.3333 × c |
| 0.50 | 2 | 2 × c |
| 0.25 | 4 | 4 × c |

**An 88% score threshold does not imply p=0.88.** Gold cannot be priced from the threshold alone.

At a literal 30-second full-analysis cadence, copper includes 34,560 intervals, silver 80,640 and gold 241,920. Copper costs 1.75 points/day; silver 1.178571…; gold 0.916667…. Gold lasts seven times as long as copper but costs only 3.666667 times as many points, before its stricter refund obligation. This is a significant duration discount.

Share ingestion and cache by asset/domain; trigger expensive inference on material changes. A 30-second freshness check must not pretend four deep reviews completed every cycle. Keep the denominations if desired, but validate costs before promising one token covers every horizon. If uneconomic, adjust quoted quantity or funded scope transparently BEFORE launch. Never weaken an existing locked guarantee.

## 8. Confirmation and immutable settlement contract

Show a server-generated, short-lived offer BEFORE moving any credit:

1. Exact question, target, point estimate and separate forecast interval.
2. Quantity/denomination, available balance before/after and threshold.
3. Server lock and maturity times in Mecca time with seconds, plus UTC machine timestamps.
4. Calibrated chance of missing the threshold. If unavailable, state that and block paid lock.
5. Formula, oracle(s), observation window, stale/missing timeout, corporate-action and revision rules.
6. Full original-token return below threshold; reserve receives the token at/above it. No reimbursement of investment losses.
7. Version/hash of forecast, evidence, model and terms; offer expiry and cancellation rules.

Ask: “Commit 1 gold to this prediction? At or above 88% measured price accuracy this token is spent. Below 88%, it returns in full.” Require a four-digit transaction PIN after acknowledgement. It supplements login; it is not 2FA. Limit guesses, combine a server-held secret with slow hashing, never log it, bind authorization to one offer and prevent replay.

One atomic commit must verify owner, consent version, eligibility, offer expiry, PIN, capacity and balance; escrow the credit; preserve the forecast; and create a receipt/outbox event. A changed estimate, timestamp or amount requires fresh confirmation. Receipt emails follow committed events, never an optimistic click.

Resolve idempotently against the original target at maturity; preserve evidence, perform exactly one movement, then notify. Updates never overwrite the locked forecast. A temporary drop below threshold during the horizon is not early settlement unless the target was explicitly path-dependent. Model invalidation or service failure should void/refund under pre-agreed rules. Disputes pause consumption with a bounded review period; indefinite locks are unacceptable.

Account deletion destroys the app wallet and access to credits; proposed production forfeitures would return to the reserve rather than create untracked supply changes. Do not override mandatory refund/cancellation rights. The current deletion feature concerns trial credit only and requires confirmation through an emailed link.

## 9. Lessons from established mechanisms

- **Numerai:** prediction contributors stake NMR; scoring can produce payouts or burns. Learn objective scoring and documented finalization. Necessity's proposed consumer credit return is different: no profitable payout to the user for a correct market bet. [Official staking docs](https://docs.numer.ai/numerai-tournament/staking).
- **Chainlink staking:** stakes support oracle performance commitments. Learn clear observation and enforcement. It does not validate ENT or provide an outcome oracle for every target. [Official overview](https://chain.link/economics/staking).
- **Stripe billing credits:** separates promotional/prepaid grants and their states. Learn provenance, ledger discipline and explicit expiry. Stripe restricts stored-value and wallet uses; this comparison is not a claim Stripe permits the proposed token model. [Official documentation](https://docs.stripe.com/billing/subscriptions/usage-based/billing-credits).
- **ERC-1155:** a standard for multiple token types, not a guarantee of solvency, restricted transfers or secure application logic. [Ethereum standard](https://eips.ethereum.org/EIPS/eip-1155).

These are established references, not a ranked “best” list or proof their economics transfer successfully.

## 10. Launch gates and unresolved choices

Phase 1: isolated trial, reproducible source, paper-by-paper ENT mapping, point-in-time evaluation, public aggregate performance and cost tests. Then consider a restricted paid pilot after independent security and jurisdiction-specific legal review. Ethereum issuance and exchange admission are separate decisions, with no conversion promise for today's trial.

The SEC's March 17, 2026 interpretation distinguishes assets from transaction circumstances; a non-security asset can still be subject to an investment contract. The older 2019 framework was withdrawn/superseded. EU MiCA and local regimes need separate assessment. A disclaimer or PIN does not resolve these issues. [SEC current interpretation](https://www.sec.gov/rules-regulations/2026/03/s7-2026-09); [ESMA MiCA](https://www.esma.europa.eu/esmas-activities/digital-finance-and-innovation/markets-crypto-assets-regulation-mica).

Before paid launch decide: entity/markets, data licenses, measured service cost and pricing, outcome benchmarks, refund deadlines, independent calibration criteria, disputes and reserve reporting. The app currently stores no real funds, issues no numerical predictions and blocks token locking. Return comparisons are tested proposal logic, not live financial contracts.
