# Beta audit · 30 November 2026, Riyadh

## Live checks

Nine fresh anonymous sessions issued a forecast on the public domain. Each reopened the same receipt and enforced the one-forecast guest allowance. The subjects were Riyadh heat, JPM, gold, Saudi consumer prices, Moon phases, sunspots, Japanese earthquakes, US rulemaking and Suez shipping. Riyadh returned two models, seven local dates and a 1991–2020 climatology. Saudi prices named four sources. Live email sign-in reported configured. The app and theory repository links opened successfully.

The full isolated handler sweep checked all 229 choices. Of these, 189 produced forecasts and 40 returned the documented liquidity refusal. Every nonfinancial choice issued, covering 13 weather selections including a custom place, six earthquake and rulemaking selections, eight commodities, four shipping routes, 121 economies, the Sun and the Moon. All 75 market choices remained in the menu. The 13 copper-eligible instruments agreed with the published gate. All counts refer to this data snapshot.

The recorder captured 715 distinct public URLs across 30 domains and verified every recorded payload by SHA-256. Of these, 641 returned HTTP 200. The remaining 74 were unavailable to the recorder, including 73 GDELT contextual news requests and the Canadian private-sector survey index. The dated Canadian reference was available separately. A missing contextual source supplied no observations. Required source and liquidity checks stayed in force.

## Accounts and copper

The isolated account test ran 400 distinct user journeys in sequence through 15,724 application requests. It captured 1,111 messages in memory. All 400 returned to their accounts. Of the new users, 200 verified from a different browser. The suite included 100 two-request races to confirm the same reservation, 100 expired quotes, 50 visits that reached a zero available balance and 50 email-confirmed account deletions. It also covered cancellation, unavailable research, revoking an older link, switching wallets and saving a guest forecast. No real email left the harness.

The privacy tests used synthetic accounts to check randomized AES-256-GCM encryption, binding each ciphertext to its wallet, rejection of an incorrect key and keyed email lookup. The running application needs its decryption key to send requested mail. Database contents and production recipients were outside the audit.

A separate 400-signup burst shared a single network address. Sixty requests succeeded immediately. The other 340 encountered the temporary request limit. All 400 verified across seven waves with one simulated minute between waves. Shared Wi-Fi can therefore slow a burst of signups. It does not permanently exclude another person's email.

An additional concurrency test started actions on 400 different verified wallets together. It measured up to 650 handler invocations awaiting completion at once across the 400 accounts. Eight groups exercised status reads, reopening a receipt and reading settings, opting into notices, cancelling a quote, confirming and retrying, simultaneous repeat submissions, declining then accepting the terms, and competing reservations. Of 750 mixed-phase requests, 650 succeeded, 50 correctly rejected unchecked terms, and 50 correctly refused a third reservation. Every one of the original 800 copper was accounted for at the end: 550 available and 250 held for 250 distinct jobs. All 50 stored receipts reopened and all 50 consent changes persisted. This single-process test uses in-memory SQLite. Production hosting throughput requires a separate measurement.

A further 300-user replay used the checksummed public recordings for 7,852 application requests. All 300 distinct email links verified. The suite reopened 250 saved previews, repeated 32 paid confirmations without duplicate holds, blocked 11 attempts to overspend and recovered from 50 simulated data outages. Three simultaneous quotes competing for a two-copper wallet produced two holds and one refusal. It also restored 100 sets of preferences, exported 100 histories and revoked the deleted accounts' sessions.

TypeScript passed. All 340 JavaScript tests and 15 storage tests passed. To repeat the account checks, run `node scripts/qa/check-400-accounts.mjs` for varied journeys, `node scripts/simulate-users.mjs --signup-burst-only` for simultaneous signups, and `node scripts/qa/check-400-concurrent.mjs` for overlapping wallet actions.

Four Chromium suites passed. They exercised links opened in a second browser, account switching, email-confirmed deletion and session revocation, daily and weekly preferences, all eleven copper reservation scenarios, and all ten Explore branches. The guest and wallet headers were checked at 320, 375 and 1280 pixels. These browser fixtures intercept mail. They do not measure a person's comprehension or delivery to a physical iPhone.

An accessibility scan found that the logo link and wallet button carried names that differed from their visible labels. The fix derives their accessible names from the visible words, so someone operating the app by voice can say the text they see. A repeat scan of Explore, Previous predictions, Method and Settings returned zero automated violations across the eight tested combinations of screen, theme and account state.

## Email timing

Twenty consecutive completed dispatch steps on 29 November, from 18:49:12 to 21:23:03 UTC, all reported successful jobs. Their actual start and end times left 39 of 153 complete wall-clock minutes with no worker. Nineteen gaps lasted 83 to 489 seconds, with a median of 138 seconds. A successful job alone was insufficient evidence that the app could poll during every preferred minute. [Earlier dispatch](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/actions/runs/46309456686) · [Later dispatch](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/actions/runs/46310702952)

The revised worker runs for roughly 15–16 minutes, checks just inside the handoff minute, and leaves read-only checks in a separate queue. Replaying the 20 observed arrival offsets with 12 seconds of startup time covered all 153 minutes. This replay measures scheduler coverage. Longer platform delays can still miss a slot. The provider controls final inbox arrival. The audit sent no test message to a live mailbox. Opt-in, preferred-minute and rolling 24-hour rules still apply. [Timing regression tests](../tests/dispatch-poller.test.mjs) · [Operating schedule](DEMO_OPERATIONS.md)

At 21:42 UTC on 29 November, Google's and Cloudflare's public resolvers both returned the Resend DKIM record and the expected return-path SPF and MX records for the sending subdomain. Neither resolver returned a DMARC policy for `mail.enecessity.io` or its parent. The read-only production sender authorization check passed. These observations leave individual mailbox delivery unconfirmed. [Resend sender authentication](https://resend.com/docs/dashboard/domains/dmarc)

The public market and weather refresh last completed successfully on 29 November. Its next scheduled check is 06:17 Riyadh on 30 November. The separate, twice-daily research and settlement worker was active with its next run due at 07:56. The previous owner's aggregate check reported two research jobs still runnable. This audit did not start an extra production settlement cycle or inspect either job. Synthetic lifecycle checks below exercise the application independently of that queue. [Public refresh run](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/actions/runs/46298961763)

## Unattended research capacity

One isolated SPDR Gold Shares (GLD) reservation issued after 602.756 seconds of real elapsed time. It logged 601.379 seconds of active work and 4,548 sensitivity replays. It kept the accepted reference close, original cutoff and source and receipt hashes. The wallet moved from two available copper to one available and one held. No forecast or settlement was issued early.

All four audit stages passed. The input included 1,080 price observations and 658 aligned feature rows across 15 domains. There were 23 resolved comparable target closes and 17 met both historical eligibility criteria. At this lead, GLD's historical point error was 5.992% for ENT, 5.988% for the matched regression and 4.213% for unchanged close. ENT and the matched regression each captured 17 of the 23 closes in their ranges, versus 15 for unchanged close. Repeated sensitivity checks on these observations are not new real-world outcomes. The new forecast targets the 15 December US trading session. Its realized score will depend on the verified close.

Each issued copper forecast requires at least ten minutes of credited research. Four hundred full jobs would therefore need at least 4,000 minutes of credited work. The linked automation has two shared 20-minute windows per day and advances jobs sequentially. Signed-in browsers can request additional work while open. The 400-account tests establish wallet behavior under contention. They do not demonstrate capacity for 400 simultaneous unattended forecasts. Under that load, jobs can reach their 72-hour deadline and return copper. [Queue implementation](../lib/server/demo-research.ts)

For a newly issued forecast, a verified close of 100 and an estimate of 130 produce a score of exactly 70%. The settlement uses the original terms and the unrounded score. At 70% or above the token is consumed. Below 70% it returns. A missing closing observation leaves the token held pending verification. This settlement threshold permits a 30% point error. Claims of predictive skill require a separate evaluation against the baselines.

## Research coverage and predictive performance

The app's 60 pinned ENT source entries matched the upstream tree by path, size, mode and Git blob ID. The public financial envelope passed the app's validator. All four Nasdaq source-body hashes and all twelve named weather-location receipts matched. These checks verify that the files match their recorded versions. Forecast quality requires a separate comparison with the eventual outcome. [ENT source manifest](../public/ent-bundle/manifest.json) · [Methods by domain](ENT_DOMAIN_METHODS.md)

The prediction method varies with the question. Markets evaluate a fitted threshold, decaying persistence and matched controls. Heat forecasts compare two weather models with a seasonally matched local threshold. Moon phases come from a NASA ephemeris. A correct phase lookup therefore contributes no evidence for ENT's predictive skill in markets or weather.

All 75 financial options remained visible. On the audited publication, 35 passed the evidence gates for a measured result, and 13 also qualified for copper. The other 40 fell below the minimum median daily turnover of $1 million. In the sealed 29 November benchmark, each scored instrument supplied 13–23 resolved target closes. In mean absolute percentage error, ENT beat the matched regression on 17 of 35 instruments, the unchanged close on 3, and both on 2 (DOGE and SUI). Giving each instrument equal weight yielded 7.69% error for ENT and 6.57% for unchanged close. Several instruments share the same target dates and market shocks. [Sealed 29 November score file](../public/validation/market-accuracy-2026-11-29-expanded.json) · [Market method and baselines](ENT_MARKET_MODEL.md)

ETH illustrates why the comparison matters. On 21 historical cases ENT had 10.95% error, unchanged close 8.05%, and the matched regression 10.98%. On JPM's 23 cases, the three errors were 3.43%, 3.57% and 3.42%, respectively. All three ETH ranges included 16 of 21 closes. These are retrospective results. The revised interface shows actual hits and misses first and describes the approximate 95% interval as uncertainty in that historical rate. It also acknowledges that related cases can widen uncertainty.

At both 320 and 1280 pixels, Chromium rendered the counts before the interval, with no clipped lines or horizontal overflow. The cases exercised were ETH (16 hits, five misses), JPM (18, five), archived gold (24, twelve), and Japanese magnitude-five-or-greater earthquakes (46, six). The market and commodity displays use whole percentage points. The event display rounds outward to the nearest 20 percentage points.

## Did broader research improve the forecast range?

The paired replay compared all three methods on the same 734 historical instrument-windows across 100 distinct closing dates. The source-tape hashes, sample sizes, ENT hit counts and all three point-error values reproduced for all 35 measured instruments. All ranges targeted 80% coverage. The table gives each instrument equal weight. Width is a share of the price at the start of the forecast. Lower interval loss rewards a narrower range while penalizing every miss in proportion to its distance from the nearest boundary.

| Method | Observed coverage | Mean width | Mean interval loss |
| --- | ---: | ---: | ---: |
| ENT | 70.67% | 22.99% | 0.4608 |
| Matched regression | 70.28% | 23.05% | 0.4599 |
| Unchanged close | 67.89% | 18.48% | 0.4251 |

ENT achieved lower interval loss than matched regression on 16 of 35 instruments and lower loss than unchanged close on six. It beat both on three (DOGE, GLD and QNT). Only DOGE beat both controls on both point error and interval loss. Instruments share market shocks and target dates, and selecting a winner after this comparison introduces selection bias. The higher average hit rate came with wider ranges than the unchanged-close baseline. All three methods fell short of nominal coverage on these historical windows.

The dated case evidence contains normalized widths, miss distances and point errors. To check the table offline from the repository root, run `node scripts/qa/check-market-intervals.mjs verify public/validation/market-accuracy-2026-11-29-expanded.json`. Continuous integration repeats this check. Rebuilding the case evidence itself requires the matching dated provider recordings. [Per-instrument results](../public/validation/market-intervals-2026-11-29.json) · [734 paired cases](../public/validation/market-intervals-2026-11-29-cases.json)

For a prospective test of superiority, freeze each forecast, both baselines, its sources and its closing rule before the target. Score point error, interval coverage and interval width on the same outcomes. Publish coverage of the entire menu alongside performance on issued forecasts. Report results by domain and nonoverlapping target-date blocks, accounting for shared shocks across instruments. Include outages and abstentions. This audit supplies no prospective result or general accuracy advantage.
