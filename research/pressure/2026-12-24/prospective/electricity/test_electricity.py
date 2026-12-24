"""Offline counterexamples only, never scored as real observations."""
import json
import tempfile
from datetime import datetime, timezone
from pathlib import Path
import unittest
from unittest.mock import patch
import resolve as m
from freeze import controls, state


class Electricity(unittest.TestCase):
    def setUp(self):
        self.all = m.ledger()
        self.key = "AUS.EG.ELC.COAL.ZS"
        self.r = self.all[self.key]
        self.meta = dict(sourceid="2", pages=1, total=3, page=1, lastupdated="2030-01-14")
        self.rows = [dict(countryiso3code="AUS", indicator={"id": self.r["indicator"]},
                          date=str(year), value=val)
                     for year,val in [(2025, 42.0), (2026, None), (2027, 43.0)]]

    def fixture(self):
        return json.dumps([self.meta, self.rows]).encode("utf-8")

    def test_ledger(self):
        self.assertEqual(len(self.all), 308)
        calls = [r for r in self.all.values() if r["status"] == "issued"]
        self.assertEqual(len(calls), 12)
        self.assertEqual(len(set(r["geo"] for r in calls)), 11)
        self.assertTrue(all(r["proxy"] == r["three_year"] for r in calls))
        self.assertEqual(sum(r["last"] != r["proxy"] for r in calls), 2)
        self.assertEqual(sum(bool(r["reference_2025"]) for r in self.all.values()), 100)

    def test_ceiling(self):
        x = {y: y for y in range(1990, 2026)}
        self.assertEqual(state(x)[1], "threshold_ceiling")

    def test_no_imputation(self):
        self.assertIsNone(controls({2025: 2, 2023: 1})["two_year"])
        self.assertEqual(state({y: 0 for y in range(1990, 2026)})[1], "training_short")

    def test_clock(self):
        with tempfile.TemporaryDirectory() as tmp:
            with patch.object(m,"now",return_value=datetime(2026,12,24,tzinfo=timezone.utc)):
                with self.assertRaises(ValueError):
                    m.capture(Path(tmp))
                with self.assertRaises(ValueError):
                    m.score(Path(tmp))
                self.assertFalse(list(Path(tmp).iterdir()))

    def test_bad_sources(self):
        for field, value in [("countryiso3code", "USA"), ("indicator", {"id":"wrong"}),
                             ("date", "2025"), ("value", True), ("value", "null")]:
            with self.subTest(field=field):
                row = dict(self.rows[-1])
                self.rows[-1][field] = value
                with self.assertRaises(ValueError):
                    m.parse(self.fixture(), self.r)
                self.rows[-1] = row

    def test_late_update(self):
        self.meta["lastupdated"] = "2030-01-16"
        with self.assertRaises(ValueError):
            m.parse(self.fixture(), self.r)

    def test_null(self):
        self.rows[-1]["value"] = None
        self.assertIsNone(m.parse(self.fixture(), self.r)[1]["2027"])

    def test_tie(self):
        result = m.metrics([dict(self.r, direction=0)])
        self.assertEqual(result["hits"]["no_change"], 0)
        self.assertEqual(result["exact_matches"]["no_change"], 1)
        self.assertFalse(result["positive_primary_difference"])

    def test_review_and_revision(self):
        with tempfile.TemporaryDirectory() as tmp:
            d=Path(tmp)/self.key
            d.mkdir()
            raw=self.fixture()
            (d/"000001.bin").write_bytes(raw)
            when="2030-01-15T00:00:01+00:00"
            entry=dict(accepted=True, key=self.key, http=200, url=m.request_url(self.r),
                       raw="000001.bin", sha256=m.dig(raw), requested=when,
                       retrieved=when, updated=self.meta["lastupdated"])
            for name in ("000001.json","accepted.json"):
                m.save(d/name, entry)
            self.assertEqual(m.outcome(Path(tmp), self.key, self.r)["status"],"review_required")
            m.save(d/"review.json", dict(sha256=m.dig(raw), unit=self.r["unit"], reviewer="test",
                                         evidence="Synthetic fixture", first_release="unknown",
                                         comparable=True))
            outcome=m.outcome(Path(tmp), self.key, self.r)
            self.assertEqual(outcome["direction"],-1)
            self.assertEqual(outcome["revised_direction"],1)
            with patch.object(m,"now",return_value=datetime(2030,1,16,tzinfo=timezone.utc)):
                score=m.score(Path(tmp))
                self.assertEqual(score["primary"]["n"],1)
                self.assertEqual(score["release"],"WITHHOLD")
                self.assertEqual(score["omissions"]["IEA"]["n"],0)
            (d/"000001.bin").write_bytes(b"changed")
            with self.assertRaises(ValueError):
                m.outcome(Path(tmp), self.key, self.r)


if __name__ == "__main__":
    unittest.main()
