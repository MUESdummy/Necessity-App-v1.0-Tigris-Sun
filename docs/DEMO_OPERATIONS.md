# Signed-in copper demo operations

Visitors can try one forecast in Markets or Global events. A persistent browser cookie remembers anonymous demo use. A separate session cookie controls access to that browser’s result. Clearing cookies or using a new browser creates a new anonymous identity. An anonymous demo therefore limits browsers, while a signed-in demo limits verified email accounts. A failed calculation releases the allowance. Reopening a completed selection returns the original saved forecast.

### Email sign-in and returning users

Visitors request a sign-in link at `/sign-in`. The link can open in a different browser or device and expires after ten minutes. The single-use secret travels in the URL fragment. The app displays the destination address and waits for explicit confirmation. If a different wallet is already open, the visitor can keep that wallet or explicitly switch. Switching revokes the previous session in this browser and preserves the account and its sessions on other devices. A shared IP address can serve multiple independent wallets. Keep click and open tracking disabled on the transactional sending domain. On shared devices, signing out in Settings revokes the account session and clears the browser’s private receipt key. Browsers that restore session cookies may preserve them across restart. The server expires account sessions after seven days.

Configure `RESEND_API_KEY`, a provider-verified `MAIL_FROM`, and a stable independent `EMAIL_PRIVACY_KEY` in the hosting environment. Generate the key using `openssl rand -hex 32` and keep a protected backup. The Worker derives separate address-lookup and encryption keys. It stores one AES-256-GCM encrypted address bound to its wallet and a keyed lookup tag. Session records carry only the owning wallet ID and session metadata. Existing plaintext contacts convert when used and in bounded maintenance batches. Previously issued codes are accepted by the older client until their original expiry. Apply that configuration to the deployed worker. Public access to the Site must permit anonymous HTTPS visits before email verification. `GET /api/auth/email` reports whether the required configuration is present. A browser with an existing challenge cookie can also check whether its link is still pending. End-to-end delivery requires a successful link request and confirmation in a consenting visitor’s inbox. With email delivery unconfigured, anonymous previews work and the sign-in page explains why sign-in is unavailable.

Each verified email account receives a one-time grant of two copper tokens. Using or saving the free preview leaves the token balance intact. Returning visitors who verify the same email recover their wallet, including existing reservations, prior usage and receipts. A visitor may explicitly choose to save this browser’s preview to the account. This choice starts unchecked and requires opening the link in the browser holding that preview. If the account already has a saved preview, the visitor can download the browser’s separate result.

### Copper research and settlement

**Confirming reserves one copper immediately for a market and an exact closing date. The copper reading requires at least ten minutes of measured research and records how sensitive its estimate is to the evidence.**

1. The free account check identifies the reference close, target close, deadline to accept, and results on earlier forecast windows. At least 70% of earlier closes must have met both historical eligibility conditions in the same case: the close fell inside the issued range and was within 12% of the estimate. The app also reports each rate separately and uses the counts before rounding. Each full-data replay during paid research must keep meeting the joint 70% floor. These percentages describe earlier forecasts. Replaying the same historical windows adds no new observed outcomes.
2. After accepting the terms, the visitor reviews the exact closing date and 12-day or 12-trading-session forecast window in a confirmation dialog. Cancel leaves the balance intact. Confirm takes one copper out of the available balance. The server saves the evidence used for the quoted target and venue. Confirming before the quote expires attaches this evidence to the reservation, so later market closes cannot replace the agreed inputs. The research clock starts with confirmation. Paid research replays historical forecasts under different simulated thresholds and with individual groups of inputs removed. Research advances in resumable steps. The recorded time covers completed research and saving its results. Idle time between steps does not count. A slower source can increase the measured time. The longer analysis provides a record of these tests. An improvement in future accuracy requires observed outcomes.
3. The forecast becomes available in **Previous predictions** on the same account after the time and evidence requirements pass. Closing the app preserves the job. The signed-in app can request another step while open. When the app is closed, progress depends on the linked maintenance worker. Ten minutes is the minimum research time. An unattended job may wait days for the next scheduled run and can reach its deadline before a forecast is ready. If the original window, evidence or required checks cannot be verified, the app releases the reservation. A job expires at the earlier of its target close or 72 hours after confirmation. The next processing attempt releases an expired reservation.
4. After maturity the worker verifies the exact target close at the original venue. For a new v5 reading, realized price accuracy is `100 × max(0, 1 − abs(estimate − verified_close) / verified_close)`. The unrounded score determines settlement. At 70% or higher the reserved copper is used. Below 70% it is returned. For example, an estimate of 130 and a verified close of 100 score exactly 70%. A missing or ambiguous close keeps the reading pending and the original reservation intact. Older v4 readings and v4 jobs already underway keep their recorded joint range and ±12% rule. Earlier single-tolerance receipts retain their original rule.

The confirmation dialog previews the available balance after reserving one copper. After confirmation the wallet reports the available and reserved counts returned by the server. Settlement moves a held token to used or returns it to the available balance. Lifetime returns distinguish pre-issue release from post-close refund. The activity list opens on held and recent items. Older/newer controls page through the same account’s saved receipts and research jobs, up to 24 of each per page. The saved record includes its target cutoff, model estimate and outcome source when verified. The countdown uses the verification cutoff for the target session. The app checks overdue readings on return and while an authenticated tab is open. Purchase of additional copper is currently unavailable. Silver (24 days) and gold (48 days) are planned for after beta when token purchasing opens. Greater accuracy at longer windows is a goal awaiting testing.

Each receipt is saved in the wallet. For new email-enabled forecasts, the account holder can independently enable ready, copper return, verified result using copper, and weekly progress emails. All four start off. A return includes both pre-issue releases and refunds after a verified close. Weekly updates start seven days after the later of confirmation and opt-in, then run until the closing cutoff. They briefly explain what the reserved copper is doing and when the closing price will be checked. Detailed research stays in the wallet. Across all forecasts and notice types, optional email is limited to one per account in any rolling 24 hours. A provider response lost in transit also starts the cooldown. Sign-in and account-security messages are sent on request. Wallet-only forecasts remain private to the wallet. Earlier email-enabled receipts retain their original notices, including the closing reminder, until the visitor disables original emails in the wallet.

The worker rechecks consent and the current receipt state just before provider dispatch. Turning off an update removes matching unsent work. The mail outbox records provider acceptance independently of copper settlement. The verified account alone can read or update its choices at `/api/demo/preferences`. A POST takes one `kind` (ready, refund, result, weekly, or legacy) and a boolean `enabled`.

The scheduled worker verifies exact target observations and settles due credits regardless of email configuration. The application authenticates wallet requests using its server-issued email session cookie. A signed-in owner can request a deletion link in Settings. The link expires after ten minutes and opens a review page on any device. Only the final confirmation deletes the account and revokes its sessions. Email delivery must be available to issue a link.

## Public forecast routes

Explore initializes the visitor’s cookies before issuing a forecast. Forecast requests use POST, the matching Origin and JSON content type. Public menus and retrospective checks can be opened before spending the demo. Reopening Previous predictions reads the saved receipt. Each new forecast response identifies the target and its evidence or explains why the calculation could not finish.

| User action | Route and selection |
| --- | --- |
| Browse supported shares, ETFs or crypto | `GET /api/trial/markets` |
| Check earlier market outcomes | `POST /api/trial/history-check` with an `instrument` |
| Run a listed or crypto price forecast | `POST /api/trial/explore` with an `instrument` |
| Browse commodity benchmarks or run one | `GET /api/commodities` for the catalog, `POST /api/commodities?target=…` for the selection |
| Run a shipping, earthquake or regulatory forecast | `POST /api/geopolitics?route=…` for shipping, `POST /api/events?target=…` for earthquake or document counts |
| Check heat, sunspots or lunar phases | `POST /api/weather?target=…` for temperature, `POST /api/sky?target=sunspots` or `moon` for solar activity or the lunar calendar |
| Browse economies or run a cost-of-living forecast | `GET /api/economic-outlook` for the catalog, `POST /api/economic-outlook` with a listed `country` code |
| Reopen a demo result | `GET /api/demo/preview` with the visitor’s current session |
| Sign in or out | `POST /api/auth/email` with `request`, `verify` or `logout` as the action |
| View an account, request copper research or advance a pending job | `GET /api/demo` for the wallet and job status, `POST /api/demo` with `enroll`, `quote`, `confirm` or `advance` as the action |

## Unattended research, settlement and notices

Use the Site owner connection and a linked automation. Get the linked Site and its current service access. The operational HTTP origin is the live Site returned by the platform. Send the service credential only to that origin as OAI-Sites-Authorization, using hidden input and never logging tokens. All requests below are POST /api/demo/maintenance with JSON content type and the matching Origin header.

1. Send {"action":"prepare"}. It reveals no authorization and makes no settlement changes.
2. Through the **owner's Sites database API**, find the DB binding and read the single row of demo_ticks; use the unexpired ticket only in memory. Do not print it in automation output. No account, forecast or email table needs to be read by the automation.
3. Send {"action":"run","ticket":<ticket>}. This single use ticket expires after three minutes. Only a holder of administrative database access can redeem it. The worker selects due records, verifies original-source closes, sends eligible notices, and advances pending research. The caller supplies only the ticket.
4. Check `completed` and the aggregate settlement, mail and research counts. Do not retry an already successful ticket. A transient provider or feed failure is retried on a later run. Never log emails or retry failures by sending manual messages.

When the authorized run reports runnable research, the same scheduled invocation can continue in bounded steps. Wait at least 60 seconds after the full settlement run. For each further step, prepare a fresh ticket, read only row 1 of `demo_ticks` as above, then post `{"action":"research","ticket":<fresh ticket>}` to the same route. This action advances research alone and preserves the timestamp of the last full run. Inspect only `completed` and aggregate `research` counts such as `runnable`, `issued`, `released`, and `activeMsAdded`. Stop when no job is runnable or the scheduled invocation reaches its time budget. The next scheduled run resumes any outstanding jobs. If a worker reports unavailable research, or repeated runs show runnable jobs with no advances, surface the aggregate failure for review.

The linked automation is scheduled for Fridays and Sundays at 19:56 in Asia/Riyadh. Retain it across revisions and verify the link on each deployment. Older v1/v2 guest receipts have no new escrow or email contract.

## Build and verify

Install Node 22.13 or later, Python 3, Git and the pnpm version in package.json. Run these checks from the source checkout.

```sh
pnpm install --frozen-lockfile
node --experimental-strip-types --test tests/*.test.mjs
python3 -m unittest discover -s tests -p '*test*.py'
node node_modules/typescript/bin/tsc --noEmit
pnpm build
```

For development run `pnpm dev`. A deployed Worker needs HTTPS, the D1 binding named DB and the checked-in migrations applied in order. Use local test mail for isolated simulations. Configure production sender credentials through the host as described in [.env.example](../.env.example). Independent deployments must supply their own bindings and access configuration.

To exercise a paid research job on a real clock, choose a market that qualifies under the current historical tests. For example, run `node --use-env-proxy scripts/qa/check-copper-clock.mjs /tmp/necessity-copper-recordings GLD --capture`. The check creates a synthetic wallet in memory and captures only public provider responses in that directory. Omit `--capture` to use existing checksummed recordings for the current date. The script verifies that a completed reading meets both ten-minute requirements, uses its original reference and target, and remains reserved until the verified close. If research releases the copper, it checks the restored balance and reports the reason.

Each build packages the same portable source into a ZIP and a single-commit Git bundle under `public/source/`. The bundle can be cloned offline with `git clone --branch main necessity-source.bundle necessity`. The source includes tests, lockfile, adapters, schema, migrations and the build configuration. Customer records, deployment credentials and runtime state are excluded. Original application code is MIT licensed. Third-party assets retain their own licenses.
