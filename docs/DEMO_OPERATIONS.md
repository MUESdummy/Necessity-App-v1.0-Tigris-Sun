# Signed-in copper demo operations

Visitors can try one forecast in Markets or Global events. A persistent browser cookie remembers anonymous demo use. A separate session cookie controls access to that browser’s result. Clearing cookies or using a new browser creates a new anonymous identity. An anonymous demo therefore limits browsers, while a signed-in demo limits verified email accounts. A failed calculation releases the allowance. Reopening a completed selection returns the original saved forecast.

### Email sign-in and returning users

On a public Site visitors go to `/sign-in` and request an eight-digit code. The same browser must present the code within ten minutes. Five attempts are allowed. On shared devices, visitors can sign out in Settings to revoke the account session and clear the browser’s private receipt key. Browsers that restore session cookies may preserve them across restart. The server expires account sessions after seven days.

Configure `RESEND_API_KEY` and a provider-verified `MAIL_FROM` in the hosting environment. Apply that configuration to the deployed worker. Public access to the Site must permit anonymous HTTPS visits before email verification. `GET /api/auth/email` exposes only a configuration flag. A true flag confirms both settings are present. End-to-end delivery requires a successful code request and verification in a consenting visitor’s inbox. With email delivery unconfigured, anonymous previews work and the sign-in page explains why sign-in is unavailable.

Returning visitors who verify the email on an existing copper wallet recover its owner ID and earlier receipts. A visitor may explicitly choose to save the current browser’s demo to the verified account. This choice starts unchecked. If that account already has a saved demo or has used the new wallet’s copper, the account keeps its original result and balance. The signing-in visitor can download the browser’s separate forecast. A new wallet may use its welcome allowance for a free preview or a copper-backed market forecast. Earlier wallets keep their original credit terms.

Each confirmation freezes the current server quote and the selected delivery policy. In-app receipt delivery works independently of email. The optional email choice requires both RESEND_API_KEY and a provider-verified MAIL_FROM in hosting secrets. Unconfigured email, an expired or ineligible quote, or an unavailable data source cannot silently spend a credit on different terms. Reminder notices are due 24 hours before maturity. Result notices follow verification on the original venue. The legacy mandatory-email policy and new email opt-ins retain delivery. Wallet-only receipts never enqueue either message. A provider accepting a message only confirms provider acceptance.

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
| View a verified wallet or confirm copper use | `GET /api/demo` for the wallet, `POST /api/demo` with `enroll`, `quote` or `confirm` as the action |

## Unattended settlement

Use the Site owner connection and a linked automation. Get the linked Site and its current service access. The operational HTTP origin is the live Site returned by the platform. Send the service credential only to that origin as OAI-Sites-Authorization, using hidden input and never logging tokens. All requests below are POST /api/demo/maintenance with JSON content type and the matching Origin header.

1. Send {"action":"prepare"}. It reveals no authorization and makes no settlement changes.
2. Through the **owner's Sites database API**, find the DB binding and read the single row of demo_ticks; use the unexpired ticket only in memory. Do not print it in automation output. No account, forecast or email table needs to be read by the automation.
3. Send {"action":"run","ticket":<ticket>}. This single use ticket expires after three minutes. Only a holder of administrative database access can redeem it. The worker itself selects due rows, verifies exact closes and sends only to their enrolled recipients; callers cannot specify recipients, balances or prices.
4. Check completed, aggregate settlement counts and provider acceptance/retry counts. Do not retry an already successful ticket. A transient provider or feed failure is retried on a later run. Never log emails or retry failures by sending manual messages.

No recurring schedule is implied by a build: provision and verify the link on the deployed Site. Retain the same schedule across future revisions. Execution on each signup browser's next visit is not an unattended reminder. Older v1/v2 guest receipts have no new escrow or email contract.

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
