# eNecessity beta checks · 29 November 2026

The audit exercised the ten branches in Explore. Each successful forecast was checked for the selected subject, dates, units and supporting observations. Unavailable evidence was tested separately. The tests ran against the application's route handlers and a fresh, isolated database. Provider responses were captured from public sources and checked by hash on replay.

| Selection | Tried | Result issued | Withheld |
|---|---:|---:|---:|
| Listed companies, ETFs and crypto pairs | 71 | 31 | 40 |
| Commodity benchmarks | 8 | 8 | 0 |
| Cost-of-living forecasts | 121 | 121 | 0 |
| Weather presets and a custom location | 13 | 13 | 0 |
| Earthquake regions and rulemaking agencies | 6 | 6 | 0 |
| Shipping routes | 4 | 4 | 0 |
| Sunspots and lunar phases | 2 | 2 | 0 |
| **Total** | **225** | **185** | **40** |

All 55 crypto pairs, 13 ETFs and three stocks were visible. Each of the 40 withheld pairs traded below the model’s minimum of $1 million in median daily turnover over 30 completed days. Their names stay in the menu for a fresh check. An unsuccessful lookup preserves the visitor’s allowance.

After deployment, a signed-out visitor on the custom domain opened Riyadh’s seven daily results for 30 November to 6 December, then reopened the same readings and source timestamp in Previous predictions. The visitor counted all 71 instruments in the public menus. The public sign-in form enabled its verification action. Weather and sign-in fit a 337-pixel-wide viewport. [Open the beta](https://enecessity.io/)

## What was repaired

- Riyadh’s weather lookup could fail after local midnight. The app now selects the next seven local dates from a validated nine-day provider response and can reuse a recent copy during an outage. All 12 cities passed with live sources and again with the providers offline. All 4,392 stored seasonal median/90th-percentile pairs matched a fresh calculation from 1991–2020 temperatures. Cairo’s invalid precipitation observation withheld the rain comparison alone. [Weather data](WEATHER_DATA.md)
- A daily job refreshes public weather records independently of Site deployment. If the Site’s live sources and local copies cannot supply a valid week, it checks the data branch for the selected city. The same 48-hour limit applies. The outage, partial-update and integrity tests brought the final offline suite to 290 Node checks, plus the 13 database tests. [Public refresh workflow](../.github/workflows/weather-data.yml)
- Missing currency history and gaps or duplicate entries in international share-price feeds could block eligible forecasts. Source identity, date, unit and exchange checks still apply. In Hong Kong the app fills a missing historical session only with corroborated observations. Settlement still requires the originally specified closing source. [Market data](ENT_MARKET_MODEL.md)
- The commodity picker used a different historical score from the range that visitors received. It now displays the dated replay for the issued range method. [Commodity methods](COMMODITIES.md)
- A copper job that first resumed after the next market close could lose its original reference data. Confirmation now attaches the evidence for the accepted quote to the reservation. The paid research clock starts at confirmation. [Copper operations](DEMO_OPERATIONS.md)

## Accounts and delivery

Each of 300 distinct simulated users verified an address and received exactly two starting copper. Half used the email link and half used the code. Across 7,369 application requests, 250 free results reopened correctly, 32 confirmed reservations resisted duplicate confirmation, 11 attempts to spend beyond the available balance were blocked, and deleting 50 accounts revoked their other sessions. The tests intercepted all mail. They exercise account behavior and message generation. Actual inbox placement requires confirmation from a consenting recipient.

A separate burst test requested 300 signups simultaneously. The service accepted 60 immediately and temporarily limited the other 240. All 300 verified across five waves with a simulated minute between retries. The email provider and clock were simulated in this burst. Run `node scripts/simulate-users.mjs --signup-burst-only` to repeat it.

The first published release for this review passed TypeScript, 286 Node checks and 13 database tests. GitHub then installed the locked dependencies in a fresh runner and passed the checks and signup burst there. [GitHub run](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/actions/runs/46232250595)

The beta grants starter copper per verified email account. It does not enforce a permanent one-account-per-IP limit. Unattended jobs have a 72-hour deadline. The original Friday/Sunday schedule left a five-day gap. The follow-up changed processing to daily at 19:56 Riyadh time so an unattended job gets a check within its deadline. Capacity for a sustained queue of paid jobs remains unmeasured. [Operational details](DEMO_OPERATIONS.md)

A separate GLD copper reservation ran on an unmodified clock. It performed 3,756 historical refits and issued after 600.741 seconds of measured research (601.630 seconds elapsed). The original reference, closing date and reserved token were preserved. This verifies a single job in isolation. Throughput for hundreds of simultaneous paid jobs and its future closing-price accuracy remain unmeasured. [Clock check](../scripts/qa/check-copper-clock.mjs)

## What the research supports

The 31 issuing market forecasts used 14–17 measured series from 6–8 input families and 720–1,080 price observations each. The evaluation included 13–23 held-out target closes per instrument. Several optional news lookups were unavailable. Related series can respond to the same shock, and present-day source histories may contain revisions.

The ENT features reduced historical point error against the same model with those features removed for 16 of 31 markets. They beat both that comparison and simply repeating the last close for two. In gold, the predicted range contained 57 of 75 later prices with the structural features and 58 of 75 without them at the same width. This evidence supports testing a hypothesis. Broad predictive superiority remains unproven. [Dated comparisons](../public/validation/domain-comparisons.json)

The application identifies where it fits a support-to-disruption threshold and decaying memory, where it tests a narrower persistence rule, and where it displays an external prediction or timetable. The lunar calendar comes from NASA. Weather compares independent model runs against local climatology, with shared inputs limiting their independence as evidence. [Field-by-field methods and links to the ENT papers](ENT_DOMAIN_METHODS.md)

## Link-only account and wallet follow-up

The owner supplied a screenshot of a delivered sign-in email. The old link required a cookie from the original browser and could strand someone opening the message from a mail app. The revised message opens a single-use link. The page names the account and asks for confirmation. A different open wallet can be kept or explicitly switched. Settings offers deletion as a separate, email-confirmed action. People using the same Wi-Fi can keep separate accounts.

The isolated follow-up exercised 400 verified email accounts sharing one simulated IP across 15,724 application requests. All 400 recovered their own wallets. The test used production route handlers, temporary databases, captured mail and synthetic market inputs.

| Journey | Observations |
|---|---|
| Email and account switching | 200 new users verified in a fresh browser. The test also exercised 50 partial links, 50 superseded links, 50 expired links and 50 deliberate account switches. |
| First forecast | 240 guest results and 160 included member forecasts. Of the guest results, 80 were transferred with consent in the original browser, 40 stayed private after a declined transfer and 120 remained in that browser following cross-browser sign-in. |
| Copper | 100 ineligible checks, 100 abandoned reviews, 200 requests without acceptance, 100 duplicate confirmation cases and 50 tests reaching zero available copper. Duplicate confirmations held exactly one copper each. |
| Account deletion | 50 owners confirmed deletion through an email link in a fresh browser. Both existing sessions were revoked in every case. |
| Simultaneous arrivals | A separate test submitted 400 new addresses at once. The temporary service limit allowed 60 immediately. All 400 eventually verified in seven simulated waves. There is no permanent account limit per IP. |

Run `node scripts/qa/check-400-accounts.mjs` for the varied journeys and `node scripts/simulate-users.mjs --signup-burst-only` for the separate arrival burst. The simulated users exercise different interaction paths. Measuring comprehension requires testing with people. The screenshot confirms delivery for the owner's earlier message. These simulations cannot establish deliverability to other mailboxes.

### Mobile and data checks

Chromium exercised account sign-in, switching, deletion and replay against the app’s real HTTPS handlers with captured email. The copper suite passed eleven reservation scenarios, including Back during a pending check, repeated confirmation, a lost response, an expired quote, and wallet-only retry when mail became unavailable. The retry held exactly one copper. At 320 × 568 the first copper action and the dialog controls fit on screen. Guest and signed-in flows passed at 320, 375 and 1280 pixels, including two tabs sharing a session. All ten Explore branches displayed their prediction window before submission.

All 12 published city records passed their integrity and timestamp checks. For Riyadh, both the live sources and the archived fallback produced seven dates from 30 November through 6 December. A later feed revision changed one model’s first-day high from 27.5 °C to 26.9 °C. Preserving the source timestamp matters when comparing results. Publicly reported comparison data matched the repository copies byte for byte.

That release used a daily 19:56 Riyadh wake-up. The follow-up cadence is recorded below. Its 20-minute processing budget is shared across pending jobs. The 400-account tests establish how accounts and reservations behave. Throughput for 400 simultaneous, fully researched copper forecasts is still unmeasured.

### Final catalog replay

The final sweep exercised all 225 selections against production handlers with an isolated database and 706 distinct public source URLs. It issued 185 results. All 40 remaining selections returned the documented low-trading-volume decision and stayed on the menu. Of the 31 financial instruments that issued a free forecast, 11 met the additional historical threshold for copper. The live custom domain served all 71 financial menu choices and all 121 economic choices. A separate 300-member link-only run made 7,852 isolated requests, including 32 duplicate reservation checks. All passed.

Upstream verification covered the 60 files in the pinned ENT repository, 23 wiki pages, both release PDFs and the archived manuscript. Their files and fingerprints establish the research version reviewed. The historical comparison measured point-error improvement over both comparison models on two of 31 scored financial markets. Five of the 121 economies had a published survey for the same annual window. The app labels missing or differently timed comparisons.

## Copper wallet and timing follow-up

The signed-in price result shows the instrument, venue, horizon, reference time and current balance directly after its plain-language reading. Chromium exercised this layout at 320, 375 and 1280 pixels, including the early reservation action and light/dark text contrast. After switching instruments in Explore, opening an earlier ETH result displayed its original venue and window without offering a reservation for the newly selected instrument. Eleven additional browser journeys verified confirmation, cancellation, expiry, tab/account changes, a lost response and email-to-wallet retry. Both confirmation dialogs displayed the dated outcome check and its UTC offset. For listed markets, tests distinguished the closing trading session from the next verification cutoff.

The enabled research automation has two scheduled wake-ups at 07:56 and 19:56 Riyadh. The public weather and financial workflow schedules separate refreshes at 03:17 and 15:17 UTC. A separate five-minute dispatcher is configured in source for opted-in messages, including daily or weekly progress at a preferred local time. A rolling 24-hour cap applies across optional forecast messages per account. Live dispatch readiness and actual inbox delivery require separate checks. [Operating details](DEMO_OPERATIONS.md)

The isolated account and burst checks were repeated. All 400 varied journeys passed across 15,724 handler requests with 1,111 intercepted messages, zero unexpected outbound requests and zero real emails. The separate burst admitted 60 of 400 first requests immediately and verified all 400 across seven waves. Neither campaign ran 400 full ten-minute research jobs. Repeated reservations by different users for the same instrument, source and target close share the same realized market observation. Counting them as independent outcomes would overstate predictive evidence. Accuracy comparisons still require prospectively frozen forecasts, distinct verified target closes and comparable baselines.

## Reproduce

Run `npm run check` for the offline types, model, API and database tests. Run `node --use-env-proxy scripts/simulate-users.mjs /tmp/necessity-public-recordings --all-options` with current public-provider access for the catalog and signup campaign. The directory holds public feed recordings. Test identities and mail stay isolated. Provider revisions and measured turnover can change the counts in a later run.
