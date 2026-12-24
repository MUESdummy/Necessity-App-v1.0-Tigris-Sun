"""Offline signal acceptance and independent replay from archived CSVs."""

import csv
from datetime import date, timedelta
import gzip
import hashlib
import json
import math
from pathlib import Path
from statistics import fmean, pstdev
import tempfile
import unittest
from unittest.mock import patch

if __package__:
    from . import signals as s
else:
    import signals as s

EDITION = s.ROOT / s.BASE / "editions" / s.START
FREEZE = s.utc("2026-12-24T01:29:15.603Z")


def reference(series):
    """Recalculate on observation dates, shifting only the final output dates."""
    def score(rows, lag):
        result = {}
        days = sorted(rows)
        for i in range(84, len(days)):
            past = [rows[d] for d in days[i-84:i]]
            z = (rows[days[i]] - fmean(past)) / pstdev(past)
            result[days[i] + lag] = -max(-3, min(z, 3))
        return result

    def weekly(rows):
        return {d: math.log1p(sum(rows[d-j] for j in range(7)))
                for d in rows if d-6 in rows}

    debt = series["fiscal.debt_held_public_amt"]
    reports = sorted(debt)
    fiscal = score({d: (debt[d] - debt[p]) / debt[p]
                    for d, p in zip(reports[10:], reports)}, 3)
    policy = score(weekly(series["events.epa-proposals"]), 3)
    quakes = score(weekly(series["events.world-m55"]), 3)
    high = [v for k, v in series.items() if k.endswith(".temperature_2m_max")]
    rain = [v for k, v in series.items() if k.endswith(".precipitation_sum")]
    wet = {d: fmean(city[d] for city in rain) for d in rain[0]}
    deviations = {d: fmean(abs(city[d] - fmean(city[d-i] for i in range(1,29)))
                           for city in high) for d in high[0] if d-28 in high[0]}
    heat = {d: fmean(deviations[d-i] for i in range(7)) for d in deviations if d-6 in deviations}
    interaction = {day: -min(max(-value, 0), max(-policy[day-7], 0))
                   for day, value in fiscal.items() if day-7 in policy}
    return {"treasury-pressure": fiscal, "thermal-pressure": score(heat, 10),
            "rain-pressure": score(weekly(wet), 10), "epa-proposals": policy,
            "policy-funding-cascade": interaction, "seismic-control": quakes}


class SignalChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.inputs, cls.proof = s.snapshots(s.ROOT, EDITION, s.START)
        cls.signals = {r["id"]: r for r in s.features(cls.inputs)}

    def test_all_scores_against_csv(self):
        data = {k: {} for k in self.inputs}
        manifest = json.loads((EDITION / "manifest.json").read_bytes())
        for path in sorted(EDITION.glob("daily-*.csv.gz")):
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), manifest[path.name]["sha256"])
            with gzip.open(path, "rt") as csvfile:
                for row in csv.DictReader(csvfile):
                    if row["id"] in data and row["vintage"] == s.START:
                        series = data[row["id"]]
                        d = date.fromisoformat(row["period"]).toordinal()
                        self.assertNotIn(d, series)
                        series[d] = float(row["value"])
        self.assertEqual(sum(map(len, data.values())), 67149)
        for key, values in data.items():
            self.assertEqual({date.fromordinal(k).isoformat(): v for k, v in values.items()},
                             dict(self.inputs[key]["points"]))
        expected = reference(data)
        self.assertEqual(expected.keys(), self.signals.keys())
        count = 0
        for key, signal in self.signals.items():
            with self.subTest(signal=key):
                cases = {d: v for d, v in expected[key].items() if d <= FREEZE.date().toordinal()}
                self.assertEqual(len(signal["points"]), len(cases))
                for (stamp, value), day in zip(signal["points"], sorted(cases), strict=True):
                    self.assertEqual(stamp, (day - date(1970, 1, 1).toordinal()) * 86_400_000)
                    self.assertAlmostEqual(value, cases[day], delta=1e-10)
                    count += 1
        self.assertEqual(count, 12245)

    def test_issuance_clock_and_control(self):
        self.assertTrue(s.ready(self.inputs, FREEZE))
        self.assertFalse(s.ready(self.inputs, FREEZE - timedelta(microseconds=1)))
        self.assertEqual([k for k, row in self.signals.items() if row["control"]], ["seismic-control"])
        for key, row in self.signals.items():
            self.assertEqual(row["capturedAt"], max(self.inputs[k]["capturedAt"] for k in row["sources"]))
            self.assertLessEqual(row["points"][-1][0], row["capturedAt"])
            self.assertLessEqual(max(b[0]-a[0] for a, b in zip(row["points"], row["points"][1:])),
                                 row["maxAgeDays"] * s.DAY)
        self.assertEqual(sum(v < 0 for t, v in self.signals["policy-funding-cascade"]["points"]), 344)

    def test_fixed_vintage_prefix_invariance(self):
        short = {k: dict(v, points=v["points"][:-365]) for k, v in self.inputs.items()}
        for row in s.features(short):
            self.assertGreater(len(row["points"]), 500)
            self.assertEqual(row["points"], self.signals[row["id"]]["points"][:len(row["points"])])

    def test_missing_and_revised_data(self):
        old = self.inputs[s.EPA]
        changed = old["points"].copy()
        changed[40] = [changed[40][0], changed[40][1] + 1]
        del changed[4]
        edited = dict(old, points=changed)
        diffs = s.describe(edited, old)
        self.assertEqual((diffs["added"], diffs["removed"], diffs["revised"]), (0, 1, 1))
        with self.assertRaisesRegex(ValueError, "gap"):
            s.features({**self.inputs, s.EPA: edited})

    def test_direct_raw_matches_pinned(self):
        direct, meta = s.snapshots(s.ROOT, None, s.START)
        self.assertEqual(direct, self.inputs)
        self.assertEqual(self.proof["files"], meta["files"])
        self.assertIsNone(meta["manifestSha256"])
        self.assertEqual(s.archive(s.ROOT, FREEZE, daily=True)[2]["manifestSha256"], s.PIN)

    def test_daily_no_fallback(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(FileNotFoundError):
                s.archive(s.ROOT, FREEZE + timedelta(days=1), daily=True, source=Path(tmp))
            with self.assertRaisesRegex(ValueError, "after cutoff"):
                s.archive(s.ROOT, FREEZE - timedelta(seconds=2), daily=True)
            with self.assertRaisesRegex(ValueError, "no complete"):
                s.archive(s.ROOT, FREEZE - timedelta(seconds=2))

    def test_external_pair_replay(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            for path in self.proof["files"]:
                capture = folder / path
                capture.parent.mkdir(parents=True)
                capture.write_bytes((s.ROOT / path).read_bytes())
            target = folder / "replay.json"
            args = ["signals.py", str(target), "--daily", "--as-of", FREEZE.isoformat(),
                    "--archive", str(folder)]
            with patch.object(s.sys, "argv", args), patch("builtins.print"):
                s.main()
            self.assertEqual(json.loads(target.read_bytes()), s.build(s.ROOT, FREEZE))
            capture.write_bytes(capture.read_bytes()[:-1])
            with self.assertRaisesRegex(ValueError, "digest"):
                s.archive(s.ROOT, FREEZE, daily=True, source=folder)
            capture.unlink()
            with self.assertRaises(FileNotFoundError):
                s.archive(s.ROOT, FREEZE, daily=True, source=folder)

    def test_broken_pins_and_utc(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "manifest.json"
            path.write_bytes((EDITION / "manifest.json").read_bytes() + b" ")
            with self.assertRaisesRegex(ValueError, "manifest changed"):
                s.snapshots(s.ROOT, path.parent, s.START)
            with self.assertRaisesRegex(ValueError, "digest"):
                s.check_file(path, s.PIN)
        with self.assertRaisesRegex(ValueError, "UTC"):
            s.utc("2026-12-24T10:00")

    def test_cli_never_overwrites(self):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / "x.json"
            args = ["signals.py", str(target), "--as-of", FREEZE.isoformat()]
            with patch.object(s.sys, "argv", args), patch("builtins.print"):
                s.main()
                before = target.read_bytes()
                self.assertEqual(json.loads(before)["signals"], list(self.signals.values()))
                with self.assertRaises(FileExistsError):
                    s.main()
                self.assertEqual(before, target.read_bytes())


if __name__ == "__main__":
    unittest.main()
