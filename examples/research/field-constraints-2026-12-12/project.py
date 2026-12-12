"""Regenerate the test panel from the immediately preceding continuity study."""
import csv
import hashlib
import io
import json
import math
import sys
from collections import Counter
from pathlib import Path

PINS = {
    'panel.csv': '891118e5a1cae95bc38504ebe7078b15d9f0dd299f322f6917a2d170422c88a3',
    'inputs/cases.csv': '3e60a535002f1c27ecf5eeecb8ab44d2d57d32f6362349071e3c083d20d07f87',
    'inputs/forecasts.json': 'e2faf95127fc03bc5296013b7c7e25bebf225c57f4c366b99cc3b1137e2accfb'
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def project(root):
    for f, sha in PINS.items():
        require(hashlib.sha256((root / f).read_bytes()).hexdigest() == sha, f)
    quotes = json.loads((root/'inputs/forecasts.json').read_bytes())['forecasts']
    currencies = {r['symbol']: r['currency'] for r in quotes}
    require(len(quotes) == len(currencies) == 35, 'quote universe')
    with (root/'inputs/cases.csv').open() as h:
        cases = list(csv.DictReader(h))
    index = {(r['symbol'], r['origin'], r['target']): r for r in cases}
    require(len(cases) == len(index) == 696, 'market cases')
    out = io.StringIO()
    names = ['field', 'key', 'origin', 'target', 'A', 'B', 'actual']
    writer = csv.writer(out, lineterminator='\n')
    writer.writerow(names + ['ent', 'currency'])
    counts = Counter()
    with (root/'panel.csv').open() as h:
        for r in csv.DictReader(h):
            f = r['field']
            if f not in ('commodity', 'market', 'economy'):
                continue
            ent = currency = ''
            if f == 'market':
                c = index.pop((r['key'], r['origin'], r['target']))
                for field, source in [('A', 'reference'), ('B', 'analog'), ('actual', 'actual')]:
                    require(math.isclose(float(r[field]), float(c[source]), rel_tol=1e-12), source)
                ent, currency = c['ent'], currencies[r['key']]
            counts[f] += 1
            writer.writerow([r[x] for x in names] + [ent, currency])
    require(not index and counts == {'market':696, 'commodity':1168, 'economy':1931}, 'cohort')
    return out.getvalue()


if __name__ == '__main__':
    sys.stdout.write(project(Path(sys.argv[1])))
