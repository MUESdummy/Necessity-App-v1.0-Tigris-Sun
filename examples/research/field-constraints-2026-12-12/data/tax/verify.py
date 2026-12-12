"""Audit transcription consistency without web access. Run with python3 verify.py."""
import csv
from datetime import date
from decimal import Decimal
from pathlib import Path
import collections
import hashlib
base = Path(__file__).resolve().parent


def read(name):
    with (base / name).open(encoding='utf-8', newline='') as f:
        return list(csv.DictReader(f))


def check(ok, label):
    if not ok:
        raise ValueError(label)


def iso(s):
    return date.fromisoformat(s)


sources = {r['source']: r for r in read('sources.csv')}
rates = collections.defaultdict(list)
for r in read('vat.csv'):
    k = r['key']
    d = iso(r['effective'])
    v = Decimal(r['rate'])
    check(r['source'] in sources and 0 < v < 100 and d.year <= 2024, r)
    if not rates[k]:
        check(d == date(2000, 1, 1), r)
    else:
        check(d > rates[k][-1][0] and v != rates[k][-1][1], r)
    rates[k].append((d, v))
check(len(rates) == 23 and sum(len(s)-1 for s in rates.values()) == 54, 'event count')

def asof(k, d):
    check(2000 <= d.year <= 2024, 'date outside coverage')
    return max((date_, v) for date_, v in rates[k] if date_ <= d)[1]


notices = {}
for r in read('notices.csv'):
    d, v, k = iso(r['effective']), Decimal(r['rate']), r['key']
    check((d, v) in rates[k] and (k, d) not in notices, r)
    check(r['announced'] == sources[r['source']]['document_date'] and iso(r['announced']) < d, r)
    notices[k, d] = r['source']
check(len(notices) == 25 and len({k for k,d in notices}) == 11, 'notice count')
outliers = {
    ('PRT', 2005): (19, 21, date(2005,7,1), 'PT05'),
    ('GBR', 2011): (17.5, 20, date(2011,1,4), 'GB10'),
    ('IRL', 2021): (21, 23, date(2021,3,1), 'IE20'),
}
hits = set()
parentheses = set()
covered = collections.defaultdict(set)
for r in read('anchors.csv'):
    k, d, s = r['key'], iso(r['asof']), r['source']
    check(d.month == d.day == 1 and s in {'OECD24','TF24'} and k in rates, r)
    check((k,d.year) not in covered[s], r)
    covered[s].add((k,d.year))
    v = asof(k,d)
    check(v == Decimal(r['reconstructed']), r)
    if v != Decimal(r['headline']):
        a, b, change, doc = outliers[k,d.year]
        check(s == 'OECD24' and v == a and Decimal(r['headline']) == b, r)
        check(asof(k,change) == b and notices[k,change] == doc, r)
        hits.add((k,d.year))
    if r['temporary']:
        parentheses.add((k,d.year,Decimal(r['temporary'])))
check(parentheses == {('DEU',2020,16),('IRL',2021,21),('IRL',2022,21)}, 'OECD parentheticals')
check(asof('IRL',date(2020,9,1)) == 21 and asof('IRL',date(2022,1,1)) == 23, 'Irish Revenue dates')
check(set(outliers)==hits, 'discrepancies')
check(covered['TF24'] == {(k,2024) for k in rates}, 'January 2024 comparison')
check(covered['OECD24'] == {(k,y) for k in set(rates)-{'CYP','BGR','ROU','HRV','MLT'} for y in (2005,2008,2011,2014,2017,2020,2021,2022,2023,2024)}, 'OECD sample')
print('23 countries, 54 transitions, 25 advance schedule dates. 203 anchor comparisons, 200 exact headline matches, 3 documented timing differences.')
print('OECD secondary annotation of 21 in Ireland 2022 conflicts with Irish Revenue. Retained for audit only.')
for name in ('vat.csv','notices.csv','sources.csv','anchors.csv'):
    print(name, hashlib.sha256((base / name).read_bytes()).hexdigest())
