"""Contract and independent anchor checks for the public historical adapters."""

import calendar
import csv
import gzip
import json
import math
import unittest
from datetime import date, timedelta
from pathlib import Path

if __package__:
    from . import legacy
else:
    import legacy

ROOT = Path(__file__).resolve().parents[2]


class HistoricalSources(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        rows = list(legacy.series(ROOT))
        cls.by_id = {s['id']: s for s in rows}
        if len(cls.by_id) != len(rows):
            raise ValueError("duplicate series id")

    def test_contract(self):
        for key, s in self.by_id.items():
            self.assertEqual(set(s), set("id path geo unit cadence source vintage points note".split()))
            self.assertNotIn(" ", key)
            self.assertTrue((ROOT / s['source']).is_file())
            self.assertGreaterEqual(len(s['path']), 3)
            self.assertTrue(all(s.values()))
            self.assertIn(s['cadence'], {'annual', 'monthly', 'session', 'daily'})
            dates = [date.fromisoformat(d) for d, _ in s['points']]
            self.assertEqual(dates, sorted(set(dates)))
            self.assertLessEqual(dates[-1], date.fromisoformat(s['vintage']))
            self.assertTrue(all(math.isfinite(v) for d, v in s['points']))
            if s['cadence'] in ('annual', 'monthly'):
                self.assertTrue(all(d.day == calendar.monthrange(d.year, d.month)[1] for d in dates))

    def test_wdi_reconstruct_annual_sources(self):
        for name, file, field in (
            ('econ', 'lib/server/economic-publication.json', 'values'),
            ('social', 'public/validation/wdi-release.json', 'countries'),
        ):
            data = json.loads((ROOT / file).read_text())
            for code, item in data['indicators'].items():
                for geo, values in item[field].items():
                    key = f'legacy.{name}.{code}.{geo}'
                    if not any(x is not None for x in values):
                        self.assertNotIn(key, self.by_id)
                        continue
                    actual = dict(self.by_id[key]['points'])
                    self.assertEqual([actual.get(f"{year}-12-31")
                                      for year in range(data['firstYear'], data['lastYear'] + 1)], values)
        self.assertEqual(self.by_id['legacy.trade.FP.CPI.TOTL.ZG.PAN']['points'][-1],
                         ['2025-12-31', -0.187950146495633])
        self.assertEqual(self.by_id['legacy.econ.FP.CPI.TOTL.ZG.PAN']['path'],
                         self.by_id['legacy.trade.FP.CPI.TOTL.ZG.PAN']['path'])

    def test_month_keys_and_edition_boundaries(self):
        self.assertEqual(self.by_id['legacy.pinkEarly.brent']['points'][0], ['1960-01-31', 1.6])
        self.assertEqual(self.by_id['legacy.pink10.gold']['points'][-1], ['2026-10-31', 4105])
        self.assertEqual(self.by_id['legacy.pink11.gold']['points'][-1], ['2026-11-30', 3821])
        self.assertEqual(self.by_id['legacy.pink10.wheat']['path'], self.by_id['legacy.pink11.wheat']['path'])
        self.assertEqual(len(self.by_id['legacy.pink11.copper']['points']), 300)

    def test_portwatch(self):
        for k in ('cape', 'malacca', 'suez', 'panama'):
            p = self.by_id['legacy.port.' + k]['points']
            self.assertEqual(len(p), 1820)
            self.assertEqual(date.fromisoformat(p[-1][0]) - date.fromisoformat(p[0][0]),
                             timedelta(days=1819))
            self.assertTrue(all(type(v) is int and v >= 0 for _, v in p))
        self.assertEqual(self.by_id['legacy.port.suez']['points'][-1], ['2026-11-22', 33])

    def test_fred_missing_and_reset(self):
        rates = dict(self.by_id['legacy.fred.DGS10']['points'])
        self.assertNotIn('2026-11-26', rates)
        self.assertEqual(rates['2026-11-27'], 4.94)
        self.assertEqual(self.by_id['legacy.fred.FEDFUNDS']['points'][0], ['1954-07-31', 0.80])
        self.assertEqual(self.by_id['legacy.fred.FEDFUNDS']['points'][-1], ['2026-10-31', 3.88])
        self.assertEqual(self.by_id['legacy.fred.DCOILBRENTEU']['points'][-1], ['2026-11-24', 91.80])

    def test_stata_periods_and_independent_anchors(self):
        recent = self.by_id['legacy.gpr.GPR']['points']
        historic = self.by_id['legacy.gpr.GPRH']['points']
        self.assertEqual(recent[0][0], '1985-01-31')
        self.assertEqual(historic[0][0], '1900-01-31')
        self.assertEqual(len(recent), 502)
        self.assertEqual(len(historic), 1522)
        self.assertEqual(recent[-1], ['2026-10-31', 150.52000427246094])
        self.assertEqual(self.by_id['legacy.gpr.GPRC_ARG']['points'][-1][1], 0.08208496123552322)
        self.assertNotEqual(self.by_id['legacy.gpr.GPRC_SAU']['path'],
                            self.by_id['legacy.gpr.GPRHC_SAU']['path'])

    def test_market_closes_and_source_separation(self):
        p = dict(self.by_id['legacy.market02.AAPL']['points'])
        self.assertEqual(p['2026-01-14'], 259.9599914550781)
        self.assertEqual(p['2026-02-05'], 275.9100036621094)
        self.assertEqual(dict(self.by_id['legacy.market12.AAPL']['points'])['2026-03-05'],
                         260.2900085449219)
        self.assertNotEqual(self.by_id['legacy.market02.SOL']['path'],
                            self.by_id['legacy.market12.SOL']['path'])
        self.assertEqual(self.by_id['legacy.market02.IOZ.AX']['unit'], 'AUD')
        self.assertEqual(self.by_id['legacy.market02.XIU.TO']['unit'], 'CAD')
        with gzip.open(ROOT / 'public/validation/market-origins-2026-12-02.csv.gz', 'rt') as f:
            for row in csv.DictReader(f):
                if row['market'] == 'AAPL':
                    day = date.fromisoformat(row['cutoff_utc']) - timedelta(days=1)
                    self.assertEqual(p[day.isoformat()], float(row['observed']))

    def test_fail_closed_on_ambiguous_data(self):
        for bad in ([['2020-01-01', 1], ['2020-01-01', 1]], [['2027-01-01', 4]],
                    [['2020-02-30', 0]], [['2020-01-02', True]], [['2020-01-03', math.nan]]):
            with self.assertRaises(ValueError):
                legacy.record('x', ['a', 'b', 'c'], 'WLD', 'index', 'daily', 'test',
                              '2026-01-01', bad, 'invalid input rejection')
        with self.assertRaises(ValueError):
            legacy.unpacked({'data': 'H4sIAAAAAAACAwMAAAAAAAAAAAA=', 'bytes': 0, 'sha256': '0'*64})


if __name__ == '__main__':
    unittest.main()
