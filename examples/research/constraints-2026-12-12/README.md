# Research progress · 12 December 2026

## From past patterns to measured constraints

The [continuity review](continuity/README.md) asked how much a better choice between two existing forecasts could improve accuracy. The answer suggested a different experiment. Can an operator’s announced changes improve an estimate before those changes appear in traffic counts?

We tested Panama Canal booking schedules against [IMF–Oxford PortWatch passage records](../../../lib/server/shipping-publication.json). The Authority announces how many booking slots it offers. It also handles [vessels without bookings](https://pancanal.com/wp-content/uploads/2023/12/FAQ-December-19-202359.pdf#page=4). A schedule can inform estimates without placing a numerical cap on observed passages.

## What changed in the historical replay

The main test allowed seven days for traffic data to arrive. Every estimate targeted the week beginning eight days after the reference Sunday. We checked 117 alternate weeks per route from 12 June 2022 through 22 November 2026. The four-week mean was the strongest simple control from the earlier shipping test.

| Method | Mean absolute error, all 117 Panama weeks | Error, 21 weeks with complete schedules | Interval score, 112 weeks | Coverage, 112 weeks |
| --- | ---: | ---: | ---: | ---: |
| 13-week mean | 13.22 | 17.84 | 66.58 | 77.68% |
| Four-week mean | 11.81 | 13.38 | 56.15 | 81.25% |
| Adjust for offered slots | **11.17** | **9.79** | 54.62 | 81.25% |
| Require a persistent, material change | 11.22 | 10.06 | **54.03** | 82.14% |

Errors are measured in weekly passages. Smaller interval scores reward narrower ranges and penalize misses. Coverage describes how often the observed count fell inside each nominal 80% range. None of these numbers sets a confidence score for a new forecast.

**What looks promising.** Scaling by scheduled slots reduced error by 5.46% across all 117 Panama targets and 26.85% in the 21 with complete schedule history. Of those 21, the adjustment changed 19 forecasts, improved 12 and worsened seven. The persistence condition improved the interval score while giving up some point accuracy. Both comparisons retained all dates, including the unusually high PortWatch count on 13 July 2026.

**Where the gain came from.** The two weeks ending 9 and 23 June 2024 account for 61.3% of the net reduction in absolute error. This concentration check followed the replay. The gain stayed positive after dropping any single changed week. With an extra week of delay on the notices, error was 11.17 across 117 targets. With no traffic lag, it was 10.85 against a matched control of 11.45.

**Where the result applies.** These 21 dates represent one historical episode. The remaining 96 Panama targets use the recent mean. Suez, the Cape and Malacca also retain their own recent means. Across all four routes, the schedule adjustment moved average error from 28.58 to 28.42 over 468 targets. A separate test applying the Panama schedule to each other route increased error on all three. Their own constraints require independent measurement.

## Data and interpretation

- The [14 dated advisories](notices.json) record the [Panama Canal Authority’s published schedule](https://pancanal.com/en/maritime-services/advisory-to-shipping/) from 16 January through 31 December 2024. Coverage requires both the past 28 observation days and the entire target week. Changes apply only after publication. The March steps follow the [Authority’s two effective dates](https://pancanal.com/en/panama-canal-announces-increase-in-daily-slots-at-panamax-locks/). The November table is withheld until its correction.
- The schedule adjustment multiplies the mean observed weekly count by target daily slots divided by average historical daily slots. It assumes that the number of passages per slot is locally stable. Demand, weather, diversions and vessel mix may change that relationship.
- The ENT-inspired variant requires a shift in the same direction on at least four target days and a projected change larger than typical recent variation. These are experimental choices in this domain. The [measurement plan](design.md) gives the exact threshold, delay tests and interval rules. No universal ENT constant was inferred.
- The archive was captured on 27 November 2026. Original daily releases may have been revised. The seven-day lag is a sensitivity assumption. Dated advisories and a later traffic archive support a retrospective comparison. A prospective test needs first-seen records and unchanged scoring.
- The next test should preserve each notice as received, record arrivals, queues, actual service and diversions separately, then score a new operating period with the same controls. The 35 existing market forecasts, live app and copper rules are unchanged.

## Reproduce

From the repository root with Python 3.12, run

```sh
python3 examples/research/constraints-2026-12-12/shipping.py --verify
python3 -m unittest discover -s tests -p 'test_shipping_constraints.py'
```

[Review the dated estimates, alternate clocks and all control results](results.json) or [inspect the calculation](shipping.py). The shipping replay runs offline against a pinned archive. It has no account or deployment dependencies.
