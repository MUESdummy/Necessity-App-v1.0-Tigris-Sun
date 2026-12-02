"""Recalculate the published 12- and 15-period comparison from the dated forecast rows."""
import csv
import gzip
import hashlib
import json
import unittest
from collections import defaultdict
from math import isclose
from pathlib import Path
from statistics import mean

VALIDATION = Path(__file__).resolve().parents[1] / 'public' / 'validation'


def metrics(rows, days):
    errors, matched_errors, flat_errors, joint_hits, losses = [], [], [], [], []
    for row in rows:
        actual, estimate, low, high, matched = (
            float(row[name + days]) for name in ('observed', 'ent', 'lower', 'upper', 'matched')
        )
        reference = float(row['reference'])
        errors.append(100 * abs(estimate - actual) / actual)
        matched_errors.append(100 * abs(matched - actual) / actual)
        flat_errors.append(100 * abs(reference - actual) / actual)
        joint_hits.append(100 * (low <= actual <= high and abs(estimate - actual) <= .12 * estimate))
        losses.append((high - low + 10 * max(0, low - actual) + 10 * max(0, actual - high)) / reference)
    return {
        'pointErrorPercent': mean(errors), 'matchedPointErrorPercent': mean(matched_errors),
        'unchangedPointErrorPercent': mean(flat_errors), 'jointCoveragePercent': mean(joint_hits),
        'intervalScore': mean(losses),
    }


class PairedMarketHorizons(unittest.TestCase):
    def compare_scores(self, actual, recorded):
        self.assertEqual(actual.keys(), recorded.keys())
        for key, value in actual.items():
            self.assertTrue(isclose(value, recorded[key], rel_tol=1e-10, abs_tol=1e-12), key)

    def test_issued_table_and_historical_controls(self):
        report = json.loads((VALIDATION / 'market-horizon-comparison-2026-12-02.json').read_text())
        edition = json.loads((VALIDATION / 'market-accuracy-2026-12-02.json').read_text())['options']
        csv_path = VALIDATION / 'market-horizon-pairs-2026-12-02.csv.gz'
        self.assertEqual(hashlib.sha256(csv_path.read_bytes()).hexdigest(), report['csvSha256'])
        with gzip.open(csv_path, 'rt') as stream:
            rows = list(csv.DictReader(stream))
        self.assertEqual(len(set((r['market'], r['origin_utc']) for r in rows)), len(rows))
        self.assertTrue(all(r['origin_utc'] < r['target12_utc'] < r['target15_utc'] for r in rows))
        markets = {m['symbol']: m for m in report['markets']}
        self.assertEqual(markets.keys(), {s for s, item in edition.items() if item['metric'] == 'range-coverage'})
        self.assertEqual(set(report['withheld']) | markets.keys(), set(edition))
        for symbol, item in markets.items():
            self.assertEqual(item['tapeSha256'], edition[symbol]['tapeHash'], symbol)
        for sample in ('rolling', 'disjoint'):
            grouped = defaultdict(list)
            for r in rows:
                if sample == 'rolling' or r['disjoint'] == '1':
                    grouped[r['market']].append(r)
            self.assertEqual(grouped.keys(), markets.keys())
            self.assertEqual(sum(map(len, grouped.values())), report[sample]['pairedOrigins'])
            days = {r['origin_utc'] for group in grouped.values() for r in group}
            self.assertEqual(len(days), report[sample]['distinctOriginDates'])
            for label, horizon in [('twelve', '12'), ('fifteen', '15')]:
                scores = []
                for symbol, group in grouped.items():
                    if sample == 'disjoint':
                        self.assertTrue(all(a['target15_utc'] <= b['origin_utc'] for a, b in zip(group, group[1:])))
                    values = metrics(group, horizon)
                    scores.append(values)
                    self.compare_scores(values, markets[symbol][sample][label])
                self.compare_scores({k: mean(s[k] for s in scores) for k in scores[0]}, report[sample][label])
