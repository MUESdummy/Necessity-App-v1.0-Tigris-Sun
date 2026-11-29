# Beta audit · 30 November 2026, Riyadh

## Live checks

Nine fresh anonymous sessions issued a forecast on the public domain. Each reopened the same receipt and enforced the one-forecast guest allowance. The subjects were Riyadh heat, JPM, gold, Saudi consumer prices, Moon phases, sunspots, Japanese earthquakes, US rulemaking and Suez shipping. Riyadh returned two models, seven local dates and a 1991–2020 climatology. Saudi prices named four sources. Live email sign-in reported configured. The app and theory repository links opened successfully.

## Accounts and copper

The isolated account test ran 400 distinct users through 15,724 application requests. It captured 1,111 messages in memory. All 400 returned to their accounts. Of the new users, 200 verified from a different browser. The suite included 100 simultaneous duplicate reservation confirmations, 100 expired quotes, 50 visits that reached a zero available balance and 50 email-confirmed account deletions. It also covered cancellation, unavailable research, revoking an older link, switching wallets and saving a guest forecast. No real email left the harness.

A separate 400-signup burst shared a single network address. Sixty requests succeeded immediately. The other 340 encountered the temporary request limit. All 400 verified across seven waves with one simulated minute between waves. Shared Wi-Fi can therefore slow a burst of signups. It does not permanently exclude another person's email.

TypeScript passed. All 340 JavaScript tests and 15 storage tests passed. To repeat the account checks, run `node scripts/qa/check-400-accounts.mjs` and `node scripts/simulate-users.mjs --signup-burst-only`.

Four Chromium suites passed. They exercised links opened in a second browser, account switching, email-confirmed deletion and session revocation, daily and weekly preferences, all eleven copper reservation scenarios, and all ten Explore branches. The guest and wallet headers were checked at 320, 375 and 1280 pixels. These browser fixtures intercept mail. They do not measure a person's comprehension or delivery to a physical iPhone.

## Email timing

Twenty consecutive completed dispatch steps on 29 November, from 18:49:12 to 21:23:03 UTC, all reported successful jobs. Their actual start and end times left 39 of 153 complete wall-clock minutes with no worker. Nineteen gaps lasted 83 to 489 seconds, with a median of 138 seconds. A successful job alone was insufficient evidence that the app could poll during every preferred minute. [Earlier dispatch](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/actions/runs/46309456686) · [Later dispatch](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/actions/runs/46310702952)

The revised worker runs for roughly 15–16 minutes, checks just inside the handoff minute, and leaves read-only checks in a separate queue. Replaying the 20 observed arrival offsets with 12 seconds of startup time covered all 153 minutes. This replay measures scheduler coverage. Longer platform delays can still miss a slot. The provider controls final inbox arrival. The audit sent no test message to a live mailbox. Opt-in, preferred-minute and rolling 24-hour rules still apply. [Timing regression tests](../tests/dispatch-poller.test.mjs) · [Operating schedule](DEMO_OPERATIONS.md)

## Research coverage and predictive performance

The app's 60 pinned ENT source entries matched the upstream tree by path, size, mode and Git blob ID. The public financial envelope passed the app's validator. All four Nasdaq source-body hashes and all twelve named weather-location receipts matched. These checks establish the identity of the inputs. Forecast quality requires a separate comparison with the eventual outcome. [ENT source manifest](../public/ent-bundle/manifest.json) · [Methods by domain](ENT_DOMAIN_METHODS.md)

All 75 financial options remained visible. On the audited publication, 35 passed the evidence gates for a measured result, and 13 also qualified for copper. The other 40 fell below the minimum median daily turnover of $1 million. Each scored instrument supplied 13–23 resolved target closes. In mean absolute percentage error, ENT beat the matched regression on 17 of 35 instruments, the unchanged close on 3, and both on 2 (DOGE and SUI). Giving each instrument equal weight yielded 7.69% error for ENT and 6.57% for unchanged close. Several instruments share the same target dates and market shocks. [Market method and baselines](ENT_MARKET_MODEL.md)

ETH illustrates why the comparison matters. On 21 historical cases ENT had 10.95% error, unchanged close 8.05%, and the matched regression 10.98%. On JPM's 23 cases, the three errors were 3.43%, 3.57% and 3.42%, respectively. All three ETH ranges included 16 of 21 closes. These are retrospective results. The revised interface shows actual hits and misses first and describes the approximate 95% interval as uncertainty in that historical rate. It also acknowledges that related cases can widen uncertainty.

For a prospective test of superiority, freeze each forecast, both baselines, its sources and its closing rule before the target. Score point error, interval coverage and interval width on the same outcomes. Publish coverage of the entire menu alongside performance on issued forecasts. Report results by domain and independent target dates, including outages and abstentions. This audit supplies no prospective result or general accuracy advantage.
