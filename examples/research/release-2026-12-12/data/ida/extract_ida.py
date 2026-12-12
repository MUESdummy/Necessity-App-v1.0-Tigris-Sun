"""Extract 2021 Hurricane Ida oil and gas shut-ins from 26 BSEE releases.

Python 3.9+ with no additional packages. To check the bundled file offline:
    python extract_ida.py --check ida_bsee.csv
To fetch the releases again and print a fresh CSV (requires bsee.gov):
    python extract_ida.py > rebuilt.csv
Alternatively use --pages DIR with YYYY-MM-DD.html or .txt for each release.
--stdin accepts a JSON mapping from source URL to HTML or rendered page text.
Archive dates: https://www.bsee.gov/resources-tools/planning-preparedness/hurricane/hurricane-history

Oil is in barrels per day and gas in million cubic feet per day. Percentages
are shares of expected federal offshore Gulf production shut in, on a 0–100
scale. These daily operator survey estimates are not installed capacity or
actual metered output. Companies counts reporting firms. The two prose
columns allow comparison with published tables. No silent corrections.
Sep 1 is unreliable per the Sep 2 notice even though the archive labels it
corrected. Sep 17 announces no reports on Sep 18 or 19. Sep 21 has an unusual
implied oil denominator. The last observation is not full recovery.
"""
import argparse
import csv
from datetime import date, timedelta
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
from urllib.request import Request, urlopen

BASE = 'https://www.bsee.gov/newsroom/latest-news/statements-and-releases/press-releases/'
LANDFALL = date(2021, 8, 29)
FIELDS = ('date day_from_landfall reported oil_bpd oil_pct gas_mmcfd gas_pct '
          'companies oil_pct_prose gas_pct_prose flags url').split()
NOTES = {
    '2021-09-01': 'unreliable_per_sep02|table_repeats_aug31',
    '2021-09-02': 'notice_about_sep01',
    '2021-09-17': 'announces_gap_sep18_19',
    '2021-09-23': 'final_still_shut_in',
}


def calendar():
    # Matched to the dated links under Hurricane Ida in the BSEE archive.
    seq = 47
    for offset in range(-2, 26):
        day = (LANDFALL + timedelta(days=offset)).isoformat()
        if day in ('2021-09-18', '2021-09-19'):
            url = ''
        elif day == '2021-09-23':
            url = BASE + 'bsee-hurricane-ida-activity-final-report'
        else:
            url = BASE + 'bsee-monitors-gulf-of-mexico-oil-and-' + str(seq)
            seq += 1
        yield day, str(offset), url


class PageText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)


def extract(page):
    parser = PageText()
    parser.feed(page)
    parser.close()
    plain = re.sub(r'(?m)^L\d+:\s*', '', ' '.join(parser.parts))
    plain = ' '.join(plain.replace('|', ' ').split())

    def one(pattern):
        found = re.findall(pattern, plain, re.I)
        if len(found) != 1:
            raise ValueError(f'Expected exactly one match for {pattern}, got {len(found)}')
        return found[0]

    result = {'companies': one(r'reflective of (\d+) companies')}
    for commodity, unit in [('oil', 'BOPD'), ('gas', 'MMCFD')]:
        volume, share = one(unit + r'\s+Shut[- ]in\s+([\d,.]+)\s+([\d.]+)\s*%')
        result['oil_bpd' if commodity == 'oil' else 'gas_mmcfd'] = volume.replace(',', '')
        result[commodity + '_pct'] = share
        result[commodity + '_pct_prose'] = one(
            r'approximately ([\d.]+) percent of the (?:current )?' + commodity + ' production')
    return result


def flags(row):
    if row['reported'] == '0':
        return 'no_report'
    notes = [NOTES[row['date']]] if row['date'] in NOTES else []
    for c, volume, reference in [('oil', 'oil_bpd', 1820000), ('gas', 'gas_mmcfd', 2230)]:
        share = float(row[c + '_pct'])
        if share != float(row[c + '_pct_prose']):
            notes.append(c + '_pct_conflict')
        # Flag deviation >1% from typical implied denominators, without correction.
        if abs(float(row[volume]) * 100 / share / reference - 1) > 0.01:
            notes.append(c + '_denominator_outlier')
    return '|'.join(notes)


def build(read):
    rows = []
    for day, offset, url in calendar():
        row = dict.fromkeys(FIELDS, '')
        row.update(date=day, day_from_landfall=offset, reported='1' if url else '0', url=url)
        if url:
            row.update(extract(read(day, url)))
        row['flags'] = flags(row)
        rows.append(row)
    return rows


def check(rows):
    if len(rows) != 28 or sum(r['reported'] == '1' for r in rows) != 26:
        raise ValueError('Expected 28 dates and 26 reports')
    for row, (day, offset, url) in zip(rows, calendar()):
        if list(row) != FIELDS or (row['date'], row['day_from_landfall'], row['url']) != (day, offset, url):
            raise ValueError(f'Unexpected schema, date, event time or URL at {day}')
        if row['reported'] != str(int(bool(url))) or row['flags'] != flags(row):
            raise ValueError(f'Incorrect report status or flags on {day}')
        for name in FIELDS[3:10]:
            if not url:
                if row[name] != '':
                    raise ValueError(f'Imputed value on {day}')
            elif not 0 < float(row[name]) <= (100 if 'pct' in name else 1e7):
                raise ValueError(f'Invalid {name} on {day}')
    for i, values in [(2, (1740850, 95.65, 2090.7, 93.75)), (27, (294414, 16.18, 541.12, 24.27))]:
        if tuple(float(rows[i][k]) for k in FIELDS[3:7]) != values:
            raise ValueError('Review changed landfall or final report')


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    group = ap.add_mutually_exclusive_group()
    group.add_argument('--check', type=Path)
    group.add_argument('--pages', type=Path)
    group.add_argument('--stdin', action='store_true')
    args = ap.parse_args()
    if args.check:
        with args.check.open(encoding='utf-8', newline='') as src:
            check(list(csv.DictReader(src)))
        print('Passed: 26 releases, 28 dates, Sep 18–19 missing, source flags and endpoints verified.')
        return
    pages = json.load(sys.stdin) if args.stdin else None

    def read(day, url):
        if pages is not None:
            return pages[url]
        if args.pages:
            path = args.pages / (day + '.html')
            return (path if path.exists() else path.with_suffix('.txt')).read_text(encoding='utf-8')
        with urlopen(Request(url, headers={'User-Agent': 'IdaArchiveResearch/1.0'}), timeout=30) as src:
            return src.read().decode('utf-8')

    rows = build(read)
    check(rows)
    writer = csv.DictWriter(sys.stdout, FIELDS, lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows)


if __name__ == '__main__':
    main()
