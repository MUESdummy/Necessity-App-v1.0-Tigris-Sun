# Signed-in copper demo operations

The public Site can serve an anonymous market workspace. Each wallet uses the hosting platform’s verified sign-in ID. Only the verified email from that identity can enroll or receive consented notices. Returning visitors recover that identity’s wallet and saved receipts. The database enforces one wallet per verified sign-in and normalized email. Shared networks are eligible. New enrollment does not read or store a visitor’s network address. Retired eligibility tags from earlier releases are left intact.

Each confirmation freezes the current server quote and the selected delivery policy. In-app receipt delivery works independently of email. The optional email choice requires both RESEND_API_KEY and a provider-verified MAIL_FROM in hosting secrets. Unconfigured email, an expired or ineligible quote, or an unavailable data source cannot silently spend a credit on different terms. Reminder notices are due 24 hours before maturity. Result notices follow verification on the original venue. The legacy mandatory-email policy and new email opt-ins retain delivery. Wallet-only receipts never enqueue either message. A provider accepting a message only confirms provider acceptance.

The scheduled worker verifies exact target observations and settles due credits regardless of email configuration. The trusted gateway must strip caller-supplied identity headers. Deletion uses an emailed code when transactional mail and DELETE_CODE_SECRET are configured. Otherwise, the signed-in visitor confirms a short-lived, account-bound deletion challenge in the app by entering their verified email and DELETE. This fallback confirms intent within the authenticated session.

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

For development run `pnpm dev`. A deployed Worker needs the D1 binding named DB, the checked-in migrations applied in order, and a trusted identity gateway. The gateway must authenticate the visitor and replace all client-supplied identity headers. Local mock authentication is for development. Configure server secrets through the host as described in [.env.example](../.env.example). Independent deployments must supply their own bindings and access configuration.

Each build packages the same portable source into a ZIP and a single-commit Git bundle under `public/source/`. The bundle can be cloned offline with `git clone --branch main necessity-source.bundle necessity`. The source includes tests, lockfile, adapters, schema, migrations and the build configuration. Customer records, deployment credentials and runtime state are excluded. Original application code is MIT licensed. Third-party assets retain their own licenses.
