# Signed-in copper demo operations

Visitors can try one forecast in Markets or Global events. A persistent browser cookie remembers anonymous demo use. A separate session cookie controls access to that browser’s result. Clearing cookies or using a new browser creates a new anonymous identity. An anonymous demo therefore limits browsers, while a signed-in demo limits verified email accounts. A failed calculation releases the allowance. Reopening a completed selection returns the original saved forecast.

### Email sign-in and returning users

On a public Site visitors go to `/sign-in` and request an eight-digit code. The same browser must present the code within ten minutes. Five attempts are allowed. On shared devices, visitors can sign out in Settings to revoke the account session and clear the browser’s private receipt key. Browsers that restore session cookies may preserve them across restart. The server expires account sessions after seven days.

Configure `RESEND_API_KEY` and a provider-verified `MAIL_FROM` in the hosting environment. Apply that configuration to the deployed worker. Public access to the Site must permit anonymous HTTPS visits before email verification. `GET /api/auth/email` exposes only a configuration flag. A true flag confirms both settings are present. End-to-end delivery requires a successful code request and verification in a consenting visitor’s inbox. With email delivery unconfigured, anonymous previews work and the sign-in page explains why sign-in is unavailable.

Each verified email account receives a one-time grant of two copper tokens. Using or saving the free preview leaves the token balance intact. Returning visitors who verify the same email recover their wallet, including existing reservations, prior usage and receipts. A visitor may explicitly choose to save this browser’s preview to the account. This choice starts unchecked. If the account already has a saved preview, the visitor can download the browser’s separate result.

### Copper research and settlement

**Confirming reserves one copper immediately for a market and an exact closing date. The copper reading requires at least ten minutes of measured research and records how sensitive its estimate is to the evidence.**

1. The free account check identifies the reference close, target close, deadline to accept, and results on earlier forecast windows. At least 70% of earlier closes must have met both settlement conditions in the same case: the close fell inside the issued range and was within 12% of the estimate. The app also reports each rate separately and uses the counts before rounding. Each full-data replay during paid research must keep meeting the joint 70% floor. These percentages describe earlier forecasts. Replaying the same historical windows adds no new observed outcomes.
2. Confirmation takes the copper out of the available balance. The server gathers the evidence for the agreed target and venue, saves it, and replays historical forecasts under different simulated thresholds and with individual groups of inputs removed. Research advances in resumable steps. The recorded time covers completed research and saving its results. Idle time between steps does not count. A slower source can increase the measured time. The longer analysis provides a record of these tests. An improvement in future accuracy requires observed outcomes.
3. The forecast becomes available in **Previous predictions** on the same account after the time and evidence requirements pass. Closing the app preserves the job. The signed-in app can request another step while open. When the app is closed, progress depends on the linked maintenance worker. Ten minutes is the minimum research time. The initial wait for the hourly worker, processing other jobs and the gaps between processing steps can extend delivery by hours. If the original window, evidence or required checks cannot be verified, the app releases the reservation. A job expires at the earlier of its target close or 72 hours after confirmation. The next processing attempt releases an expired reservation.
4. After maturity the worker checks the exact close at the original venue. It returns copper if the close is outside the issued range **or** more than 12% away from the point estimate, measured against that estimate. A close meeting both tests consumes the copper. Both boundaries are inclusive. A missing closing observation leaves an issued forecast pending. A forecast issued under earlier terms keeps its original settlement rule.

The wallet shows starting copper, current available, reserved and used tokens. Lifetime return counts distinguish research that ended before issue from forecasts that missed at settlement. The activity list displays up to 24 recent research requests and 24 issued receipts. A return makes a token available again.

Wallet delivery stores the reading on the verified account independently of the notification preference. With a configured sender, a visitor can opt into an email when the reading is ready, a reminder due 24 hours before maturity, and the verified result. Wallet-only delivery queues no email. Existing mandatory-email and opt-in receipts retain the notices in their original terms. Provider acceptance is recorded separately from verification that a message reached an inbox.

The scheduled worker verifies exact target observations and settles due credits regardless of email configuration. The application authenticates wallet requests using its server-issued email session cookie. Deletion uses an emailed code when transactional mail and DELETE_CODE_SECRET are configured. Otherwise, the signed-in visitor confirms a short-lived, account-bound deletion challenge in the app by entering their verified email and DELETE. This fallback confirms intent within the authenticated session.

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

When the authorized run reports runnable research, the same scheduled invocation can continue in bounded steps. Wait at least 60 seconds after the full settlement run. For each further step, prepare a fresh ticket, read only row 1 of `demo_ticks` as above, then post `{"action":"research","ticket":<fresh ticket>}` to the same route. This action advances research alone and preserves the timestamp of the last full run. Inspect only `completed` and aggregate `research` counts such as `runnable`, `issued`, `released`, and `activeMsAdded`. Stop when no job is runnable or the scheduled invocation reaches its time budget. The next hourly run resumes any outstanding jobs. If a worker reports unavailable research, or repeated runs show runnable jobs with no advances, surface the aggregate failure for review.

The linked automation currently runs hourly. Retain it across revisions and verify the link on each deployment. Older v1/v2 guest receipts have no new escrow or email contract.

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

Each build packages the same portable source into a ZIP and a single-commit Git bundle under `public/source/`. The bundle can be cloned offline with `git clone --branch main necessity-source.bundle necessity`. The source includes tests, lockfile, adapters, schema, migrations and the build configuration. Customer records, deployment credentials and runtime state are excluded. Original application code is MIT licensed. Third-party assets retain their own licenses.
