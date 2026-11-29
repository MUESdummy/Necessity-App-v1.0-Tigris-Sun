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

The beta grants starter copper per verified email account. It does not enforce a permanent one-account-per-IP limit. Unattended jobs have a 72-hour deadline. At the time of this review, the Friday/Sunday processing schedule left a five-day gap for a visitor who closed the app. [Operational details](DEMO_OPERATIONS.md)

A separate GLD copper reservation ran on an unmodified clock. It performed 3,756 historical refits and issued after 600.741 seconds of measured research (601.630 seconds elapsed). The original reference, closing date and reserved token were preserved. This verifies a single job in isolation. Throughput for hundreds of simultaneous paid jobs and its future closing-price accuracy remain unmeasured. [Clock check](../scripts/qa/check-copper-clock.mjs)

## What the research supports

The 31 issuing market forecasts used 14–17 measured series from 6–8 input families and 720–1,080 price observations each. The evaluation included 13–23 held-out target closes per instrument. Several optional news lookups were unavailable. Related series can respond to the same shock, and present-day source histories may contain revisions.

The ENT features reduced historical point error against the same model with those features removed for 16 of 31 markets. They beat both that comparison and simply repeating the last close for two. In gold, the predicted range contained 57 of 75 later prices with the structural features and 58 of 75 without them at the same width. This evidence supports testing a hypothesis. Broad predictive superiority remains unproven. [Dated comparisons](../public/validation/domain-comparisons.json)

The application identifies where it fits a support-to-disruption threshold and decaying memory, where it tests a narrower persistence rule, and where it displays an external prediction or timetable. The lunar calendar comes from NASA. Weather compares independent model runs against local climatology, with shared inputs limiting their independence as evidence. [Field-by-field methods and links to the ENT papers](ENT_DOMAIN_METHODS.md)

## Reproduce

Run `npm run check` for the offline types, model, API and database tests. Run `node --use-env-proxy scripts/simulate-users.mjs /tmp/necessity-public-recordings --all-options` with current public-provider access for the catalog and signup campaign. The directory holds public feed recordings. Test identities and mail stay isolated. Provider revisions and measured turnover can change the counts in a later run.
