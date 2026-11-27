# Necessity demo audit and repair record

29 September 2026. Scope: the two supplied screenshots, all 33 seconds of the silent screen recording, the deployed app's error logs, and application code. This audit separates actual computation from unimplemented product claims.

## Confirmed defects and integration gaps

| Finding | Evidence / consequence | Repair or remaining status |
|---|---|---|
| Free-text entry implied language understanding | Only regular expressions parsed a few target names; there was no LLM. | Replaced with explicit Bitcoin/Ethereum controls and a fixed 12-day trial. |
| “Price of ether in 12 days” failed target resolution | `ether` was absent from the ETH expression, resolving to OTHER. In the recording, 0 scenarios ran and there was no reference quote despite a live ETH ticker below. | Structured identifiers remove this ambiguity. The legacy parser now recognizes ether. |
| Scientific categories were not implemented | Geophysics/cosmology and current events used the same question form without appropriate models or observable resolution contracts. | Removed from selectable trial targets. Listed as missing in Method. |
| KEYMED-B and gold examples implied supported forecasting | Those targets lacked the required data/model pipeline; example clicks mainly populated the text box. | Removed from the active flow. |
| Broad evidence display did not affect prices | ECB/World Bank/USGS/news observations did not set scenario parameters. | Removed from the result screen. No claim of cross-domain model integration. |
| Four “reviews” were static blocked messages | The code returned four blocked statuses. These were not independent agents or completed reviews. | Replaced by actual data checks, simulations and a historical baseline comparison; ENT reviews remain missing. |
| The requested scenario count was presented when none ran | Recording shows “7 scenario simulations” even though the actual count was zero. | New result uses computed scenario objects; no result is created if computation fails. |
| Forecast was always withheld | The release status was hardcoded; no point estimate was issued from the research flow. | Added a separately labelled experimental statistical forecast, with an actual price estimate and uncertainty. This is not an ENT forecast. |
| Signup contradicted “try first” | The UI promised a copper on signup while advertising pre-signup research. | Browser trial now grants one free copper, calculates and stores the result before optional signup. |
| No guest credit lifecycle existed | Preview results were ephemeral state; refreshing could lose them. | Server-backed guest session, HTTP-only cookie, immutable result, one successful use, atomic calculation lease, failure retry. |
| Failed history was held behind a long retry lock | Cache failure used the full source TTL (up to an hour). | Failure retry wait capped at 30 seconds, without changing old data timestamps. |
| Repeated automatic analysis added confusion | A 30-second polling cycle changed snapshots while users were reading. | Removed automatic re-analysis from the forecast flow. Issued results stay fixed. |
| Result screen was a dense methodology dump | Recording shows long blocks of caveats, source metadata, absent gates, and hashes before useful output. | Result shows estimate, range, time, a short historical comparison and save/download. Full calculations and gaps are in Method. |
| Disconnected market tiles added clutter | Three of five stream entries had no connected prices; the entire panel was separate from the requested target. | Removed the stream from the forecast screen. |
| Disabled lock terms implied a near-complete economy | No eligible forecast or live settlement writer existed. | Removed lock confirmation from this trial. Real tokens, refunds and Ethereum remain inactive. |
| Original verification was insufficient | Unit tests checked helpers and database constraints, not live end-to-end data retrieval and rendering. | Re-test guest initialization, data failure, computation, persistence, method navigation and account handoff. Record limitations below. |

## Actual model now implemented

Model `price-block-bootstrap-v1`: request up to 288 complete daily candles from Coinbase, with Kraken as a same-venue history/quote fallback; require at least 180; use the latest 90 closes for fitting; resample seven-day log-return blocks; compute 2,048 paths for each of four fixed stress assumptions. The recent-regime median is the point forecast. Its 2.5th and 97.5th percentiles form the simulated range. No range is clipped to a marketing tolerance.

Historical checks fit only data available at each historical origin, step forward by 12 days, and compare observed closes against the model and a no-change price forecast. Average absolute percentage error uses the observed-price denominator; ±12% hits use the forecast denominator. Outcome windows do not overlap, but fitting windows do, and no independence is claimed. These are retrospective hindcasts, not a prospective track record. No model is selected on these same results.

This model can fail or perform worse than the simplest baseline. The result must show that directly. A historical hit rate is not a success probability. A simulated 95% range is not validated 95% empirical coverage.

## ENT remains an unresolved core requirement

The current ratio function does not constitute a financial ENT forecasting engine. Required work includes predeclared measurable S and D proxies, normalization and uncertainty, fitted domain thresholds, tested causal/incentive relationships, point-in-time data provenance, ablations, comparison against standard models, new-regime tests and prospective replication. None may be represented as completed by a UI badge or an LLM's explanation.

The app now explicitly labels statistical output and does not attribute it to ENT. This repairs a functional demo slice; it does not complete the original ENT product vision.

## Other launch blockers

- Automatic observation at the 12-day maturity and final accuracy resolution are not connected. A forecast is available immediately; its future outcome remains unknown.
- Private hosting access is separate from Necessity signup. Existing audience restrictions remain intact.
- Email-based deletion requires a configured sending service; production PIN verification and payment/token commitments remain disabled.
- Guest sessions are browser-scoped, not unique-person enforcement. Clearing the cookie can obtain another free trial. Anonymous expired-row cleanup is not scheduled yet; do not open public enrollment without retention and abuse controls.
- Historical records retain their metric and original status; earlier requests are not rewritten as successful predictions.
- Paid economy, token refunds, Ethereum deployment and claims of >95% within ±12% remain unvalidated/inactive.

## Verification

- 26 numerical/provider tests and 12 SQLite constraint/lifecycle tests passed; TypeScript checking and the production Worker build passed.
- In the hosted deployment, independent anonymous ETH and BTC trials each returned HTTP 200 with 288 complete daily observations, four computed scenarios, 16 retrospective cases and a fresh Coinbase quote.
- Each trial changed its own copper from 1 to 0 only on success. GET reload and repeated POST returned exactly the original forecast payload.
- The ETH test issued at 2026-09-29 02:26:38 UTC produced a $2,740.66 median and a $2,529.14–$3,580.35 simulated range. These are test-run model outputs, not verified future prices.
- That ETH model's retrospective average error was 9.17%, versus 7.87% for predicting no change. The interface explicitly reports that it failed to beat the simple baseline. This evidence does not establish predictive advantage.
- Browser preview verified guest initialization, explicit asset selection, actual request progress, and retention of copper on source failure. The preview network could not reach historical feeds; the hosted service could after changing the Coinbase candle request.
- The actual hosted ETH response was restored into an isolated local preview record to inspect result rendering at 390px width, Method navigation, and the optional signup dialog. This was not a synthetic forecast and is not proof of a live browser fetch in that local environment.
- Signup handoff was inspected without creating an account or accepting terms on the user's behalf. Full signed-in account creation/save, email delivery, automatic maturity observation and physical-iPhone testing remain unverified.
- Production audit download returned HTTP 200. No fixture or secret is bundled as live market data. The original ENT repository is unchanged.

The earlier deployed ETH research endpoint had returned a fresh price but zero candles and zero scenarios. Unit-test success had masked that integration failure. The repaired guest endpoint was tested separately against real hosted inputs; the statistical model remains experimental and the ENT engine remains unfinished.
