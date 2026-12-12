"""Verify daily funding extracts. Only 'origin' is used from optional case data."""
import argparse
import csv
from collections import Counter
from datetime import date, timedelta
from decimal import Decimal as D
from hashlib import sha256
from pathlib import Path

HASHES = {
    'funding.csv': '589642fafc55ae0c3f5ed74b103a5749a26bc1d9419f16cbd54fca96538fafa0',
    'percentiles.csv': '8ce817d90e3090abf730dfa85811599629142d7cd07c764d0fb02fa20aee9f9b',
    'sofrindex.csv': '3ab2859f70afe825ac4dba6583cae6656c032711b88c9160c457d965c52e995e',
}


def require(condition, problem):
    if not condition:
        raise ValueError(problem)


def read_table(filename):
    path = Path(__file__).with_name(filename)
    require(sha256(path.read_bytes()).hexdigest() == HASHES[filename], f'Hash mismatch {filename}')
    with path.open(newline='') as f:
        rows = list(csv.DictReader(f))
    start = date(2024, 6, 3)
    end = date(2026, 11, 30 if filename == 'sofrindex.csv' else 27)
    dates = [start + timedelta(days=i) for i in range((end-start).days+1)]
    expected = [d for d in dates if d.weekday() < 5]
    require([date.fromisoformat(row['date']) for row in rows] == expected, f'Bad calendar {filename}')
    return dict(zip(expected, rows))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cases', type=Path, help='CSV with ISO origin dates for optional availability check')
    args = parser.parse_args()
    source = read_table('funding.csv')
    percentiles = read_table('percentiles.csv')
    idx = read_table('sofrindex.csv')
    counts = Counter()
    matched = []
    for d, row in source.items():
        for code in ('SOFR', 'EFFR'):
            rate, volume = row[code], row[code+'VOL']
            lo, hi = (percentiles[d][code+q] for q in ('1', '99'))
            require(len(set(map(bool, (rate, volume, lo, hi)))) == 1, f'Inconsistent missing {code} {d}')
            if rate:
                require(D(lo) <= D(rate) <= D(hi) and D(volume) > 0, f'Bad rate or volume {code} {d}')
                counts[code] += 1
        require(bool(row['SOFR']) == bool(idx[d]['SOFRINDEX']), f'Index date mismatch {d}')
        if row['SOFR'] and row['EFFR']:
            matched.append(d)
    require(counts == {'SOFR': 620, 'EFFR': 623} and len(matched) == 620, 'Unexpected counts')
    print('Matched', len(matched), 'out of', len(source), 'weekdays.', dict(counts))
    index = [(d, D(row['SOFRINDEX'])) for d, row in idx.items() if row['SOFRINDEX']]
    require(len(index) == counts['SOFR'] + 1, 'Incomplete index check')
    errors = []
    for (t, old), (u, new) in zip(index, index[1:]):
        factor = 1 + D(source[t]['SOFR']) * (u-t).days / D(36000)
        # Each eight-place endpoint contributes at most half a unit of rounding.
        require(abs(new - old*factor) <= D('0.000000005') * (1+factor), f'Index mismatch {t}')
        implied = D(36000) * (new/old - 1) / (u-t).days
        errors.append(abs(implied - D(source[t]['SOFR'])) * 100)
    print('Index intervals', len(errors), 'maximum implied rate error in bps', round(max(errors), 6))
    if args.cases:
        with args.cases.open(newline='') as f:
            origins = sorted({date.fromisoformat(row['origin']) for row in csv.DictReader(f)})
        lags, histories = [], []
        for origin in origins:
            known = [d for d in matched if d < origin][:-1]
            require(known, f'No published data for {origin}')
            histories.append(len(known))
            lags.append((origin-known[-1]).days)
        print('Distinct dates', len(origins), min(origins), max(origins),
              'min history', min(histories), 'calendar lag days and counts', sorted(Counter(lags).items()))


if __name__ == '__main__':
    main()
