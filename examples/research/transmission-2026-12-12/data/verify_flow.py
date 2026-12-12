"""Rebuild and validate the US national underground gas flows, using no network."""
import argparse
import csv
import hashlib
import io
import re
import statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LAST = '2026-09'
MONTHS = [f'{y:04}-{m:02}' for y in range(1994, 2027) for m in range(1, 13)
          if f'{y:04}-{m:02}' <= LAST]

def require(condition, context):
    if not condition:
        raise ValueError(context)

def parse_table(code, frequency='m'):
    name = f'n{code}us2{frequency}'
    lines = (ROOT / 'source' / (name + '.txt')).read_text(encoding='utf-8').splitlines()
    require(lines[0].lower() == f'https://www.eia.gov/dnav/ng/hist/{name}.htm'
            and lines[1] == 'Release Date: 11/30/2026', f'Invalid source or date for {name}')
    annual = frequency == 'a'
    table = {}
    for line in lines[2:]:
        label, *cells = (v.strip() for v in line.split('|'))
        require(len(cells) == (10 if annual else 12), f'Wrong cell count for {name}, {label}')
        require(re.fullmatch(r"[12]\d{2}0's" if annual else r'[12]\d{3}', label), label)
        year = int(label[:4])
        for i, cell in enumerate(cells):
            key = str(year + i) if annual else f'{year:04}-{1+i:02}'
            if not cell and key > ('2025' if annual else LAST):
                continue
            require(key not in table, f'Duplicate in {name}, {key}')
            require(re.fullmatch(r'-?\d{1,3}(,\d{3})*', cell), f'Bad value for {name}, {key} = {cell}')
            table[key] = int(cell.replace(',', ''))
    calendar = ([str(y) for y in range(1990, 2026)] if annual
                else MONTHS if code >= 5400 else [f'1993-{i:02}' for i in range(1, 13)] + MONTHS)
    require(list(table) == calendar, f'Invalid calendar for {name}')
    return table

def check_stocks(path, working):
    with path.open(encoding='utf-8', newline='') as f:
        rows = list(csv.DictReader(f))
    require([r['month'] for r in rows] == MONTHS, 'Working stock dates differ')
    for row in rows:
        m = row['month']
        require(int(row['working_mmcf']) == working[m], f'Working gas mismatch {m}')
    print(f'Working gas agrees on all {len(rows)} months.')

def diagnostics(label, values):
    absolute = [abs(v) for v in values.values()]
    peak = max(values, key=lambda m: abs(values[m]))
    print(f'{label}: N={len(values)}, mean={statistics.mean(values.values()):.3f}, '
          f'median_abs={statistics.median(absolute):.1f}, mean_abs={statistics.mean(absolute):.3f}, '
          f'largest={values[peak]:+d} in {peak}, within_1={sum(v<=1 for v in absolute)}')

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write', action='store_true', help='Rebuild gas.csv from EIA table extracts')
    parser.add_argument('--stocks', type=Path, help='Compare every matched month to us_gas.csv')
    args = parser.parse_args()
    manifest = ROOT / 'source' / 'SHA256SUMS'
    require(hashlib.sha256(manifest.read_bytes()).hexdigest() ==
            'ed508cf9632bfdca296cc586813daeaf5cf691083121db11b6c8b1d0f8fe030b', 'Source manifest changed')
    for line in manifest.read_text(encoding='ascii').splitlines():
        expected_sha256, relative = line.split()
        require(hashlib.sha256((ROOT / relative).read_bytes()).hexdigest() == expected_sha256, relative)
    base, working, total, injection, withdrawal, net = [
        parse_table(c) for c in (5010, 5020, 5030, 5050, 5060, 5070)]
    if args.stocks:
        check_stocks(args.stocks, working)
    csv_text = io.StringIO(newline='')
    writer = csv.writer(csv_text, lineterminator='\n')
    writer.writerow(['month', 'injection', 'withdrawal'])
    diff_net, diff_working, diff_total = {}, {}, {}
    changes, flows = [], []
    previous = '1993-12'
    for month in MONTHS:
        require(injection[month] > 0 and withdrawal[month] > 0, f'Gross flow error in {month}')
        require(abs(total[month] - base[month] - working[month]) <= 1, f'Stock discrepancy in {month}')
        writer.writerow([month, injection[month], withdrawal[month]])
        flow = injection[month] - withdrawal[month]
        diff_net[month] = net[month] + flow
        changes.append(working[month] - working[previous])
        flows.append(flow)
        diff_working[month] = changes[-1] - flow
        diff_total[month] = total[month] - total[previous] - flow
        previous = month
    expected = csv_text.getvalue().encode('ascii')
    filename = ROOT / 'gas.csv'
    require(hashlib.sha256(expected).hexdigest() ==
            '1967411c414d150d6a79277728b217088abb34fb0fb1e4a9f4bd8ffbd291a55a', 'Reconstruction mismatch')
    if args.write:
        filename.write_bytes(expected)
    require(filename.read_bytes() == expected, 'gas.csv differs from published gross flow extracts')
    print(f'{len(MONTHS)} months {MONTHS[0]} to {MONTHS[-1]}, SHA-256 {hashlib.sha256(expected).hexdigest()}')
    for code, series in [(5050, injection), (5060, withdrawal)]:
        annual = parse_table(code, 'a')
        differences = {str(y): sum(series[f'{y}-{m:02}'] for m in range(1, 13)) - annual[str(y)]
                       for y in range(1994, 2026)}
        diagnostics(f'{code} monthly sum minus annual', differences)
        require(max(map(abs, differences.values())) <= 2, f'Annual disagreement for {code}')
    for code, series in [(5440, injection), (5450, withdrawal)]:
        salt, other = parse_table(code), parse_table(code + 100)
        differences = {m: salt[m] + other[m] - series[m] for m in MONTHS}
        diagnostics(f'{code} by formation sum minus national', differences)
        exceptions = {m: v for m, v in differences.items() if abs(v) > 1}
        expected_count = 10 if code == 5440 else 3
        require(len(exceptions) == expected_count, f'Formation inconsistencies changed for {code}')
        print(exceptions)
    require({m: v for m, v in diff_net.items() if abs(v) > 1} == {'2009-03': 90}, 'Net exceptions changed')
    for residuals, median, month, value in [
        (diff_working, 2750, '1996-03', 60036),
        (diff_total, 1630, '1995-07', -84507),
    ]:
        require(statistics.median(map(abs, residuals.values())) == median, 'Median changed')
        require(residuals[month] == value and max(map(abs, residuals.values())) == abs(value),
                'Largest residual changed')
    diagnostics('Change in working stock minus net inflow, from 1994-02', {m: diff_working[m] for m in MONTHS[1:]})
    print('Contemporaneous Pearson r between working stock change and net inflow:', statistics.correlation(changes, flows))
    require(all(c * f > 0 for c, f in zip(changes, flows)), 'Stock and flow signs disagree')
    print('Signs of working stock change and net inflow agree on all dates.')
    for label, values in [('Published net - (withdrawals - injections)', diff_net),
                          ('Change in working stock minus net inflow', diff_working),
                          ('Change in total stock minus net inflow', diff_total)]:
        diagnostics(label, values)
        for lo, hi in [('1994-01', '2006-12'), ('2007-01', '2012-12'), ('2013-01', LAST)]:
            diagnostics('  ' + lo + ' to ' + hi, {m: v for m, v in values.items() if lo <= m <= hi})

if __name__ == '__main__':
    main()
