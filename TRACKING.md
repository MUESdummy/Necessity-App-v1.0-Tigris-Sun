# Necessity · How to trace and restore a release

Start with the [version 54 reconciliation](tracking/release/README.md). It explains the 550 portable paths, the two shipping editions and the research files outside the source download. The public application, GitHub and operational database have separate histories.

| Question | Where to look |
| --- | --- |
| Which forecast and thresholds were issued? | [Financial model](docs/ENT_MARKET_MODEL.md), [eligibility code](lib/core/copper-confidence.ts), [original receipt rules](lib/core/demo-policy.ts) |
| Can I recover the research observations? | [Continuity archive](research/continuity/README.md). Run `npm run archive:verify` in a full checkout. The edition has 587,977 dated rows. Dependencies among rows prevent treating that count as a sample size. |
| May the additional signals change a live forecast? | [First 17-method pilot](research/forward/pilot-2026-12-24/README.md). The five-input variant increased mean price error. The [prospective branch](research/forward/README.md) uses a separate observation clock. |
| Where are operational records? | The Site database stores account and transaction state. [Operations](docs/DEMO_OPERATIONS.md) describes the service. Neither Git nor the ZIP restores private contacts, wallets, receipt keys, forecasts or scheduled delivery. |

The December 12 replay still reads its original shipping path. The app uses the December 19 file. The refresh script now refuses to replace a dated candidate. Review its as-of time, source and coverage before changing the application import, comparison script and shipping test together. Preserve each prior input and rerun the old study. Never change a historical checksum to make a new observation pass.

The Lean proof checks the strict rolling gate, its separate disjoint requirement, the equality case and an example separating price tolerance from settlement. It assumes a separately evaluated Wilson gate. The Python comparison tests that gate. A passing transfer cannot authorize copper.

## Reproduce the 24 December 2026 review

The [public ZIP](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/raw/70e00e219c99b61d743e6753412998317661681e/tracking/archive/2026-12-24/Research_Transfer_Receipts_2026-12-24_Public.zip) contains verification receipts, synthetic load results and a reconstruction script for ENT, SERI and Necessity. Use the [checksum and instructions](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/blob/70e00e219c99b61d743e6753412998317661681e/tracking/archive/2026-12-24/README.md) before opening the archive. The three source histories remain separate.

## Find the automated reports

Open [Research integrity](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/actions/workflows/research-integrity.yml) and select the matching commit and attempt. The workflow runs on pushes and pull requests to main, or on manual dispatch. The integrity artifact contains the release receipt and, when completed, the [million-row synthetic comparison](tracking/sqlstate/SQLITE.md). Two individual FAIL verdicts are intentional changes to test detection. Each actual verdict must agree with its expected value.

Check the overall job status and compare the receipt digest with the log. A failure may leave incomplete or missing files. Keep those attempts as well. GitHub retention is finite. Copy the reports and digests to independent protected storage for long-term use. Automated reports exclude the private Sites checkout, live databases and independent scientific review.

## Run the checks

Use Linux, a full Git checkout, Python 3.12 and Lean 4.12.0. Run from the repository root. The commands write only to new paths outside the checkout. These checks never deploy or read live tables.

```sh
work=$(mktemp -d)
python3 -B tracking/check.py --receipt "$work/verification.json"
digest=$(python3 -B tracking/runs/snapshot.py "$work/snapshot")
python3 -B tracking/runs/ledger.py verify "$work/snapshot" "$digest"
```

Keep the printed digest separately with the trusted release ID. The first command records all attempted checks and returns a nonzero exit on disagreement. Inspect a failed receipt before making another attempt. The second command repeats the checks, seals the selected original files and results and prints a separate snapshot digest. The third checks that snapshot against the digest. With no Lean installation, `--core-only` on the first command records a partial result. Never use a partial result for acceptance.

Use `--site /path/to/authorized/checkout` on the first command to verify the exact recorded Sites commit and tree privately. The report identifies this check separately. For SERI only, `--ent /path/to/ENT` adds the historical cross-repository comparison. Without those options the corresponding checks remain outside scope.

| Function | Input, output and limit |
| --- | --- |
| [Edition](tracking/edition.json) and [checks](tracking/check.py) | Identify the parent, source tree, selected files and deployed source. Record the checkout revision, time and result of each check. Extra files or changes outside the monitored set need separate review. |
| [Meaning](tracking/meaning/meaning.py) | Read the pinned Git revision and current bytes separately. Replay six project-specific groups of mathematical and interpretive tests. Read the [definitions](tracking/meaning/meaning.json) before interpreting any result. |
| [Lean](tracking/formal/Boundary.lean) | Prove the specific lemmas stated in the file. The proofs cover their assumptions only. |
| [Git recovery](tracking/recover/RECOVERY.md) | Capture complete local histories as mirrors and bundles, then restore to a new path. Verify every branch and tag. A shallow or partial copy cannot qualify. |
| [Run records](tracking/runs/README.md) | Record inputs, output, software, equations, status, six checks, contrary outcomes and pending reviews. DVC restores snapshots. MLflow indexes selected metadata. These adapters are optional and local. |
| [Database recovery](tracking/sqlstate/SQLITE.md) | Compare two complete, protected, offline SQLite snapshots from the same checkpoint. The command checks values and duplicates without printing records. It cannot obtain a consistent production export. |
| [PostgreSQL](tracking/postgres/POSTGRES.md) | Optional, separate receipt log for passed checks. Failed receipts stay in the evidence archive. Ordinary writer privileges cannot revise past entries. No live migration. |
| [S3 and Batch](tracking/cloud/README.md) | Optional plan for restricted receipt metadata, retention readback and a pinned worker. A receipt alone cannot restore a file. No default cloud operations. |

## Before accepting a transfer

1. Record upstream branch and tag IDs, the approved source commit, deployment version, database checkpoint and file inventory. Include the wiki, releases, platform settings, issue history, large files and protected keys in separate inventories if used. Keep secrets out of Git.
2. Restore into a new environment. Recheck hashes, counts, language context, numerical precision, dates, units, thresholds, exclusions and unfavorable results. No automatic translation, retokenization or change of definitions is allowed in this step.
3. Retain the original and any failed checks. For an intended change, add a dated successor with links to both editions, an explanation and fresh tests. A matching digest establishes byte identity only. Record independent human or experimental reviews separately.
4. Keep a separate protected copy and repeat the restore before moving traffic. Production failover, synchronously durable commits and point-in-time recovery require a separately configured and tested database service. A passing release report does not establish those properties.

Related guides cover [ENT](https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/blob/main/TRACKING.md), [SERI](https://github.com/MUESdummy/SERI-ENT-Structural-Ethics/blob/main/TRACKING.md) and [Necessity](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/main/TRACKING.md).
