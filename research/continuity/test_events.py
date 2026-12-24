"""Offline acceptance tests. Every mutation starts from an archived response."""
import copy
import gzip
import json
import unittest
from datetime import date
from pathlib import Path

if __package__:
    from . import events
else:
    import events

ROOT = Path(__file__).resolve().parents[2]


class Events(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.capture = json.loads(gzip.decompress((ROOT / events.DIR / '2026-12-24.json.gz').read_bytes()))
        cls.out = {a['id']: dict(a['points']) for a in events.series(ROOT, '2026-12-24')}

    def test_source_ledger(self):
        self.assertEqual(len(self.out), 8)
        for k in ('epa-proposals', 'faa-proposals', 'usgs'):
            data = self.capture['panels'][k]
            n = sum(len(b['rows']) for b in data)
            self.assertEqual(n, len({row[0] for b in data for row in b['rows']}))
            self.assertEqual(n, sum(b['count'] for b in data))
            if k != 'usgs':
                self.assertEqual(sum(self.out['events.' + k].values()), n)
        for k, v in self.out.items():
            if k not in ('events.ssn', 'events.f10.7'):
                days = (date(2026, 12, 21) - date(2020, 11, 24)).days + 1
                self.assertEqual(len(v), days)
                self.assertEqual(max(v), '2026-12-21')
                self.assertTrue(all(type(x) is int and x >= 0 for x in v.values()))

    def test_independent_app_targets(self):
        rows = [a for b in self.capture['panels']['usgs'] for a in b['rows']]
        self.assertEqual(sum(self.out['events.world-m55'].values()), sum(x[2] >= 5.5 for x in rows))
        for key, box in [('chile', (-77, -66, -56, -17)), ('japan', (129, 146, 29, 46)),
                         ('indonesia', (94, 142, -12, 7))]:
            expected = sum(box[0] <= x <= box[1] and box[2] <= y <= box[3] for _, _, _, x, y in rows)
            self.assertEqual(sum(self.out[f'events.{key}-m50'].values()), expected)

    def test_solar_calendar(self):
        self.assertEqual(self.out['events.ssn']['1749-01-31'], 96.7)
        self.assertIn('2000-02-29', self.out['events.ssn'])
        self.assertNotIn('1749-01-31', self.out['events.f10.7'])
        self.assertIn('2026-11-30', self.out['events.f10.7'])
        self.assertTrue(all(f > 0 for f in self.out['events.f10.7'].values()))

    def test_pinned_vintage_matches_separate_provider_count_queries(self):
        rows = events.comparisons(ROOT, '2026-12-24')
        self.assertEqual({r['id']: r['later'] for r in rows}, {
            'events.japan-m50': 531, 'events.chile-m50': 302, 'events.indonesia-m50': 1401,
            'events.world-m55': 2864, 'events.epa-proposals': 1729, 'events.faa-proposals': 2935})
        self.assertTrue(all(r['start'] == '2020-11-24' and r['end'] == '2026-12-01' for r in rows))
        self.assertEqual(sorted(r['delta'] for r in rows), [-2, -1, 0, 0, 0, 1])

    def test_rescan_windows(self):
        self.assertFalse(events.reuse({'end': '2026-11-26'}, date(2026, 12, 24)))
        self.assertTrue(events.reuse({'end': '2024-11-26'}, date(2026, 12, 24)))
        self.assertFalse(events.reuse({'end': '2024-11-26'}, date(2026, 12, 24), full=True))

    def test_empty_register_holiday(self):
        # The Federal Register omits results and page metadata for an empty date.
        self.assertEqual(events.register_rows({'count': 0, 'description': 'No records'}), [])
        for bad in ({'count': 1}, {'count': False}, {'count': 0, 'results': [{}]},
                    {'count': 0, 'next_page_url': 'next'}, {'count': 1, 'results': [],
                                                            'total_pages': 1}):
            with self.assertRaises(ValueError):
                events.register_rows(bad)

    def test_fail_closed(self):
        for key in ('usgs', 'epa-proposals', 'faa-proposals'):
            for fault in ('missing', 'duplicate', 'bad-date', 'replacement', 'digest', 'count'):
                with self.subTest(key=key, fault=fault):
                    panel = copy.deepcopy(self.capture['panels'][key])
                    part = panel[0]
                    if fault == 'missing':
                        panel.pop(1)
                    if fault == 'duplicate':
                        part['rows'][0] = part['rows'][1]
                    if fault == 'bad-date':
                        part['rows'][0][1] = 0 if key == 'usgs' else '1900-01-01'
                    if fault == 'replacement':
                        part['url'] = 'https://example.com/'
                    if fault == 'digest':
                        part['hash'] = 'broken'
                    if fault == 'count':
                        part['count'] -= 1
                    if fault in ('duplicate', 'bad-date'):
                        part['projection'] = events.digest(events.encode(part['rows']))
                    with self.assertRaises(ValueError):
                        events.validate(key, panel, date(2026, 12, 24))


if __name__ == '__main__':
    unittest.main()
