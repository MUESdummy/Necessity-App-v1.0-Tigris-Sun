"""Only field identifiers and dates enter the signal functions. No outcome inputs."""
import csv
from bisect import bisect_left, bisect_right
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal
from functools import cache
from math import log, sqrt
from pathlib import Path
from statistics import median, fmean
from project import require

ROOT = Path(__file__).resolve().parent
MODES = ('main', 'lag', 'alt')


def read(name):
    with (ROOT/'data'/name).open(encoding='utf8', newline='') as source:
        return list(csv.DictReader(source))


@dataclass(frozen=True)
class Signal:
    x: float
    scale: float
    duration: bool
    through: str

    @property
    def strong(self):
        return abs(self.x) > self.scale

    @property
    def persistent(self):
        return self.strong and self.duration


def before(month, months):
    year, m = map(int, month.split('-'))
    offset, index = divmod(m - months - 1, 12)
    return f'{year+offset:04d}-{index+1:02d}'


gas = {r['month']: int(r['working_mmcf']) for r in read('energy/us_gas.csv')}
oil = {r['month']: int(r['commercial_kb']) for r in read('energy/crude.csv')}
early = {r['month']: int(r['derived_commercial_kb']) for r in read('energy/crude_history.csv')}
overlap = oil.keys() & early.keys()
require(len(overlap) == 132 and all(oil[d] == early[d] for d in overlap), 'oil overlap')
combined = early | oil


def storage(key, origin, mode):
    if key not in ('brent', 'gas'):
        return None
    levels = gas if key == 'gas' else oil if mode == 'alt' else combined
    end = before(origin, 5 if mode == 'lag' else 3)
    values = []
    for i in range(3):
        now = before(end, i)
        months = [before(now, 12*j) for j in range(1, 6)]
        if any(m not in levels for m in [now, *months]):
            return None
        past = [levels[m] for m in months]
        center = median(past)
        values.append((log(center / levels[now]), median(abs(log(center/p)) for p in past)))
    x, scale = values[0]
    return Signal(x, scale, sum(x*v > 0 and abs(v) > s for v, s in values) >= 2, end)


quotes = []
for r in read('funding/funding.csv'):
    if not all(r.values()):
        continue
    spread = (Decimal(r['SOFR']) - Decimal(r['EFFR'])) * 100
    require(spread == int(spread) and min(int(r['SOFRVOL']), int(r['EFFRVOL'])) > 0, 'rate units')
    quotes.append((r['date'], int(spread), int(r['SOFRVOL']), int(r['EFFRVOL'])))
dates = [r[0] for r in quotes]
require(len(dates) == 620 and dates == sorted(set(dates)), 'matched business days')


@cache
def funding(origin, mode):
    stop = bisect_left(dates, origin) - (6 if mode == 'lag' else 1)
    if stop < 65:
        return None
    past = quotes[stop-65:stop-5]
    require(past[0][0] >= '2024-11-22', 'SOFR methodology boundary')
    center, repo, fed = (median(c) for c in list(zip(*past))[1:])
    scale = max(1, median(abs(r[1]-center) for r in past))
    readings = [(s-center) / (1 if mode == 'alt' else sqrt((v/repo)*(w/fed)))
                for _, s, v, w in quotes[stop-5:stop]]
    x = median(readings)
    return Signal(x, scale, sum(x*v > 0 and abs(v) > scale for v in readings) >= 3, dates[stop-1])


rates = defaultdict(list)
for r in read('tax/vat.csv'):
    rates[r['key']].append((date.fromisoformat(r['effective']), float(r['rate'])))


@cache
def year_rates(key, year):
    history = rates[key]
    first = date(year, 1, 1)
    series = {}
    for day in range((date(year+1, 1, 1)-first).days):
        d = first + timedelta(days=day)
        pos = bisect_right(history, (d, 100))-1
        require(pos >= 0, 'VAT unavailable')
        series[d.month, d.day] = history[pos][1]
    return series


@cache
def wedge(key, year):
    now, past = year_rates(key, year), year_rates(key, year-1)
    return 100*((100+fmean(now.values()))/(100+fmean(past.values())) - 1)


def tax(key, origin, mode):
    year = int(origin) - int(mode == 'lag')
    if key not in rates or not 2004 <= year <= 2024:
        return None
    prior = [abs(wedge(key, t)) for t in range(max(2001, year-5), year)]
    x = wedge(key, year)
    now, past = year_rates(key, year), year_rates(key, year-1)
    aligned = sum(x*(rate-past.get(day, past[2, 28])) > 0 for day, rate in now.items())
    return Signal(x, median(prior), 2*aligned >= len(now), str(year))


def measure(row, mode):
    require(mode in MODES, 'unknown mode')
    field, key, origin = row['field'], row['key'], row['origin']
    if field == 'market':
        return funding(origin, mode) if row['currency'] == 'USD' else None
    if field == 'commodity':
        return storage(key, origin, mode)
    require(field == 'economy', 'domain')
    return tax(key, origin, mode)
