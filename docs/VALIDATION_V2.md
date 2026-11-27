# Validation — interface and token policy revision

> Archived validation record for the v2 interface and token proposal. The counts below apply to that revision.

- TypeScript type checking passed.
- 15 core tests passed: ratios/caps, exact conversion, input/horizon validation, evidence and release gates, settlement/oracle safeguards, exact 50/75/88 boundaries, decimal-safe accuracy presentation and Mecca cutoffs.
- 9 SQLite tests passed against all migrations: isolation, idempotency, constraints, atomic rate limits, rollback, privacy defaults, deletion cascades, closed-account trial prevention and bounded/expiring email-code attempts.
- A clearly marked synthetic PDF fixture was generated and rendered; timestamps, wrapping and the red Below 50% display were inspected.
- Anonymous preview UI checked for field choices, three horizons, settings/privacy defaults, theme selection and navigation. No authenticated user data was fabricated for browser testing.
- Source ZIP checked for complete app/license files and exclusion of private environment files/deployment metadata.

Not independently audited. Authenticated email delivery, account deletion end-to-end, provider MFA, licensed quote entitlements and transaction PIN operation require their connected environments. The prediction model, immutable-offer service, escrow, outcome monitor and paid settlement are not active. Real token locking fails closed. PIN setup has a production signing secret; preview does not claim this makes a four-digit PIN strong authentication or 2FA.
