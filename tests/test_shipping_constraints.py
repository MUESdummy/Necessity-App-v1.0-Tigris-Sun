"""Independent examples and integration checks for the offline booking replay."""
import importlib.util
import unittest
from datetime import date
from fractions import Fraction
from pathlib import Path

HERE = Path(__file__).resolve().parents[1] / "examples/research/constraints-2026-12-12"
SPEC = importlib.util.spec_from_file_location("booking_replay", HERE / "shipping.py")
study = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(study)


class ScheduleTest(unittest.TestCase):
    def test_announcements_and_corrections(self):
        rules = study.notices()
        # Every lookup is made from information strictly before the origin.
        for origin, day, expected in [
            ("2024-03-08", "2024-03-20", 24),
            ("2024-03-09", "2024-03-20", 26),
            ("2024-03-09", "2024-03-25", 27),
            ("2024-04-10", "2024-05-15", 27),
            ("2024-04-16", "2024-05-15", 24),
            ("2024-04-16", "2024-05-16", 31),
            ("2024-07-12", "2024-08-04", 25),
            ("2024-07-12", "2024-08-05", 35),
            ("2024-11-01", "2024-11-24", None),
            ("2024-11-02", "2024-11-24", 26),
            ("2024-12-01", "2024-12-14", 36),
            ("2024-12-01", "2025-01-01", None),
        ]:
            with self.subTest(origin=origin, day=day):
                lookup = study.schedule(rules, date.fromisoformat(origin))
                self.assertEqual(lookup.get(date.fromisoformat(day)), expected)

    def test_proportional_and_persistence(self):
        past = [100] * 4
        slots = [20] * 28
        # Three days in one direction do not clear the persistence condition.
        self.assertEqual(study.predict(past, slots, [30]*3 + [20]*4), (Fraction(850, 7), 100))
        self.assertEqual(study.predict(past, slots, [30]*4 + [20]*3), (Fraction(900, 7), Fraction(900, 7)))
        self.assertEqual(study.predict(past, slots, [10]*7), (50, 50))
        self.assertEqual(study.predict([90, 110, 90, 110], slots, [22]*7), (110, 100))
        self.assertEqual(study.predict(past, slots, [None]*7), (100, 100))
        # No clipping of observed passages at booking levels.
        self.assertEqual(study.predict([210]*4, slots, [20]*7), (210, 210))

    def test_late_observations_do_not_change_a_forecast(self):
        rules = study.notices()
        records = study.traffic()["panama"]
        original = study.replay(records, 7, 0, rules, True)
        row = next(x for x in original if x["end"] == date(2024, 6, 9))
        revised = {day: value + (500 if day > row["cutoff"] else 0)
                   for day, value in records.items()}
        changed = study.replay(revised, 7, 0, rules, True)[original.index(row)]
        self.assertNotEqual(row["actual"], changed["actual"])
        self.assertEqual(row["estimates"], changed["estimates"])
        self.assertIsNone(original[4]["scores"]["slots"])
        self.assertIsNotNone(original[5]["scores"]["slots"])

    def test_archived_controls_and_coverage(self):
        cases = study.replay(study.traffic()["panama"], 7, 0, study.notices(), True)
        self.assertEqual(len(cases), 117)
        self.assertEqual(sum(r["covered"] for r in cases), 21)
        self.assertEqual(sum(r["errors"]["mean4"] for r in cases), 1382)
        self.assertTrue(all(r["estimates"]["slots"] == r["estimates"]["mean4"]
                            for r in cases if not r["covered"]))

    def test_replay(self):
        study.verify()
