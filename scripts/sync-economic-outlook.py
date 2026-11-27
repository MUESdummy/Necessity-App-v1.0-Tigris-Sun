"""Archive the World Development Indicators observations used for the annual outlook."""
import hashlib
import json
import math
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timezone, datetime
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
START = 1960
TODAY = datetime.now(timezone.utc).date()
END = TODAY.year - 1
COUNTRIES = set(re.findall(r'"([A-Z]{3})": ', (ROOT / 'lib/server/societal-countries.ts').read_text()))
INDICATORS = ['FP.CPI.TOTL.ZG', 'NY.GDP.MKTP.KD.ZG', 'PA.NUS.FCRF']


def download(indicator):
    url = (f'https://api.worldbank.org/v2/country/all/indicator/{indicator}'
           f'?source=2&format=json&per_page=25000&date={START}:{END}')
    with urlopen(url, timeout=75) as response:
        raw = response.read(10_000_001)
    if len(raw) > 10_000_000:
        raise ValueError('Oversized WDI response')
    meta, rows = json.loads(raw)
    if (meta['sourceid'] != '2' or int(meta['page']) != 1 or int(meta['pages']) != 1
            or int(meta['total']) != len(rows)):
        raise ValueError('Incomplete WDI publication')
    if not 0 <= (TODAY - date.fromisoformat(meta['lastupdated'])).days <= 120:
        raise ValueError('Stale indicator release')
    countries = {}
    seen = set()
    for r in rows:
        key = r['countryiso3code']
        if key not in COUNTRIES and not (key == 'WLD' and indicator == INDICATORS[0]):
            continue
        y = int(r['date'])
        if (r['indicator']['id'] != indicator or not START <= y <= END or (key, y) in seen):
            raise ValueError('Unexpected observation')
        seen.add((key, y))
        value = r['value']
        if value is not None and not r['obs_status']:
            if not isinstance(value, (float, int)) or not math.isfinite(value):
                raise ValueError('Invalid number')
            countries.setdefault(key, [None] * (END - START + 1))[y - START] = value
    return indicator, dict(url=url, released=meta['lastupdated'], sha256=hashlib.sha256(raw).hexdigest(), values=countries)


if __name__ == '__main__':
    if len(COUNTRIES) < 200:
        raise ValueError('Country catalog unavailable')
    with ThreadPoolExecutor(3) as pool:
        indicators = dict(pool.map(download, INDICATORS))
    if len({panel['released'] for panel in indicators.values()}) != 1:
        raise ValueError('Source releases differ; try after the upstream refresh.')
    data = dict(firstYear=START, lastYear=END, downloaded=TODAY.isoformat(), indicators=indicators)
    (ROOT / 'lib/server/economic-publication.json').write_text(json.dumps(data, separators=(',', ':'), allow_nan=False)+'\n')
