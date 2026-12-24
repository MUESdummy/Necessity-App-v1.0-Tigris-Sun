# Necessity | Electricity and crypto

**24 December 2026 · Withhold clearance for both candidates.** Historical ranking depends on which benchmark, asset set or calendar is used. All newly registered outcomes remain pending. No calibration, market action, settlement, deployment or release decision follows from these data.

| Trial | Fixed evaluation | What the adverse tests showed |
|---|---|---|
| [Electricity E27](prospective/electricity/) | 2027 level versus frozen 2025. Compare the issued sign with the most recent annual sign. | In 272 historical calls, the proxy scored 165, versus 157 for the annual sign and 168 for the two-year direction. |
| [Crypto D27](prospective/crypto/) | Preserve the 20 crypto contracts within the existing December 12 study. December 27 at 00:00 UTC. | Protocol for this subset was written mid-window. The original primary comparison still uses all 35 markets. |
| [Crypto J08](prospective/january/) | 18 USD contracts, 23 point forecasts each. Compare ratioReturn against noChange and seven other required controls. January 8, 2027 at 00:00 UTC. | On 432 historical cases the candidate's mean absolute percentage error was 12.760%, versus 12.429% unchanged and 12.262% for spotReturn. Lower is better. |

## What the experiment can establish

**Electricity.** Only 100 of 308 country–indicator pairs have a 2025 observation. Of those, 53 reached a boundary that prevents issuance and 35 failed the dwell requirement. The 12 calls represent 11 countries. Only UK losses and South Korean nuclear share differ from the last annual sign. Only UK losses differ from two-year momentum. All 12 predictions reproduce three-year momentum exactly. Even perfect future accuracy cannot isolate a directional gain from the threshold on issued rows. Assess the separate selection question on abstentions as registered. [The historical replay](challenge/rolling/) retains all 7,392 screening decisions including 12 unresolved issued endpoints.

Every live electricity call depends on the IEA compilation. Removing it leaves zero. [The source audit](challenge/lineage/) maps alternative routes for 44 countries and compares 57 historical levels across 11 countries. Only eight issued cases have approximate alternate 2025 references. The UK comparison is 9.606% versus 9.707%. Korea is 28.717% versus 32.427%. Both are unresolved. Definitions, reporting boundaries and revisions can differ. The 29/30 agreement in two-year directions includes 20 observations from Singapore. A shared source can be consistently wrong. None of these comparisons establishes a coordinated agenda. Retain both series and score each from its own base.

**Crypto.** The earlier discovery sample favored ratioReturn over unchanged price on 17/20 assets. On the fixed new historical calendar it won on 9/18 assets and 10/24 dates. [The four-venue challenge](challenge/source_stress/) found the same unfavorable ordering on the 398 periods with matched start and end prices everywhere. Dropping ZEC alone changes a 0.331-point deficit to a 0.123-point advantage. In the post hoc schedule sweep the candidate wins 11/15 overlapping schedules. It loses on the declared one. Neither selection can replace the registered result.

Removing 12 FRED-distributed inputs reverses the expected direction for three of the 18 January contracts. Removing all external inputs reverses nine. Independent knowledge of the future close is still required to score any of them. A [same-venue archive check](challenge/lineage/CRYPTO.md) also found 78 conflicting closes among 270 common asset-days and removed 5,092 repeated entries from the separate archival comparison. All versions remain accessible. The [date resampling analysis](challenge/) keeps simultaneous shocks together and illustrates how short these histories are.

## Chronology and limits

1. The [prior audit](prior/) predates this registration. The complete bundle, original report, negative results and input pins are preserved. A full replay from 29 pinned inputs matched 31 output files and four supporting modules.
2. [Registration at 12:58:41 UTC](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/commit/4c1715a6a6ac2a353e0c8677897e55752ec46a40) fixed the J08 and E27 predictions and their controls and recorded the earlier D27 contracts. The J08 reference close precedes issue. E27 is a late-2026 forecast measured from 2025. Original discovery, source mapping and some transcription happened before registration. The cross-source calculations and new historical tests followed it.
3. [Historical addendum at 13:00:17 UTC](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/commit/4e5c9178a6ef74821df5227cd74c44f5f3c91326) fixed the historical crypto comparison before retrieving full alternate histories. The calendar sweep and resampling are exploratory. These records make the sequence inspectable. A Git timestamp alone cannot prove absence of prior knowledge.
4. The prospective targets remain untouched. D27 and J08 overlap in time. The E27 fixed observation window is January 15, 2030 UTC to allow for publication lag. A missed window remains missing. Read the [original protocols](README.md) for all cutoffs. No automatic scoring or new scheduler is installed here.

## Replay and handoff

From a full checkout at this findings commit, with Python 3.12, Git and Node 24, run the following from the repository root. Fetch the evidence branch before going offline. Temporary files are kept separate.

```sh
git fetch origin forecast-evidence
evidence=b98566b7905caf8947b9a9ab53ec7423db65e187
key=1798115733011-ff4e9e103103
data=$(mktemp -d)
git show "$evidence:runs/$key/inputs.json.gz" > "$data/inputs.json.gz"
git show "$evidence:ledger/$key.json.gz" > "$data/ledger.json.gz"
study=research/pressure/2026-12-24
python3 -B "$study/verify.py" "$data" --prior
```

The verifier checks both manifests, 25 offline tests, all frozen outputs, the historical source and rolling comparisons, six estimates and one boundary per January asset, independent JavaScript replay of 2,160 historical estimates, 39 input deletions, every calendar offset and the original offline audit. For a full raw-input rerun of the earlier work see [prior](prior/). Review [the initial January ledger report](challenge/january_score/initial_snapshot.json) and [instructions for future verified snapshots](challenge/january_score/). The checks can reproduce the given values. They cannot authenticate the world's underlying measurements.

Store subsequent raw captures and reports in new dated paths. Cite the registration commit, source commit, retrieval clock, digest, status, failed requests and review evidence. Quarantine conflicting prices, definitions and revisions. Never rewrite the registration, replace a missing outcome with an alternative provider, or count a repeated publication as an independent trial.
