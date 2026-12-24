"""Small boundary and failure tests. Fixtures never enter the research data."""
import copy
from decimal import Decimal
import unittest

import catalog
import compare
import market
import threshold


def series():
    return dict(id="test.days", cadence="daily", path=["test", "level", "series"],
                points=[[f"2026-12-{d:02}", d] for d in range(7,14)],
                note="test", geo="test", unit="mm", vintage="2026-12-14", source="test")


class Boundaries(unittest.TestCase):
    def test_complete_week(self):
        row = series()
        self.assertEqual(threshold.week(row)["points"], [["2026-12-13",70]])
        row["unit"] = "°C"
        self.assertEqual(threshold.week(row)["points"], [["2026-12-13",10]])
        row["points"].pop(1)
        self.assertIsNone(threshold.week(row))

    def test_bad_day(self):
        row = series()
        row["points"][1] = row["points"][0]
        for fn in (threshold.week, threshold.diagnostic):
            with self.assertRaises(ValueError):
                fn(row)

    def test_identity(self):
        for v in [float("nan"),float("inf"),True,None,"42"]:
            row = series()
            row["points"][0][-1] = v
            with self.assertRaises(ValueError):
                catalog.validate(row, {"test"})
        with self.assertRaises(ValueError):
            catalog.validate(dict(series(), vintage="2026-12-12"), {"test"})

    def test_pressure(self):
        self.assertIsNone(threshold.pressure([0,0]))
        self.assertEqual(threshold.pressure([3,-3]), (0,1))
        self.assertEqual(threshold.pressure([-1,0,-2]), (-1,21))
        self.assertEqual(threshold.pressure([1,-3,4]), (1,Decimal(27)/17))
        self.assertEqual(threshold.pressure([10,-30,40]), threshold.pressure([.1,-.3,.4]))

    def test_state(self):
        a, cross = threshold.transition((1,.8,-.5,0),1,1,1)
        self.assertTrue(cross)
        self.assertEqual(a, (1,1,-.25,1))
        b, cross = threshold.transition(a,1,1.5,1)
        self.assertFalse(cross)
        self.assertEqual(b, (1,1.5,.125,2))
        c, cross = threshold.transition(b,-1,2,1)
        self.assertFalse(cross)
        self.assertEqual(c,(-1,2,.5,1))

    def test_saturation_and_gaps(self):
        row = dict(series(), cadence="annual",
                   points=[[f"{year}-12-31",year] for year in range(1980,2025)])
        s = threshold.diagnostic(row)
        self.assertEqual((s["boundary"],s["calls"],s["confidence_pct"]), (21,0,None))
        row["points"] = row["points"][::2]
        self.assertEqual(threshold.diagnostic(row)["training"], 0)

    def test_no_calibration_lookahead(self):
        row = dict(series(), cadence="annual", points=[
            [f"{year}-12-31",year%5] for year in range(1980,2024)])
        later = copy.deepcopy(row)
        later["points"][-1][1] += 500
        self.assertEqual(threshold.diagnostic(row)["boundary"], threshold.diagnostic(later)["boundary"])

    def test_collision_order(self):
        rows = [dict(series(), vintage=f"2026-12-{i}") for i in (15,13,14)]
        rows[0]["points"][0][-1] = 0
        overlaps, diff = compare.collisions(rows)
        self.assertEqual(len(overlaps),2)
        self.assertEqual([(d["a_vintage"],d["b_vintage"],d["delta"]) for d in diff],
                         [("2026-12-14","2026-12-15",-7)])
        rows[0]["unit"] = "cm"
        with self.assertRaises(ValueError):
            compare.collisions(rows)

    def test_no_invented_path(self):
        a = {t:(str(t),t) for t in range(16)}
        b = {t:v for t,v in a.items() if t%2}
        self.assertEqual(compare.lag(a,b,a)["n"],7)
        self.assertNotIn("xz",compare.lag(a,b,a))
        self.assertEqual(compare.lag(a,a,a)["status"],"reverse as strong or stronger")

    def test_gate(self):
        self.assertFalse(market.screen(99,100,140,200)[1])
        self.assertFalse(market.screen(10,12,199,200)[1])
        self.assertFalse(market.screen(99,100,199,199)[1])
        self.assertTrue(market.screen(99,100,141,200)[1])
