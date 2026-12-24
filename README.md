# eNecessity · Tigris Sun

An early beta (early work in progress) for exploring markets and world events. Choose a topic to see what might happen, when to check back, and how often similar forecasts held up. [Open eNecessity](https://enecessity.io/)

**[Research archive and restart guide · 24 December 2026](research/continuity/README.md)** · Rebuild 587,977 dated rows across 46 fields from public evidence, examine revisions, and resume collection in a separate checkout. [Threshold methods](research/continuity/THRESHOLDS.md) · [Field results](research/continuity/editions/2026-12-24/fields.json) · [Eight review cycles](research/continuity/REVIEW.json). No new forecast qualified. Run `npm run archive:verify` from the full Git repository with Python 3.12.

**[12 December 2026 ENT v2 market experiment](docs/ENT_V2_AUDIT_2026_12_12.md)** · Research only. The expanded regression lost to repeating the last close. Matching similar histories lowered average error in crypto, with weaker results in earlier windows, stocks and ETFs. [35 frozen forecasts](examples/research/ent-v2-2026-12-12/forecasts.json) await future verification. The live model and copper rules remain unchanged.

**[12 December 2026 beta audit and ENT consistency review](docs/BETA_AUDIT_2026_12_12.md)** · The separate historical comparison could measure 35 of 75 markets. None qualified for copper. Repeating the last close had lower mean error than ENT across those markets. [Review the market comparisons](public/validation/threshold-comparisons-2026-12-12.json) or [check all 235 public options](public/validation/public-issuance-2026-12-12.json).

Select a market and choose **Compare historical forecasts** to see relative errors, the threshold reading, and the effect of neutralizing groups of indicators. This free check preserves the preview. [Method](https://enecessity.io/?view=method) links the [reviewed ENT mapping](public/ent-bundle/market-application-v2.json) and the [source inventory](docs/ENT_BUNDLE.md). Previous receipts retain their original model identity.

Guests can try one quick preview. Verified accounts can rerun public outlooks for commodities, cost of living, weather, astronomy, event counts and shipping without spending copper or replacing their saved preview. Verify your email to receive one free trial copper and two regular copper tokens. Trial copper runs the full research process on an eligible market. After a forecast is issued, the trial stays reserved until its outcome is verified. It is then spent even if the prediction misses. People on the same Wi-Fi can use their own verified emails. Token purchases are planned for a later release. New research fields will follow as their data and historical tests become available.

Stock and ETF forecasts target 15 trading sessions. Crypto forecasts target 15 calendar days. Choose the forecast window to see the closing date. Before reserving a token, Necessity requires at least 200 dated historical forecast checks. More than 70% must meet both the range and price-error conditions. A separate confidence score based on nonoverlapping windows must also exceed 70%. You can review the result before confirming. The signed-in research ticker checks the latest evidence while the prediction is open. While copper is held, you can follow new source observations in Previous predictions and optionally pick a local time for daily or weekly progress emails. Research and public data checks run twice daily. [Wallet and delivery details](docs/DEMO_OPERATIONS.md)

The [financial model specification](docs/ENT_MARKET_MODEL.md) describes the 15-period release and its comparison with historical baselines. The [earlier 2 December audit](docs/BETA_CHECK_2026_12_02.md) covers the previous 12-period release and its 229 selections. The [30 November beta audit](docs/BETA_CHECK_2026_11_30.md) covers account and wallet behavior, coverage of the email scheduler, and forecast performance against two baselines. The [29 November checks](docs/BETA_CHECK_2026_11_29.md) document the preceding release. Run `npm run check` after installing the locked dependencies to repeat the offline checks.

See [the methods and sources for each field](docs/ENT_DOMAIN_METHODS.md), [the cost-of-living data and calculations](docs/ECONOMIC_OUTLOOK.md), and [the pinned ENT research inventory](public/ent-bundle/manifest.json). The [Emergent Necessity Theory repository](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT) and [ENT wiki](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/wiki) document the underlying theory.

## Research progress · 12 December 2026

We replayed 3,647 historical forecasts across 172 series and tested 1,600 scenarios. We then added Panama Canal booking notices to a shipping experiment. Average error fell 5.46% across 117 target weeks versus the four-week average. Only 21 weeks had complete booking records, so the result still needs independent testing. [Explore the data, methods and results](examples/research/constraints-2026-12-12/README.md). Live predictions and copper rules are unchanged.

> The emergence model remains experimental. Its predictive accuracy needs independent testing against the evidence in the related research repositories.

> [successor handoff](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/main/research/continuity/README.md), if found useful. 
