"""Synthetic controls only. Nothing in this module is observed market data."""
import json
from datetime import timedelta
from decimal import Decimal
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, main
from unittest.mock import patch

import crypto as c


def response(s):
    t = c.START
    if s in c.KRAKEN:
        bar = [t, "3", "5", "2", "4", "3.8", "10", 30]
        nxt = [t+86400] + bar[1:]
        return json.dumps({"error": [], "result": {s+"USD": [bar, nxt], "last": t}})
    return json.dumps([[t, 2, 5, 3, 4, 10+ord(s[0])*100+ord(s[-1])]])


def make():
    rows = {}
    observations = []
    for i, s in enumerate("ADA NEAR SOL XLM AAVE BTC".split()):
        venue = c.KR if s in c.KRAKEN else c.CB
        row = dict(symbol=s, venue=venue, target="2026-12-27", currency="USD")
        rows[s] = row | {m: Decimal(4 if m == "noChange" else 5) for m in c.METHODS}
        raw = response(s)
        observations.append(dict(row, raw=raw, sourceSha256=c.sha(raw.encode()),
                                 sourceUrl=c.urls(row)[0], retrievedAt=c.stamp(c.DUE),
                                 close=Decimal(4)))
    return rows, observations


class Contract(TestCase):
    def setUp(self):
        self.rows, self.obs = make()

    def test_analytic(self):
        result = c.aggregate(self.rows, self.obs, c.DUE)
        for k, n in (("all", 6), (c.CB, 2), (c.KR, 4)):
            summary = result["groups"][k]
            self.assertEqual(summary["n"], n)
            self.assertEqual(Decimal(summary["mapePercent"]["noChange"]), 0)
            self.assertEqual(Decimal(summary["mapePercent"]["ratioReturn"]), 25)
            self.assertEqual(summary["comparisons"]["noChange"]["ent"]["wins"], n)
            self.assertEqual(summary["comparisons"]["analog"]["ratioReturn"]["ties"], n)
        self.assertFalse(result["clearance"])

    def test_incomplete(self):
        result = c.aggregate(self.rows, self.obs[:-1], c.DUE)
        self.assertEqual(result["missing"], ["BTC"])
        self.assertNotIn("groups", result)

    def test_reject(self):
        for changes in [dict(venue=c.CB), dict(symbol="ABC"), dict(currency="EUR"),
                        dict(close=Decimal("4.00000000001")), dict(target="2026-12-26"),
                        dict(sourceSha256="f"*64), dict(sourceUrl=c.urls(self.rows["XLM"])[0]),
                        dict(retrievedAt="2026-12-26T23:59:59Z"), dict(retrievedAt="2026-12-27T00:00:01Z")]:
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                c.aggregate(self.rows, [dict(self.obs[0], **changes)], c.DUE)
        for sample in ([self.obs[0]]*2, [self.obs[-1], dict(self.obs[-2], sourceSha256=self.obs[-1]["sourceSha256"])]):
            with self.assertRaises(ValueError):
                c.aggregate(self.rows, sample, c.DUE)

    def test_rehashed_invalid_candles(self):
        t = c.START
        for bad in [[[t, 2, 5, 3, 4, 10]] * 2, [[t-86400, 2, 5, 3, 4, 10]],
                    [[t, 2, 5, 3, 4, 0]], [[t, 2, 3, 3, 4, 10]]]:
            raw = json.dumps(bad)
            with self.assertRaises(ValueError):
                c.validate(self.rows["BTC"], dict(self.obs[-1], raw=raw, sourceSha256=c.sha(raw.encode())), c.DUE)
        for raw in [response("ADA").replace("ADAUSD", "NEARUSD"),
                    response("ADA").replace(str(t+86400), str(t)).replace(str(t)+', "3"', str(t-86400)+', "3"', 1),
                    response("ADA").replace('"10", 30', '"10", 0')]:
            with self.assertRaises(ValueError):
                c.validate(self.rows["ADA"], dict(self.obs[0], raw=raw, sourceSha256=c.sha(raw.encode())), c.DUE)

    def test_early_collection_makes_no_request(self):
        with patch.object(c, "utcnow", return_value=c.DUE-timedelta(seconds=1)), patch.object(c, "fetch") as get:
            with self.assertRaises(ValueError):
                c.collect(self.rows, Path("must-never-exist"))
            get.assert_not_called()

    def test_collector_uses_original_venue(self):
        def fake(url):
            s = next(s for s in self.rows if url in c.urls(self.rows[s]))
            return 200, "Sun, 27 Dec 2026 00:00:00 GMT", response(s).encode()
        with TemporaryDirectory() as folder, patch.object(c, "fetch", side_effect=fake), \
             patch.object(c, "utcnow", return_value=c.DUE), patch.object(c.time, "sleep"):
            batch = c.collect(self.rows, Path(folder)/"capture")
            obs = c.parse(batch.read_bytes())["observations"]
            self.assertEqual(c.aggregate(self.rows, obs, c.DUE)["observed"], 6)
            with self.assertRaises(FileExistsError):
                c.collect(self.rows, batch.parent)

    def test_duplicate_json(self):
        with self.assertRaises(ValueError):
            c.parse('{"n":2,"n":2}')


if __name__ == "__main__":
    main()
