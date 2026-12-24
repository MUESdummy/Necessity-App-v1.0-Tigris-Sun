"""Public archive regression tests and receipt corruption checks."""
import json
import unittest
from datetime import timedelta
from pathlib import Path

if __package__:
    from . import feeds, history
else:
    import feeds
    import history

ROOT = Path(__file__).resolve().parents[2]
LAST = "d875b56c87ee18055bacc9227b5531cc423a8571"


class PublicationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        result = feeds.audit(ROOT)
        pubs = result["publications"]
        boundary = next(i for i, row in enumerate(pubs) if row["commit"] == LAST)
        cls.pubs = pubs[:boundary+1]
        prefix = {p["commit"] for p in cls.pubs}
        cls.weather = [r for r in result["weather"] if r["commit"] in prefix]
        cls.quotes = [r for r in result["quotes"] if r["commit"] in prefix]

    def test_branch_prefix(self):
        self.assertEqual(len(self.pubs), 59)
        self.assertEqual(self.pubs[0]["commit"], "90f551bd0ac040e5ec7d626903a3813e9abf285f")
        self.assertEqual(self.pubs[0]["market_schema"], None)
        self.assertEqual(sum(p["market_schema"] == 1 for p in self.pubs), 9)
        self.assertEqual(sum(p["market_schema"] == 2 for p in self.pubs), 49)
        self.assertEqual(sum(p["measured"] for p in self.pubs), 1879)
        self.assertEqual(sum(p["unavailable"] for p in self.pubs), 2471)
        self.assertEqual(sum(p["carried"] for p in self.pubs), 219)
        self.assertEqual(sum(p["reused_envelope"] for p in self.pubs), 7)
        self.assertEqual(sum(p["stale"] for p in self.pubs), 238)
        self.assertEqual(sum(p["repeated"] for p in self.pubs), 951)
        for pub in self.pubs:
            self.assertEqual(pub["unavailable"], len(pub["reasons"]))
            self.assertEqual(pub["measured"], pub["new_quotes"] + pub["stale"] +
                             pub["repeated"] + len(pub["revisions"]))

    def test_retrieval_windows(self):
        self.assertEqual(len(self.weather), 6246)
        self.assertEqual(len({r["id"] for r in self.weather}), 6246)
        self.assertEqual(len({r["receipt_sha256"] for r in self.weather}), 694)
        self.assertEqual(sum(len(p["weather_retained"]) for p in self.pubs), 14)
        self.assertEqual(sum(len(p["weather_new"]) for p in self.pubs) * 9, len(self.weather))
        self.assertEqual({r["lead_days"] for r in self.weather}, set(range(1, 10)))
        self.assertTrue(all(r["kind"] == "archived_forecast" for r in self.weather))
        rejected = [r for p in self.pubs for r in p["precipitation_rejected"]]
        self.assertEqual(sum(r["raw"] == -.1 for r in rejected), 50)
        self.assertEqual(sum(r["raw"] == -.2 for r in rejected), 11)
        self.assertEqual({r["id"] for r in rejected},
                         {r["id"] for r in self.weather if r["ecmwf_precip_mm"] is None})
        self.assertTrue(all(r["gfs_precip_mm"] >= 0 for r in self.weather))

    def test_measurement_identity_and_conflicts(self):
        self.assertEqual(len(self.quotes), 688)
        self.assertEqual(len({r["id"] for r in self.quotes}), len(self.quotes))
        self.assertEqual(len({(r["instrument"], r["barDate"]) for r in self.quotes}), 669)
        changed = [r for p in self.pubs for r in p["revisions"]]
        self.assertEqual([(r["instrument"], r["barDate"]) for r in changed],
                         [("XIU.TO", "2026-12-01"), ("XIU.TO", "2026-12-09")])
        self.assertTrue(all(r["prior_price"] != r["price"] for r in changed))
        dates = [r for r in self.quotes if r["instrument"] == "BTC" and r["barDate"] == "2026-12-01"]
        self.assertEqual({r["venue"] for r in dates}, {"Coinbase Exchange", "Kraken"})

    def test_retention_and_unavailable_evidence(self):
        latest = self.pubs[-1]
        self.assertEqual((latest["measured"], latest["unavailable"]), (19, 56))
        self.assertIn("SPY", latest["carried_ids"])
        self.assertFalse(any(q["commit"] == latest["commit"] and q["instrument"] == "SPY"
                             for q in self.quotes))
        self.assertTrue(all(p["new_quotes"] == 0 for p in self.pubs if p["reused_envelope"]))
        self.assertEqual(sum(len(p["nasdaq_new"]) for p in self.pubs), 4)
        self.assertEqual(sum(len(p["nasdaq_retained"]) for p in self.pubs), 12)


class ReceiptTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows = list(history.receipts(ROOT))[:11]

    def test_forecast_tampering(self):
        record = json.loads(self.rows[0]["files"]["forecasts.json"])["forecasts"]["riyadh"]
        for field in ("forecastRaw", "forecastCheckedAt", "forecastUrl", "forecastReceiptSha256"):
            with self.subTest(field=field), self.assertRaises(ValueError):
                feeds.forecast("riyadh", record | {field: record[field] + "x"})
        with self.assertRaises(ValueError):
            feeds.forecast("delhi", record)

    def test_dates_rejected_even_with_matching_hash(self):
        record = json.loads(self.rows[0]["files"]["forecasts.json"])["forecasts"]["riyadh"]
        original = json.loads(record["forecastRaw"])
        original["daily"]["time"][1] = original["daily"]["time"][0]
        record["forecastRaw"] = feeds.compact(original)
        record["forecastSha256"] = feeds.sha(record["forecastRaw"])
        record["forecastReceiptSha256"] = feeds.sha(feeds.compact([
            record["forecastUrl"], record["forecastCheckedAt"], record["forecastSha256"]]))
        with self.assertRaisesRegex(ValueError, "Forecast dates"):
            feeds.forecast("riyadh", record)

    def test_future_and_expired_copies(self):
        first = self.rows[0]
        now = feeds.instant(first["time"])
        with self.assertRaisesRegex(ValueError, "Future"):
            feeds._weather({}, first["files"], now-timedelta(seconds=1), set(), [])
        pub, weather = {"weather_stale": []}, []
        feeds._weather(pub, first["files"], now+timedelta(hours=49), set(), weather)
        self.assertEqual(set(pub["weather_stale"]), feeds.LOCATIONS.keys())
        self.assertFalse(weather)

    def test_market_tampering(self):
        raw = self.rows[1]["files"]["market-status.json"]
        with self.assertRaises(ValueError):
            feeds.envelope(raw.replace('"measured"', '"unavailable"', 1))
        with self.assertRaises(ValueError):
            feeds.envelope(raw.replace('"feed":', '"feed":{},"feed":', 1))

    def test_roll_and_eligibility_tampering(self):
        feed = feeds.envelope(self.rows[10]["files"]["market-status.json"])[0]
        calendar = json.loads((ROOT / feeds.CALENDAR).read_text())
        m = feed["markets"]["SPY"]["lastMeasured"]
        for field, change in (
            ("confidenceScore", 100), ("copperEligible", not m["copperEligible"]),
            ("rollingOrigins", m["rollingOrigins"] | {"pointErrorPercent": -1}),
            ("observation", m["observation"] | {"venue": "Kraken"}),
            ("observation", m["observation"] | {"checkedAt": feed["checkedAt"]+1}),
        ):
            with self.subTest(field=field), self.assertRaises(ValueError):
                feeds._quote("SPY", m | {field: change}, feed, False, calendar, {})

    def test_unavailable_copy_cannot_corroborate_a_market(self):
        feed = feeds.envelope(self.rows[10]["files"]["market-status.json"])[0]
        calendar = json.loads((ROOT / feeds.CALENDAR).read_text())
        m = feed["markets"]["JPM"]["lastMeasured"]
        item = json.loads(self.rows[3]["files"]["market-nasdaq.json"])["quotes"]["JPM"]
        m["sourceConfirmation"]["publicCopy"] = dict(url=feeds.COPY_URL, capturedAt=item["capturedAt"],
                                                      sha256=item["sha256"])
        with self.assertRaisesRegex(ValueError, "Nasdaq copy"):
            feeds._quote("JPM", m, feed, False, calendar, {})

    def test_nasdaq_tampering(self):
        item = json.loads(self.rows[3]["files"]["market-nasdaq.json"])["quotes"]["JPM"]
        with self.assertRaises(ValueError):
            feeds.nasdaq("JPM", item | {"body": item["body"] + " "})
        with self.assertRaises(ValueError):
            feeds.nasdaq("XLP", item)
        parsed = json.loads(item["body"])
        parsed["data"]["tradesTable"]["rows"][0]["close"] = "1,2,3"
        raw = feeds.compact(parsed)
        with self.assertRaisesRegex(ValueError, "Malformed Nasdaq"):
            feeds.nasdaq("JPM", item | {"body": raw, "sha256": feeds.sha(raw)})


if __name__ == "__main__":
    unittest.main()
