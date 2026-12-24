# How to resume the public forecast trial

The [first offline comparison](pilot-2026-12-24/README.md) preserves the 24 December
pilot data and a replay command. The five added signals increased average error
in all three market groups. The prospective study is separate.

The market refresh checks all 75 market options. For each measured option it now
preserves the same dated numeric panel used by the website's public validator.
Additional inputs flow from [the continuity archive](../continuity/README.md)
through the same model as a parallel experiment. This uses **27 daily series**
with a compatible clock. The full 587,977 rows include longer cadences, other
targets and overlapping vintages. Treating all of them as independent, immediately
available predictors would introduce selection and timing errors.

Read the [review rules](PROTOCOL.md), [raw inputs and lag rules](SIGNALS.md),
[model comparison](CANDIDATES.md) and [outcome contract](OUTCOMES.md).
The [latest review](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/forecast-evidence/latest.json)
and [dated runs](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/tree/forecast-evidence/runs)
live on a separate Git branch. Only measured **public validation forecasts** enter
the trial. It does not touch customer predictions, wallets, private databases, mail
or application deployment.

## Restore and verify

Use a trusted copy of the Git repository, Node 24 and Python 3.12 with curl, Bash and Git.
The following commands are run at the repository root in a clean checkout. Pull
the data into a separate directory, record the remote commit outside the repository
and run only the corresponding trusted source. An archive cannot authenticate itself.
Inspect the revision in the review and compare it with main's history before checkout.

```sh
git fetch origin main forecast-evidence
git worktree add --detach ../necessity-data origin/forecast-evidence
git -C ../necessity-data rev-parse HEAD
node -p "require('../necessity-data/latest.json').revision"
git log --oneline -10 origin/main
```

From the source tree matching that revision, run

```sh
npm run forward:check
npm run forward:verify -- ../necessity-data
npm run archive:verify
npm run archive:review
```

To revisit a dated batch pass its directory name as the second argument to
`forward:verify`. Check out the source revision in that batch's review. The
command checks the ledger prefix and all its recorded closes through that date,
rebuilds that batch's signals from the two raw captures and reproduces its core,
challengers, feed gates and aggregated review. Replaying one batch does not
independently re-fit prior batches. Repeat for each batch being audited. The review
task for the wider continuity archive repeats the same 100 checks under eight
environment and input changes. These are software and data controls.

## What to keep

| Location on forecast-evidence | Use |
| --- | --- |
| `research/continuity/raw/{daily,events}/` | Dated, validated raw or projected provider captures. Retain previous vintages. |
| `runs/<key>/inputs.json.gz` | Public feed, projected receipts, numeric panels, six lagged signal histories, acquisition times, units and provenance. |
| `runs/<key>/trials.json.gz` | Ordered as the batch records. Each entry retains forecasts, historical metrics, common origins, exclusions and paired differences. |
| `ledger/<key>.json.gz` | New public forecasts and newly retrieved closing-price receipts, with digests for the run, source commit and preceding ledger block. |
| `runs/<key>/review.json` | Immutable review at registration, including benchmark comparisons by field and cumulative score bands. |
| `latest.json` | Copy of the latest review, the only rolling path. |

A key is the registration time in UTC milliseconds and a prefix of the public
feed digest. Use the Git publication timestamp as an external check on whether
the batch preceded maturity. Archive the complete branch and main history with
independent backups. Preserve Git metadata and verify a restore periodically.
The rolling pointer and a single zip of main cannot recover the record on their own.
If collection stops, resume with the original ledger. Record downtime. Missing
forecasts cannot be reconstructed prospectively. Re-query overdue targets at the
original venue. Leave unavailable closes unresolved.

## Operational review after each milestone

1. **Collection** runs inside the existing twice-daily public refresh scheduled at
   03:17 and 15:17 UTC. Actual start times can differ. The first complete raw pair
   for each UTC date is reused that day. Both daily and event adapters have a
   five-minute timeout. The first UTC day of the month requests older event windows
   again. The broader world and historical archive still has its own
   [maintenance procedure](../continuity/MAINTENANCE.md). Examine source revisions
   and missing days. An input outage produces a visible workflow error and, where the
   core run succeeded, a core-only record with a null vintage. No stale pair is substituted.
2. **Market check** retains all unavailable reasons. Inspect source failures and
   market selection. Every issued core receipt must match the published feed and
   replay, including the rolling and disjoint eligibility evidence. The saved panel
   allows exact numerical replay after projection. Article text, account data and
   arbitrary request URLs are excluded from the projection. Original provider
   prices before normalization are not fully recoverable from these rows.
3. **Comparison** examines error, range, interval loss, joint hits, disagreement,
   later-window and deletion sensitivity against the same dates. Review sign
   conventions in the methods. Disagreement is evidence to investigate. It is
   not an additional vote or an independent confirmation.
4. **Outcome collection** uses only mature public targets. Each run reads the
   complete ledger, checks for duplicates, saves new venue responses, flags
   revisions and recomputes aggregate results. Counts distinguish pending,
   unavailable, revised, repeated, withdrawn and observed issues. Review deficits
   in each band. An outage on the first origin does not authorize selecting a later
   challenger once that target becomes known.
5. **Publication** replays the new batch offline before a normal fast-forward push.
   A conflicting update, modified raw file, broken chain or mismatch stops publication.
   The existing public weather and market feed can still refresh independently.
   Inspect failed workflow logs for attempts that could not produce a valid batch.
   Fix the upstream cause and use a fresh refresh. Do not fabricate a missing batch.
6. **Change control** isolates experiments by a hash of the study, code and finance
   inputs. A change to the scoring or calendar contract halts the ledger pending
   explicit migration. The current model pin is the reviewed 15-period edition.
   Keep the previous verification environment. Reproduce old scores before
   authorizing any migration. No winner is automatically deployed.

To resume scheduled collection in the original repository after a pause, restore
the two branches and confirm the existing *Refresh public weather and market data*
workflow runs from main. The workflow already has a manual trigger. Inspect the
latest Git timestamp, matching market feed hash, archive vintage, counts and
revision after the first run. A stale report is not evidence of a successful refresh.
