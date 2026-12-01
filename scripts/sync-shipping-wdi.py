"""Archive the two WDI context readings for the four published shipping routes."""
import hashlib
import json
import math
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import urlopen


COUNTRIES = ('EGY', 'ZAF', 'MYS', 'PAN')
TARGET = Path(__file__).resolve().parents[1] / 'lib/server/shipping-wdi-publication.json'


def collect(indicator, today):
    years = range(today.year - 5, today.year)
    url = (f'https://api.worldbank.org/v2/country/{";".join(COUNTRIES)}/indicator/{indicator}'
           f'?source=2&format=json&per_page=100&date={years[0]}:{years[-1]}')
    with urlopen(url, timeout=30) as response:
        raw = response.read(64_001)
    if len(raw) > 64_000:
        raise ValueError('Oversized WDI publication')
    meta, rows = json.loads(raw)
    released = datetime.fromisoformat(meta['lastupdated']).date()
    if (meta['sourceid'] != '2' or int(meta['pages']) != 1 or int(meta['page']) != 1
            or int(meta['total']) != len(rows) or not 0 <= (today - released).days <= 120):
        raise ValueError('Unverified WDI release')
    values = {code: [] for code in COUNTRIES}
    seen = set()
    for row in rows:
        code, year = row['countryiso3code'], int(row['date'])
        if (code not in values or year not in years or row['indicator']['id'] != indicator
                or (code, year) in seen):
            raise ValueError('Unexpected annual observation')
        seen.add((code, year))
        value = row['value']
        if value is not None and not row['obs_status']:
            if not isinstance(value, (float, int)) or not math.isfinite(value):
                raise ValueError('Invalid annual measurement')
            values[code].append([year, value])
    if len(seen) != len(COUNTRIES) * len(years):
        raise ValueError('Incomplete WDI series')
    return dict(url=url, sha256=hashlib.sha256(raw).hexdigest(), released=released.isoformat(), values=values)


if __name__ == '__main__':
    today = datetime.now(timezone.utc).date()
    series = {name: collect(name, today) for name in ('NE.TRD.GNFS.ZS', 'FP.CPI.TOTL.ZG')}
    TARGET.write_text(json.dumps(dict(checked=today.isoformat(), series=series), indent=2) + '\n')
