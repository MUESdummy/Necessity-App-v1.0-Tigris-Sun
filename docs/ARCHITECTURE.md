> Archived September 2026 design. The following text records the behavior and proposals for that revision. The current beta is documented in [Market model](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/main/docs/ENT_MARKET_MODEL.md) and [Demo operations](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/main/docs/DEMO_OPERATIONS.md).

# Revision note

The September 28 interface revision adds settings, decimal-safe outcome reporting, PDF/JSON exports, provider-gated email deletion, transaction PIN support and the proposed 50/75/88 return policy. See README.md and TOKENOMICS_V2.md for the current status. The original design below is historical where it differs. No escrow, paid token issuance, validated model or email reminder scheduler is active.

# Architecture and implementation boundary

## Implemented

The request path is browser → authenticated Sites dispatcher → Worker route → D1 prepared statements. Every data API checks server-side identity. Mutations also require same-origin JSON with an 8 KiB body limit. SQL values are bound, not interpolated. Research intake is limited to one mutation per account every five seconds via an atomic database update. Request idempotency is unique by user and request key. Trial account creation and its grant audit record are a transactional D1 batch. All saved-request reads are user-scoped.

Quote and news adapters use fixed upstream hosts and enumerated instrument queries. The user cannot provide a fetch URL. Database leases coordinate concurrent cache refreshes; timeouts and backoff bound upstream work. Provider timestamps are retained separately from fetch times. No stale response is labeled fresh by simply resetting a clock. Browser polling pauses when hidden and does not run after closure. The app cannot promise 30-second updates when the browser, provider or network is unavailable.

The preview has no model invocation and no numeric outcome-probability generator. Four publication prerequisite checks, evidence-validation helpers, probability scoring and settlement decisions are pure tested modules. They are groundwork, not completed inference. `POST /api/lock` always returns 409 and cannot debit the account.

## Production pipeline to implement after the economic decisions

1. **Instrument resolution:** versioned security master, venue, currency, price definition, market calendar, adjustments and private-valuation observation rules. Separate financial intake from free-form user wording.
2. **Point-in-time ingestion:** event, publication and ingest times; revisions; source ownership and syndication clusters; licensed snapshots. Queue jobs by instrument and material change, share data across users, enforce budget limits.
3. **Family analysis:** typed output per domain, observable constraints, causal mechanism, supporting and contradictory evidence IDs, missingness, staleness, falsifiers and unresolved alternatives. Each family must pass its own sanity checks before synthesis. News is untrusted data and cannot change model instructions or call privileged tools.
4. **Cross-family synthesis:** directed exposure/dependency graph with delays, duplicate-factor detection, model-comparison and alternative actor-response scenarios. Do not turn a subjective coherence score into probability.
5. **Independent review stages:** evidence review; coherence review; adversarial and sensitivity review; calibration and release review. Different roles and inputs, deterministic validators and held-out outcome evidence. Four LLM calls alone do not provide independence.
6. **Forecast distribution:** train/freeze a baseline; compare an ENT feature model and other candidates. Nested point-in-time walk-forward splits with embargoes for overlapping horizons, as-of data and corporate actions, predeclared metrics. Report Brier/log scores, interval score, coverage, sharpness, calibration error, sample size and uncertainty by horizon/regime. Keep a prospective paper-trading ledger to test training contamination and live drift.
7. **Immutable release:** hash the exact evidence snapshot, model version, issue time, target time, instrument, reference quote, event/interval definition, coverage level, resolution rules and review artifacts. Store complete reproducible artifacts and signatures. Refuse to release if stale, incomplete or uncalibrated. Timer ticks never override gates.
8. **Escrow ledger:** transactional double-entry point and denomination balances, unique idempotency key and optimistic lock; debit spendable and credit reserved in one transaction. Signed-in identity alone is insufficient for valuable grants. Per-denomination inventory limits and cumulative issue limits need explicit semantics.
9. **Settlement:** authorize independent oracle service, enforce maturity-only evaluation and a locked grace window, compare against immutable range, move escrow once to treasury or refund. Invalid data cannot settle; outage voids/refunds as declared. Updating live forecasts never changes the locked contract.
10. **Ethereum:** after review, an audited ERC-1155 inventory can mirror three denominations with constrained custody/transfer rules and periodic commitments. No agent/inference service should have unrestricted mint authority. Do not implement an unreviewed upgrade or transfer-unlock switch.

## API

| Method/path | Access | Result |
|---|---|---|
| GET /api/account | Signed in | Trial account and explicit zero production balances |
| POST /api/account | Signed in, same origin | Idempotent one-credit grant after notice acknowledgment |
| GET /api/research | Signed in | Most recent 50 questions owned by that account |
| POST /api/research | Signed in, same origin, rate limited | Saved question, unresolved data gaps, no probability, no debit |
| GET /api/market | Signed in | BTC/ETH price status with source and observation time |
| GET /api/news?instrument=BTC | Signed in | Unverified, cached source links for enumerated instrument |
| POST /api/lock | Signed in, same origin | 409: financial release and escrow are not enabled |

## Outstanding controls before wider access

Production identity/abuse design; independent authorization and pen testing; data/provider agreements; measured error budgets, rate limits and provider cost caps; privacy retention/deletion/export controls; backup and restore drills; job replay and settlement concurrency tests; independent financial-model review; legal product classification; smart-contract review if a contract is later written; a public contribution/security disclosure policy.

Current database audits are application audit rows, not a cryptographically immutable ledger. No immutable forecast table exists because no forecast is published yet. There is no automatic background scheduler, inference connector, payment webhook, verified-person grant, wallet, on-chain contract or settlement worker. They must not be represented as active.

The client registers a WebMCP research-request tool only when supported by the browser. It invokes the same validated API flow and cannot charge tokens. The current preview browser did not expose a usable registration, so end-to-end WebMCP validation was unavailable; ordinary UI interactions were tested instead.
