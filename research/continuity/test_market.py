"""Independent checks of the market archive and guardrails. No online lookups."""
import hashlib
import json
import math
import unittest
from pathlib import Path

if __package__:
    from . import market
else:
    import market

ROOT = Path(__file__).resolve().parents[2]


class GateTests(unittest.TestCase):
    def test_denominators_and_exact_edges(self):
        # Joint hits divide by the forecast. MAPE divides by the close.
        self.assertTrue(market.joint("100", "88", "88", "112"))
        self.assertTrue(market.joint("100", "112", "88", "112"))
        self.assertFalse(market.joint("100", "112.0000000000000001", "80", "140"))
        self.assertFalse(market.joint("100", "102", "95", "101"))
        self.assertFalse(market.joint("100", "113", "80", "120"))
        for invalid in ("0", "-1", "NaN", "Infinity", ""):
            with self.subTest(value=invalid), self.assertRaises(ValueError):
                market.joint("100", invalid, "88", "112")

    def test_bound_by_inverting_binomial_score(self):
        for hits, n in [(0, 17), (12, 14), (14, 14), (63, 80), (83, 100)]:
            bound = market.wilson(hits, n)
            self.assertLessEqual(bound, hits / n)
            self.assertGreaterEqual(bound, 0)
            if hits:
                z = (hits - n * bound) / math.sqrt(n * bound * (1 - bound))
                self.assertAlmostEqual(z, 1.6448536269514722, 12)
            else:
                self.assertEqual(bound, 0)

    def test_strict_two_part_rule(self):
        self.assertEqual(market.screen(20, 20, 199, 199), (None, False))
        self.assertFalse(market.screen(20, 20, 140, 200)[1])
        self.assertTrue(market.screen(20, 20, 141, 200)[1])
        self.assertFalse(market.screen(12, 14, 178, 209)[1])
        for bad in [(0, 0), (-1, 1), (3, 2), (1, True), (2.0, 3)]:
            with self.subTest(counts=bad), self.assertRaises(ValueError):
                market.wilson(*bad)

    def test_residence_does_not_imply_crossing(self):
        self.assertEqual(market.state(1.5, 1.5), (1, True))
        self.assertEqual(market.state(.75, 1.5), (.5, False))
        for v in (0, -1, math.inf, math.nan, 1.0):
            with self.subTest(cutoff=v), self.assertRaises(ValueError):
                market.state(1.2, v)
        # Starting above allows uninterrupted attainment without a crossing.
        market.validate_event(True, 1, 0)
        for args in [(False, 1, 0), (True, 0, 1), (False, 0, 1)]:
            with self.assertRaises(ValueError):
                market.validate_event(*args)

    def test_conflicting_or_overlapping_periods(self):
        old = {"origin": "2026-01-01", "target": "2026-01-16", "actual": "104"}
        new = {"origin": old["target"], "target": "2026-01-31", "reference": "104"}
        market.contiguous(old, new)
        for edit in ({"origin": old["origin"]}, {"origin": "2026-01-15"},
                     {"origin": "2026-01-17"}, {"reference": "105"}):
            with self.assertRaises(ValueError):
                market.contiguous(old, new | edit)

    def test_file_corruption_and_multiple_identities(self):
        with self.assertRaises(ValueError):
            market.verify_bytes(b"wrong", "0" * 64, "tamper")
        with self.assertRaises(ValueError):
            market.index([{"symbol": "A"}, {"symbol": "A"}])

    def test_horizon_is_market_specific(self):
        calendar = json.loads((ROOT / market.CALENDAR).read_bytes())
        targets = [("ETH", "crypto", "2026-12-27"), ("AAPL", "equities", "2027-01-06"),
                   ("XIU.TO", "etfs", "2027-01-07"), ("IOZ.AX", "etfs", "2027-01-07")]
        for symbol, group, target in targets:
            ref = {"symbol": symbol, "group": group}
            market._check_period(ref, "2026-12-12", target, calendar)
            with self.subTest(symbol=symbol), self.assertRaises(ValueError):
                market._check_period(ref, "2026-12-12", "2026-12-28", calendar)

    def test_date_deletion_keeps_equal_market_weight(self):
        # Arithmetic fixture only. Omit the shared date in both series.
        rows = {"x": [{"origin": t, "probability": p, "attain": 0} for t, p in
                      [("a", 0), ("b", 1), ("c", 1)]],
                "y": [{"origin": t, "probability": p, "attain": 1} for t, p in
                      [("a", 0), ("b", .5)]]}
        scores = market._date_sensitivity(rows)
        self.assertEqual(scores["a"], (1 - .75) / 2)
        self.assertEqual(scores["c"], (.5 - .375) / 2)


class ArchiveTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.result = market.audit(ROOT)

    def test_evidence_kept_separate(self):
        result = self.result
        s = result["summary"]
        self.assertEqual((len(result["markets"]), len(s["excluded"])), (35, 40))
        self.assertEqual((s["cases"], s["origin_dates"], s["rolling_count"]), (696, 54, 7922))
        self.assertEqual((s["joint_hits"], s["above"], s["attain"], s["cross"]), (390, 2, 13, 13))
        self.assertEqual(len(s["attain_by_origin"]), 5)
        self.assertEqual(sum(sorted(s["attain_by_origin"].values())[-2:]), 10)
        self.assertEqual(s["eligible"], 0)
        self.assertEqual(sum(m["lower95_pct"] is None for m in result["markets"]), 5)
        self.assertEqual(sum(m["eligible"] for m in result["markets"]), 0)
        self.assertEqual(json.loads(json.dumps(result, allow_nan=False)), result)

    def test_adverse_controls_retained(self):
        s = self.result["summary"]
        self.assertAlmostEqual(s["brier"]["conditional"], 0.01706115545215779, 14)
        self.assertAlmostEqual(s["brier"]["never"], 0.016075904045828857, 14)
        self.assertAlmostEqual(s["mean_market_mape_pct"]["ent"], 10.222497789484922, 11)
        self.assertAlmostEqual(s["mean_market_mape_pct"]["noChange"], 9.445907397997958, 11)
        self.assertGreater(s["brier"]["conditional"], s["brier"]["never"])
        self.assertGreater(s["mean_market_mape_pct"]["ent"], s["mean_market_mape_pct"]["noChange"])
        deletion = s["conditional_minus_never_brier_omitting_origin"]
        self.assertEqual(len(deletion), 54)
        self.assertTrue(all(v > 0 for v in deletion.values()))

    def test_reject_disagreement_in_lag_or_venue(self):
        folder = ROOT / market.STUDY
        docs = json.loads((folder / "sources.json").read_bytes())
        frozen = json.loads((folder / "forecasts.json").read_bytes())["forecasts"][0]
        calendar = json.loads((ROOT / market.CALENDAR).read_bytes())
        s = frozen["symbol"]
        ref = market.index(json.loads((ROOT / market.BASE).read_bytes())["rows"])[s]
        inv = market.index(docs["inventory"], "instrument")[s]
        decision = market.index(docs["decisions"])[s]
        for update in ({"venue": "Kraken"}, {"inputsHash": "0" * 64}, {"eligibility": "released"}):
            with self.assertRaises(ValueError):
                market._lineage(ref, decision, inv, frozen | update, calendar)
        # Preserve internal hash agreement so that the availability check itself has to fail.
        inv["sources"][0]["lagDays"] += 1000
        data = json.dumps(inv["sources"], separators=(",", ":"), ensure_ascii=False).encode()
        inv["inputsHash"] = frozen["inputsHash"] = hashlib.sha256(data).hexdigest()
        with self.assertRaisesRegex(ValueError, "modeled availability"):
            market._lineage(ref, decision, inv, frozen, calendar)

    def test_unscored_register(self):
        rows = self.result["future"]
        self.assertEqual(len(rows), 35)
        self.assertEqual({r["symbol"] for r in rows}, {r["symbol"] for r in self.result["markets"]})
        self.assertTrue(all(r["claim"] == "withheld" and r["outcome"] is None for r in rows))
        self.assertEqual({r["target"] for r in rows}, {"2026-12-27", "2027-01-06", "2027-01-07"})
        self.assertTrue(all(r["target"] > r["as_of"] for r in rows))
        self.assertTrue(all("prices" not in r and "probability" not in r for r in rows))


if __name__ == "__main__":
    unittest.main()
